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

// 📎 2 Jan 2027 (Ayman): the student ATTACHES photos, PDFs and links to a message, a question, or free work. A file is saved the
// moment it is chosen (POST /attach, the file is the body); it goes to the teacher only with "Send".
const StoredFile = require('../models/StoredFile');
const mayAttach = asyncHandler(async (req, res, next) => {
  const OP = require('../utils/ownPassword');
  if (OP.mustChoose(req.user, await OP.settings())) refuse(res, 403, 'Please choose your own password first. Then you can send photos and files. Open the page again to choose it.');
  if (await StoredFile.countDocuments({ account: req.user._id, purpose: 'message', createdAt: { $gte: new Date(Date.now() - 86400000) } }) >= P.MAX_UPLOADS) refuse(res, 400, 'That is a lot of files for one day. Please send the rest tomorrow.');
  next();
});
const attach = asyncHandler(async (req, res) => {
  const f = Files.forPage(await Files.saveUpload(req, res, { purpose: 'message' }));
  res.status(201).json({ file: { id: f.id, type: f.type, size: f.size, open: f.open } });
});
const unsent = async (req, ids) => {
  const mine = await StoredFile.find({ _id: { $in: ids }, account: req.user._id, purpose: 'message', deletedAt: null });
  const used = await HomeworkQuestion.find({ files: { $in: ids } }, 'files').lean();
  return mine.filter((f) => !used.some((q) => q.files.some((x) => String(x) === String(f._id))));
};
// DELETE /api/classroom/attach/:id → only one that is not sent yet
const detach = asyncHandler(async (req, res) => {
  const [file] = isId(req.params.id) ? await unsent(req, [req.params.id]) : [];
  if (!file) refuse(res, 404, 'File not found.');
  await Files.binFile(res, file);
  res.json({ removed: true });
});
// { files: [ids], links } of a message → only their own files, each in one message only
const attached = async (req, res) => {
  const raw = Array.isArray(req.body?.files) ? [...new Set(req.body.files.map(String))] : [];
  if (raw.length > HW.MAX_FILES) refuse(res, 400, `Up to ${HW.MAX_FILES} photos or files.`);
  if (raw.some((x) => !/^[a-f0-9]{24}$/i.test(x)) || (await unsent(req, raw)).length !== raw.length) refuse(res, 400, 'One file is no longer here. Please take it off and add it again.');
  try { return { files: raw, links: M.cleanLinks(req.body?.links, HW.MAX_LINKS) }; } catch (err) { return refuse(res, 400, err.message); }
};
const sentBack = async (res, q) => { res.status(201).json({ question: (await P.questionsFor([q]))[0] }); };

// ❓ THE STUDENT. POST /api/classroom/homework/:id/question { text, files, links }
const ask = asyncHandler(async (req, res) => {
  const h = isId(req.params.id) ? await Homework.findOne({ _id: req.params.id, student: req.user._id }).lean() : null;
  if (!h) refuse(res, 404, 'Homework not found.');
  if (!['todo', 'handedIn'].includes(h.status)) refuse(res, 400, 'Your teacher has already gone over this homework.');
  const text = words(req.body?.text, P.MAX_QUESTION);
  if (!text) refuse(res, 400, 'Write your question first.');
  const more = await attached(req, res);
  const no = 'Your question is already with your teacher. You can ask a new one after the answer.';
  if (await HomeworkQuestion.exists({ homework: h._id, open: true })) refuse(res, 400, no);
  const q = await HomeworkQuestion.create({ homework: h._id, what: HW.whatText(h), part: h.part, student: h.student, child: h.child, group: h.group, teacher: h.teacher, text, ...more })
    .catch((err) => (err.code === 11000 ? refuse(res, 400, no) : Promise.reject(err))); // two taps at the same moment
  await sentBack(res, q);
});
// Whom it goes to, and for which child
const addressed = async (req, res) => {
  const to = (await P.writeTo(req.user._id)).find((x) => x.to === req.body?.to);
  if (!to) refuse(res, 400, 'Choose the subject.');
  const children = HW.activeChildren(await User.findById(req.user._id, 'children').lean());
  const child = children.find((c) => c.id === String(req.body.child || '')) || null;
  if (children.length && !child) refuse(res, 400, 'Choose the child first.');
  return { to, key: { student: req.user._id, child: child ? child.id : null, group: to.group, part: to.part } };
};
// ✏️ POST /api/classroom/messages { to, child, text, files, links } → "Write to your teacher": one waiting message for each subject
const write = asyncHandler(async (req, res) => {
  const { to, key: where } = await addressed(req, res);
  const key = { ...where, post: true };
  const text = words(req.body.text, P.MAX_QUESTION);
  const more = await attached(req, res);
  if (!text && !more.files.length && !more.links.length) refuse(res, 400, 'Write your message first.');
  const no = `Your last message about ${to.label} is still waiting. You can write a new one after your teacher reads it.`;
  if (await HomeworkQuestion.exists({ ...key, open: true })) refuse(res, 400, no);
  const _id = new mongoose.Types.ObjectId();
  const q = await HomeworkQuestion.create({ ...key, _id, homework: _id, what: `Message about ${to.label}`, teacher: to.teacher, text, ...more })
    .catch((err) => (err.code === 11000 ? refuse(res, 400, no) : Promise.reject(err)));
  await sentBack(res, q);
});
// 📎 POST /api/classroom/work { to, child, work: classwork | writing, text, files, links } → "Attach my work", with or without a homework
const sendWork = asyncHandler(async (req, res) => {
  const work = req.body?.work;
  if (!['classwork', 'writing'].includes(work)) refuse(res, 400, 'Choose Classwork or Writing.');
  const { to, key } = await addressed(req, res);
  const text = words(req.body.text, P.MAX_WORK_TEXT);
  const more = await attached(req, res);
  if (!text && !more.files.length && !more.links.length) refuse(res, 400, 'Add a photo, a file or a link first, or write something.');
  if (await HomeworkQuestion.countDocuments({ ...key, work: { $in: ['classwork', 'writing'] }, open: true }) >= P.MAX_WORK) refuse(res, 400, `${P.MAX_WORK} pieces of work about ${to.label} are still waiting. You can send more after your teacher sees them.`);
  const _id = new mongoose.Types.ObjectId();
  await sentBack(res, await HomeworkQuestion.create({ ...key, _id, homework: _id, work, what: `${work === 'writing' ? 'Writing' : 'Classwork'}: ${to.label}`, teacher: to.teacher, text, ...more }));
});
// DELETE /api/classroom/questions/:id → taken back, only while it waits
const takeBack = asyncHandler(async (req, res) => {
  const q = isId(req.params.id) ? await HomeworkQuestion.findOneAndDelete({ _id: req.params.id, student: req.user._id, open: true }).lean() : null;
  if (!q) refuse(res, 400, 'Your teacher has already answered. Open the page again to see it.');
  for (const f of q.files || []) await M.dropFile(f);
  res.json({ removed: true });
});

