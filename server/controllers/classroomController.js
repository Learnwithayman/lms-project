// 📢❓ LWA Classroom (28 Dec 2026, Ayman): announcements (teacher) and questions about homework (student). Official, not a chat.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Announcement = require('../models/Announcement');
const HomeworkQuestion = require('../models/HomeworkQuestion');
const Homework = require('../models/Homework');
const User = require('../models/User');
const Group = require('../models/Group');
const HW = require('../utils/homework');
const M = require('../utils/materials');
const P = require('../utils/classroomPosts');
const Files = require('./fileController');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };
const words = (v, max) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
const isId = (v) => mongoose.Types.ObjectId.isValid(v);
const EXTRAS = { _id: 'extras', name: 'Extras from teachers' };

// The classroom the teacher is in: from the class card (class), or any day (student / group)
const mayTeach = asyncHandler(async (req, res, next) => {
  const x = ['GET', 'DELETE'].includes(req.method) || Buffer.isBuffer(req.body) || req.path.endsWith('/file') ? req.query : req.body || {};
  req.now = x.class ? await HW.classNow(req.user, typeof x.class === 'string' ? x.class : '') : await require('../utils/myClassrooms').open(req.user, x);
  if (!req.now.ok) refuse(res, 403, req.now.message);
  next();
});
const roomOf = (now) => (now.group ? { group: now.group } : { student: now.users[0]._id });
const list = async (req, res, more = {}) => res.json({ announcements: await P.announcementsFor(await Announcement.find({ ...roomOf(req.now), removedAt: null }).sort({ at: -1 }).limit(30).lean(), req.user._id), ...more });

