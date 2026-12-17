const User = require('../models/User');
const { calendar } = require('./scheduleController');
const { groupCode, userGroupCodes, classIsStudents, codesMatch, eventTeacherCodes, classBelongsToTeacher } = require('../utils/classMatch'); // 👪 22 Nov: sibling-safe match
const { sendMessage } = require('../utils/whatsappBot'); // ⏸️ Step 30: tell the teachers + the student group
const U = require('../utils/adminUndo'); // ↩️ Step 31: "Remove classes" can be undone; its messages wait 1 minute

// ==========================================
// ⏸️ STUDENT PAUSE (Step 3)
// ==========================================
// Full pause: status → 'paused', cycle saved (classes used / total / days left) to resume on return.
//             Future classes come off the calendar by themselves when the pause STARTS (⏸️ Item 24, 12 Dec);
//             the Show / Remove buttons stay as the admin's backup.
// Away:       status stays 'active'; all reminders for the student's classes are muted (cronJobs.js).
// Reactivate: admin only (never automatic). Full pause resumes the saved cycle from today.

const CALENDAR_ID = 'admin@learnwithayman.com';
const DAY_MS = 24 * 60 * 60 * 1000;

const fmtDay = (d) => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', dateStyle: 'medium' });

// ==========================================
// ⏸️ STEP 30 (28 Nov): flexible return date + messages
// ==========================================
// Return date: an exact day, a month only (stored as the 1st of that month, shown as "December 2026"), or not known.
const untilText = (p) => {
  if (!p || !p.returnDate || p.returnPrecision === 'none') return '';
  return p.returnPrecision === 'month'
    ? new Date(p.returnDate).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' })
    : fmtDay(p.returnDate);
};
const readReturn = (body) => {
  const mode = body.returnMode || (body.returnDate ? 'date' : 'none');
  if (mode === 'none') return { ret: null, precision: 'none' };
  if (mode === 'month') {
    if (!/^\d{4}-\d{2}$/.test(String(body.returnMonth || ''))) return { error: 'Please choose the return month.' };
    return { ret: new Date(`${body.returnMonth}-01T00:00:00Z`), precision: 'month' };
  }
  const ret = body.returnDate ? new Date(body.returnDate) : null;
  if (!ret || isNaN(ret)) return { error: 'Please choose a return date.' };
  return { ret, precision: 'day' };
};
const cairoDay = (d) => new Date(d).toLocaleDateString('en-US', { timeZone: 'Africa/Cairo', weekday: 'short', month: 'short', day: 'numeric' });

// ==========================================
// 📅 ITEM 15 (7 Dec): A PAUSE CAN START LATER ("from the 10th to the 20th")
// ==========================================
// From = today (or empty) → the pause starts now, exactly as before. A later From → saved as plannedPause; nothing changes
// until that day (Cairo), then startPlannedPauses() starts it as if Save was pressed that day. The class lists (remove /
// move to the makeup bank) work on the planned pause too, from its start day to the return.
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); // YYYY-MM-DD
const dayOf = (d) => new Date(d).toISOString().slice(0, 10); // a date-only value (UTC midnight) as YYYY-MM-DD
const readStart = (body) => {
  const day = String(body.startDate || '').trim();
  if (!day) return { day: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(new Date(`${day}T00:00:00Z`))) return { error: 'Please choose a valid start date.' };
  return { day };
};
// The running pause, else the planned one (null when neither)
const hasKind = (p) => !!(p && p.kind);
const pauseOf = (user) => (hasKind(user.pause) ? user.pause : hasKind(user.plannedPause) ? user.plannedPause : null);
// The moment the class lists start: now, or the planned start day at midnight Cairo when that is later
const listFrom = (user) => {
  const now = new Date();
  const p = pauseOf(user);
  if (!p || !p.startDate || hasKind(user.pause)) return now;
  const start = require('../utils/availability').zonedToUtc(dayOf(p.startDate), '00:00', 'Africa/Cairo');
  return start && start > now ? start : now;
};
const fromText = (p) => (p && p.startDate ? fmtDay(p.startDate) : '');
const SIGN = '*Learn With Ayman Admin Team*';
const teacherPausedMessage = (name, from, until, extended) => extended
  ? `السلام عليكم / Assalamu Alaikum 🌿\n\n⏸️ *Pause extended*\n👤 *Student:* ${name}\n${until ? `🔙 *Now paused until:* ${until}` : '🔙 *Return:* not known yet'}\n\nMore of their classes have been removed from the calendar (from ${from}). We'll let you know when they come back.\n\n${SIGN}`
  : `السلام عليكم / Assalamu Alaikum 🌿\n\n⏸️ *Student paused*\n👤 *Student:* ${name}\n📅 *Classes removed from:* ${from}${until ? `\n🔙 *Expected back:* ${until}` : ''}\n\nTheir classes have been removed from the calendar. We'll let you know when they come back.\n\n${SIGN}`;
const studentPausedMessage = (name, from, until, extended) => `السلام عليكم / Assalamu Alaikum 🌙\n\n⏸️ *${extended ? 'Pause extended' : 'Classes paused'}*\n👤 *Student:* ${name}\n\n${extended
  ? `Your pause is now extended${until ? ` until *${until}*` : ''}.`
  : `As requested, your classes are paused from *${from}*${until ? ` until *${until}*` : ''}.`} We'll be happy to welcome you back, in shā’ Allāh. Contact us anytime to resume.\n\n*Learn With Ayman Admin Team* 💚`;
