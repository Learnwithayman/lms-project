const User = require('../models/User');
const { calendar } = require('./scheduleController');
const { groupCode, userGroupCodes, classIsStudents, codesMatch, eventTeacherCodes, classBelongsToTeacher } = require('../utils/classMatch'); // 👪 22 Nov: sibling-safe match
const { sendMessage } = require('../utils/whatsappBot'); // ⏸️ Step 30: tell the teachers + the student group
const U = require('../utils/adminUndo'); // ↩️ Step 31: "Remove classes" can be undone; its messages wait 1 minute

// ==========================================
// ⏸️ STUDENT PAUSE (Step 3)
// ==========================================
// Full pause: status → 'paused', cycle saved (classes used / total / days left) to resume on return.
//             Future classes are removed ONLY when the admin presses the confirm button.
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
const SIGN = '*Learn With Ayman Admin Team*';
const teacherPausedMessage = (name, from, until, extended) => extended
  ? `السلام عليكم / Assalamu Alaikum 🌿\n\n⏸️ *Pause extended*\n👤 *Student:* ${name}\n${until ? `🔙 *Now paused until:* ${until}` : '🔙 *Return:* not known yet'}\n\nMore of their classes have been removed from the calendar (from ${from}). We'll let you know when they come back.\n\n${SIGN}`
  : `السلام عليكم / Assalamu Alaikum 🌿\n\n⏸️ *Student paused*\n👤 *Student:* ${name}\n📅 *Classes removed from:* ${from}${until ? `\n🔙 *Expected back:* ${until}` : ''}\n\nTheir classes have been removed from the calendar. We'll let you know when they come back.\n\n${SIGN}`;
const studentPausedMessage = (name, from, until, extended) => `السلام عليكم / Assalamu Alaikum 🌙\n\n⏸️ *${extended ? 'Pause extended' : 'Classes paused'}*\n👤 *Student:* ${name}\n\n${extended
  ? `Your pause is now extended${until ? ` until *${until}*` : ''}.`
  : `As requested, your classes are paused from *${from}*${until ? ` until *${until}*` : ''}.`} We'll be happy to welcome you back, in shā’ Allāh. Contact us anytime to resume.\n\n*Learn With Ayman Admin Team* 💚`;
const teacherAwayMessage = (name, until, extended) => `السلام عليكم / Assalamu Alaikum 🌿\n\n🧳 *${extended ? 'Student still away' : 'Student away'}*\n👤 *Student:* ${name}\n📅 *Away until:* ${until || 'further notice'}\n\nNo need to wait for them in class; their reminders are paused. We'll let you know when they're back.\n\n${SIGN}`;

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
  for (const { teacher } of list) if (await send(teacher.teacherGroupId, teacherAwayMessage(user.name, untilText(user.pause), extended))) told.push(teacher.name);
  return told;
};

