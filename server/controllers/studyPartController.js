// 📘 Item 19 A0 (13 Dec): study parts (Hadith, Tajweed, Nour Al-Bayan...) for students and groups.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const User = require('../models/User');
const Group = require('../models/Group');
const SP = require('../utils/studyParts');

// GET /api/study-parts → { subjects, parts } (any signed-in user)
const getStudyParts = asyncHandler(async (req, res) => {
  res.json({ subjects: SP.SUBJECTS, parts: await SP.listParts() });
});

// POST /api/study-parts { subject, label } → adds a part name (admin)
const addStudyPart = asyncHandler(async (req, res) => {
  try {
    const part = await SP.addPart(req.body.subject, req.body.label);
    res.status(201).json({ part, parts: await SP.listParts() });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PUT /api/study-parts/student/:id { studyParts: [{ part, teacher }] } (admin)
const saveStudentParts = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: 'Unknown student.' });
  const student = await User.findById(req.params.id);
  if (!student || student.role !== 'student') return res.status(404).json({ message: 'Student not found.' });
  const parts = await SP.listParts();
  const list = Array.isArray(req.body.studyParts) ? req.body.studyParts : [];
  const keys = SP.cleanPartKeys(list.map((e) => e && e.part), parts);
  student.studyParts = keys.map((k) => {
    const t = (list.find((e) => e && String(e.part) === k) || {}).teacher;
    return { part: k, teacher: t && mongoose.Types.ObjectId.isValid(String(t)) ? t : null };
  });
  await student.save();
  res.json({ message: `Study parts saved for ${student.name}.`, studyParts: student.studyParts });
});

// PUT /api/study-parts/group/:id { studyParts: [keys] } (admin)
const saveGroupParts = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: 'Unknown group.' });
  const group = await Group.findById(req.params.id);
  if (!group) return res.status(404).json({ message: 'Group not found.' });
  group.studyParts = SP.cleanPartKeys(req.body.studyParts, await SP.listParts());
  await group.save();
  res.json({ message: `Study parts saved for the group "${group.name}".`, studyParts: group.studyParts });
});

// GET /api/study-parts/mine → the signed-in student's parts with labels (student dashboard "My subjects")
const getMyParts = asyncHandler(async (req, res) => {
  const me = await User.findById(req.user._id, 'studyParts role').populate('studyParts.teacher', 'name').lean();
  const parts = await SP.listParts();
  const mine = (me?.studyParts || []).map((e) => {
    const p = parts.find((x) => x.key === e.part);
    return p ? { ...p, teacherName: e.teacher?.name || '' } : null;
  }).filter(Boolean);
  res.json({ subjects: SP.SUBJECTS, parts: mine });
});

module.exports = { getStudyParts, addStudyPart, saveStudentParts, saveGroupParts, getMyParts };