const teacherAwayMessage = (name, until, extended, from) => `السلام عليكم / Assalamu Alaikum 🌿\n\n🧳 *${extended ? 'Student still away' : 'Student away'}*\n👤 *Student:* ${name}${from ? `\n📅 *Away from:* ${from}` : ''}\n📅 *Away until:* ${until || 'further notice'}\n\nNo need to wait for them in class; their reminders are paused. We'll let you know when they're back.\n\n${SIGN}`;

// The teachers of a list of classes (each with teacherCodes): [{ teacher, first }]
const teachersOfClasses = async (classes) => {
  const teachers = await User.find({ role: 'teacher' }, 'name teacherGroupId legacyGroupIds');
  const out = new Map();
  for (const c of classes) {
    const t = teachers.find((x) => classBelongsToTeacher(c.teacherCodes || [], x));
    if (!t) continue;
    const k = String(t._id);
    if (!out.has(k) || new Date(c.startTime) < new Date(out.get(k).first)) out.set(k, { teacher: t, first: c.startTime });
  }
  return [...out.values()];
};
const send = async (target, text) => {
  if (!target || !String(target).trim()) return false;
  try { await sendMessage(String(target).trim(), text); return true; } catch (e) { console.error('Pause message failed:', e.message); return false; }
};
// Away (new or extended): tell the teachers of the student's upcoming classes
const tellAwayTeachers = async (user, extended) => {
  const classes = await findFutureClasses(user);
  const list = await teachersOfClasses(classes);
  const told = [];
  const p = pauseOf(user); // 📅 Item 15: a planned Away says "from"
  for (const { teacher } of list) if (await send(teacher.teacherGroupId, teacherAwayMessage(user.name, untilText(p), extended, hasKind(user.pause) ? '' : fromText(p)))) told.push(teacher.name);
  return told;
};

// Start a pause on the student now (saved by the caller). Full: the cycle is saved and the subscription paused.
// 📅 Item 15: carry = the planned pause it comes from (its start day, classes already removed, people already told).
const startPauseNow = (user, { kind, ret, precision, carry = {} }) => {
  const now = new Date();
  const pause = {
    kind, startedAt: now, returnDate: ret, returnPrecision: precision,
    startDate: carry.startDate, classesRemovedAt: carry.classesRemovedAt, classesRemovedCount: carry.classesRemovedCount,
    teachersToldAt: carry.teachersToldAt, studentToldAt: carry.studentToldAt
  };
  if (kind === 'full') {
    const sub = user.subscription || {};
    pause.savedClassesUsed = sub.classesUsed || 0;
    pause.savedTotalClasses = sub.totalClassesBought || 0;
    pause.savedDaysLeft = sub.endDate ? Math.max(0, Math.ceil((new Date(sub.endDate) - now) / DAY_MS)) : 0;
    if (!user.subscription) user.subscription = {};
    user.subscription.status = 'paused';
  }
  user.pause = pause;
  user.plannedPause = undefined;
  return user.pause;
};

