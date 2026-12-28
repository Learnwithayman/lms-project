// 📤 Item 19 C (17 Dec): lessons sent to students (the student's "My lessons", the lesson page, the quiz, the
// discussion answers) and the teacher's in-class part (levels for End Class, the answers to go over).
// Ayman 17 Dec: no teacher work outside class time: the teacher sees a student's answers only at class time
// (same check as opening the slides, Item 19 B4).
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Lesson = require('../models/Lesson');
const SentLesson = require('../models/SentLesson');
const SL = require('../utils/sentLessons');

const isAdmin = (user) => (user?.role || '').toLowerCase().trim() === 'admin';
const validId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));
const MAX_ANSWER = 3000; // characters per discussion answer

// The student's row: { quiz: { tries, best, total }, discussion: 'none' | 'sent' | 'discussed' }
const summary = (s) => ({
  id: String(s._id),
  lessonId: s.lessonId,
  title: s.title,
  levelLabel: s.levelLabel,
  lang: s.lang,
  sentAt: s.sentAt,
  teacherName: s.teacherName,
  quiz: { tries: (s.tries || []).length, best: s.bestScore, total: s.quizTotal },
  discussion: s.discussedAt ? 'discussed' : s.answeredAt ? 'sent' : 'none'
});

// GET /api/lessons/:lessonId/levels?student=<id>&group=<id> → { lessonId, ready, levels, last } (teacher / admin, End Class)
const getLevels = asyncHandler(async (req, res) => {
  const l = await Lesson.findOne({ lessonId: req.params.lessonId }, 'lessonId status data.versions').lean();
  if (!l) return res.status(404).json({ message: 'Lesson not found.' });
  const studentId = validId(req.query.student) ? String(req.query.student) : null;
  const groupId = validId(req.query.group) ? String(req.query.group) : null;
  const last = await SL.lastChoice({ studentId, groupId });
  res.json({ lessonId: l.lessonId, ready: l.status === 'checked', levels: SL.levelsOf(l.data), last });
});

// GET /api/lessons/mine → { lessons: [summary] } (student, newest first; 👪 a shared account: + kids: [{ name, quiz, discussion }])
const myLessons = asyncHandler(async (req, res) => {
  const rows = await SentLesson.find({ student: req.user._id }).sort({ sentAt: -1 }).limit(100).lean();
  const kids = await SL.kidsOf(req.user);
  if (!kids.length) return res.json({ lessons: rows.map(summary) });
  return res.json({ lessons: rows.map((s) => ({ ...summary(s), kids: kids.map((c) => { const k = childRow(s, c.id); return { name: c.name, quiz: summary(k).quiz, discussion: summary(k).discussion }; }) })) });
});

// 👪 Step 5: the row as this child sees it (their own quiz and answers on it)
const childRow = (s, child) => {
  if (!child) return s;
  const k = SL.readSlot(s, child);
  const row = s.toObject ? s.toObject() : s;
  return { ...row, tries: k.tries, bestScore: k.bestScore, answers: k.answers, answeredAt: k.answeredAt, discussedAt: k.discussedAt, comment: k.comment };
};
// Which child is asking? → { kids, child } (child '' = one student; undefined = the name is not chosen yet)
const whoIs = async (req, asked) => {
  const kids = await SL.kidsOf(req.user);
  if (!kids.length) return { kids, child: '' };
  return { kids, child: kids.length === 1 ? kids[0].id : kids.find((c) => c.id === String(asked || ''))?.id };
};
const NAME_FIRST = 'Please choose your name first.';

const loadMine = async (req) => {
  if (!validId(req.params.id)) return null;
  return SentLesson.findOne({ _id: req.params.id, student: req.user._id });
};

// What the student sees of their own work (model answers only after the teacher tapped Discussed in class)
const workOf = (s, data) => ({
  ...summary(s),
  tries: (s.tries || []).map((t) => ({ score: t.score, total: t.total, at: t.at })),
  answers: s.answers || [],
  answeredAt: s.answeredAt,
  discussedAt: s.discussedAt,
  comment: s.discussedAt ? (s.comment || '') : '',
  modelAnswers: s.discussedAt && data ? SL.modelAnswers(data, s.level, s.lang) : []
});

// GET /api/lessons/mine/:id → { work, page } (student)
const myLesson = asyncHandler(async (req, res) => {
  const s = await loadMine(req);
  if (!s) return res.status(404).json({ message: 'Lesson not found.' });
  const l = await Lesson.findOne({ lessonId: s.lessonId }).lean();
  const page = l ? SL.buildPage(l.data, s.level, s.lang) : null;
  if (!page) return res.status(404).json({ message: 'This lesson is not available any more. Please ask your teacher.' });
  const { kids, child } = await whoIs(req, req.query.child);
  if (kids.length && !child) return res.json({ children: kids, title: s.title }); // 👪 "Who is it?" first
  if (!s.openedAt) { s.openedAt = new Date(); await s.save(); }
  // 📥 Step 5: the homework of this lesson, to hand it in under the quiz (null = the new system is not on)
  const homework = await require('./homeworkController').ofLesson(req.user, s, child);
  return res.json({ work: workOf(childRow(s, child), l.data), page, ...(kids.length ? { children: kids, child } : {}), ...(homework ? { homework } : {}) });
});

