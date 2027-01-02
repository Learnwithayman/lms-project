// 🧹 Item 47 step 11 (27 Dec 2026): THE CLEAN-UP OF FILES (Ayman, 24 Dec). The photos and PDFs of a homework go to the Drive bin
// 90 days after the teacher has gone over it; the record (text, Done / Do again, comment, marks) stays for good.
// Never touched by itself: homework not gone over yet, a file with "Keep", and the SAMPLES: per child and subject, the first
// and the last picture of every 90 days ("then and now"), while the student studies here.
// It works by itself only after the admin turns it on (page /file-cleanup); until then it only shows what it would do.
const mongoose = require('mongoose');
const StoredFile = require('../models/StoredFile');
const Homework = require('../models/Homework');
const GivenMaterial = require('../models/GivenMaterial');
const LibraryItem = require('../models/LibraryItem');
const Setting = require('../models/Setting');
const Store = require('./fileStore');

const KEY = 'fileCleanup';
const DAYS = 90;
const DAY = 86400000;
const MAX = 500; // files in one night: the rest waits for the next one
const id = (v) => String(v || '');
const lastCheck = (h) => (h.checks || [])[(h.checks || []).length - 1] || null;

// 🖼️ → [{ student, child, part, from, first: { file, at, what }, last }] oldest period first (first = last when there is only one)
const periodsOf = (homework, files) => {
  const byId = new Map(files.map((f) => [id(f._id), f]));
  const groups = new Map();
  homework.filter((h) => h.handedAt && h.work?.files?.length).forEach((h) => {
    const key = `${id(h.student)}|${id(h.child)}|${h.part}`;
    groups.set(key, [...(groups.get(key) || []), h]);
  });
  const out = [];
  groups.forEach((list) => {
    list.sort((a, b) => a.handedAt - b.handedAt);
    const start = list[0].handedAt.getTime(); // the 90 days begin with the first homework handed in, in this subject
    const periods = new Map();
    list.filter((h) => h.status === 'done').forEach((h) => {
      const mine = h.work.files.map((f) => byId.get(id(f))).filter(Boolean);
      const file = mine.find((f) => f.type !== 'application/pdf') || mine[0]; // one picture: the first photo
      if (!file) return;
      const n = Math.floor((h.handedAt.getTime() - start) / (DAYS * DAY));
      const one = { file, at: h.handedAt, homework: h };
      const p = periods.get(n);
      if (p) p.last = one;
      else periods.set(n, { student: h.student, child: h.child, part: h.part, from: new Date(start + n * DAYS * DAY), first: one, last: one });
    });
    out.push(...[...periods.keys()].sort((a, b) => a - b).map((n) => periods.get(n)));
  });
  return out;
};

const homeworkFiles = (more = {}) => StoredFile.find({ purpose: 'homework', deletedAt: null, ...more }).lean();
const WORK = 'student child part status handedAt work.files checks kind from to book page text';

// The files whose time is over → [{ file, homework }] (homework null = a file nobody uses any more)
const due = async (now = new Date()) => {
  const old = new Date(now.getTime() - DAYS * DAY);
  const files = await homeworkFiles();
  const students = [...new Set(files.map((f) => id(f.account)))];
  const homework = await Homework.find({ student: { $in: students }, 'work.files.0': { $exists: true } }, WORK).lean();
  const samples = new Set(periodsOf(homework, files).flatMap((p) => [id(p.first.file._id), id(p.last.file._id)]));
  const owner = new Map(homework.flatMap((h) => h.work.files.map((f) => [id(f), h])));
  const out = files.filter((f) => !f.keep && !samples.has(id(f._id))).map((file) => ({ file, homework: owner.get(id(file._id)) || null }))
    .filter(({ file, homework: h }) => (h ? ['done', 'closed'].includes(h.status) && lastCheck(h)?.at < old : file.createdAt < old));
  // 📎 2 Jan 2027: files of messages, questions and free work: 90 days after the teacher has seen it; one that was never sent: 2 days
  const sent = await StoredFile.find({ purpose: 'message', deletedAt: null, keep: false }).lean();
  const asked = sent.length ? await require('../models/HomeworkQuestion').find({ files: { $in: sent.map((f) => f._id) } }, 'files open answeredAt').lean() : [];
  const question = new Map(asked.flatMap((q) => q.files.map((f) => [id(f), q])));
  for (const file of sent) {
    const q = question.get(id(file._id));
    if (q ? !q.open && q.answeredAt < old : file.createdAt < new Date(now.getTime() - 2 * DAY)) out.push({ file, homework: null });
  }
  // 📚 Step 7: taken out of the library / an extra taken off, when Google did not answer
  const marked = await StoredFile.find({ purpose: { $in: ['library', 'extra'] }, deletedAt: null, deleteAfter: { $lte: now } }).lean();
  for (const file of marked) {
    if (!(await LibraryItem.exists({ file: file._id })) && !(await GivenMaterial.exists({ file: file._id, removedAt: null }))) out.push({ file, homework: null });
  }
  // 🎥 Step 12e: recordings of group classes, 30 days after the class
  const videos = await require('./recordings').due(now, require('./classHistory').RECORDING_DAYS);
  return [...out, ...videos.map((v) => ({ file: v.file, homework: null }))];
};