// @desc    Start (or update the return date of) a pause
// @route   POST /api/users/:id/pause   body: { kind: 'full' | 'away', returnDate: 'YYYY-MM-DD', startDate: 'YYYY-MM-DD' (📅 Item 15, optional) }
// @access  Admin
const setPause = async (req, res) => {
  try {
    const { kind } = req.body;
    if (!['full', 'away'].includes(kind)) return res.status(400).json({ message: 'Choose Full pause or Away.' });
    const back = readReturn(req.body); // ⏸️ Step 30: exact date / month only / not known
    if (back.error) return res.status(400).json({ message: back.error });
    const ret = back.ret;

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Student not found' });

    // Already paused: only the return date can change (to switch kind, reactivate first)
    if (user.pause && user.pause.kind) {
      if (user.pause.kind !== kind) {
        return res.status(400).json({ message: 'This student is already paused with a different kind. Reactivate first, then pause again.' });
      }
      user.pause.returnDate = ret;
      user.pause.returnPrecision = back.precision;
      user.pause.adminAlertSentAt = undefined;
      user.pause.studentWelcomeSentAt = undefined;
      user.pause.soonAlertSentAt = undefined; // 🔙 Item 39: a new return date gets its own 3-day heads-up
      await user.save();
      const until = untilText(user.pause) || 'not known yet';
      if (kind === 'away') { // ⏸️ Step 30: "still away until …" to the teachers
        const told = await tellAwayTeachers(user, true);
        return res.status(200).json({ message: `Return updated: ${until}. ${told.length ? `Teachers told: ${told.join(', ')}.` : 'No upcoming classes, so no teacher was messaged.'}`, user });
      }
      // ⏸️ Item 24 (12 Dec): pressing Save again on a Full pause also removes any classes still left
      const again = await autoRemoveClasses(user, req);
      return res.status(200).json({ message: `Return updated: ${until}.${again.text}`, user });
    }

    // 📅 Item 15: a planned pause of the other kind must be cancelled first
    const planned = hasKind(user.plannedPause) ? user.plannedPause : null;
    if (planned && planned.kind !== kind) {
      return res.status(400).json({ message: `A ${planned.kind === 'full' ? 'Full pause' : 'Away'} is already planned for this student. Cancel the planned pause first.` });
    }

    // 📅 Item 15: a later From → a PLANNED pause; nothing changes until that day
    const start = readStart(req.body);
    if (start.error) return res.status(400).json({ message: start.error });
    if (start.day && start.day > cairoToday()) {
      if (ret && back.precision !== 'none' && dayOf(ret) <= start.day) {
        return res.status(400).json({ message: 'The return must be after the start date.' });
      }
      const wasPlanned = !!planned;
      const keep = planned || {};
      user.plannedPause = {
        kind,
        startDate: new Date(`${start.day}T00:00:00Z`),
        returnDate: ret,
        returnPrecision: back.precision,
        savedAt: keep.savedAt || new Date(),
        classesRemovedAt: keep.classesRemovedAt,
        classesRemovedCount: keep.classesRemovedCount,
        teachersToldAt: keep.teachersToldAt,
        studentToldAt: keep.studentToldAt
      };
      await user.save();
      const until = untilText(user.plannedPause) || 'not known yet';
      let awayNote = '';
      if (kind === 'away') { // the teachers of the classes in that time are told now: "away from … until …"
        const told = await tellAwayTeachers(user, wasPlanned);
        if (told.length) { user.plannedPause.teachersToldAt = new Date(); await user.save(); }
        awayNote = told.length ? ` Teachers told: ${told.join(', ')}.` : ' No classes in that time, so no teacher was messaged.';
      }
      return res.status(200).json({
        message: `📅 ${kind === 'full' ? 'Full pause' : 'Away'} planned from ${fmtDay(user.plannedPause.startDate)} (return: ${until}). Nothing changes until then; it starts by itself that day.${awayNote}` +
          (kind === 'full' ? ' ⏸️ Item 24: the classes come off the calendar by themselves on that day (teacher(s) + student group told then); you can also remove them now ("Show future classes to remove").' : ' You can move the classes of that time to the makeup bank now.'),
        user
      });
    }

    // Starts today (as before). A planned pause of the same kind starts now, keeping what was already done for it.
    const pause = startPauseNow(user, { kind, ret, precision: back.precision, carry: planned || {} });
    await user.save();
    const until = untilText(user.pause) || 'not known yet';
    let awayNote = '';
    if (kind === 'away' && !pause.teachersToldAt) { // ⏸️ Step 30: tell the teachers of the upcoming classes
      const told = await tellAwayTeachers(user, false);
      user.pause.teachersToldAt = told.length ? new Date() : undefined;
      if (told.length) await user.save();
      awayNote = told.length ? ` Teachers told: ${told.join(', ')}.` : ' No upcoming classes, so no teacher was messaged.';
    }
    // ⏸️ Item 24 (12 Dec): a Full pause starting today takes the future classes off the calendar now
    const fullNote = kind === 'full' ? (await autoRemoveClasses(user, req)).text : '';
    res.status(200).json({
      message: kind === 'full'
        ? `⏸️ Full pause saved (return: ${until}). Cycle saved: ${pause.savedClassesUsed}/${pause.savedTotalClasses} classes used, ${pause.savedDaysLeft} days left.${fullNote}`
        : `🧳 Away saved (return: ${until}). All reminders for this student are muted.${awayNote}`,
      user
    });
  } catch (error) {
    console.error('Error saving pause:', error);
    res.status(500).json({ message: 'Server error while saving the pause.' });
  }
};

// Student's future classes. Away: until the return date (or 90 days). Full pause (all: true): ALL future classes,
// up to a year ahead (28 Nov, Ayman: a full pause removes every class; a new time is booked when they are back).
// Every calendar page is read (before, only the first 250 events, about 3½ weeks, were checked).
// shared = the class also belongs to another student (e.g. "Celia Dahir  Saber Dahir"): never removed by the pause.
const findFutureClasses = async (user, { all = false } = {}) => {
  const now = listFrom(user); // 📅 Item 15: a planned pause lists from its start day
  const p = pauseOf(user);
  const until = all ? new Date(now.getTime() + 366 * DAY_MS) : (p?.returnDate ? new Date(p.returnDate) : new Date(now.getTime() + 90 * DAY_MS));
  const items = [];
  let pageToken;
  do {
    const response = await calendar.events.list({
      calendarId: CALENDAR_ID,
      timeMin: now.toISOString(),
      timeMax: until.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 2500,
      pageToken
    });
    items.push(...(response.data.items || []));
    pageToken = response.data.nextPageToken;
  } while (pageToken);
  const students = await User.find({ role: 'student' }, 'name studentGroupId legacyGroupIds whatsappGroupId'); // 👪 siblings sharing one link
  return items
    .filter((event) => classIsStudents(event, user, students))
    .map((event) => ({
      id: event.id,
      title: event.summary,
      startTime: event.start.dateTime || event.start.date,
      teacherCodes: eventTeacherCodes(event),
      seriesId: event.recurringEventId || null,
      body: { summary: event.summary, description: event.description, location: event.location, colorId: event.colorId, start: event.start, end: event.end }, // ↩️ Step 31
      shared: students.some((o) => String(o._id) !== String(user._id) && classIsStudents(event, o, students))
    }));
};

