// ↩️ STEP 31 (28 Nov): UNDO FOR ADMIN ACTIONS
// Every admin action (postpone, move, cancel, add credit, book, remove classes on a pause) is saved with what is needed
// to reverse it, and can be undone for UNDO_MS. Its WhatsApp messages wait 1 minute first (whatsappBot.sendMessageHeld):
// - Undo within that minute: everything goes back and NO message is sent.
// - Undo later: everything goes back and the groups that already got the message get a short correction.
const mongoose = require('mongoose');
const AdminAction = require('../models/AdminAction');
const User = require('../models/User');
const ClassSession = require('../models/ClassSession');
const ClassChange = require('../models/ClassChange');
const QueuedMessage = require('../models/QueuedMessage');
const { sendMessage, sendMessageHeld, cancelHeld } = require('./whatsappBot');

const UNDO_MS = 10 * 60 * 1000;
const A = () => require('./availability'); // loaded when used (availability loads scheduleController)

class UndoError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// A new action context; messages sent through it are held, and its targets remembered
const newAction = (req, kind, { student = null, label = '' } = {}) => ({
  id: new mongoose.Types.ObjectId(),
  kind,
  by: req && req.user ? req.user._id : null,
  student: student ? student._id : null,
  studentName: student ? student.name : '',
  label,
  targets: [],
  messages: 0,
  undo: {}
});
const heldSend = async (ctx, target, text) => {
  const to = (target || '').trim();
  if (!to) return false;
  ctx.messages += 1;
  if (!ctx.targets.includes(to)) ctx.targets.push(to);
  try { return await sendMessageHeld(to, text, ctx.id); } catch (e) { console.error('Held send failed:', e.message); return false; }
};
const saveAction = async (ctx) => {
  try {
    await AdminAction.create({ _id: ctx.id, kind: ctx.kind, label: ctx.label, by: ctx.by, student: ctx.student, studentName: ctx.studentName, undo: ctx.undo, targets: ctx.targets, messages: ctx.messages, undoUntil: new Date(Date.now() + UNDO_MS) });
    return { actionId: String(ctx.id), undoUntil: new Date(Date.now() + UNDO_MS) };
  } catch (e) {
    console.error('Could not save the admin action (no undo):', e.message);
    return { actionId: null };
  }
};

// What a calendar class looks like, to put it back after a delete
const snapshot = (ev) => ({
  id: ev.id,
  recurringEventId: ev.recurringEventId || null,
  body: { summary: ev.summary, description: ev.description, location: ev.location, colorId: ev.colorId, start: ev.start, end: ev.end }
});
const clean = (o) => { const c = { ...o }; Object.keys(c).forEach((k) => (c[k] === undefined || c[k] === null) && delete c[k]); return c; };
// Bring a deleted class back: first "un-delete" it (same class, same series), else create it again
const restoreEvent = async (snap) => {
  try {
    await A().patchEvent(snap.id, { status: 'confirmed' });
    const ev = await A().getEvent(snap.id);
    if (ev && ev.status !== 'cancelled') return 'restored';
  } catch (e) { /* fall through */ }
  await A().insertEvent(clean(snap.body));
  return 'recreated';
};
const goneOk = (err) => { const code = err && (err.code || (err.response && err.response.status)); return code === 404 || code === 410; };

// 🕒 Item 9 (2 Dec): a teacher's group gets the correction in Cairo time (correctionTeacher), the student's group in the student's time
const correctionText = (a, forTeacher = false) => {
  const line = a.undo && ((forTeacher && a.undo.correctionTeacher) || a.undo.correction);
  return `↩️ *Correction*\n\nPlease ignore our previous message about *${(a.undo && a.undo.title) || 'the class'}*: it was sent by mistake.${line ? `\n${line}` : ''}\n\n*Learn With Ayman Admin Team*`;
};

