// 🌱 Item 47 step 2 (24 Dec, Ayman): the admin page "Fresh start": the launch (locked OFF for now), the one made-up test
// student, and the names of the children who share one account.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const User = require('../models/User');
const Group = require('../models/Group');
const F = require('../utils/freshStart');
const Launch = require('../utils/launchMessages'); // 🚀 28 Dec: LAUNCH also sends the message to everyone
const { cleanCode, codesMatch, userGroupCodes } = require('../utils/classMatch');
const { STUDENT_PASSWORD } = require('../utils/studentLogin');

const ADMIN_GROUP = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';
const text = (v, max = 60) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const words = (name) => String(name || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
const refuse = (res, code, message) => { res.status(code); throw new Error(message); };

const activeChildren = (u) => (u.children || []).filter((c) => c.active !== false).map((c) => ({ id: String(c._id), name: c.name }));

// GET /api/fresh-start (admin) → the whole page
const getPage = asyncHandler(async (req, res) => {
  const s = await F.readSafe();
  const students = await User.find({ role: 'student' }, 'name email studentGroupId children studyParts passwordKind subscription.status').sort({ name: 1 }).lean();
  const test = students.find((u) => s.testStudents.includes(String(u._id)));
  const teachers = await User.find({ role: 'teacher' }, 'name passwordKind').sort({ name: 1 }).lean();
  const real = students.filter((u) => !s.testStudents.includes(String(u._id)));
  const active = real.filter((u) => u.subscription?.status === 'active');
  const LibraryItem = require('../models/LibraryItem');
  res.json({
    launched: s.launched,
    launchedAt: s.launchedAt,
    messages: await Launch.summary(),
    ready: { // 🚀 step 12d: what to look at before the launch
      active: active.length, noSubjects: active.filter((u) => !(u.studyParts || []).length).map((u) => u.name),
      noNames: active.filter((u) => !activeChildren(u).length && /&|,|\+|\band\b/i.test(u.name)).map((u) => u.name),
      library: await LibraryItem.countDocuments({}), lessons: await require('../models/Lesson').countDocuments({ status: 'checked' })
    },
    notChosen: s.launched ? [...active, ...teachers].filter((u) => u.passwordKind !== 'own').map((u) => u.name) : [], // 🔐 step 12a
    testStudent: test ? { id: String(test._id), name: test.name, email: test.email } : null,
    students: students.map((u) => ({ id: String(u._id), name: u.name, children: activeChildren(u) }))
  });
});

// 🚀 POST /api/fresh-start/launch { on, word } (admin). The word is typed by hand, so nothing can open or close by mistake
let launching = false; // two presses at once send nothing twice
const launch = asyncHandler(async (req, res) => {
  const on = req.body?.on === true;
  const word = on ? 'LAUNCH' : 'UNDO';
  if (String(req.body?.word || '').trim().toUpperCase() !== word) refuse(res, 400, `Type ${word} in the box first.`);
  if (launching) refuse(res, 409, 'One moment: the last press is still working.');
  launching = true;
  try {
    const was = (await F.readSafe()).launched;
    await F.setLaunched(on);
    console.log(`🚀 Fresh start: ${on ? 'LAUNCHED' : 'launch undone'} by ${req.user.email}`);
    // 🚀 28 Dec (Ayman): the same word sends the launch message to every teacher and student; UNDO stops what still waits
    let messages = null;
    try {
      if (on && !was) messages = await Launch.send();
      if (!on) messages = { stopped: await Launch.stop() };
    } catch (err) {
      console.error('🚀 The launch messages:', err.message);
      messages = { problem: true };
    }
    res.json({ launched: on, messages });
  } finally { launching = false; }
});

// GET /api/fresh-start/me (everyone who is logged in) → what the pages show
const me = asyncHandler(async (req, res) => {
  const s = await F.readSafe();
  const admin = String(req.user?.role || '').toLowerCase().trim() === 'admin';
  res.json({ launched: s.launched, on: await F.isOnFor(req.user), choosePassword: require('../utils/ownPassword').mustChoose(req.user, s), ...(admin ? { testStudents: s.testStudents } : {}) });
});

// POST /api/fresh-start/test-student { name, email, password, group } (admin): one only
const makeTestStudent = asyncHandler(async (req, res) => {
  const s = await F.readSafe();
  if (await User.exists({ _id: { $in: s.testStudents } })) refuse(res, 409, 'There is already a test student.');

  const name = text(req.body?.name);
  const email = text(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  const link = /chat\.whatsapp\.com\/([A-Za-z0-9_-]{10,})/.exec(String(req.body?.group || ''));
  if (words(name).length < 2) refuse(res, 400, 'Type a first name and a last name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) refuse(res, 400, 'Type a login email.');
  if (password.length < 8) refuse(res, 400, 'The password must be at least 8 characters.');
  if (password === STUDENT_PASSWORD) refuse(res, 400, 'Choose another password: families know this one.');
  if (!link) refuse(res, 400, 'Paste the full invite link of your own test WhatsApp group.');

  // Classes are matched by the group link and by the names, so the test student may share neither with a real person
  const everyone = await User.find({ role: { $ne: 'owner' } }, 'name email studentGroupId teacherGroupId whatsappGroupId legacyGroupIds').lean();
  if (everyone.some((u) => String(u.email || '').toLowerCase().trim() === email)) refuse(res, 400, 'This email is already used by another account.');
  const mine = words(name);
  const same = everyone.find((u) => words(u.name).some((w) => mine.includes(w)));
  if (same) refuse(res, 400, `This name looks like a real account (${same.name}). Choose a name nobody has, so no real class is mixed with the test.`);
  const code = [cleanCode(link[1])];
  const groups = await Group.find({}, 'whatsappLink').lean();
  const used = everyone.some((u) => codesMatch(code, [...userGroupCodes(u, 'studentGroupId'), ...userGroupCodes(u, 'teacherGroupId')]))
    || [ADMIN_GROUP, ...groups.map((g) => g.whatsappLink)].map(cleanCode).some((c) => c.length > 5 && codesMatch(code, [c]));
  if (used) refuse(res, 400, 'This WhatsApp group already belongs to a real student, teacher or course. Use a new group of your own.');

  // The mark first, then the account: a made-up student can never exist without being marked
  const _id = new mongoose.Types.ObjectId();
  await F.addTestStudent(_id);
  const user = await User.create({ _id, name, email, password, role: 'student', studentGroupId: `https://chat.whatsapp.com/${link[1]}` });
  res.status(201).json({ testStudent: { id: String(user._id), name: user.name, email: user.email } });
});

// PUT /api/fresh-start/children/:studentId { children: [{ id?, name }] } (admin): the whole list of names.
// A name keeps its id when it is changed; a name taken off is only hidden, and comes back with the same id.
const saveChildren = asyncHandler(async (req, res) => {
  const user = mongoose.Types.ObjectId.isValid(req.params.studentId) ? await User.findOne({ _id: req.params.studentId, role: 'student' }, 'name children') : null;
  if (!user) refuse(res, 404, 'Student not found.');
  if (!Array.isArray(req.body?.children)) refuse(res, 400, 'Type the names of the children.');
  const wanted = req.body.children.map((c) => ({ id: text(c?.id), name: text(c?.name) })).filter((c) => c.name);
  const low = (n) => n.toLowerCase();
  if (wanted.length > 8) refuse(res, 400, 'Up to 8 names.');
  if (wanted.length === 1) refuse(res, 400, 'Type at least two names. An account with one child needs no names.');
  if (new Set(wanted.map((c) => low(c.name))).size !== wanted.length) refuse(res, 400, 'Two children cannot have the same name here.');

  const taken = new Set();
  const rows = wanted.map((c) => {
    const old = user.children.find((x) => c.id && String(x._id) === c.id)
      || user.children.find((x) => x.active === false && low(x.name) === low(c.name) && !wanted.some((w) => w.id === String(x._id)));
    if (c.id && !old) refuse(res, 409, 'The list has changed. Please open the page again.');
    if (old && taken.has(String(old._id))) refuse(res, 400, 'The same child is in the list twice.');
    if (old) taken.add(String(old._id));
    return { _id: old ? old._id : new mongoose.Types.ObjectId(), name: c.name, active: true };
  });
  const hidden = user.children.filter((x) => !taken.has(String(x._id))).map((x) => ({ _id: x._id, name: x.name, active: false }));
  user.children = [...rows, ...hidden];
  await user.save();
  res.json({ student: { id: String(user._id), name: user.name, children: activeChildren(user) } });
});

// GET /api/fresh-start/mine (a student the new system is on for) → the children of my account
const getMine = asyncHandler(async (req, res) => {
  res.json({ children: activeChildren(req.user) });
});

module.exports = { me, getPage, launch, makeTestStudent, saveChildren, getMine };