// Stop a weekly series from `from` on (now, or 📅 Item 15: the planned start day); earlier classes stay. A series that
// has not started by then is deleted.
const endSeriesNow = async (seriesId, from = new Date()) => {
  const master = (await calendar.events.get({ calendarId: CALENDAR_ID, eventId: seriesId })).data;
  if (!master || master.status === 'cancelled') return null;
  if (new Date(master.start.dateTime || master.start.date).getTime() >= new Date(from).getTime()) {
    await calendar.events.delete({ calendarId: CALENDAR_ID, eventId: seriesId });
    return { id: seriesId, deleted: U.snapshot(master) }; // ↩️ Step 31: to put it back
  }
  const before = { id: seriesId, recurrence: master.recurrence || [] }; // ↩️ Step 31: to put it back
  const until = new Date(new Date(from).getTime() - 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const recurrence = (master.recurrence || []).map((line) => (/^RRULE:/i.test(line)
    ? `${line.replace(/;(UNTIL|COUNT)=[^;]*/gi, '')};UNTIL=${until}`
    : line));
  await calendar.events.patch({ calendarId: CALENDAR_ID, eventId: seriesId, requestBody: { recurrence } });
  return before;
};

// @desc    List the student's future classes during a full pause (for the confirm button)
// @route   GET /api/users/:id/pause/classes
// @access  Admin
const getPauseClasses = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Student not found' });
    if (pauseOf(user)?.kind !== 'full') return res.status(400).json({ message: 'Classes are only removed for a Full pause.' }); // 📅 Item 15: or a planned one
    const classes = await findFutureClasses(user, { all: true }); // 28 Nov: a full pause removes ALL future classes
    res.status(200).json({ classes });
  } catch (error) {
    console.error('Error listing pause classes:', error);
    res.status(500).json({ message: 'Server error while loading the classes from Google Calendar.' });
  }
};

// ==========================================
// ⏸️ ITEM 24 (12 Dec): THE WORK OF "REMOVE CLASSES", USED BY THE BUTTON AND BY THE PAUSE ITSELF
// ==========================================
// Takes the chosen classes off Google Calendar (weekly series stopped, classes shared with another student kept),
// tells each teacher + the student group (held 1 minute) and saves the counts on the pause. 10-minute undo.
// req = the admin's request (null when a cron starts the pause: then the action has no admin name).
const doRemoveClasses = async (user, eventIds, req) => {
  // Safety: only classes that still belong to this student (never a class shared with another student)
  const future = await findFutureClasses(user, { all: true });
  const byId = new Map(future.map((c) => [c.id, c]));
  let removed = 0;
  const failed = [];
  const keptShared = [];
  const removedClasses = []; // ⏸️ Step 30: to tell their teachers
  const chosen = eventIds.map((id) => byId.get(id)).filter(Boolean);
  eventIds.filter((id) => !byId.has(id)).forEach((id) => failed.push(id));
  // 28 Nov: weekly series are stopped from now on (so no class comes back later), single classes are deleted
  const ctx = U.newAction(req, 'pause-remove', { student: user }); // ↩️ Step 31
  ctx.undo = { studentId: user._id, series: [], singles: [], count: 0, title: 'paused classes', correction: '✅ The classes continue as before; nothing is paused.', firstTell: !pauseOf(user).teachersToldAt };
  const P = pauseOf(user); // 📅 Item 15: the running pause, or the planned one
  const from = listFrom(user);
  const series = new Set(chosen.filter((c) => !c.shared && c.seriesId).map((c) => c.seriesId));
  for (const s of series) {
    try { const before = await endSeriesNow(s, from); if (before) ctx.undo.series.push(before); } catch (err) { console.error(`Pause: could not stop series ${s}:`, err.message); }
  }
  for (const c of chosen) {
    if (c.shared) { keptShared.push(c); continue; }
    try {
      await calendar.events.delete({ calendarId: CALENDAR_ID, eventId: c.id });
      ctx.undo.singles.push({ id: c.id, recurringEventId: c.seriesId, body: c.body }); // deleted on its own: put back on undo
    } catch (err) {
      const code = err && (err.code || (err.response && err.response.status));
      if (code !== 404 && code !== 410) { // 404 / 410 = already gone with its stopped series
        console.error(`Pause: could not delete event ${c.id}:`, err.message);
        failed.push(c.id);
        continue;
      }
    }
    removed++;
    removedClasses.push(c);
  }

  P.classesRemovedAt = new Date();
  P.classesRemovedCount = (P.classesRemovedCount || 0) + removed;

  // ⏸️ Step 30: tell each teacher whose classes were removed + the student group (once; a later removal = "extended")
  let note = '';
  if (removedClasses.length) {
    const extended = !!P.teachersToldAt;
    const until = untilText(P);
    const first = removedClasses.reduce((a, c) => (new Date(c.startTime) < new Date(a.startTime) ? c : a)).startTime;
    const told = [];
    for (const { teacher, first: tFirst } of await teachersOfClasses(removedClasses)) {
      if (await U.heldSend(ctx, teacher.teacherGroupId, teacherPausedMessage(user.name, cairoDay(tFirst), until, extended))) told.push(teacher.name);
    }
    const studentTold = await U.heldSend(ctx, user.studentGroupId, studentPausedMessage(user.name, cairoDay(first), until, extended));
    if (told.length) P.teachersToldAt = new Date();
    if (studentTold) P.studentToldAt = new Date();
    note = ` Teachers told: ${told.length ? told.join(', ') : 'none (no teacher found for these classes)'}. Student group: ${studentTold ? 'told' : 'NOT told (no group link saved)'}.`;
  }
  await user.save();
  const sharedNote = keptShared.length ? ` Kept ${keptShared.length} shared class(es) (they also belong to another student): ${[...new Set(keptShared.map((c) => c.title))].join(', ')}.` : '';
  ctx.undo.count = removed;
  ctx.label = `Removed ${removed} class(es) of ${user.name} for the pause`;
  const act = removed ? await U.saveAction(ctx) : { actionId: null };
  return { removed, failed, keptShared, seriesStopped: series.size, note, sharedNote, actionId: act.actionId };
};

