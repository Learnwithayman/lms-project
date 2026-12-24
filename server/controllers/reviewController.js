// 🔎 Item 47 step 1 (24 Dec, Ayman): the lesson REVIEWERS (Teacher Mariam + the admin).
// - A teacher with the tick "Reviewer" (User.isReviewer) sees all lessons, drafts too, only while the review timer runs.
// - "Reviewed" / "Needs a fix" are saved on the lesson for the version reviewed (contentHash). They open NOTHING:
//   Lesson.status ("Mark checked", admin only, opens a lesson to all teachers) is never changed here.
// - The time is paid by itself at the end: one line "Lesson review: ..." in User.adjustments, which the teacher's
//   earnings and the monthly payroll already count.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Lesson = require('../models/Lesson');
const ReviewSession = require('../models/ReviewSession');
const User = require('../models/User');
const SP = require('../utils/studyParts');

const IDLE_SECONDS = 10 * 60;   // no touch for 10 minutes → "Still reviewing?"
const GRACE_SECONDS = 60;       // one minute to answer, then the timer pauses and that time is not counted
const MAX_GAP_SECONDS = 90;     // the most one signal can add (a sleeping computer adds nothing more)
const STALE_MS = 5 * 60 * 1000; // no signal for 5 minutes = the page was closed → the session ends by itself

const roleOf = (user) => (user?.role || '').toLowerCase().trim();
const isAdmin = (user) => roleOf(user) === 'admin';
const isReviewer = (user) => isAdmin(user) || (roleOf(user) === 'teacher' && user.isReviewer === true);
const cents = (n) => Math.round(n * 100) / 100;
const payFor = (minutes, rate) => cents((minutes / 60) * rate);
const minutesOf = (seconds) => (seconds < 60 ? 0 : Math.round(seconds / 60));
const timeText = (m) => [Math.floor(m / 60) ? `${Math.floor(m / 60)} h` : '', m % 60 || !m ? `${m % 60} min` : ''].filter(Boolean).join(' ');
const monthStart = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), 1); // the same month as the payroll

// ⏱️ One signal of the page → the new { seconds, waiting, paused }
const tick = (s, now, touched) => {
  if (s.paused) return { seconds: s.seconds, waiting: 0, paused: !touched };
  const gap = Math.min(Math.max((now - new Date(s.lastSeenAt)) / 1000, 0), MAX_GAP_SECONDS);
  const waiting = s.waiting + gap;
  if (waiting >= IDLE_SECONDS + GRACE_SECONDS) return { seconds: s.seconds, waiting: 0, paused: !touched };
  return touched ? { seconds: s.seconds + waiting, waiting: 0, paused: false } : { seconds: s.seconds, waiting, paused: false };
};

const shapeSession = (s) => s && ({
  id: String(s._id), userName: s.userName, status: s.status, startedAt: s.startedAt, endedAt: s.endedAt,
  seconds: Math.floor(s.seconds + (s.paused ? 0 : s.waiting)), paused: s.paused, ask: !s.paused && s.waiting >= IDLE_SECONDS,
  lessons: s.lessons, minutes: s.minutes, rate: s.rate, amount: s.amount, corrected: !!s.correctedAt
});

// 🛑 Ends one session and pays it. The update only works while the session is open and unchanged since it was read, so
// two requests at the same moment can never pay twice. → the ended session, or null (someone else was faster)
const finish = async (s, { seconds, endedAt }) => {
  const user = await User.findById(s.user, 'role hourlyRate').lean();
  const minutes = minutesOf(seconds);
  const rate = roleOf(user) === 'teacher' ? (user.hourlyRate || 3.0) : 0; // 3.0 = the payroll's own default
  const amount = payFor(minutes, rate);
  const now = new Date(); // the pay belongs to the month in which it is written, so a month already paid never misses it
  const line = amount > 0 ? { adjustment: new mongoose.Types.ObjectId(), amount, date: now } : null;
  const done = await ReviewSession.findOneAndUpdate(
    { _id: s._id, status: 'open', lastSeenAt: s.lastSeenAt },
    { status: 'ended', endedAt, seconds, waiting: 0, paused: false, minutes, rate, amount, payLines: line ? [line] : [] },
    { new: true }
  );
  if (done && line) {
    await User.updateOne({ _id: s.user }, { $push: { adjustments: { _id: line.adjustment, amount, reason: `Lesson review: ${timeText(minutes)}`, date: now } } });
  }
  return done;
};

// Sessions whose page was closed without "End review session" (called every minute and before each answer)
const closeStale = async (now = new Date()) => {
  const rows = await ReviewSession.find({ status: 'open', lastSeenAt: { $lt: new Date(now.getTime() - STALE_MS) } });
  for (const s of rows) {
    try {
      await finish(s, { seconds: s.seconds + (s.paused ? 0 : s.waiting), endedAt: s.lastSeenAt });
    } catch (err) {
      console.error('🔎 Could not close a review session:', err.message);
    }
  }
};
const startCloser = () => {
  const timer = setInterval(() => { closeStale().catch((err) => console.error('🔎 Review sessions:', err.message)); }, 60 * 1000);
  timer.unref();
  return timer;
};