// 👋 The files of one student: homework photos, and the extras nobody else has
const ofStudent = async (studentId) => {
  const files = [...(await homeworkFiles({ account: studentId })), ...(await StoredFile.find({ account: studentId, purpose: 'message', deletedAt: null }).lean())];
  const extras = await GivenMaterial.find({ student: studentId, source: 'extra', file: { $ne: null }, removedAt: null }, 'file').lean();
  for (const fileId of new Set(extras.map((e) => id(e.file)))) {
    if (await GivenMaterial.exists({ file: fileId, student: { $ne: studentId }, removedAt: null }) || await LibraryItem.exists({ file: fileId })) continue;
    const f = await StoredFile.findOne({ _id: fileId, deletedAt: null }).lean();
    if (f) files.push(f);
  }
  return files;
};

// Students with files here and no class for 90 days. The LMS has no "left" mark, so the admin decides (a paused student
// comes back) → [{ id, name, paused, lastClass, files, bytes }]
const quiet = async (now = new Date()) => {
  const User = require('../models/User');
  const ClassSession = require('../models/ClassSession');
  const old = new Date(now.getTime() - DAYS * DAY);
  const ids = [...new Set([...(await StoredFile.distinct('account', { purpose: { $in: ['homework', 'message'] }, deletedAt: null })), ...(await GivenMaterial.distinct('student', { source: 'extra', file: { $ne: null }, removedAt: null }))].map(id))];
  const out = [];
  for (const one of ids) {
    const s = await ClassSession.findOne({ $or: [{ student: one }, { 'attendance.student': one }], status: 'completed' }, 'startTime').sort({ startTime: -1 }).lean();
    if (s && s.startTime >= old) continue;
    const files = await ofStudent(one);
    if (!files.length || (!s && files.some((f) => f.createdAt >= old))) continue;
    const u = await User.findById(one, 'name pause').lean();
    out.push({ id: one, name: u ? u.name : '(account deleted)', paused: !!u?.pause?.returnDate, lastClass: s?.startTime || null, files: files.length, bytes: files.reduce((a, f) => a + f.size, 0) });
  }
  return out;
};

// → the Drive bin (Google keeps it there up to 30 more days). Google does not answer = stop: the rest stays, for the next time
const bin = async (files) => {
  let done = 0;
  let bytes = 0;
  for (const f of files.slice(0, MAX)) {
    try { await Store.bin(f.driveId); } catch (err) { console.error('🧹 Clean-up stopped:', err.message); return { done, bytes, left: files.length - done, stopped: true }; }
    await StoredFile.updateOne({ _id: f._id }, { deletedAt: new Date() });
    if (f.purpose === 'recording') await require('../models/ClassSession').updateOne({ recordingFile: f._id }, { recordingDeletedAt: new Date() });
    done += 1;
    bytes += f.size;
  }
  return { done, bytes, left: files.length - done, stopped: false };
};

const isAuto = async () => (await Setting.findOne({ key: KEY }).lean())?.value?.auto === true; // cannot be read = an error = nothing is deleted
const setAuto = (on) => Setting.findOneAndUpdate({ key: KEY }, { 'value.auto': on === true }, { upsert: true });

let running = false; // the night job and the button at the same moment
const run = async () => {
  if (running) return { done: 0, bytes: 0, left: 0, stopped: false, busy: true };
  running = true;
  try { return await bin((await due()).map((d) => d.file)); } finally { running = false; }
};
const nightly = async () => {
  try {
    if (!(await isAuto())) return null;
    const r = await run();
    if (r.done || r.stopped) console.log(`🧹 Clean-up: ${r.done} files to the bin, ${r.left} left`);
    return r;
  } catch (err) { console.error('🧹 Clean-up: nothing was deleted:', err.message); return null; }
};

// 🖼️ The student's page: every period of 90 days with its first and last piece
const samplesFor = async (studentId) => {
  const files = await homeworkFiles({ account: studentId });
  if (!files.length) return [];
  const homework = await Homework.find({ student: studentId, 'work.files.0': { $exists: true } }, WORK).lean();
  const { forPage } = require('../controllers/fileController');
  const { whatText } = require('./homework');
  const piece = (x) => { const p = forPage(x.file); return { id: p.id, type: p.type, open: p.open, at: x.at, what: whatText(x.homework) }; };
  return periodsOf(homework, files).filter((p) => p.first !== p.last).map((p) => ({ part: p.part, child: id(p.child), first: piece(p.first), last: piece(p.last) })).reverse();
};

const isId = (v) => mongoose.Types.ObjectId.isValid(v);
module.exports = { DAYS, periodsOf, due, quiet, ofStudent, bin, run, nightly, isAuto, setAuto, samplesFor, isId };
