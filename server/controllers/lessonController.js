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

// GET /api/lessons/:lessonId → { isAdmin, lesson: { ...shape, data } } (teacher: checked lessons only)
const getLesson = asyncHandler(async (req, res) => {
  const admin = isAdmin(req.user);
  const l = await Lesson.findOne({ lessonId: req.params.lessonId }).lean();
  if (!l || (!admin && l.status !== 'checked')) return res.status(404).json({ message: 'Lesson not found.' });
  res.json({ isAdmin: admin, lesson: { ...shape(l), data: l.data } });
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

// GET /api/lessons/:lessonId/images/:name → the picture itself (open, so <img> tags can load it; kept a week in the browser)
const getLessonImage = asyncHandler(async (req, res) => {
  const img = await LessonImage.findOne({ lessonId: req.params.lessonId, name: req.params.name }).lean();
  if (!img) return res.status(404).end();
  res.set('Content-Type', img.contentType);
  res.set('Cache-Control', 'public, max-age=604800');
  res.send(img.data.buffer ? Buffer.from(img.data.buffer) : img.data);
});

module.exports = { listLessons, getLesson, setLessonStatus, getLessonImage };