const openSessionOf = async (user) => {
  await closeStale();
  return ReviewSession.findOne({ user: user._id, status: 'open' });
};

// 🔎 The review state of a lesson: the last mark of each reviewer; only marks of the present version count
const reviewState = (l) => {
  const last = {};
  (l.reviews || []).forEach((r) => { last[String(r.user)] = r; });
  const marks = Object.values(last).sort((a, b) => new Date(b.at) - new Date(a.at))
    .map((r) => ({ name: r.name, result: r.result, note: r.note || '', at: r.at, current: r.contentHash === l.contentHash }));
  const now = marks.filter((m) => m.current);
  return { state: now.some((m) => m.result === 'fix') ? 'fix' : now.length ? 'ok' : 'waiting', marks };
};

// GET /api/reviews/access → { reviewer } (the dashboard: show the button or not)
const getAccess = asyncHandler(async (req, res) => {
  res.json({ reviewer: isReviewer(req.user) });
});

// Everything below: reviewers only
const reviewersOnly = (req, res, next) => (isReviewer(req.user) ? next() : res.status(403).json({ message: 'This page is for the lesson reviewers.' }));

// GET /api/reviews → the page: my open session, this month, the lessons with their marks (+ the admin: all sessions)
const getPage = asyncHandler(async (req, res) => {
  const admin = isAdmin(req.user);
  const session = await openSessionOf(req.user);
  const month = await ReviewSession.find({ user: req.user._id, status: 'ended', endedAt: { $gte: monthStart() } }, 'minutes amount').lean();
  const rows = await Lesson.find({}).select('-data').sort({ part: 1, 'course.key': 1, order: 1 }).lean();
  const out = {
    isAdmin: admin,
    paid: !admin,
    session: shapeSession(session),
    month: { minutes: month.reduce((n, s) => n + s.minutes, 0), amount: cents(month.reduce((n, s) => n + s.amount, 0)) },
    subjects: SP.SUBJECTS,
    parts: await SP.listParts(),
    lessons: rows.map((l) => ({ lessonId: l.lessonId, part: l.part, course: l.course, order: l.order, title: l.title, ...reviewState(l) }))
  };
  if (admin) out.sessions = (await ReviewSession.find({}).sort({ startedAt: -1 }).limit(200).lean()).map(shapeSession);
  res.json(out);
});

// The class the teacher joined and has not ended yet (so the same time is never paid twice)
const classRunning = async (teacherId, now = new Date()) => {
  const ClassSession = require('../models/ClassSession');
  const joined = await ClassSession.findOne({ teacher: teacherId, status: 'started' }).sort({ createdAt: -1 }).lean();
  if (!joined) return false;
  const start = new Date(joined.startTime).getTime();
  if (now.getTime() > start + (joined.durationMinutes || 60) * 60000) return false;
  return !(await ClassSession.exists({ teacher: teacherId, status: { $in: ['completed', 'cancelled'] }, updatedAt: { $gte: joined.createdAt } }));
};

// POST /api/reviews/start → { session }
const start = asyncHandler(async (req, res) => {
  let session = await openSessionOf(req.user);
  if (!session) {
    if (!isAdmin(req.user) && await classRunning(req.user._id)) {
      return res.status(409).json({ message: 'You have a class now. Please end the class first, then start reviewing.' });
    }
    try {
      session = await ReviewSession.create({ user: req.user._id, userName: req.user.name || '' });
    } catch (err) {
      if (err.code !== 11000) throw err; // pressed twice: the first one counts
      session = await ReviewSession.findOne({ user: req.user._id, status: 'open' });
    }
  }
  return res.json({ session: shapeSession(session) });
});

// POST /api/reviews/ping { touched } → { session } (null = the session has ended)
const ping = asyncHandler(async (req, res) => {
  const s = await openSessionOf(req.user);
  if (!s) return res.json({ session: null });
  const now = new Date();
  const next = await ReviewSession.findOneAndUpdate(
    { _id: s._id, status: 'open', lastSeenAt: s.lastSeenAt },
    { ...tick(s, now, req.body?.touched === true), lastSeenAt: now },
    { new: true }
  );
  return res.json({ session: shapeSession(next || await ReviewSession.findOne({ _id: s._id, status: 'open' })) });
});

// POST /api/reviews/end → { session } (the ended one, or null when none was open)
const end = asyncHandler(async (req, res) => {
  let done = null;
  for (let i = 0; i < 4 && !done; i += 1) { // a signal of the page can arrive at the same moment: read again
    const s = await openSessionOf(req.user);
    if (!s) break;
    const now = new Date();
    done = await finish(s, { seconds: tick(s, now, true).seconds, endedAt: now });
  }
  res.json({ session: shapeSession(done) });
});