// One short message to the family (or the course group). It never stops the announcement
const tell = async (now, teacher) => {
  try {
    const link = now.group ? (await Group.findById(now.group, 'whatsappLink').lean())?.whatsappLink : (await User.findById(now.users[0]._id, 'studentGroupId').lean())?.studentGroupId;
    if (!/^https:\/\/chat\.whatsapp\.com\//.test(String(link || ''))) return false;
    const who = now.group ? '' : ` for ${now.users[0].name}`;
    return !!(await require('../utils/whatsappBot').sendMessage(link, `📢 *New announcement${who}* from ${teacher.name} in LWA Classroom.\n\n🔗 Open your dashboard: https://lms.learnwithayman.com`));
  } catch (err) {
    console.error('📢 Announcement: the message was not sent:', err.message);
    return false;
  }
};
const linkOf = (res, v) => { if (!String(v || '').trim()) return ''; try { return M.cleanUrl(v); } catch (err) { return refuse(res, 400, err.message); } };

// POST /api/classroom/announcements { class | student | group, text, url }
const announce = asyncHandler(async (req, res) => {
  const text = words(req.body.text, P.MAX_TEXT);
  if (!text) refuse(res, 400, 'Write the announcement first.');
  const url = linkOf(res, req.body.url);
  if (await Announcement.countDocuments({ ...roomOf(req.now), at: { $gte: new Date(Date.now() - 86400000) } }) >= P.MAX_A_DAY) refuse(res, 400, `Up to ${P.MAX_A_DAY} announcements a day in one classroom. You can change one you already wrote.`);
  const a = await Announcement.create({ ...roomOf(req.now), teacher: req.user._id, teacherName: req.user.name || '', text, url });
  res.status(201);
  await list(req, res, { id: String(a._id), messaged: await tell(req.now, req.user) });
});
// Only my own announcement, in this classroom
const ownAnnouncement = asyncHandler(async (req, res, next) => {
  req.announcement = isId(req.params.id) ? await Announcement.findOne({ _id: req.params.id, ...roomOf(req.now), teacher: req.user._id, removedAt: null }) : null;
  if (!req.announcement) refuse(res, 404, 'Announcement not found.');
  next();
});
// PUT /api/classroom/announcements/:id { text, url, noFile }
const changeAnnouncement = asyncHandler(async (req, res) => {
  const a = req.announcement;
  const text = words(req.body.text, P.MAX_TEXT);
  if (!text) refuse(res, 400, 'Write the announcement first.');
  const url = linkOf(res, req.body.url);
  const old = a.file && (url || req.body.noFile === true) ? a.file : null;
  Object.assign(a, { text, url, editedAt: new Date(), ...(old ? { file: null } : {}) });
  await a.save();
  if (old) await M.dropFile(old);
  await list(req, res);
});
// PUT /api/classroom/announcements/:id/file?class= | student= | group= (the file is the body), in place of the link or the old file
const announcementFile = asyncHandler(async (req, res) => {
  const a = req.announcement;
  const file = await Files.saveUpload(req, res, { purpose: 'extra', part: '' }, EXTRAS);
  const old = a.file;
  Object.assign(a, { file: file._id, url: '' });
  await a.save();
  if (old) await M.dropFile(old);
  await list(req, res);
});
const takeOff = async (a) => {
  a.removedAt = new Date();
  await a.save();
  if (a.file) await M.dropFile(a.file);
};
const removeAnnouncement = asyncHandler(async (req, res) => { await takeOff(req.announcement); await list(req, res); });

// ❓ THE STUDENT. POST /api/classroom/homework/:id/question { text }
const ask = asyncHandler(async (req, res) => {
  const h = isId(req.params.id) ? await Homework.findOne({ _id: req.params.id, student: req.user._id }).lean() : null;
  if (!h) refuse(res, 404, 'Homework not found.');
  if (!['todo', 'handedIn'].includes(h.status)) refuse(res, 400, 'Your teacher has already gone over this homework.');
  const text = words(req.body?.text, P.MAX_QUESTION);
  if (!text) refuse(res, 400, 'Write your question first.');
  const no = 'Your question is already with your teacher. You can ask a new one after the answer.';
  if (await HomeworkQuestion.exists({ homework: h._id, open: true })) refuse(res, 400, no);
  const q = await HomeworkQuestion.create({ homework: h._id, what: HW.whatText(h), part: h.part, student: h.student, child: h.child, group: h.group, teacher: h.teacher, text })
    .catch((err) => (err.code === 11000 ? refuse(res, 400, no) : Promise.reject(err))); // two taps at the same moment
  res.status(201).json({ question: P.questionFor(q) });
});
// ✏️ POST /api/classroom/messages { to, child, text } → "Write to your teacher": one waiting message for each subject
const write = asyncHandler(async (req, res) => {
  const to = (await P.writeTo(req.user._id)).find((x) => x.to === req.body?.to);
  if (!to) refuse(res, 400, 'Choose the subject.');
  const children = HW.activeChildren(await User.findById(req.user._id, 'children').lean());
  const child = children.find((c) => c.id === String(req.body.child || '')) || null;
  if (children.length && !child) refuse(res, 400, 'Choose the child first.');
  const text = words(req.body.text, P.MAX_QUESTION);
  if (!text) refuse(res, 400, 'Write your message first.');
  const key = { student: req.user._id, child: child ? child.id : null, group: to.group, part: to.part, post: true };
  const no = `Your last message about ${to.label} is still waiting. You can write a new one after your teacher reads it.`;
  if (await HomeworkQuestion.exists({ ...key, open: true })) refuse(res, 400, no);
  const _id = new mongoose.Types.ObjectId();
  const q = await HomeworkQuestion.create({ ...key, _id, homework: _id, what: `Message about ${to.label}`, teacher: to.teacher, text })
    .catch((err) => (err.code === 11000 ? refuse(res, 400, no) : Promise.reject(err)));
  res.status(201).json({ question: P.questionFor(q) });
});
// DELETE /api/classroom/questions/:id → taken back, only while it waits
const takeBack = asyncHandler(async (req, res) => {
  const out = isId(req.params.id) ? await HomeworkQuestion.deleteOne({ _id: req.params.id, student: req.user._id, open: true }) : { deletedCount: 0 };
  if (!out.deletedCount) refuse(res, 400, 'Your teacher has already answered. Open the page again to see it.');
  res.json({ removed: true });
});

// ❓ THE TEACHER. GET /api/classroom/questions?class= → what waits, for the class card
const cardQuestions = asyncHandler(async (req, res) => {
  const name = (q) => {
    const u = req.now.users.find((x) => String(x._id) === String(q.student));
    const c = q.child && (u.children || []).find((x) => String(x._id) === String(q.child));
    return c ? c.name : req.now.group ? u.name : '';
  };
  res.json({ questions: (await P.waiting(req.now, req.user)).map((q) => ({ ...P.questionFor(q), who: name(q) })) });
});
// PUT /api/classroom/questions/:id { class | student | group, inClass | answer | read (a message only) | undo }
const answer = asyncHandler(async (req, res) => {
  const q = isId(req.params.id) ? await HomeworkQuestion.findById(req.params.id) : null;
  if (!q || !P.mayAnswer(q, req.now, req.user)) refuse(res, 404, 'This question is no longer here. Please open the page again.');
  if (req.body.undo === true) {
    if (q.open || String(q.answeredBy) !== String(req.user._id)) refuse(res, 400, 'There is nothing to undo.');
    const same = q.post ? { post: true, student: q.student, child: q.child, group: q.group, part: q.part } : { homework: q.homework };
    if (await HomeworkQuestion.exists({ ...same, open: true })) refuse(res, 400, 'The student has already written a new one.');
    Object.assign(q, { open: true, answer: '', read: false, answeredAt: null, answeredBy: null, answeredName: '' });
  } else {
    if (!q.open && String(q.answeredBy) !== String(req.user._id)) refuse(res, 400, 'Another teacher has already answered.');
    const read = q.post && req.body.read === true;
    const text = read || req.body.inClass === true ? '' : words(req.body.answer, P.MAX_TEXT);
    if (!read && req.body.inClass !== true && !text) refuse(res, 400, 'Write the answer first, or tap "Answered in class".');
    Object.assign(q, { open: false, answer: text, read, answeredAt: new Date(), answeredBy: req.user._id, answeredName: req.user.name || '' });
  }
  await q.save();
  res.json({ question: P.questionFor(q) });
});

// 🗂️ THE ADMIN: the newest announcements and questions of everybody
const all = asyncHandler(async (req, res) => {
  const a = await Announcement.find({ removedAt: null }).sort({ at: -1 }).limit(50).populate('student', 'name').populate('group', 'name').lean();
  const q = await HomeworkQuestion.find({}).sort({ at: -1 }).limit(50).populate('student', 'name').populate('teacher', 'name').lean();
  const shown = await P.announcementsFor(a);
  res.json({
    announcements: shown.map((x, i) => ({ ...x, to: a[i].student?.name || a[i].group?.name || '' })),
    questions: q.map((x) => ({ ...P.questionFor({ ...x, student: x.student?._id }), from: x.student?.name || '', teacherName: x.teacher?.name || '' }))
  });
});
const adminRemove = asyncHandler(async (req, res) => {
  const a = isId(req.params.id) ? await Announcement.findOne({ _id: req.params.id, removedAt: null }) : null;
  if (!a) refuse(res, 404, 'Announcement not found.');
  await takeOff(a);
  res.json({ removed: true });
});

module.exports = { mayTeach, announce, ownAnnouncement, changeAnnouncement, announcementFile, removeAnnouncement, ask, write, takeBack, cardQuestions, answer, all, adminRemove };