// Undo one action
const undoAction = async (actionId) => {
  if (!mongoose.Types.ObjectId.isValid(String(actionId))) throw new UndoError(404, 'Action not found.');
  const a = await AdminAction.findById(actionId);
  if (!a) throw new UndoError(404, 'Action not found.');
  if (a.undone) throw new UndoError(400, 'This action was already undone.');
  if (Date.now() > new Date(a.undoUntil).getTime()) throw new UndoError(400, 'Undo is only possible for 10 minutes after an action. Please fix it by hand (Manage window).');
  const u = a.undo || {};
  const student = u.studentId ? await User.findById(u.studentId) : null;

  // credits first: a credit already used for a booking cannot be taken back silently
  // 🎒 Item 12 (7 Dec): away → makeup bank made one credit per class
  if (a.kind === 'away-bank' && student) {
    const used = (u.creditIds || []).map((id) => student.makeupBank.id(id)).filter((c) => c && c.isUsed);
    if (used.length) throw new UndoError(409, 'A makeup from this action was already used to book a class. Undo that booking first.');
    (u.creditIds || []).forEach((id) => { if (student.makeupBank.id(id)) student.makeupBank.pull(id); });
  }
  if (u.creditAddedId && student) {
    const c = student.makeupBank.id(u.creditAddedId);
    if (c && c.isUsed) throw new UndoError(409, 'The makeup credit from this action was already used to book a class. Undo that booking first.');
    if (c) student.makeupBank.pull(u.creditAddedId);
  }

  const done = [];
  if (a.kind === 'postpone' || a.kind === 'cancel') {
    done.push(`class ${await restoreEvent(u.event)}`);
  } else if (a.kind === 'move') {
    await A().patchEvent(u.eventId, clean(u.before));
    done.push('class moved back');
  } else if (a.kind === 'book') {
    try { await A().deleteEvent(u.createdEventId); } catch (e) { if (!goneOk(e)) throw e; }
    done.push('booked class removed');
    if (u.creditUsedId && student) {
      const c = student.makeupBank.id(u.creditUsedId);
      if (c) { c.isUsed = false; c.usedAt = undefined; c.usedForEventId = undefined; done.push('credit returned'); }
    }
  } else if (a.kind === 'setup') { // 📅 Step 33: remove the weekly classes created; un-assign the teacher if it was added
    for (const id of u.createdSeries || []) {
      try { await A().deleteEvent(id); } catch (e) { if (!goneOk(e)) throw e; }
    }
    if (u.assignedAdded && student) student.assignedTeachers = (student.assignedTeachers || []).filter((x) => String(x) !== String(u.teacherId));
    done.push(`${(u.createdSeries || []).length} weekly class(es) removed`);
    for (const s of u.endedSeries || []) { // 📅 Item 21: a schedule change: the old weekly classes come back
      if (s.deleted) await restoreEvent(s.deleted);
      else await A().patchEvent(s.id, { recurrence: s.recurrence });
    }
    if ((u.endedSeries || []).length) done.push(`${u.endedSeries.length} old weekly class(es) back`);
  } else if (a.kind === 'pause-remove') {
    for (const s of u.series || []) {
      if (s.deleted) await restoreEvent(s.deleted);
      else await A().patchEvent(s.id, { recurrence: s.recurrence });
    }
    for (const e of u.singles || []) await restoreEvent(e);
    const P = student && (student.pause && student.pause.kind ? student.pause : student.plannedPause && student.plannedPause.kind ? student.plannedPause : null); // 📅 Item 15: or the planned pause
    if (P) {
      P.classesRemovedCount = Math.max(0, (P.classesRemovedCount || 0) - (u.count || 0));
      if (u.firstTell) { P.teachersToldAt = undefined; P.studentToldAt = undefined; }
    }
    done.push(`${u.count || 0} class(es) back`);
  } else if (a.kind === 'away-bank') { // 🎒 Item 12: the classes come back, their makeups were removed above
    for (const e of u.singles || []) await restoreEvent(e);
    done.push(`${u.count || 0} class(es) back`, 'makeups removed');
  }
  if (u.creditAddedId) done.push('credit removed');
  if (u.countedUsed && student && student.subscription) {
    student.subscription.classesUsed = Math.max(0, (student.subscription.classesUsed || 0) - 1);
    done.push('class count back');
  }
  if (student) await student.save();
  if (u.sessionId) await ClassSession.deleteOne({ _id: u.sessionId }).catch(() => {});
  if (u.changeId) await ClassChange.deleteOne({ _id: u.changeId }).catch(() => {});

  // messages: stop the waiting ones; groups that already got one get a correction
  const stopped = await cancelHeld(a._id);
  const released = await QueuedMessage.find({ actionId: String(a._id), status: { $in: ['pending', 'done'] } }).distinct('recipient');
  let corrected = 0;
  for (const t of released) {
    try { await sendMessage(t, correctionText(a, (u.teacherTargets || []).includes(t))); corrected += 1; } catch (e) { console.error('Correction failed:', e.message); }
  }
  a.undone = true;
  a.undoneAt = new Date();
  a.result = `${done.join(', ')}; messages stopped: ${stopped}; corrections sent: ${corrected}`;
  await a.save();
  return {
    message: `↩️ Undone: ${a.label}. ${done.join(', ')}.${released.length ? ` A correction was sent to ${corrected} group(s) that had already got the message.` : a.messages ? ' The messages had not gone out yet, so nobody was told.' : ''}`,
    action: a
  };
};

// Recent actions for the Manage window
const recentActions = async ({ studentId } = {}) => {
  const q = studentId && mongoose.Types.ObjectId.isValid(String(studentId)) ? { student: studentId } : {};
  const list = await AdminAction.find(q).sort({ createdAt: -1 }).limit(15).lean();
  const now = Date.now();
  return list.map((a) => ({ id: String(a._id), kind: a.kind, label: a.label, studentName: a.studentName, at: a.createdAt, undone: a.undone, canUndo: !a.undone && now <= new Date(a.undoUntil).getTime(), undoUntil: a.undoUntil, messages: a.messages, result: a.result }));
};

module.exports = { UNDO_MS, UndoError, newAction, heldSend, saveAction, snapshot, restoreEvent, undoAction, recentActions, correctionText, _test: { clean, goneOk } };