// @desc    Remove the confirmed future classes from Google Calendar (the admin's backup buttons)
// @route   POST /api/users/:id/pause/remove-classes   body: { eventIds: [...] }
// @access  Admin
const removePauseClasses = async (req, res) => {
  try {
    const { eventIds } = req.body;
    if (!Array.isArray(eventIds) || !eventIds.length) return res.status(400).json({ message: 'No classes selected.' });

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Student not found' });
    if (pauseOf(user)?.kind !== 'full') return res.status(400).json({ message: 'Classes are only removed for a Full pause.' }); // 📅 Item 15: or a planned one

    const r = await doRemoveClasses(user, eventIds, req);
    const undoNote = r.actionId ? ' Messages go out in 1 minute. ↩️ You can undo this for 10 minutes (Manage window → Recent actions).' : '';
    res.status(200).json({ message: `🗑️ Removed ${r.removed} class(es) from Google Calendar${r.seriesStopped ? ` (${r.seriesStopped} weekly series stopped)` : ''}.${r.failed.length ? ` ${r.failed.length} could not be removed.` : ''}${r.sharedNote}${r.note}${undoNote}`, removed: r.removed, failed: r.failed, user, actionId: r.actionId });
  } catch (error) {
    console.error('Error removing pause classes:', error);
    res.status(500).json({ message: 'Server error while removing the classes.' });
  }
};

// ⏸️ Item 24: when a Full pause STARTS, every future class comes off by itself — no button needed. If Google Calendar
// does not answer, the pause is still saved and the admin is told; the old "Show / Remove" buttons stay as the backup.
const autoRemoveClasses = async (user, req = null) => {
  try {
    const classes = await findFutureClasses(user, { all: true });
    if (!classes.length) return { ok: true, removed: 0, text: ' No future classes were on the calendar.' };
    const r = await doRemoveClasses(user, classes.map((c) => c.id), req);
    const undoNote = r.actionId ? ' Messages go out in 1 minute. ↩️ You can undo this for 10 minutes (Manage window → Recent actions).' : '';
    return { ok: true, removed: r.removed, text: ` 🗑️ ${r.removed} class(es) removed from Google Calendar${r.seriesStopped ? ` (${r.seriesStopped} weekly series stopped)` : ''}.${r.failed.length ? ` ${r.failed.length} could not be removed.` : ''}${r.sharedNote}${r.note}${undoNote}` };
  } catch (error) {
    console.error(`⏸️ Item 24: could not remove the classes of ${user.name}:`, error.message);
    return { ok: false, removed: 0, text: ' ⚠️ Google Calendar did not answer, so the classes were NOT removed. The pause IS saved: please remove them by hand with "Show future classes to remove".' };
  }
};

// ==========================================
// 🎒 ITEM 12 (7 Dec): AWAY → THE MAKEUP BANK
// ==========================================
// An Away student keeps paying, so their classes until the return date can be moved into the makeup bank:
// each chosen class comes off Google Calendar (only that one class: a weekly series goes on after the return)
// and becomes one makeup with the same teacher and length. The makeups last 90 days from the return date
// (no return date: from the last moved class). Teachers and the student group are told; 10-minute undo.
const AWAY_CREDIT_DAYS = 90;
const awayCreditExpiry = (pause, classes) => {
  const known = pause && pause.returnDate && pause.returnPrecision !== 'none';
  const base = known ? new Date(pause.returnDate).getTime() : Math.max(...classes.map((c) => new Date(c.startTime).getTime()));
  return new Date(base + AWAY_CREDIT_DAYS * DAY_MS);
};
const classMinutes = (c) => {
  const s = new Date(c.body?.start?.dateTime || c.body?.start?.date || c.startTime).getTime();
  const e = new Date(c.body?.end?.dateTime || c.body?.end?.date || s + 60 * 60 * 1000).getTime();
  return Math.max(15, Math.round((e - s) / 60000));
};
const teacherBankMessage = (studentName, dates, untilWords) => `السلام عليكم / Assalamu Alaikum 🌿\n\n🎒 *Classes moved to the makeup bank*\n👤 *Student:* ${studentName}\n📅 *Away until:* ${untilWords || 'further notice'}\n\nThese classes are removed from your schedule (Cairo time):\n${dates.map((d) => `• ${d}`).join('\n')}\n\nThe student will book makeup classes from your free hours when they are back.\n\n${SIGN}`;
const studentBankMessage = (studentName, count, expires) => `السلام عليكم / Assalamu Alaikum 🌿\n\n🎒 *Your classes are saved*\n👤 *Student:* ${studentName}\n\nWhile you are away, *${count} class${count === 1 ? '' : 'es'}* ${count === 1 ? 'is' : 'are'} saved in your makeup bank, so nothing is lost.\nWhen you are back, book them from your dashboard (📅 Makeup classes) before *${fmtDay(expires)}*.\n\n${SIGN}`;

