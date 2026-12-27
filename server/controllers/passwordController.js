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

module.exports = { mine, temporary };
