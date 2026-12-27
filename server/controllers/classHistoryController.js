// 🕰 Item 47 step 9 (27 Dec 2026): who may open a class history: the student (their own), the teacher in class (from the class
// card, so a substitute sees where the student is), the admin (any student, and "Keep" on a recording).
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const User = require('../models/User');
const ClassSession = require('../models/ClassSession');
const HW = require('../utils/homework');
const H = require('../utils/classHistory');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };
const answer = async (req, res, { student, group = null, who, name }) => {
  const page = await H.history({ student, group, who, part: req.query.part, before: req.query.before });
  res.json({ name: name || student?.name || '', children: student ? HW.activeChildren(student) : [], ...page });
};

// GET /api/class-history/mine?part=&before=
const mine = asyncHandler(async (req, res) => answer(req, res, { student: await User.findById(req.user._id, 'name children').lean(), who: 'student' }));

// GET /api/class-history/class?class=&part=&before= (the teacher, at class time)
const inClass = asyncHandler(async (req, res) => {
  const now = await HW.classNow(req.user, typeof req.query.class === 'string' ? req.query.class : '');
  if (!now.ok) refuse(res, 403, 'The class history opens at class time, from your class card: from 10 minutes before the class until it ends.');
  return ofNow(req, res, now);
});
// 🏫 GET /api/class-history/taught?student= / ?group= (the teacher, any day: only their own students; the admin: any)
const taught = asyncHandler(async (req, res) => {
  const now = await require('../utils/myClassrooms').openFor(req.user, req.query);
  if (!now.ok) refuse(res, 403, now.message);
  return ofNow(req, res, now);
});
const ofNow = async (req, res, now) => {
  if (!now.group) return answer(req, res, { student: now.users[0], who: 'teacher' });
  const group = await require('../models/Group').findById(now.group, 'name').lean();
  return answer(req, res, { group: group._id, who: 'teacher', name: group.name });
};

// GET /api/class-history/student/:id?part=&before= (admin)
const ofStudent = asyncHandler(async (req, res) => {
  const student = mongoose.Types.ObjectId.isValid(req.params.id) ? await User.findOne({ _id: req.params.id, role: 'student' }, 'name children').lean() : null;
  if (!student) refuse(res, 404, 'Student not found.');
  await answer(req, res, { student, who: 'admin' });
});

// PUT /api/class-history/:id/keep { on } (admin) → this recording has no time limit
const keep = asyncHandler(async (req, res) => {
  const s = mongoose.Types.ObjectId.isValid(req.params.id) ? await ClassSession.findById(req.params.id, 'recordingLink recordingFile recordingDeletedAt recordingKeep startTime') : null;
  if (!s || (!s.recordingLink && !s.recordingFile) || s.recordingDeletedAt) refuse(res, 404, 'Recording not found.');
  s.recordingKeep = req.body?.on === true;
  await s.save();
  res.json({ recording: H.recordingOf(s, true) });
});

module.exports = { mine, inClass, taught, ofStudent, keep };
