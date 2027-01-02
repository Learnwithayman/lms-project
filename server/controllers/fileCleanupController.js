// 🧹 Item 47 step 11 (27 Dec 2026): the admin's page "Clean-up of files": what is due now, "Keep", on / off, students who left.
const asyncHandler = require('express-async-handler');
const StoredFile = require('../models/StoredFile');
const GivenMaterial = require('../models/GivenMaterial');
const User = require('../models/User');
const C = require('../utils/fileCleanup');
const HW = require('../utils/homework');
const { forPage } = require('./fileController');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };
const SHOW = 100;
const sum = (files) => files.reduce((a, f) => a + f.size, 0);

const page = async () => {
  const list = await C.due();
  const kept = await StoredFile.find({ keep: true, deletedAt: null }).sort({ updatedAt: -1 }).limit(SHOW).lean();
  const names = Object.fromEntries((await User.find({ _id: { $in: [...list.map((d) => d.file.account), ...kept.map((f) => f.account)] } }, 'name children').lean()).map((u) => [String(u._id), u]));
  const row = (f, h) => {
    const u = names[String(f.account)];
    const child = f.child && (u?.children || []).find((c) => String(c._id) === String(f.child));
    const p = forPage(f);
    const video = f.purpose === 'recording'; // 🎥 step 12e: watched from the class history ("Keep" is there too)
    return { id: p.id, type: p.type, size: p.size, open: video ? '' : p.open, video, at: f.createdAt, who: video ? 'Recording' : `${u?.name || '(account deleted)'}${child ? ` (${child.name})` : ''}`, what: video ? f.name : h ? HW.whatText(h) : f.purpose === 'homework' ? 'Homework' : f.purpose === 'message' ? 'Student\'s work or message' : 'Material taken off' };
  };
  return {
    auto: await C.isAuto(), days: C.DAYS,
    due: { files: list.length, bytes: sum(list.map((d) => d.file)), list: list.slice(0, SHOW).map((d) => row(d.file, d.homework)) },
    kept: kept.map((f) => row(f, null)), quiet: await C.quiet()
  };
};

// GET /api/file-cleanup
const show = asyncHandler(async (req, res) => res.json(await page()));

// PUT /api/file-cleanup/auto { on }
const auto = asyncHandler(async (req, res) => {
  await C.setAuto(req.body?.on === true);
  res.json(await page());
});

// POST /api/file-cleanup/run → what is due now goes to the Drive bin
const run = asyncHandler(async (req, res) => {
  const result = await C.run();
  if (result.busy) refuse(res, 409, 'The clean-up is already running. Please wait a minute.');
  res.json({ result, ...(await page()) });
});

// PUT /api/file-cleanup/keep/:id { on } (a homework file)
const keep = asyncHandler(async (req, res) => {
  const f = C.isId(req.params.id) ? await StoredFile.findOneAndUpdate({ _id: req.params.id, purpose: { $in: ['homework', 'message'] }, deletedAt: null }, { keep: req.body?.on === true }) : null;
  if (!f) refuse(res, 404, 'File not found.');
  res.json(await page());
});

// GET /api/file-cleanup/student/:id → { name, files, bytes } · DELETE → all their files to the bin (they left, or the family asks)
const student = asyncHandler(async (req, res) => {
  if (!C.isId(req.params.id)) refuse(res, 404, 'Student not found.');
  const files = await C.ofStudent(req.params.id);
  const u = await User.findOne({ _id: req.params.id, role: 'student' }, 'name').lean();
  if (!u && !files.length) refuse(res, 404, 'Student not found.');
  res.json({ name: u?.name || '(account deleted)', files: files.length, bytes: sum(files) });
});
const removeStudent = asyncHandler(async (req, res) => {
  if (!C.isId(req.params.id)) refuse(res, 404, 'Student not found.');
  const files = await C.ofStudent(req.params.id);
  const result = await C.bin(files);
  const gone = await StoredFile.find({ _id: { $in: files.map((f) => f._id) }, deletedAt: { $ne: null } }, '_id').lean();
  await GivenMaterial.updateMany({ student: req.params.id, source: 'extra', file: { $in: gone.map((f) => f._id) } }, { removedAt: new Date() });
  res.json({ result, ...(await page()) });
});

module.exports = { show, auto, run, keep, student, removeStudent };
