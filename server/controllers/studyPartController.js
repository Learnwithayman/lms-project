// 📘 Item 19 A0 (13 Dec): study parts (Hadith, Tajweed, Nour Al-Bayan...) for students and groups.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const User = require('../models/User');
const Group = require('../models/Group');
const SP = require('../utils/studyParts');
const W = require('../utils/whatsappBot');

const ADMIN_GROUP = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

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

// PUT /api/study-parts/class { class, part, on } → 2 Jan 2027 (Ayman): the teacher adds a subject (on) or takes their own away, for
// the student or the group of the class they are in now. It works at once; the admin group gets one line.
const saveClassPart = asyncHandler(async (req, res) => {
  const { part, on } = req.body || {};
  const now = await require('../utils/homework').classNow(req.user, typeof req.body?.class === 'string' ? req.body.class : '');
  if (!now.ok) return res.status(403).json({ message: 'You can change the subjects at class time, from your class card: from 10 minutes before the class until 30 minutes after it.' });
  const p = (await SP.listParts()).find((x) => x.key === part);
  if (!p || typeof on !== 'boolean') return res.status(400).json({ message: 'Choose a subject from the list.' });
  if (on && p.key === SP.FIQH) return res.status(400).json({ message: 'Choose the school of Fiqh (Hanafi, Maliki, Shafi\'i or Hanbali).' });
  const where = { teacher: req.user, group: now.group, student: now.group ? null : now.users[0]._id, part: p.key };
  const out = on ? await SP.teacherAdds(where) : await SP.teacherTakesAway(where);
  if (out.other) return res.status(409).json({ message: `This subject is with ${out.other}. Please ask the admin.` });
  if (!on && !out.changed) return res.status(409).json({ message: 'You can take away only a subject that is yours. Please ask the admin.' });
  if (out.changed) {
    const group = now.group ? await Group.findById(now.group, 'name').lean() : null;
    const who = group ? `the group "${group.name}"` : now.users[0].name;
    Promise.resolve(W.sendMessage(ADMIN_GROUP, `📘 *Subject ${on ? 'added' : 'taken away'}*\n${req.user.name}: *${p.label}* ${on ? 'for' : 'from'} ${who}.`)).catch(() => {});
  }
  res.json({ part: p.key, on, changed: out.changed });
});

module.exports = { saveClassPart, getStudyParts, addStudyPart, saveStudentParts, saveGroupParts, getMyParts };