// ❓ THE TEACHER. GET /api/classroom/questions?class= → what waits, for the class card
const cardQuestions = asyncHandler(async (req, res) => {
  const name = (q) => {
    const u = req.now.users.find((x) => String(x._id) === String(q.student));
    const c = q.child && (u.children || []).find((x) => String(x._id) === String(q.child));
    return c ? c.name : req.now.group ? u.name : '';
  };
  const rows = await P.waiting(req.now, req.user);
  res.json({ questions: (await P.questionsFor(rows)).map((q, i) => ({ ...q, who: name(rows[i]) })) });
});
// PUT /api/classroom/questions/:id { class | student | group, inClass | answer | read (a message or free work) | undo | keep: true / false (⭐ its files stay after the 90 days) }
const answer = asyncHandler(async (req, res) => {
  const q = isId(req.params.id) ? await HomeworkQuestion.findById(req.params.id) : null;
  if (!q || !P.mayAnswer(q, req.now, req.user)) refuse(res, 404, 'This question is no longer here. Please open the page again.');
  if (typeof req.body.keep === 'boolean') {
    await StoredFile.updateMany({ _id: { $in: q.files }, deletedAt: null }, { keep: req.body.keep });
    return res.json({ question: (await P.questionsFor([q]))[0] });
  }
  if (req.body.undo === true) {
    if (q.open || String(q.answeredBy) !== String(req.user._id)) refuse(res, 400, 'There is nothing to undo.');
    const same = q.post ? { post: true, student: q.student, child: q.child, group: q.group, part: q.part } : { homework: q.homework };
    if (!q.work && await HomeworkQuestion.exists({ ...same, open: true })) refuse(res, 400, 'The student has already written a new one.');
    Object.assign(q, { open: true, answer: '', read: false, answeredAt: null, answeredBy: null, answeredName: '' });
  } else {
    if (!q.open && String(q.answeredBy) !== String(req.user._id)) refuse(res, 400, 'Another teacher has already answered.');
    const read = (q.post || !!q.work) && req.body.read === true;
    const text = read || req.body.inClass === true ? '' : words(req.body.answer, P.MAX_TEXT);
    if (!read && req.body.inClass !== true && !text) refuse(res, 400, 'Write the answer first, or tap "Answered in class".');
    Object.assign(q, { open: false, answer: text, read, answeredAt: new Date(), answeredBy: req.user._id, answeredName: req.user.name || '' });
  }
  await q.save();
  return res.json({ question: (await P.questionsFor([q]))[0] });
});

// 🗂️ THE ADMIN: the newest announcements and questions of everybody
const all = asyncHandler(async (req, res) => {
  const a = await Announcement.find({ removedAt: null }).sort({ at: -1 }).limit(50).populate('student', 'name').populate('group', 'name').lean();
  const q = await HomeworkQuestion.find({}).sort({ at: -1 }).limit(50).populate('student', 'name').populate('teacher', 'name').lean();
  const shown = await P.announcementsFor(a);
  const asked = await P.questionsFor(q);
  res.json({
    announcements: shown.map((x, i) => ({ ...x, to: a[i].student?.name || a[i].group?.name || '' })),
    questions: q.map((x, i) => ({ ...asked[i], student: String(x.student?._id || ''), from: x.student?.name || '', teacherName: x.teacher?.name || '' }))
  });
});
const adminRemove = asyncHandler(async (req, res) => {
  const a = isId(req.params.id) ? await Announcement.findOne({ _id: req.params.id, removedAt: null }) : null;
  if (!a) refuse(res, 404, 'Announcement not found.');
  await takeOff(a);
  res.json({ removed: true });
});

module.exports = { mayTeach, announce, ownAnnouncement, changeAnnouncement, announcementFile, removeAnnouncement, mayAttach, attach, detach, sendWork, ask, write, takeBack, cardQuestions, answer, all, adminRemove };
