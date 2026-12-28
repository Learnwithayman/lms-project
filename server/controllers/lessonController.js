// 📚 Item 19 B (14 Dec): the lesson library (Subject → Course → Lesson) and one lesson's slides + teacher guide.
// Teachers see only "checked" lessons; the admin sees drafts too and is the only one who marks a lesson checked.
const asyncHandler = require('express-async-handler');
const Lesson = require('../models/Lesson');
const LessonImage = require('../models/LessonImage');
const SP = require('../utils/studyParts');

const isAdmin = (user) => (user?.role || '').toLowerCase().trim() === 'admin';

const shape = (l) => ({
  lessonId: l.lessonId,
  part: l.part,
  course: l.course,
  order: l.order,
  title: l.title,
  status: l.status,
  checkedAt: l.checkedAt,
  updatedAt: l.updatedAt
});

// GET /api/lessons → { isAdmin, subjects, parts, lessons } (teacher / admin)
const listLessons = asyncHandler(async (req, res) => {
  const admin = isAdmin(req.user);
  const rows = await Lesson.find(admin ? {} : { status: 'checked' })
    .select('-data -contentHash').sort({ part: 1, 'course.key': 1, order: 1 }).lean();
  res.json({ isAdmin: admin, subjects: SP.SUBJECTS, parts: await SP.listParts(), lessons: rows.map(shape) });
});

// GET /api/lessons/:lessonId?class=<calendar class id> → { isAdmin, lesson: { ...shape, data }, access }
// (teacher: checked lessons only, and 🔒 Item 19 B4: only at the time of one of their classes; every try is logged)
const getLesson = asyncHandler(async (req, res) => {
  const admin = isAdmin(req.user);
  const l = await Lesson.findOne({ lessonId: req.params.lessonId }).lean();
  if (!l || (!admin && l.status !== 'checked')) return res.status(404).json({ message: 'Lesson not found.' });
  const LA = require('../utils/lessonAccess');
  const access = { name: req.user.name || '', imageToken: LA.imageToken(l.lessonId), until: null };
  if (!admin) {
    const classId = typeof req.query.class === 'string' ? req.query.class : '';
    const check = await LA.teacherClassNow(req.user, classId, new Date(), LA.AFTER_MINUTES);
    try {
      await require('../models/LessonOpen').create({ lessonId: l.lessonId, user: req.user._id, userName: req.user.name || '', classId, classTitle: check.title || '', allowed: check.ok, reason: check.ok ? '' : check.message });
    } catch (logErr) {
      console.error('🔒 Could not log a lesson opening:', logErr.message);
    }
    if (!check.ok) return res.status(403).json({ message: check.message, locked: true });
    access.until = new Date(check.end.getTime() + LA.AFTER_MINUTES * 60000); // the page closes itself then
  }
  res.json({ isAdmin: admin, lesson: { ...shape(l), data: l.data }, access });
});

// GET /api/lessons/opens → the latest 200 lesson openings (admin)
const listOpens = asyncHandler(async (req, res) => {
  const rows = await require('../models/LessonOpen').find({}).sort({ createdAt: -1 }).limit(200).lean();
  res.json({ opens: rows.map((r) => ({ id: String(r._id), lessonId: r.lessonId, userName: r.userName, classTitle: r.classTitle, allowed: r.allowed, reason: r.reason, at: r.createdAt })) });
});

// PUT /api/lessons/:lessonId/status { status: 'checked' | 'draft' } (admin)
const setLessonStatus = asyncHandler(async (req, res) => {
  const status = req.body?.status;
  if (!['checked', 'draft'].includes(status)) return res.status(400).json({ message: 'Status must be checked or draft.' });
  const l = await Lesson.findOne({ lessonId: req.params.lessonId });
  if (!l) return res.status(404).json({ message: 'Lesson not found.' });
  l.status = status;
  l.checkedBy = status === 'checked' ? req.user._id : null;
  l.checkedAt = status === 'checked' ? new Date() : null;
  await l.save();
  res.json({ lesson: shape(l.toObject()) });
});

