// 🎥 Item 47 step 12e (27 Dec 2026): recordings of GROUP classes in the academy's Google Drive (Ayman). The video goes from the
// teacher's computer STRAIGHT to Google (too big for our server); the LMS only opens the door, checks what arrived, and
// shows it to the members of the class for 30 days. No public link.
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const ClassSession = require('../models/ClassSession');
const Group = require('../models/Group');
const StoredFile = require('../models/StoredFile');
const Store = require('./fileStore');
const HW = require('./homework');

const DAYS_TO_ADD = 7; // the teacher can add it for a week after the class
const MAX = 4 * 1024 ** 3; // 4 GB
const TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const say = (message) => Object.assign(new Error(message), { forPage: true });
const isAdmin = (u) => String(u?.role || '').toLowerCase().trim() === 'admin';
const sign = (data, time) => jwt.sign(data, process.env.JWT_SECRET, { expiresIn: time });
const read = (token) => { try { return jwt.verify(String(token || ''), process.env.JWT_SECRET); } catch (e) { return {}; } };

// The class this person may add a recording to (its teacher, or the admin)
const classFor = async (user, sessionId) => {
  const s = mongoose.Types.ObjectId.isValid(sessionId) ? await ClassSession.findById(sessionId) : null;
  if (!s || !s.group || s.status !== 'completed' || (!isAdmin(user) && String(s.teacher) !== String(user._id)) || !(await HW.isOnForSession(s))) throw say('Class not found.');
  if (!isAdmin(user) && Date.now() - s.startTime > DAYS_TO_ADD * 86400000) throw say(`A recording can be added for ${DAYS_TO_ADD} days after the class. Please tell the academy.`);
  return s;
};

// The teacher's box on the dashboard: my group classes of the last week
const waiting = async (teacher) => {
  const list = await ClassSession.find({ teacher: teacher._id, group: { $ne: null }, status: 'completed', startTime: { $gte: new Date(Date.now() - DAYS_TO_ADD * 86400000) } }).sort({ startTime: -1 }).limit(30).lean();
  const on = [];
  for (const s of list) if (await HW.isOnForSession(s)) on.push(s);
  const names = Object.fromEntries((await Group.find({ _id: { $in: on.map((s) => s.group) } }, 'name').lean()).map((g) => [String(g._id), g.name]));
  return on.map((s) => ({ id: String(s._id), at: s.startTime, name: names[String(s.group)] || 'Group class', has: !!(s.recordingFile && !s.recordingDeletedAt) || !!s.recordingLink }));
};

// 1. The door: → { url (one upload, only this size), token (to finish) }
const start = async ({ user, sessionId, type, size, origin }) => {
  const s = await classFor(user, sessionId);
  if (!TYPES[type]) throw say('Choose the video file of the class (MP4).');
  if (!Number.isInteger(size) || size < 1000) throw say('This file is empty. Please choose the video again.');
  if (size > MAX) throw say('This video is bigger than 4 GB. Please ask the academy.');
  const group = await Group.findById(s.group, 'name').lean();
  const file = new mongoose.Types.ObjectId();
  const day = s.startTime.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const name = `${day} ${group?.name || 'Group class'}.${TYPES[type]}`;
  const url = await Store.openUpload({ id: file, account: { _id: 'recordings', name: 'Class recordings' }, name, type, size, origin });
  return { url, token: sign({ newRecording: String(s._id), file: String(file), by: String(user._id), name, type, size }, '24h') };
};

// 2. Google says it has it → the LMS looks for itself, then the class gets it. A second one replaces the first
const finish = async ({ user, token, driveId }) => {
  const t = read(token);
  if (!t.newRecording || t.by !== String(user._id)) throw say('This upload is too old. Please send the video again.');
  const s = await classFor(user, t.newRecording);
  if (String(s.recordingFile) === t.file) return s; // pressed twice
  if (!(await Store.isWhole({ driveId, id: t.file, size: t.size }))) throw say('Google Drive does not have the whole video. Please send it again.');
  await StoredFile.create({ _id: t.file, account: user._id, purpose: 'recording', driveId, name: t.name, type: t.type, size: t.size });
  const old = s.recordingFile;
  s.recordingFile = t.file;
  s.recordingDeletedAt = null;
  await s.save();
  if (old) await drop(old);
  return s;
};

// To the Drive bin; Google does not answer = the clean-up finishes it
const drop = async (fileId) => {
  const f = await StoredFile.findOne({ _id: fileId, purpose: 'recording', deletedAt: null });
  if (!f) return;
  try { await Store.bin(f.driveId); f.deletedAt = new Date(); } catch (err) { console.error('🎥 Recording: not in the bin yet:', err.message); f.deleteAfter = new Date(); }
  await f.save();
};

const watchLink = (sessionId) => `/api/recordings/${sessionId}/watch?t=${sign({ watch: String(sessionId) }, '6h')}`;
const mayWatch = (token, sessionId) => read(token).watch === String(sessionId);

// 🧹 For the clean-up: recordings older than 30 days without "Keep", and replaced ones → [{ file, session }]
const due = async (now, days) => {
  const files = await StoredFile.find({ purpose: 'recording', deletedAt: null }).lean();
  const classes = await ClassSession.find({ recordingFile: { $in: files.map((f) => f._id) } }, 'recordingFile recordingKeep startTime').lean();
  const old = new Date(now.getTime() - days * 86400000);
  return files.map((file) => ({ file, session: classes.find((s) => String(s.recordingFile) === String(file._id)) || null }))
    .filter(({ file, session }) => (session ? !session.recordingKeep && session.startTime < old : !!file.deleteAfter));
};

module.exports = { classFor, waiting, start, finish, drop, watchLink, mayWatch, due };
