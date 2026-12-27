// 📢❓ LWA Classroom (28 Dec 2026): announcements and questions about homework, as the pages show them.
const Announcement = require('../models/Announcement');
const HomeworkQuestion = require('../models/HomeworkQuestion');
const M = require('./materials');

const MAX_TEXT = 1000;
const MAX_QUESTION = 500;
const MAX_A_DAY = 5; // announcements in one classroom
const id = (v) => (v ? String(v) : '');

const announcementsFor = async (rows, me = null) => {
  const files = await M.filesOf(rows);
  return rows.map((a) => ({
    id: id(a._id), text: a.text, teacherName: a.teacherName, at: a.at, edited: !!a.editedAt, group: !!a.group, mine: !!me && id(a.teacher) === id(me),
    url: a.url, attached: a.url || a.file ? M.opener(a, files) : null
  }));
};
const questionFor = (q) => ({ id: id(q._id), homework: id(q.homework), what: q.what, part: q.part, child: id(q.child), student: id(q.student), text: q.text, at: q.at, open: q.open, answer: q.answer, answeredAt: q.answeredAt, answeredName: q.answeredName });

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
    announcements: await announcementsFor(announcements, inClass?.teacher._id),
    questions: questions.filter((q) => !inClass || mayAnswer(q, inClass.now, inClass.teacher)).map(questionFor)
  };
};

// Whose question is it: the same rule as the homework itself (utils/homework.js isForClass)
const mayAnswer = (q, now, teacher) => require('./homework').isForClass(q, now, teacher);
// The questions that wait, for the class card and the list of my students
const waiting = async (now, teacher) => (await HomeworkQuestion.find({ open: true, student: { $in: now.users.map((u) => u._id) } }).sort({ at: 1 }).lean()).filter((q) => mayAnswer(q, now, teacher));

module.exports = { MAX_TEXT, MAX_QUESTION, MAX_A_DAY, announcementsFor, questionFor, ofPage, mayAnswer, waiting };
