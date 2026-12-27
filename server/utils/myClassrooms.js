// 🏫 LWA Classroom, any day (27 Dec 2026, Ayman): the teacher opens the classroom of their own students from the dashboard, not only
// from the class card at class time. Only to look (the homework of the last 24 hours can be corrected, as before).
// Whose: students assigned to this teacher, with a study part of theirs, or whose class they ended in the last 24 hours (a
// substitute), and their own group classes. Before the launch: only the test student.
const User = require('../models/User');
const Group = require('../models/Group');
const ClassSession = require('../models/ClassSession');
const F = require('./freshStart');

const FIELDS = 'name children studyParts subscription.status';
const justTaught = async (teacher) => {
  const { FIX_HOURS } = require('./homework');
  return ClassSession.find({ teacher: teacher._id, status: 'completed', startTime: { $gte: new Date(Date.now() - FIX_HOURS * 3600000) } }, 'student group').lean();
};
const studentsQuery = (teacher, recent) => ({ role: 'student', $or: [{ assignedTeachers: teacher._id }, { 'studyParts.teacher': teacher._id }, { _id: { $in: recent.filter((s) => !s.group && s.student).map((s) => s.student) } }] });

// The list: { students: [{ id, name }], groups: [{ id, name }] }
const listOf = async (teacher) => {
  const s = await F.readSafe();
  if (!s.launched && !s.testStudents.length) return { students: [], groups: [] };
  const students = (await User.find(studentsQuery(teacher, await justTaught(teacher)), FIELDS).sort({ name: 1 }).lean())
    .filter((u) => s.testStudents.includes(String(u._id)) || (s.launched && u.subscription?.status === 'active'));
  const groups = s.launched ? await Group.find({ teacher: teacher._id, active: { $ne: false } }, 'name').sort({ name: 1 }).lean() : [];
  // ❓ how many questions wait for this teacher
  const asked = await require('../models/HomeworkQuestion').find({ teacher: teacher._id, open: true }, 'student group').lean();
  const row = (x, mine) => ({ id: String(x._id), name: x.name, questions: asked.filter(mine).length });
  return {
    students: students.map((u) => row(u, (q) => !q.group && String(q.student) === String(u._id))),
    groups: groups.map((g) => row(g, (q) => String(q.group || '') === String(g._id)))
  };
};

// One of them → the same shape as utils/homework.js classNow, or { ok: false }
const isId = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
const open = async (teacher, { student, group }) => {
  const no = { ok: false, message: 'This is not one of your students.' };
  const s = await F.readSafe();
  if (isId(group)) {
    const g = s.launched ? await Group.findOne({ _id: group, teacher: teacher._id }, 'members').lean() : null;
    if (!g) return no;
    const ids = require('./sentLessons').groupMembers(g).map((m) => m.id);
    return { ok: true, group: String(g._id), users: await User.find({ _id: { $in: ids } }, FIELDS).lean() };
  }
  if (!isId(student)) return no;
  const u = await User.findOne({ _id: student, ...studentsQuery(teacher, await justTaught(teacher)) }, FIELDS).lean();
  return u && (s.launched || s.testStudents.includes(String(u._id))) ? { ok: true, group: null, users: [u] } : no;
};

module.exports = { listOf, open };