// @desc    The Away student's classes until the return date (or the next 90 days), to choose what goes to the bank
// @route   GET /api/users/:id/pause/away-classes
// @access  Admin
const getAwayClasses = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Student not found' });
    if (pauseOf(user)?.kind !== 'away') return res.status(400).json({ message: 'Only an Away student\'s classes go to the makeup bank.' }); // 📅 Item 15: or a planned one
    const classes = await findFutureClasses(user);
    res.status(200).json({ classes });
  } catch (error) {
    console.error('Error listing away classes:', error);
    res.status(500).json({ message: 'Server error while loading the classes from Google Calendar.' });
  }
};

// @desc    Move the chosen classes of an Away student into the makeup bank
// @route   POST /api/users/:id/pause/away-to-bank   body: { eventIds: [...] }
// @access  Admin
const moveAwayToBank = async (req, res) => {
  try {
    const { eventIds } = req.body;
    if (!Array.isArray(eventIds) || !eventIds.length) return res.status(400).json({ message: 'No classes selected.' });
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Student not found' });
    if (pauseOf(user)?.kind !== 'away') return res.status(400).json({ message: 'Only an Away student\'s classes go to the makeup bank.' }); // 📅 Item 15: or a planned one

    // Safety: only classes that still belong to this student, before the return date, never a shared class
    const future = await findFutureClasses(user);
    const byId = new Map(future.map((c) => [c.id, c]));
    const chosen = eventIds.map((id) => byId.get(id)).filter(Boolean);
    const notFound = eventIds.filter((id) => !byId.has(id)).length;
    const keptShared = chosen.filter((c) => c.shared);
    const toMove = chosen.filter((c) => !c.shared);
    if (!toMove.length) return res.status(400).json({ message: keptShared.length ? 'These classes are shared with another student, so they stay on the calendar.' : 'These classes were not found any more. Load the list again.' });

    const teachers = await User.find({ role: 'teacher' }, 'name teacherGroupId legacyGroupIds');
    const expires = awayCreditExpiry(pauseOf(user), toMove);
    const ctx = U.newAction(req, 'away-bank', { student: user });
    ctx.undo = { studentId: user._id, singles: [], creditIds: [], count: 0, title: 'classes moved to the makeup bank', correction: '✅ The classes stay on the calendar as before; nothing was moved to the makeup bank.' };
    const moved = [];
    let failed = notFound;
    for (const c of toMove) {
      try {
        await calendar.events.delete({ calendarId: CALENDAR_ID, eventId: c.id }); // this class only; a weekly series goes on
      } catch (err) {
        const code = err && (err.code || (err.response && err.response.status));
        if (code !== 404 && code !== 410) { console.error(`Away bank: could not remove ${c.id}:`, err.message); failed++; continue; }
      }
      ctx.undo.singles.push({ id: c.id, recurringEventId: c.seriesId, body: c.body });
      const teacher = teachers.find((t) => classBelongsToTeacher(c.teacherCodes || [], t)) || null;
      user.makeupBank.push({
        originalClassDate: new Date(c.startTime),
        expirationDate: expires,
        reason: 'Student away (class moved to the makeup bank)',
        isUsed: false,
        source: 'away',
        teacher: teacher ? teacher._id : undefined,
        teacherName: teacher ? teacher.name : undefined,
        durationMinutes: classMinutes(c),
        template: { summary: c.body?.summary || '', description: c.body?.description || '', timeZone: c.body?.start?.timeZone || 'Africa/Cairo', location: c.body?.location || '', colorId: c.body?.colorId || '' }
      });
      ctx.undo.creditIds.push(user.makeupBank[user.makeupBank.length - 1]._id);
      moved.push({ ...c, teacher });
    }
    if (!moved.length) return res.status(502).json({ message: 'Google Calendar did not answer: nothing was moved. Please try again.' });
    await user.save();

    // Messages (held 1 minute, so an undo stops them): each teacher with their dates, and the student group once
    const until = untilText(pauseOf(user));
    const told = [];
    const byTeacher = new Map();
    moved.filter((c) => c.teacher).forEach((c) => {
      const k = String(c.teacher._id);
      if (!byTeacher.has(k)) byTeacher.set(k, { teacher: c.teacher, dates: [] });
      byTeacher.get(k).dates.push(`${cairoDay(c.startTime)}, ${new Date(c.startTime).toLocaleTimeString('en-US', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' })}`);
    });
    ctx.undo.teacherTargets = [];
    for (const { teacher, dates } of byTeacher.values()) {
      if (await U.heldSend(ctx, teacher.teacherGroupId, teacherBankMessage(user.name, dates, until))) { told.push(teacher.name); ctx.undo.teacherTargets.push(String(teacher.teacherGroupId).trim()); }
    }
    const studentTold = await U.heldSend(ctx, user.studentGroupId, studentBankMessage(user.name, moved.length, expires));

    ctx.undo.count = moved.length;
    ctx.label = `Moved ${moved.length} class(es) of ${user.name} to the makeup bank (away)`;
    const act = await U.saveAction(ctx);
    const noTeacher = moved.filter((c) => !c.teacher).length;
    res.status(200).json({
      message: `🎒 Moved ${moved.length} class(es) to the makeup bank. The makeups last until ${fmtDay(expires)}.` +
        `${failed ? ` ${failed} could not be moved.` : ''}` +
        `${keptShared.length ? ` Kept ${keptShared.length} shared class(es) (they also belong to another student).` : ''}` +
        `${noTeacher ? ` ${noTeacher} class(es) have no teacher found: those makeups can be booked with any teacher.` : ''}` +
        ` Teachers told: ${told.length ? told.join(', ') : 'none'}. Student group: ${studentTold ? 'told' : 'NOT told (no group link saved)'}.` +
        `${act.actionId ? ' Messages go out in 1 minute. ↩️ You can undo this for 10 minutes (Manage window → Recent actions).' : ''}`,
      moved: moved.length, user, actionId: act.actionId
    });
  } catch (error) {
    console.error('Error moving away classes to the makeup bank:', error);
    res.status(500).json({ message: 'Server error while moving the classes to the makeup bank.' });
  }
};

