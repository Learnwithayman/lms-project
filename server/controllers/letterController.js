// 🔤 Item 47 step 8 (27 Dec 2026): the pronunciation tracker on the class card: Qur'an and Arabic classes, at class time only.
// (The student's "My letters" comes with GET /api/homework/mine.)
const asyncHandler = require('express-async-handler');
const LetterMark = require('../models/LetterMark');
const L = require('../utils/letters');
const HW = require('../utils/homework');
const M = require('../utils/materials');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };

// ?class= or body.class = the Calendar class of the card; the server reads it again each time
const inClass = asyncHandler(async (req, res, next) => {
  const id = req.query.class || req.body?.class;
  req.now = await HW.classNow(req.user, typeof id === 'string' ? id : '');
  if (!req.now.ok) refuse(res, 403, 'The letters open at class time, from your class card: from 10 minutes before the class until it ends.');
  if (!(await M.classParts(req.now, req.user)).some((p) => L.SUBJECTS.includes(p.subject))) refuse(res, 403, 'The letters are for Qur\'an and Arabic classes.');
  req.classId = id;
  next();
});

const people = (now) => now.users.flatMap((u) => {
  const kids = HW.activeChildren(u);
  return (kids.length ? kids : [null]).map((c) => ({ student: String(u._id), child: c ? c.id : '', name: c ? `${c.name}${now.group ? ` (${u.name})` : ''}` : u.name }));
});
const forPerson = (who, rows, req) => {
  const mine = L.inOrder(rows.filter((r) => String(r.student) === who.student && String(r.child || '') === who.child));
  const last = (r) => r.changes[r.changes.length - 1];
  return {
    ...who,
    marks: Object.fromEntries(mine.map((r) => [r.sound, { state: r.state, at: last(r)?.at || null, by: last(r)?.teacherName || '' }])),
    today: mine.filter((r) => last(r)?.classId === req.classId && String(last(r).teacher) === String(req.user._id)).map((r) => ({ sound: r.sound, label: L.labelOf(r.sound), from: last(r).from, to: last(r).to }))
  };
};

// GET /api/letters/class?class= → { list, people: [{ student, child, name, marks, today }] }
const classLetters = asyncHandler(async (req, res) => {
  const rows = await LetterMark.find({ student: { $in: req.now.users.map((u) => u._id) } }).lean();
  res.json({ list: L.LIST, people: people(req.now).map((p) => forPerson(p, rows, req)) });
});

// PUT /api/letters/class { class, student, child, sound, state: work | ok | '' } → that student again
const tap = asyncHandler(async (req, res) => {
  const { sound, state } = req.body;
  const who = people(req.now).find((p) => p.student === String(req.body.student || '') && p.child === String(req.body.child || ''));
  if (!who) refuse(res, 404, 'This student is not in this class. Please open the box again.');
  if (!L.ALL.includes(sound) || !['', 'work', 'ok'].includes(state)) refuse(res, 400, 'Please tap the letter again.');
  await L.mark({ student: who.student, child: who.child, sound, state, teacher: req.user, classId: req.classId });
  res.json({ person: forPerson(who, await LetterMark.find({ student: who.student }).lean(), req) });
});

module.exports = { inClass, classLetters, tap };