// GET /api/lessons/:lessonId/images/:name?t=<link> → the picture itself (🔒 Item 19 B4: only with the short-lived
// link given with the lesson, so <img> tags can load it but an old or shared address does not open)
const getLessonImage = asyncHandler(async (req, res) => {
  if (!require('../utils/lessonAccess').imageTokenOk(req.query.t, req.params.lessonId)) return res.status(403).end();
  const img = await LessonImage.findOne({ lessonId: req.params.lessonId, name: req.params.name }).lean();
  if (!img) return res.status(404).end();
  res.set('Content-Type', img.contentType);
  res.set('Cache-Control', 'private, max-age=3600');
  res.send(img.data.buffer ? Buffer.from(img.data.buffer) : img.data);
});

// ---------- 📖 Item 19 B3 (15 Dec): the student's / group's lesson path ----------
const mongoose = require('mongoose');
const LP = require('../utils/lessonPath');

// The student (role student) or group of /path/:kind/:id, or null
const pathOwner = async (kind, id) => {
  if (!mongoose.Types.ObjectId.isValid(String(id))) return null;
  if (kind === 'group') return require('../models/Group').findById(id);
  if (kind === 'student') {
    const s = await require('../models/User').findById(id);
    return s && s.role === 'student' ? s : null;
  }
  return null;
};
const ownerParts = (kind, owner) => (kind === 'group' ? (owner.studyParts || []) : (owner.studyParts || []).map((e) => e.part));

// The parts of this student / group that have a course: [{ part, partLabel, course, current, choices }]
const pathItems = async (kind, owner) => {
  const parts = await SP.listParts();
  const keys = ownerParts(kind, owner);
  const courses = await LP.coursesByPart();
  const cache = {};
  const items = [];
  for (const p of parts.filter((x) => keys.includes(x.key) && courses[x.key])) {
    const course = courses[p.key];
    const lessons = await LP.courseLessons(course.key, cache);
    const current = LP.currentOf(owner.lessonPath, p.key, course.key);
    items.push({ part: p.key, partLabel: p.label, course, current: LP.lessonAt(lessons, current), choices: LP.choicesFor(lessons, current) });
  }
  return items;
};

// GET /api/lessons/path/:kind/:id → { items } (admin)
const getPath = asyncHandler(async (req, res) => {
  const owner = await pathOwner(req.params.kind, req.params.id);
  if (!owner) return res.status(404).json({ message: 'Not found.' });
  res.json({ items: await pathItems(req.params.kind, owner) });
});

// PUT /api/lessons/path/:kind/:id { part, lesson } → { items } (admin)
const setPath = asyncHandler(async (req, res) => {
  const owner = await pathOwner(req.params.kind, req.params.id);
  if (!owner) return res.status(404).json({ message: 'Not found.' });
  const part = String(req.body?.part || '');
  const course = (await LP.coursesByPart())[part];
  if (!course || !ownerParts(req.params.kind, owner).includes(part)) return res.status(400).json({ message: 'This part has no lessons course.' });
  LP.setPath(owner, part, course.key, LP.lessonNo(req.body?.lesson, 1));
  await owner.save();
  res.json({ items: await pathItems(req.params.kind, owner) });
});

// PUT /api/lessons/catchup/:groupId/:catchUpId/done → clears one catch-up (the group's teacher or the admin)
const catchUpDone = asyncHandler(async (req, res) => {
  const Group = require('../models/Group');
  if (!mongoose.Types.ObjectId.isValid(req.params.groupId)) return res.status(404).json({ message: 'Group not found.' });
  const g = await Group.findById(req.params.groupId);
  if (!g) return res.status(404).json({ message: 'Group not found.' });
  if (!isAdmin(req.user) && String(g.teacher) !== String(req.user._id)) return res.status(403).json({ message: 'Only the group\'s teacher can do this.' });
  const c = (g.catchUp || []).find((x) => String(x._id) === req.params.catchUpId);
  if (!c) return res.status(404).json({ message: 'Catch-up not found.' });
  if (!c.doneAt) { c.doneAt = new Date(); c.doneBy = req.user._id; await g.save(); }
  res.json({ message: `Catch-up done: ${c.name}.` });
});

module.exports = { listLessons, getLesson, setLessonStatus, getLessonImage, getPath, setPath, catchUpDone, listOpens };