// ==========================================
// 📅 ITEM 15 (7 Dec): planned pauses start on their day; a planned pause can be cancelled
// ==========================================
const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

// Every planned pause whose start day (Cairo) has come starts now, exactly like Save Pause. Run every hour.
const startPlannedPauses = async () => {
  const today = cairoToday();
  const due = (await User.find({ 'plannedPause.kind': { $in: ['full', 'away'] } }))
    .filter((u) => u.plannedPause.startDate && dayOf(u.plannedPause.startDate) <= today);
  const started = [];
  for (const user of due) {
    try {
      if (hasKind(user.pause)) { // the admin paused them by hand meanwhile: the plan is not needed any more
        user.plannedPause = undefined;
        await user.save();
        continue;
      }
      const p = user.plannedPause;
      const pause = startPauseNow(user, { kind: p.kind, ret: p.returnDate, precision: p.returnPrecision, carry: p });
      await user.save();
      started.push(user.name);
      // ⏸️ Item 24 (12 Dec): on its start day a planned Full pause removes the classes itself; the result goes in this message
      const classNote = pause.kind === 'full' ? (await autoRemoveClasses(user)).text : '';
      await send(ADMIN_GROUP_TARGET, `السلام عليكم\n\n${pause.kind === 'full' ? '⏸️ *Planned full pause started*' : '🧳 *Planned Away started*'}\n👤 *Student:* ${user.name}\n🔙 *Return:* ${untilText(pause) || 'not known yet'}${pause.kind === 'full' ? `\n💾 *Cycle saved:* ${pause.savedClassesUsed}/${pause.savedTotalClasses} classes used, ${pause.savedDaysLeft} days left` : '\n🔕 Their reminders are muted from today.'}${classNote ? `\n\n${classNote.trim()}` : ''}`);
    } catch (error) {
      console.error(`📅 Could not start the planned pause of ${user.name}:`, error.message);
    }
  }
  if (started.length) console.log(`📅 Planned pauses started: ${started.join(', ')}`);
  return started;
};

// @desc    Cancel a planned pause (before its start day). Classes already removed / moved stay as they are.
// @route   POST /api/users/:id/pause/cancel-planned
// @access  Admin
const cancelPlannedPause = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Student not found' });
    if (!hasKind(user.plannedPause)) return res.status(400).json({ message: 'This student has no planned pause.' });
    const p = user.plannedPause;
    const words = `${p.kind === 'full' ? 'Full pause' : 'Away'} from ${fmtDay(p.startDate)}`;
    // the teachers told about a planned Away are told it is off (before the plan is removed, so the same classes are found)
    const told = [];
    if (p.kind === 'away' && p.teachersToldAt) {
      for (const { teacher } of await teachersOfClasses(await findFutureClasses(user))) {
        if (await send(teacher.teacherGroupId, `السلام عليكم / Assalamu Alaikum 🌿\n\n✅ *Plans changed*\n👤 *Student:* ${user.name}\n\nThey are NOT going away after all (planned from ${fmtDay(p.startDate)}). Their classes go on as normal.\n\n${SIGN}`)) told.push(teacher.name);
      }
    }
    const removed = p.classesRemovedCount || 0;
    user.plannedPause = undefined;
    await user.save();
    res.status(200).json({
      message: `Cancelled the planned ${words}.${told.length ? ` Teachers told: ${told.join(', ')}.` : ''}${removed ? ` ${removed} class(es) already removed stay as they are: book them again by hand if needed.` : ''}${p.kind === 'away' ? ' Classes already moved to the makeup bank (if any) stay there.' : ''}`,
      user
    });
  } catch (error) {
    console.error('Error cancelling a planned pause:', error);
    res.status(500).json({ message: 'Server error while cancelling the planned pause.' });
  }
};

