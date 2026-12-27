// 🎥 Item 47 step 12e (27 Dec 2026): add and watch the recording of a group class
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const ClassSession = require('../models/ClassSession');
const StoredFile = require('../models/StoredFile');
const Store = require('../utils/fileStore');
const R = require('../utils/recordings');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };
const clear = (res, fn) => fn().catch((err) => {
  if (err.forPage) refuse(res, 400, err.message);
  console.error('🎥 Recording:', err.message);
  refuse(res, 503, Store.isFull(err) ? 'The academy\'s Google Drive is full. Please tell the academy.' : 'Google Drive did not answer. The video is NOT saved. Please try again.');
});

// GET /api/recordings/waiting (teacher)
const waiting = asyncHandler(async (req, res) => res.json({ classes: await R.waiting(req.user) }));

// POST /api/recordings/start { session, type, size } → { url, token }
const ORIGINS = ['https://lms.learnwithayman.com', 'http://localhost:3000'];
const start = asyncHandler(async (req, res) => {
  const origin = ORIGINS.includes(req.headers.origin) ? req.headers.origin : ORIGINS[0]; // Google lets only this page send the video
  res.json(await clear(res, () => R.start({ user: req.user, sessionId: String(req.body?.session || ''), type: String(req.body?.type || ''), size: Number(req.body?.size), origin })));
});

// POST /api/recordings/finish { token, driveId }
const finish = asyncHandler(async (req, res) => {
  await clear(res, () => R.finish({ user: req.user, token: req.body?.token, driveId: String(req.body?.driveId || '').slice(0, 200) }));
  res.json({ saved: true });
});

// GET /api/recordings/:id/watch?t=... (no login: the short link from the class history is the key). A piece at a time
const watch = asyncHandler(async (req, res) => {
  if (!R.mayWatch(req.query.t, req.params.id)) refuse(res, 403, 'This link has expired. Please open the class history again.');
  const s = mongoose.Types.ObjectId.isValid(req.params.id) ? await ClassSession.findById(req.params.id, 'recordingFile').lean() : null;
  const file = s?.recordingFile ? await StoredFile.findOne({ _id: s.recordingFile, deletedAt: null }).lean() : null;
  if (!file) refuse(res, 404, 'This recording is no longer available.');
  const range = /^bytes=\d*-\d*$/.test(req.headers.range || '') ? req.headers.range : '';
  let video;
  try { video = await Store.stream(file.driveId, range); } catch (err) {
    if (Store.codeOf(err) === 416) refuse(res, 416, 'This part of the video does not exist.');
    if (Store.codeOf(err) === 404) refuse(res, 404, 'This recording is no longer in Google Drive.');
    console.error('🎥 Recording:', err.message);
    refuse(res, 503, 'Google Drive did not answer. Please try again.');
  }
  res.status(video.status === 206 ? 206 : 200);
  ['content-length', 'content-range'].forEach((h) => { if (video.headers[h]) res.set(h, video.headers[h]); });
  res.set({ 'Content-Type': file.type, 'Accept-Ranges': 'bytes', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
  res.on('close', () => video.data.destroy()); // the page was closed: stop reading from Google
  video.data.on('error', () => res.destroy());
  video.data.pipe(res);
});

module.exports = { waiting, start, finish, watch };