// The open, not paused session a reviewer needs to read a lesson
const runningSession = async (req, res) => {
  const s = await openSessionOf(req.user);
  if (s && !s.paused) return s;
  res.status(409).json({ message: s ? 'The timer is paused. Tap "Yes, still reviewing" to go on.' : 'Press "Start reviewing" first.' });
  return null;
};

// GET /api/reviews/lessons/:lessonId → { lesson: { ..., data }, version, access } (only while the timer runs)
const getLesson = asyncHandler(async (req, res) => {
  const s = await runningSession(req, res);
  if (!s) return;
  const l = await Lesson.findOne({ lessonId: req.params.lessonId }).lean();
  if (!l) { res.status(404).json({ message: 'Lesson not found.' }); return; }
  await ReviewSession.updateOne({ _id: s._id }, { $addToSet: { lessons: l.lessonId } });
  res.json({
    lesson: { lessonId: l.lessonId, part: l.part, course: l.course, order: l.order, title: l.title, data: l.data, ...reviewState(l) },
    version: l.contentHash || '',
    access: { name: req.user.name || '', imageToken: require('../utils/lessonAccess').imageToken(l.lessonId) }
  });
});

// PUT /api/reviews/lessons/:lessonId { result: 'ok' | 'fix', note, version } → { lesson: { lessonId, state, marks } }
const markLesson = asyncHandler(async (req, res) => {
  const s = await runningSession(req, res);
  if (!s) return;
  const result = req.body?.result;
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 2000) : '';
  if (!['ok', 'fix'].includes(result)) { res.status(400).json({ message: 'Choose Reviewed or Needs a fix.' }); return; }
  if (result === 'fix' && !note) { res.status(400).json({ message: 'Write a short note: what needs a fix?' }); return; }
  if (!s.lessons.includes(req.params.lessonId)) { res.status(400).json({ message: 'Open the lesson first.' }); return; }
  const version = String(req.body?.version || '');
  const saved = await Lesson.updateOne(
    { lessonId: req.params.lessonId, contentHash: version },
    { $push: { reviews: { user: req.user._id, name: req.user.name || '', result, note, contentHash: version, at: new Date() } } },
    { timestamps: false } // the lesson itself did not change
  );
  if (!saved.matchedCount) { res.status(409).json({ message: 'This lesson was changed while you were reading it. Please open it again.' }); return; }
  const l = await Lesson.findOne({ lessonId: req.params.lessonId }).select('-data').lean();
  res.json({ lesson: { lessonId: l.lessonId, ...reviewState(l) } });
});

// PUT /api/reviews/sessions/:id { minutes } (admin; 0 = not paid) → { session }
// The pay line is corrected in the same month; when that month is over (already paid), the difference is a new line now.
const correctSession = asyncHandler(async (req, res) => {
  const minutes = Number(req.body?.minutes);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 24 * 60) { res.status(400).json({ message: 'Type the minutes as a whole number.' }); return; }
  const s = mongoose.Types.ObjectId.isValid(req.params.id) ? await ReviewSession.findById(req.params.id) : null;
  if (!s || s.status !== 'ended') { res.status(404).json({ message: 'Session not found, or it has not ended yet.' }); return; }
  const amount = payFor(minutes, s.rate);
  const diff = cents(amount - s.payLines.reduce((n, l) => n + l.amount, 0));
  if (diff) {
    const now = new Date();
    const last = s.payLines[s.payLines.length - 1];
    if (last && last.date >= monthStart(now)) {
      const value = cents(last.amount + diff);
      if (value) {
        await User.updateOne({ _id: s.user, 'adjustments._id': last.adjustment }, { $set: { 'adjustments.$.amount': value, 'adjustments.$.reason': `Lesson review: ${timeText(minutes)} (corrected)` } });
        last.amount = value;
      } else {
        await User.updateOne({ _id: s.user }, { $pull: { adjustments: { _id: last.adjustment } } });
        s.payLines.pop();
      }
    } else {
      const line = { adjustment: new mongoose.Types.ObjectId(), amount: diff, date: now };
      const day = new Date(s.startedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      await User.updateOne({ _id: s.user }, { $push: { adjustments: { _id: line.adjustment, amount: diff, reason: `Lesson review of ${day}: corrected to ${timeText(minutes)}`, date: now } } });
      s.payLines.push(line);
    }
  }
  Object.assign(s, { minutes, amount, correctedAt: new Date(), correctedBy: req.user._id });
  await s.save();
  res.json({ session: shapeSession(s) });
});

module.exports = { getAccess, reviewersOnly, getPage, start, ping, end, getLesson, markLesson, correctSession, closeStale, startCloser, tick, isReviewer, timeText };