// @desc    Reactivate a paused / away student (admin only, never automatic)
// @route   POST /api/users/:id/reactivate
// @access  Admin
const reactivateStudent = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Student not found' });
    if (!user.pause?.kind) return res.status(400).json({ message: 'This student is not paused.' });

    let message = '✅ Student is back. Reminders are on again.';
    if (user.pause.kind === 'full') {
      // Resume the cycle where it stopped
      const now = new Date();
      if (!user.subscription) user.subscription = {};
      user.subscription.status = 'active';
      user.subscription.startDate = now;
      user.subscription.endDate = new Date(now.getTime() + (user.pause.savedDaysLeft || 0) * DAY_MS);
      user.subscription.classesUsed = user.pause.savedClassesUsed || 0;
      user.subscription.totalClassesBought = user.pause.savedTotalClasses || 0;
      message = `✅ Reactivated. Cycle resumed: ${user.subscription.classesUsed}/${user.subscription.totalClassesBought} classes used, ends ${fmtDay(user.subscription.endDate)}. Please confirm the schedule in Google Calendar.`;
    }

    user.pause = undefined;
    await user.save();
    res.status(200).json({ message, user });
  } catch (error) {
    console.error('Error reactivating student:', error);
    res.status(500).json({ message: 'Server error while reactivating.' });
  }
};

// @desc    Paused / away students (so teachers see "Student away until…" on their classes)
// @route   GET /api/schedule/away-students
// @access  Teacher
const getAwayStudents = async (req, res) => {
  try {
    const users = await User.find({ 'pause.kind': { $in: ['full', 'away'] } }, 'name studentGroupId legacyGroupIds pause');
    // 👪 25 Nov (Step 24): brothers / sisters on ONE link (Jouri + Oday): the dashboard banner must also find the name
    const students = users.length ? await User.find({ role: 'student' }, 'name studentGroupId legacyGroupIds') : [];
    const sharesLink = (u) => {
      const mine = userGroupCodes(u, 'studentGroupId');
      return mine.length > 0 && students.some((o) => String(o._id) !== String(u._id) && codesMatch(userGroupCodes(o, 'studentGroupId'), mine));
    };
    res.status(200).json(users.map((u) => ({
      name: u.name,
      code: groupCode(u.studentGroupId),
      codes: userGroupCodes(u, 'studentGroupId'), // 🔗 invite link code + old IDs
      kind: u.pause.kind,
      returnDate: u.pause.returnDate,
      returnText: untilText(u.pause), // ⏸️ Step 30: "Dec 15, 2026" / "December 2026" / '' (not known)
      shared: sharesLink(u)// true → the class must also name this student
    })));
  } catch (error) {
    console.error('Error loading away students:', error);
    res.status(500).json({ message: 'Server error while loading away students.' });
  }
};

// ==========================================
// 🔙 ITEM 39 (18 Dec): the Returning students page
// ==========================================
// Every paused / away student, and every pause planned ahead, with the return date and the days left (Cairo days).
// @route   GET /api/users/returning
// @access  Admin
const daysBetween = (fromDay, toDay) => Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86400000);
const getReturningStudents = async (req, res) => {
  try {
    const users = await User.find({ role: 'student', $or: [{ 'pause.kind': { $in: ['full', 'away'] } }, { 'plannedPause.kind': { $in: ['full', 'away'] } }] },
      'name pause plannedPause').lean();
    const today = cairoToday();
    const rows = users.map((u) => {
      const planned = !(u.pause && u.pause.kind);
      const p = planned ? u.plannedPause : u.pause;
      const known = !!p.returnDate && p.returnPrecision !== 'none';
      return {
        _id: String(u._id),
        name: u.name,
        kind: p.kind,
        planned,
        since: planned ? p.startDate || null : p.startedAt || null,
        returnDate: known ? p.returnDate : null,
        precision: known ? p.returnPrecision || 'day' : 'none',
        returnText: untilText(p) || '',
        daysLeft: known ? daysBetween(today, dayOf(p.returnDate)) : null,
        savedClasses: !planned && p.kind === 'full' ? Math.max(0, (p.savedTotalClasses || 0) - (p.savedClassesUsed || 0)) : null,
        soonAlertSentAt: planned ? null : p.soonAlertSentAt || null,
        adminAlertSentAt: planned ? null : p.adminAlertSentAt || null
      };
    }).sort((a, b) => (a.daysLeft === null) - (b.daysLeft === null) || (a.daysLeft || 0) - (b.daysLeft || 0) || a.name.localeCompare(b.name));
    res.status(200).json({ today, students: rows });
  } catch (error) {
    console.error('Error loading returning students:', error);
    res.status(500).json({ message: 'Server error while loading the returning students.' });
  }
};

module.exports = { getReturningStudents, setPause, getPauseClasses, removePauseClasses, reactivateStudent, getAwayStudents, getAwayClasses, moveAwayToBank, awayCreditExpiry, startPlannedPauses, cancelPlannedPause, endSeriesNow }; // 🎒 Item 12 · 📅 Item 15 · 📅 Item 21 (endSeriesNow)
