// 🎙️ Item 19 A (13 Dec): the Qur'an recitation counter (save / fix / delete a round, the family's list, "last time").
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const User = require('../models/User');
const Group = require('../models/Group');
const QuranRecitation = require('../models/QuranRecitation');
const { surahInfo } = require('../utils/surahs');

const COUNT_KEYS = ['memorization', 'harakah', 'tajweed', 'pronunciation', 'helped'];
const FIX_HOURS = 24; // the teacher can fix or delete their own round for a day

// Start from 10: each clear mistake (memorization / harakah / pronunciation) -1, tajweed -0.5, teacher helped -0.5, never below 0
const suggestMark = (c) => Math.max(0, 10 - (c.memorization + c.harakah + c.pronunciation) - 0.5 * (c.tajweed + c.helped));

const cleanCounts = (raw = {}) => Object.fromEntries(COUNT_KEYS.map((k) => [k, Math.max(0, Math.min(999, Math.floor(Number(raw[k]) || 0)))]));
const cleanPoint = (p) => {
  const s = surahInfo(Number(p && p.surah));
  const a = Number(p && p.ayah);
  return s && Number.isInteger(a) && a >= 1 && a <= s.ayahs ? { surah: s.number, ayah: a } : null;
};
const cleanMark = (m, fallback) => {
  const n = Number(m);
  return Number.isFinite(n) && n >= 0 && n <= 10 ? Math.round(n * 2) / 2 : fallback; // half marks
};
const isAdmin = (u) => String(u.role || '').toLowerCase() === 'admin';
const isTeacher = (u) => String(u.role || '').toLowerCase() === 'teacher';

// Does this teacher teach this student? (assigned, a study part with this teacher, or a group of this teacher)
const teachesStudent = async (teacherId, student, groupId) => {
  const t = String(teacherId);
  if ((student.assignedTeachers || []).some((id) => String(id) === t)) return true;
  if ((student.studyParts || []).some((e) => e.teacher && String(e.teacher) === t)) return true;
  const q = { teacher: teacherId, 'members.student': student._id };
  if (groupId && mongoose.Types.ObjectId.isValid(String(groupId))) q._id = groupId;
  return !!(await Group.exists(q));
};

// Shape for the screen (the family never gets the suggested mark)
const shape = (doc, withSuggested) => {
  const r = doc && doc.toObject ? doc.toObject() : doc; // a saved record → plain data
  const from = surahInfo(r.from.surah);
  const to = surahInfo(r.to.surah);
  const out = {
    id: String(r._id), classDate: r.classDate, createdAt: r.createdAt, mode: r.mode, part: r.part,
    from: { ...r.from, name: from?.name, arabic: from?.arabic }, to: { ...r.to, name: to?.name, arabic: to?.arabic },
    counts: r.counts, finalMark: r.finalMark, note: r.note,
    teacherId: String(r.teacher?._id || r.teacher), teacherName: r.teacher?.name || ''
  };
  if (withSuggested) out.suggestedMark = r.suggestedMark;
  return out;
};

const readRound = (body) => {
  const from = cleanPoint(body.from);
  const to = cleanPoint(body.to);
  if (!from || !to) return { error: 'Choose the surah and an ayah number that exists in it (from and to).' };
  const counts = cleanCounts(body.counts);
  const suggestedMark = suggestMark(counts);
  return {
    mode: body.mode === 'mushaf' ? 'mushaf' : 'heart',
    part: ['new', 'revision', 'reading'].includes(body.part) ? body.part : 'new',
    from, to, counts, suggestedMark,
    finalMark: cleanMark(body.finalMark, suggestedMark),
    note: String(body.note || '').trim().slice(0, 500)
  };
};

