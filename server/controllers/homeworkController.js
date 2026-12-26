// 🏠 Item 47 step 4 (25 Dec 2026): the student's page "My materials" and the teacher's correction of a homework (24 hours).
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Homework = require('../models/Homework');
const ClassSession = require('../models/ClassSession');
const User = require('../models/User');
const HW = require('../utils/homework');
const F = require('../utils/freshStart');
const SP = require('../utils/studyParts');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };
const day = () => new Date(Date.now() - HW.FIX_HOURS * 3600000);
const forStudent = (h) => ({
  id: String(h._id), child: h.child ? String(h.child) : '', part: h.part, what: HW.whatText(h), note: h.note, handIn: h.handIn, due: h.due,
  teacherName: h.teacherName, at: h.createdAt, lesson: h.sentLesson ? String(h.sentLesson) : ''
});

// GET /api/homework/mine (a student the new system is on for) → the page "My materials"
const mine = asyncHandler(async (req, res) => {
  const me = await User.findById(req.user._id, 'name children studyParts lessonPath').populate('studyParts.teacher', 'name').lean();
  const parts = await SP.listParts();
  const homework = await Homework.find({ student: me._id }).sort({ createdAt: -1 }).limit(200).lean();
  const SentLesson = require('../models/SentLesson');
  const Recitation = require('../models/QuranRecitation');
  const LP = require('../utils/lessonPath');
  const { surahInfo } = require('../utils/surahs');
  const lessons = await SentLesson.find({ student: me._id }, 'part title sentAt levelLabel').sort({ sentAt: -1 }).limit(100).lean();
  const rounds = await Recitation.find({ student: me._id }).sort({ classDate: -1, createdAt: -1 }).limit(5).lean();
  const courses = await LP.coursesByPart();
  const verses = (r) => (r.from.surah === r.to.surah ? `${surahInfo(r.from.surah).name} ${r.from.ayah}-${r.to.ayah}` : `${surahInfo(r.from.surah).name} ${r.from.ayah} to ${surahInfo(r.to.surah).name} ${r.to.ayah}`);

  const children = HW.activeChildren(me);
  // The place reached by the last homework of one child
  const lastPlace = (key, child) => {
    const h = homework.find((x) => x.part === key && x.source === 'form' && x.kind !== 'other' && (!child || !x.child || String(x.child) === child));
    if (!h) return '';
    if (h.to?.surah) return `${surahInfo(h.to.surah).name} ${h.to.ayah}`;
    return `${/^\d/.test(h.page) ? 'page ' : ''}${h.page}${h.book ? ` (${h.book})` : ''}`;
  };

  // One box per study part; a homework of another part (or General) still gets its box
  const keys = [...new Set([...(me.studyParts || []).map((e) => e.part), ...homework.map((h) => h.part)])];
  const boxes = [];
  for (const p of [...parts.filter((x) => keys.includes(x.key)), ...(keys.includes('') ? [{ key: '', label: 'General', subject: '' }] : [])]) {
    let at = '';
    if (courses[p.key]) {
      const list = await LP.courseLessons(courses[p.key].key);
      const now = LP.lessonAt(list, LP.currentOf(me.lessonPath, p.key, courses[p.key].key));
      at = `Lesson ${now.order}${now.title ? `, ${now.title}` : ''}`;
    } else if (p.key === 'quran_recitation' && rounds.length) at = `${surahInfo(rounds[0].to.surah).name} ${rounds[0].to.ayah}`;
    boxes.push({
      key: p.key, label: p.label, subject: p.subject,
      at: Object.fromEntries((children.length ? children.map((c) => c.id) : ['']).map((id) => [id, at || lastPlace(p.key, id)])), // by child
      teacherName: (me.studyParts || []).find((e) => e.part === p.key)?.teacher?.name || '',
      lessons: lessons.filter((l) => l.part === p.key).slice(0, 5).map((l) => ({ id: String(l._id), title: l.title?.en || 'Lesson', level: l.levelLabel, at: l.sentAt })),
      marks: p.key === 'quran_recitation' ? rounds.map((r) => ({ id: String(r._id), what: verses(r), mark: r.finalMark, at: r.classDate })) : []
    });
  }
  res.json({ children, todo: homework.filter((h) => h.status === 'todo').map(forStudent), boxes });
});

// One class for the correction form
const forFix = async (session, byKey) => {
  const student = session.student;
  const rows = await Homework.find({ session: session._id }).sort({ createdAt: 1 }).lean();
  const lessons = await require('../models/SentLesson').find({ session: session._id }, 'part').lean();
  const items = [];
  const sameWork = (i, h) => i.item === String(h.item) && i.what === HW.whatText(h) && i.note === h.note && i.handIn === h.handIn && i.due === h.due;
  rows.filter((h) => h.source === 'form').forEach((h) => {
    const same = items.find((i) => sameWork(i, h));
    if (same) { if (h.child && !same.children.includes(String(h.child))) same.children.push(String(h.child)); return; }
    items.push({ item: String(h.item), what: HW.whatText(h), part: h.part, children: h.child ? [String(h.child)] : [], kind: h.kind, from: h.from, to: h.to, book: h.book, page: h.page, text: h.text, note: h.note, handIn: h.handIn, due: h.due });
  });
  return {
    sessionId: String(session._id), title: student?.name || session.studentGroupName || session.subject, at: session.startTime, words: session.homework || '',
    parts: (session.studyParts || []).map((k) => byKey[k]).filter(Boolean), lessonParts: [...new Set(lessons.map((l) => l.part))],
    children: session.group ? [] : HW.activeChildren(student), last: student && !session.group ? await HW.lastOf(student._id) : {}, items
  };
};

// GET /api/homework/recent (teacher) → my classes of the last 24 hours whose homework is in the LMS
const recent = asyncHandler(async (req, res) => {
  const s = await F.readSafe();
  if (!s.launched && !s.testStudents.length) return res.json({ classes: [] });
  const who = s.launched ? {} : { student: { $in: s.testStudents }, group: null };
  const sessions = await ClassSession.find({ teacher: req.user._id, status: 'completed', startTime: { $gte: day() }, subject: { $not: /Free trial/i }, ...who }).sort({ startTime: -1 }).limit(20).populate('student', 'name children').lean();
  const byKey = Object.fromEntries((await SP.listParts()).map((p) => [p.key, p]));
  const classes = [];
  for (const x of sessions) if (await HW.isOnForSession(x, s)) classes.push(await forFix(x, byKey));
  return res.json({ classes });
});

// PUT /api/homework/session/:id { items, none } (the teacher of that class) → correct it, or "Save again"
const fix = asyncHandler(async (req, res) => {
  const session = mongoose.Types.ObjectId.isValid(req.params.id) ? await ClassSession.findOne({ _id: req.params.id, teacher: req.user._id, status: 'completed' }) : null;
  if (!session || !(await HW.isOnForSession(session))) refuse(res, 404, 'Class not found.');
  if (session.startTime < day()) refuse(res, 403, `Homework can be corrected for ${HW.FIX_HOURS} hours after the class.`);
  try {
    await HW.saveForSession({ session, teacher: req.user, body: req.body });
  } catch (err) {
    if (err.forPage) refuse(res, 400, err.message);
    throw err;
  }
  res.json({ homeworkSaved: true, words: session.homework });
});

module.exports = { mine, recent, fix };