// @desc    Start (or update the return date of) a pause
// @route   POST /api/users/:id/pause   body: { kind: 'full' | 'away', returnDate: 'YYYY-MM-DD' }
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
      await user.save();
      const until = untilText(user.pause) || 'not known yet';
      if (kind === 'away') { // ⏸️ Step 30: "still away until …" to the teachers
        const told = await tellAwayTeachers(user, true);
        return res.status(200).json({ message: `Return updated: ${until}. ${told.length ? `Teachers told: ${told.join(', ')}.` : 'No upcoming classes, so no teacher was messaged.'}`, user });
      }
      return res.status(200).json({ message: `Return updated: ${until}. If the pause is longer now, press "Show future classes to remove" to remove the extra classes; the teachers and the student group are told then.`, user });
    }

    const now = new Date();
    const pause = { kind, startedAt: now, returnDate: ret, returnPrecision: back.precision };

    if (kind === 'full') {
      const sub = user.subscription || {};
      pause.savedClassesUsed = sub.classesUsed || 0;
      pause.savedTotalClasses = sub.totalClassesBought || 0;
      pause.savedDaysLeft = sub.endDate ? Math.max(0, Math.ceil((new Date(sub.endDate) - now) / DAY_MS)) : 0;
      if (!user.subscription) user.subscription = {};
      user.subscription.status = 'paused';
    }

    user.pause = pause;
    await user.save();
    const until = untilText(user.pause) || 'not known yet';
    let awayNote = '';
    if (kind === 'away') { // ⏸️ Step 30: tell the teachers of the upcoming classes
      const told = await tellAwayTeachers(user, false);
      user.pause.teachersToldAt = told.length ? new Date() : undefined;
      if (told.length) await user.save();
      awayNote = told.length ? ` Teachers told: ${told.join(', ')}.` : ' No upcoming classes, so no teacher was messaged.';
    }
    res.status(200).json({
      message: kind === 'full'
        ? `⏸️ Full pause saved (return: ${until}). Cycle saved: ${pause.savedClassesUsed}/${pause.savedTotalClasses} classes used, ${pause.savedDaysLeft} days left. Next: remove the future classes; the teachers and the student group are told then.`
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
  const now = new Date();
  const until = all ? new Date(now.getTime() + 366 * DAY_MS) : (user.pause?.returnDate ? new Date(user.pause.returnDate) : new Date(now.getTime() + 90 * DAY_MS));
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

// Stop a weekly series from now on (past classes stay); a series that has not started yet is deleted
const endSeriesNow = async (seriesId) => {
  const master = (await calendar.events.get({ calendarId: CALENDAR_ID, eventId: seriesId })).data;
  if (!master || master.status === 'cancelled') return null;
  if (new Date(master.start.dateTime || master.start.date).getTime() > Date.now()) {
    await calendar.events.delete({ calendarId: CALENDAR_ID, eventId: seriesId });
    return { id: seriesId, deleted: U.snapshot(master) }; // ↩️ Step 31: to put it back
  }
  const before = { id: seriesId, recurrence: master.recurrence || [] }; // ↩️ Step 31: to put it back
  const until = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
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
    if (user.pause?.kind !== 'full') return res.status(400).json({ message: 'Classes are only removed for a Full pause.' });
    const classes = await findFutureClasses(user, { all: true }); // 28 Nov: a full pause removes ALL future classes
    res.status(200).json({ classes });
  } catch (error) {
    console.error('Error listing pause classes:', error);
    res.status(500).json({ message: 'Server error while loading the classes from Google Calendar.' });
  }
};

// @desc    Remove the confirmed future classes from Google Calendar
// @route   POST /api/users/:id/pause/remove-classes   body: { eventIds: [...] }
// @access  Admin
const removePauseClasses = async (req, res) => {
  try {
    const { eventIds } = req.body;
    if (!Array.isArray(eventIds) || !eventIds.length) return res.status(400).json({ message: 'No classes selected.' });

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'Student not found' });
    if (user.pause?.kind !== 'full') return res.status(400).json({ message: 'Classes are only removed for a Full pause.' });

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
    ctx.undo = { studentId: user._id, series: [], singles: [], count: 0, title: 'paused classes', correction: '✅ The classes continue as before; nothing is paused.', firstTell: !user.pause.teachersToldAt };
    const series = new Set(chosen.filter((c) => !c.shared && c.seriesId).map((c) => c.seriesId));
    for (const s of series) {
      try { const before = await endSeriesNow(s); if (before) ctx.undo.series.push(before); } catch (err) { console.error(`Pause: could not stop series ${s}:`, err.message); }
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

    user.pause.classesRemovedAt = new Date();
    user.pause.classesRemovedCount = (user.pause.classesRemovedCount || 0) + removed;

    // ⏸️ Step 30: tell each teacher whose classes were removed + the student group (once; a later removal = "extended")
    let note = '';
    if (removedClasses.length) {
      const extended = !!user.pause.teachersToldAt;
      const until = untilText(user.pause);
      const first = removedClasses.reduce((a, c) => (new Date(c.startTime) < new Date(a.startTime) ? c : a)).startTime;
      const told = [];
      for (const { teacher, first: tFirst } of await teachersOfClasses(removedClasses)) {
        if (await U.heldSend(ctx, teacher.teacherGroupId, teacherPausedMessage(user.name, cairoDay(tFirst), until, extended))) told.push(teacher.name);
      }
      const studentTold = await U.heldSend(ctx, user.studentGroupId, studentPausedMessage(user.name, cairoDay(first), until, extended));
      if (told.length) user.pause.teachersToldAt = new Date();
      if (studentTold) user.pause.studentToldAt = new Date();
      note = ` Teachers told: ${told.length ? told.join(', ') : 'none (no teacher found for these classes)'}. Student group: ${studentTold ? 'told' : 'NOT told (no group link saved)'}.`;
    }
    await user.save();
    const sharedNote = keptShared.length ? ` Kept ${keptShared.length} shared class(es) (they also belong to another student): ${[...new Set(keptShared.map((c) => c.title))].join(', ')}.` : '';
    ctx.undo.count = removed;
    ctx.label = `Removed ${removed} class(es) of ${user.name} for the pause`;
    const act = removed ? await U.saveAction(ctx) : { actionId: null };
    const undoNote = act.actionId ? ' Messages go out in 1 minute. ↩️ You can undo this for 10 minutes (Manage window → Recent actions).' : '';
    res.status(200).json({ message: `🗑️ Removed ${removed} class(es) from Google Calendar${series.size ? ` (${series.size} weekly series stopped)` : ''}.${failed.length ? ` ${failed.length} could not be removed.` : ''}${sharedNote}${note}${undoNote}`, removed, failed, user, actionId: act.actionId });
  } catch (error) {
    console.error('Error removing pause classes:', error);
    res.status(500).json({ message: 'Server error while removing the classes.' });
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
    if (user.pause?.kind !== 'away') return res.status(400).json({ message: 'Only an Away student\'s classes go to the makeup bank.' });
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
    if (user.pause?.kind !== 'away') return res.status(400).json({ message: 'Only an Away student\'s classes go to the makeup bank.' });

    // Safety: only classes that still belong to this student, before the return date, never a shared class
    const future = await findFutureClasses(user);
    const byId = new Map(future.map((c) => [c.id, c]));
    const chosen = eventIds.map((id) => byId.get(id)).filter(Boolean);
    const notFound = eventIds.filter((id) => !byId.has(id)).length;
    const keptShared = chosen.filter((c) => c.shared);
    const toMove = chosen.filter((c) => !c.shared);
    if (!toMove.length) return res.status(400).json({ message: keptShared.length ? 'These classes are shared with another student, so they stay on the calendar.' : 'These classes were not found any more. Load the list again.' });

    const teachers = await User.find({ role: 'teacher' }, 'name teacherGroupId legacyGroupIds');
    const expires = awayCreditExpiry(user.pause, toMove);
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
    const until = untilText(user.pause);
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

module.exports = { setPause, getPauseClasses, removePauseClasses, reactivateStudent, getAwayStudents, getAwayClasses, moveAwayToBank, awayCreditExpiry }; // 🎒 Item 12
