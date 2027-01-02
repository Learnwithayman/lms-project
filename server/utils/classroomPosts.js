// 📢❓ LWA Classroom (28 Dec 2026): announcements and questions about homework, as the pages show them.
const Announcement = require('../models/Announcement');
const HomeworkQuestion = require('../models/HomeworkQuestion');
const M = require('./materials');

const MAX_TEXT = 1000;
const MAX_QUESTION = 500;
const MAX_A_DAY = 5; // announcements in one classroom
const MAX_WORK = 5; // 📎 pieces of free work waiting for the teacher, for one subject
const MAX_WORK_TEXT = 3000;
const MAX_UPLOADS = 30; // files for messages and free work, one account, 24 hours
const id = (v) => (v ? String(v) : '');

const announcementsFor = async (rows, me = null) => {
  const files = await M.filesOf(rows);
  return rows.map((a) => ({
    id: id(a._id), text: a.text, teacherName: a.teacherName, at: a.at, edited: !!a.editedAt, group: !!a.group, mine: !!me && id(a.teacher) === id(me),
    url: a.url, attached: a.url || a.file ? M.opener(a, files) : null
  }));
};
const questionFor = (q, files = []) => ({ files: (q.files || []).map((f) => files.find((x) => id(x._id) === id(f))).filter(Boolean).map((f) => { const p = require('../controllers/fileController').forPage(f); return { id: p.id, type: p.type, size: p.size, open: p.open }; }), links: q.links || [], keep: files.some((x) => x.keep && (q.files || []).some((f) => id(f) === id(x._id))), work: q.work || '', id: id(q._id), homework: id(q.homework), what: q.what, part: q.part, post: !!q.post, read: !!q.read, group: id(q.group), child: id(q.child), student: id(q.student), text: q.text, at: q.at, open: q.open, answer: q.answer, answeredAt: q.answeredAt, answeredName: q.answeredName });

// 📎 The same with their photos and PDFs (one trip for all of them)
const questionsFor = async (rows) => {
  const ids = rows.flatMap((q) => q.files || []);
  const files = ids.length ? await require('../models/StoredFile').find({ _id: { $in: ids }, deletedAt: null }).lean() : [];
  return rows.map((q) => questionFor(q, files));
};

// ✏️ "Write to your teacher": whom this student can write to: each subject that has a teacher, and each group class
// → [{ to, label, teacherName, teacher, part, group }] (to = 'part:...' | 'group:...')
const writeTo = async (studentId) => {
  const User = require('../models/User');
  const u = await User.findById(studentId, 'studyParts assignedTeachers').populate('studyParts.teacher', 'name').populate('assignedTeachers', 'name').lean();
  const first = (u.assignedTeachers || [])[0];
  const parts = await require('./studyParts').listParts();
  const out = (u.studyParts || []).map((e) => ({ p: parts.find((x) => x.key === e.part), t: e.teacher || first })).filter((x) => x.p && x.t)
    .map(({ p, t }) => ({ to: `part:${p.key}`, label: p.label, teacherName: t.name, teacher: t._id, part: p.key, group: null }));
  const groups = await require('../models/Group').find({ members: { $elemMatch: { student: studentId, leftAt: null } }, active: { $ne: false }, teacher: { $ne: null } }, 'name teacher').populate('teacher', 'name').lean();
  out.push(...groups.filter((g) => g.teacher).map((g) => ({ to: `group:${g._id}`, label: g.name, teacherName: g.teacher.name, teacher: g.teacher._id, part: '', group: g._id })));
  if (!out.length && first) out.push({ to: 'part:', label: 'General', teacherName: first.name, teacher: first._id, part: '', group: null }); // no subjects filled in yet
  return out;
};

// inClass = { now, teacher } like pageOf of controllers/homeworkController.js; null = the student
const ofPage = async (student, inClass) => {
  let where = { student: student._id };
  if (inClass?.now.group) where = { group: inClass.now.group };
  else if (!inClass || inClass.now.admin) {
    const groups = await require('../models/Group').find({ members: { $elemMatch: { student: student._id, leftAt: null } } }, '_id').lean();
    if (groups.length) where = { $or: [where, { group: { $in: groups.map((g) => g._id) } }] };
  }
  const announcements = await Announcement.find({ ...where, removedAt: null }).sort({ at: -1 }).limit(30).lean();
  const questions = await HomeworkQuestion.find({ student: student._id }).sort({ at: -1 }).limit(60).lean();
  return {
    writeTo: inClass ? [] : (await writeTo(student._id)).map(({ to, label, teacherName }) => ({ to, label, teacherName })),
    announcements: await announcementsFor(announcements, inClass?.teacher._id),
    questions: await questionsFor(questions.filter((q) => !inClass || mayAnswer(q, inClass.now, inClass.teacher)))
  };
};

// Whose question is it: the same rule as the homework itself (utils/homework.js isForClass)
// ✏️ A message goes only to the teacher it was written to (or the one who has this subject now), not to every teacher of the student
const mayAnswer = (q, now, teacher) => {
  if (!require('./homework').isForClass(q, now, teacher)) return false;
  if ((!q.post && !q.work) || now.admin || now.group || String(q.teacher) === String(teacher._id)) return true;
  const entry = (now.users.find((u) => String(u._id) === String(q.student)).studyParts || []).find((e) => e.part === q.part);
  return !!entry?.teacher && String(entry.teacher) === String(teacher._id);
};
// The questions that wait, for the class card and the list of my students
const waiting = async (now, teacher) => (await HomeworkQuestion.find({ open: true, student: { $in: now.users.map((u) => u._id) } }).sort({ at: 1 }).lean()).filter((q) => mayAnswer(q, now, teacher));

module.exports = { MAX_TEXT, MAX_QUESTION, MAX_A_DAY, MAX_WORK, MAX_WORK_TEXT, MAX_UPLOADS, announcementsFor, questionsFor, writeTo, ofPage, mayAnswer, waiting };