// POST /api/recitations (teacher / admin) → save one round
const saveRecitation = asyncHandler(async (req, res) => {
  const { studentId, groupId, eventId, classDate } = req.body;
  if (!mongoose.Types.ObjectId.isValid(String(studentId))) return res.status(400).json({ message: 'Choose the student who recited.' });
  const student = await User.findById(studentId);
  if (!student || student.role !== 'student') return res.status(404).json({ message: 'Student not found.' });
  if (isTeacher(req.user) && !(await teachesStudent(req.user._id, student, groupId))) return res.status(403).json({ message: 'This student is not linked to you. Ask the admin to assign you.' });
  const round = readRound(req.body);
  if (round.error) return res.status(400).json({ message: round.error });
  const date = classDate ? new Date(classDate) : new Date();
  const rec = await QuranRecitation.create({
    ...round,
    student: student._id,
    teacher: req.user._id,
    group: groupId && mongoose.Types.ObjectId.isValid(String(groupId)) ? groupId : null,
    eventId: String(eventId || '').slice(0, 200),
    classDate: isNaN(date) ? new Date() : date
  });
  res.status(201).json({ message: 'Recitation saved.', recitation: shape(rec, true) });
});

// The round's own teacher within a day (or the admin)
const loadOwnRound = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) { res.status(404).json({ message: 'Recitation not found.' }); return null; }
  const rec = await QuranRecitation.findById(req.params.id);
  if (!rec) { res.status(404).json({ message: 'Recitation not found.' }); return null; }
  if (!isAdmin(req.user)) {
    if (String(rec.teacher) !== String(req.user._id)) { res.status(403).json({ message: 'Only the teacher who saved it can change it.' }); return null; }
    if (Date.now() - new Date(rec.createdAt).getTime() > FIX_HOURS * 3600000) { res.status(403).json({ message: 'A recitation can be fixed only on the day it was saved. Ask the admin.' }); return null; }
  }
  return rec;
};

// PUT /api/recitations/:id → fix a round
const updateRecitation = asyncHandler(async (req, res) => {
  const rec = await loadOwnRound(req, res);
  if (!rec) return;
  const round = readRound({ ...shape(rec, true), ...req.body });
  if (round.error) return res.status(400).json({ message: round.error });
  Object.assign(rec, round);
  await rec.save();
  res.json({ message: 'Recitation updated.', recitation: shape(rec, true) });
});

// DELETE /api/recitations/:id
const deleteRecitation = asyncHandler(async (req, res) => {
  const rec = await loadOwnRound(req, res);
  if (!rec) return;
  await rec.deleteOne();
  res.json({ message: 'Recitation deleted.' });
});

// GET /api/recitations/student/:id?limit= → the list (the student themself, their teacher, the admin)
const listForStudent = asyncHandler(async (req, res) => {
  const id = req.params.id === 'me' ? String(req.user._id) : req.params.id;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: 'Student not found.' });
  const own = String(req.user._id) === id;
  if (!own && !isAdmin(req.user)) {
    const student = await User.findById(id, 'assignedTeachers studyParts role');
    if (!student || !isTeacher(req.user) || !(await teachesStudent(req.user._id, student))) return res.status(403).json({ message: 'Not authorized.' });
  }
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 30));
  const list = await QuranRecitation.find({ student: id }).sort({ classDate: -1, createdAt: -1 }).limit(limit + 1).populate('teacher', 'name').lean();
  const withSuggested = !own || !['student'].includes(String(req.user.role || '').toLowerCase());
  res.json({ recitations: list.slice(0, limit).map((r) => shape(r, withSuggested)), more: list.length > limit });
});

// GET /api/recitations/last/:studentId → the last round of each part (for the pre-fill)
const lastRounds = asyncHandler(async (req, res) => {
  const id = req.params.studentId;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: 'Student not found.' });
  const out = {};
  for (const part of ['new', 'revision', 'reading']) {
    const r = await QuranRecitation.findOne({ student: id, part }).sort({ classDate: -1, createdAt: -1 }).lean();
    if (r) out[part] = { mode: r.mode, from: r.from, to: r.to };
  }
  res.json(out);
});

module.exports = { saveRecitation, updateRecitation, deleteRecitation, listForStudent, lastRounds, suggestMark };
