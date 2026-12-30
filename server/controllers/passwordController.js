// 🔐 Item 47 step 12a (27 Dec 2026): my own password (the pop-up), and a temporary one from the admin
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const User = require('../models/User');
const P = require('../utils/ownPassword');
const { cleanCode, codesMatch, userGroupCodes } = require('../utils/classMatch');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };

// PUT /api/passwords/mine { password } (once: after it is chosen, only the admin can open it again)
const mine = asyncHandler(async (req, res) => {
  if (!P.isFor(req.user, await P.settings())) refuse(res, 404, 'Not found.');
  try { await P.choose(req.user, req.body?.password); } catch (err) { if (err.forPage) refuse(res, 400, err.message); throw err; }
  res.json({ saved: true });
});

// The group of this account, only when no other account uses it (a password never goes to a group of different families)
const ownGroup = async (user) => {
  const field = user.role === 'teacher' ? 'teacherGroupId' : 'studentGroupId';
  const link = String(user[field] || '').trim();
  if (!link) return { why: 'no WhatsApp group is saved for this account' };
  const others = await User.find({ _id: { $ne: user._id }, role: { $ne: 'owner' } }, 'studentGroupId teacherGroupId whatsappGroupId legacyGroupIds').lean();
  const groups = await require('../models/Group').find({}, 'whatsappLink').lean();
  const code = [cleanCode(link)];
  if (others.some((u) => codesMatch(code, [...userGroupCodes(u, 'studentGroupId'), ...userGroupCodes(u, 'teacherGroupId')])) || groups.some((g) => codesMatch(code, [cleanCode(g.whatsappLink)]))) return { why: 'other people are in this WhatsApp group too' };
  return { link };
};

// POST /api/passwords/:id/temporary { send } (admin) → the new password, shown once
const temporary = asyncHandler(async (req, res) => {
  const user = mongoose.Types.ObjectId.isValid(req.params.id) ? await User.findById(req.params.id) : null;
  if (!user || !P.isFor(user, await P.settings())) refuse(res, 404, 'This works for students and teachers, after the launch.');
  const group = req.body?.send === true ? await ownGroup(user) : {};
  const password = await P.temporary(user);
  let sent = false;
  if (group.link) {
    sent = !!(await require('../utils/whatsappBot').sendMessage(group.link, `السلام عليكم / Assalamu Alaikum 🌿\n\n🔐 *A temporary password for ${user.name}*\n*Email:* ${user.email}\n*Password:* ${password}\n\n🔗 https://lms.learnwithayman.com\n\nAfter you log in, please choose your own password.\n\n*Learn With Ayman Team*`));
  }
  res.json({ name: user.name, password, sent, why: req.body?.send === true && !sent ? group.why || 'the phone did not take the message' : '' });
});

// 🔗 Row 60 (31 Dec): a one-click login link (forgot password). Students and teachers only; works once, for 48 hours.
const SITE = 'https://lms.learnwithayman.com';
const BACKUP = 'https://lms-backup.dawn-fog-4fdf.workers.dev'; // 🔗 Row 57: when the normal link does not open in Egypt
const linkText = (user, url) => `السلام عليكم / Assalamu Alaikum 🌿\n\n🔗 *Your login link, ${user.name}*\n${url}\n\nTap it, choose your new password, and you are in your account.\nThe link works *once* and for *${P.LINK_HOURS} hours*.\n\n*Learn With Ayman Team*`;

// POST /api/passwords/:id/link { send } (admin) → the link, shown once
const link = asyncHandler(async (req, res) => {
  const user = mongoose.Types.ObjectId.isValid(req.params.id) ? await User.findById(req.params.id) : null;
  if (!user || !['student', 'teacher'].includes(String(user.role || '').toLowerCase())) refuse(res, 404, 'A login link is only for students and teachers.');
  const secret = await P.makeLink(user);
  const pathPart = `/login-link?t=${secret}`;
  const group = req.body?.send === true ? await ownGroup(user) : {};
  let sent = false;
  if (group.link) sent = !!(await require('../utils/whatsappBot').sendMessage(group.link, linkText(user, SITE + pathPart)));
  res.json({ name: user.name, url: SITE + pathPart, backupUrl: BACKUP + pathPart, hours: P.LINK_HOURS, sent, why: req.body?.send === true && !sent ? group.why || 'the phone did not take the message' : '' });
});

// GET /api/passwords/link/check?t= (no login) → whose link it is, if it still works
const linkCheck = asyncHandler(async (req, res) => {
  const user = await P.linkUser(req.query?.t);
  if (!user) refuse(res, 410, 'This link has expired or was already used. Please ask the academy for a new one.');
  res.json({ name: user.name, email: user.email });
});

// POST /api/passwords/link/use { t, password } (no login) → the new password is saved and they are logged in
const linkUse = asyncHandler(async (req, res) => {
  let user;
  try { user = await P.useLink(req.body?.t, req.body?.password); } catch (err) { if (err.forPage) refuse(res, 400, err.message); throw err; }
  const token = require('jsonwebtoken').sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '30d' });
  res.json({ _id: user.id, name: user.name, email: user.email, role: user.role, teacherGroupId: user.teacherGroupId, currency: user.currency, token });
});

module.exports = { mine, temporary, link, linkCheck, linkUse };
