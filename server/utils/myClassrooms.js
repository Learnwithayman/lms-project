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

// The list: { students: [{ id, name, questions }], groups: [the same], waiting: [the questions, the oldest first] }
const listOf = async (teacher) => {
  const s = await F.readSafe();
  if (!s.launched && !s.testStudents.length) return { students: [], groups: [], waiting: [] };
  const students = (await User.find(studentsQuery(teacher, await justTaught(teacher)), FIELDS).sort({ name: 1 }).lean())
    .filter((u) => s.testStudents.includes(String(u._id)) || (s.launched && u.subscription?.status === 'active'));
  const groups = s.launched ? await Group.find({ teacher: teacher._id, active: { $ne: false } }, 'name members').sort({ name: 1 }).lean() : [];
  // ❓✉️ the questions that wait for this teacher: the same ones they can answer inside each classroom
  const { mayAnswer } = require('./classroomPosts');
  const { groupMembers } = require('./sentLessons');
  const asked = await require('../models/HomeworkQuestion').find({ open: true, $or: [{ group: null, student: { $in: students.map((u) => u._id) } }, { group: { $in: groups.map((g) => g._id) } }] }).sort({ at: 1 }).lean();
  const waiting = [];
  const row = (x, kind, users) => {
    const mine = asked.filter((q) => String(q.group || '') === (kind === 'group' ? String(x._id) : '') && mayAnswer(q, { group: kind === 'group' ? String(x._id) : null, users }, teacher));
    mine.forEach((q) => {
      const u = users.find((y) => String(y._id) === String(q.student));
      const child = q.child && (u.children || []).find((c) => String(c._id) === String(q.child));
      waiting.push({ id: String(q._id), kind, room: String(x._id), name: [child ? child.name : u.name, kind === 'group' ? x.name : ''].filter(Boolean).join(', '), what: q.what, text: q.text, attached: (q.files || []).length + (q.links || []).length, at: q.at });
    });
    return { id: String(x._id), name: x.name, questions: mine.length };
  };
  return {
    students: students.map((u) => row(u, 'student', [u])),
    groups: groups.map((g) => row(g, 'group', groupMembers(g).map((m) => ({ _id: m.id, name: m.name })))),
    waiting: waiting.sort((a, b) => a.at - b.at)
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

// 🛡️ THE ADMIN (28 Dec 2026, Ayman): every classroom, only to look, without entering anybody's account. After the launch: active
// students and all active groups; before it: only the test student. teacher = the name(s), for the list
const listAll = async () => {
  const s = await F.readSafe();
  if (!s.launched && !s.testStudents.length) return { admin: true, students: [], groups: [] };
  const students = await User.find({ role: 'student', ...(s.launched ? { $or: [{ 'subscription.status': 'active' }, { _id: { $in: s.testStudents } }] } : { _id: { $in: s.testStudents } }) }, 'name assignedTeachers studyParts')
    .sort({ name: 1 }).populate('assignedTeachers', 'name').populate('studyParts.teacher', 'name').lean();
  const groups = s.launched ? await Group.find({ active: { $ne: false } }, 'name teacher').sort({ name: 1 }).populate('teacher', 'name').lean() : [];
  const asked = await require('../models/HomeworkQuestion').find({ open: true }, 'student group').lean();
  const names = (list) => [...new Set(list.map((t) => t?.name).filter(Boolean))].join(', ');
  return {
    admin: true,
    students: students.map((u) => ({ id: String(u._id), name: u.name, teacher: names([...(u.assignedTeachers || []), ...(u.studyParts || []).map((e) => e.teacher)]), questions: asked.filter((q) => !q.group && String(q.student) === String(u._id)).length })),
    groups: groups.map((g) => ({ id: String(g._id), name: g.name, teacher: g.teacher?.name || '', questions: asked.filter((q) => String(q.group || '') === String(g._id)).length }))
  };
};
const openAny = async ({ student, group }) => {
  const s = await F.readSafe();
  if (isId(group)) {
    const g = s.launched ? await Group.findById(group, 'members').lean() : null;
    if (!g) return { ok: false, message: 'This group was not found.' };
    const ids = require('./sentLessons').groupMembers(g).map((m) => m.id);
    return { ok: true, admin: true, group: String(g._id), users: await User.find({ _id: { $in: ids } }, FIELDS).lean() };
  }
  const u = isId(student) && (s.launched || s.testStudents.includes(String(student))) ? await User.findOne({ _id: student, role: 'student' }, FIELDS).lean() : null;
  return u ? { ok: true, admin: true, group: null, users: [u] } : { ok: false, message: 'This student was not found, or the new system is not on for them yet.' };
};
// The same two, by who asks
const listFor = (user) => (user.role === 'admin' ? listAll() : listOf(user));
const openFor = (user, query) => (user.role === 'admin' ? openAny(query) : open(user, query));

module.exports = { listOf, open, listFor, openFor };