// POST /api/lessons/mine/:id/quiz { answers } → { score, total, results, best, tries } (student; every try is kept)
const quizTry = asyncHandler(async (req, res) => {
  const s = await loadMine(req);
  if (!s) return res.status(404).json({ message: 'Lesson not found.' });
  const l = await Lesson.findOne({ lessonId: s.lessonId }).lean();
  if (!l) return res.status(404).json({ message: 'This lesson is not available any more.' });
  const m = SL.markQuiz(l.data, s.level, s.lang, req.body?.answers);
  if (!m.total) return res.status(400).json({ message: 'This lesson has no quiz.' });
  if (m.results.some((r) => r.picked === null)) return res.status(400).json({ message: 'Please answer every question first.' });
  const { child } = await whoIs(req, req.body?.child);
  if (child === undefined) return res.status(400).json({ message: NAME_FIRST });
  const mine = SL.slotOf(s, child);
  mine.tries.push({ answers: m.results.map((r) => r.picked), score: m.score, total: m.total, at: new Date() });
  mine.bestScore = Math.max(mine.bestScore == null ? 0 : mine.bestScore, m.score);
  s.quizTotal = m.total;
  await s.save();
  res.json({ ...m, best: mine.bestScore, tries: mine.tries.length });
});

// PUT /api/lessons/mine/:id/answers { answers: [text] } → { work } (student; can be changed until Discussed in class)
const saveAnswers = asyncHandler(async (req, res) => {
  const s = await loadMine(req);
  if (!s) return res.status(404).json({ message: 'Lesson not found.' });
  const { child } = await whoIs(req, req.body?.child);
  if (child === undefined) return res.status(400).json({ message: NAME_FIRST });
  const mine = SL.slotOf(s, child);
  if (mine.discussedAt) return res.status(400).json({ message: 'Your teacher has already gone over these answers with you.' });
  const l = await Lesson.findOne({ lessonId: s.lessonId }).lean();
  const n = l ? (SL.buildPage(l.data, s.level, s.lang)?.discuss || []).length : 0;
  const list = (Array.isArray(req.body?.answers) ? req.body.answers : []).slice(0, n).map((a) => String(a == null ? '' : a).slice(0, MAX_ANSWER));
  if (!list.some((a) => a.trim())) return res.status(400).json({ message: 'Please write at least one answer.' });
  mine.answers = list;
  mine.answeredAt = new Date();
  await s.save();
  res.json({ work: workOf(childRow(s, child), l?.data) });
});

// The teacher may see a sent lesson at the time of their class, and only for a student they teach
const teacherMayOpen = async (user, s, classId) => {
  if (isAdmin(user)) return { ok: true };
  const LA = require('../utils/lessonAccess');
  const check = await LA.teacherClassNow(user, classId, new Date(), LA.AFTER_MINUTES);
  if (!check.ok) return check;
  const me = String(user._id);
  if (String(s.teacher || '') === me) return check;
  if (s.group) {
    const g = await require('../models/Group').findById(s.group, 'teacher').lean();
    if (g && String(g.teacher) === me) return check;
  } else {
    const st = await require('../models/User').findById(s.student, 'studyParts').lean();
    if ((st?.studyParts || []).some((e) => e.part === s.part && String(e.teacher || '') === me)) return check;
  }
  return { ok: false, message: 'This is not one of your students.' };
};

// 👪 Step 5: the child of a shared account the teacher opened, from the class card → { row, name } (null = not found)
const cardChild = async (s, child) => {
  if (!child) return { row: s, name: s.studentName };
  const u = await require('../models/User').findById(s.student, 'children').lean();
  const c = (u?.children || []).find((x) => String(x._id) === String(child));
  return c ? { row: childRow(s, String(c._id)), name: c.name } : null;
};

// GET /api/lessons/sent/:id?class=<calendar class id> → { work: { studentName, title, questions, answers, modelAnswers, … } }
const sentOne = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ message: 'Not found.' });
  const s = await SentLesson.findById(req.params.id);
  if (!s) return res.status(404).json({ message: 'Not found.' });
  const ok = await teacherMayOpen(req.user, s, typeof req.query.class === 'string' ? req.query.class : '');
  if (!ok.ok) return res.status(403).json({ message: ok.message, locked: true });
  const who = await cardChild(s, typeof req.query.child === 'string' ? req.query.child : '');
  if (!who) return res.status(404).json({ message: 'Not found.' });
  const { row } = who;
  const l = await Lesson.findOne({ lessonId: s.lessonId }).lean();
  const page = l ? SL.buildPage(l.data, s.level, s.lang) : null;
  res.json({ work: { ...summary(row), studentName: who.name, questions: page?.discuss || [], answers: row.answers || [],
    modelAnswers: l ? SL.modelAnswers(l.data, s.level, s.lang) : [], answeredAt: row.answeredAt, discussedAt: row.discussedAt, comment: row.comment || '' } });
});

// PUT /api/lessons/sent/:id/discussed { class, comment } → { ok } (the teacher, in class; the comment is optional)
const markDiscussed = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ message: 'Not found.' });
  const s = await SentLesson.findById(req.params.id);
  if (!s) return res.status(404).json({ message: 'Not found.' });
  const ok = await teacherMayOpen(req.user, s, typeof req.body?.class === 'string' ? req.body.class : '');
  if (!ok.ok) return res.status(403).json({ message: ok.message, locked: true });
  const child = typeof req.body?.child === 'string' ? req.body.child : '';
  const mine = child ? (s.kids || []).find((k) => String(k.child) === child) : s;
  if (!mine?.answeredAt) return res.status(400).json({ message: 'The student has not sent answers yet.' });
  mine.discussedAt = new Date();
  mine.discussedBy = req.user._id;
  mine.comment = String(req.body?.comment || '').slice(0, 1000).trim();
  await s.save();
  res.json({ ok: true });
});

module.exports = { getLevels, myLessons, myLesson, quizTry, saveAnswers, sentOne, markDiscussed };
