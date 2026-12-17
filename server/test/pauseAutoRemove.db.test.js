// ⏸️ Item 24 + 🐛 Item 25 (12 Dec 2026): a Full pause takes the classes off the calendar by itself.
// - Save with From = today: the classes go now. A later From: nothing at save, then on the start day (startPlannedPauses).
// - Save again on a paused student: whatever is still on the calendar goes too.
// - A class shared with a brother / sister is always kept. Google Calendar down: the pause is still saved.
// - Away pauses are untouched. 1 month on, the ADMIN group alone is asked to follow up, once.
// - 🐛 Item 25: a pause with no return date must never send "Welcome back" / "Student Return Today".
// Google Calendar, WhatsApp and the crons are fakes here: nothing real is changed or sent.
// (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

// ---------- fakes, in place BEFORE the controllers are loaded ----------
const calendarEvents = [];
const deleted = [];
const patched = [];
let calendarFails = false;
const fakeCalendar = {
  events: {
    list: async ({ timeMin, timeMax }) => {
      if (calendarFails) throw new Error('calendar down');
      return { data: { items: calendarEvents.filter((e) => e.status !== 'cancelled' && !e.recurrence && new Date(e.start.dateTime) >= new Date(timeMin) && new Date(e.start.dateTime) <= new Date(timeMax)) } };
    },
    delete: async ({ eventId }) => {
      const ev = calendarEvents.find((e) => e.id === eventId);
      if (!ev) { const err = new Error('gone'); err.code = 404; throw err; }
      ev.status = 'cancelled';
      deleted.push(eventId);
      return {};
    },
    patch: async ({ eventId, requestBody }) => {
      patched.push({ eventId, requestBody });
      return { data: {} };
    },
    get: async ({ eventId }) => ({ data: calendarEvents.find((e) => e.id === eventId) }),
    insert: async ({ requestBody }) => ({ data: { id: 'new-' + Math.random(), ...requestBody } })
  }
};
const schedulePath = require.resolve('../controllers/scheduleController');
const fakeSchedule = new Module(schedulePath);
fakeSchedule.filename = schedulePath;
fakeSchedule.loaded = true;
fakeSchedule.exports = { calendar: fakeCalendar };
require.cache[schedulePath] = fakeSchedule;

// the crons must not really start: node-cron is a fake, and the one-minute timer is unref'd
const cronPath = require.resolve('node-cron');
const fakeCron = new Module(cronPath);
fakeCron.filename = cronPath;
fakeCron.loaded = true;
fakeCron.exports = { schedule: () => ({ stop() {} }) };
require.cache[cronPath] = fakeCron;

const ADMIN_GROUP = 'https://chat.whatsapp.com/TESTonlyAdminGroup4';
process.env.ADMIN_WHATSAPP_NUMBER = ADMIN_GROUP;
const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };
W.sendMessageHeld = async (to, text) => { sent.push({ to, text, held: true }); return true; };
W.cancelHeld = async () => 0;

const P = require('../controllers/pauseController');
const realSetTimeout = global.setTimeout;
global.setTimeout = (fn, ms) => { const t = realSetTimeout(fn, ms); if (t && t.unref) t.unref(); return t; };
const Crons = require('../utils/pauseCrons');
global.setTimeout = realSetTimeout;

const DAY = 24 * 60 * 60 * 1000;
const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara4';
const STUDENT_LINK = 'https://chat.whatsapp.com/TESTstudentAli4';
const cairoDay = (days) => new Date(Date.now() + days * DAY).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

// A class N days ahead at 15:00 UTC (17:00 Cairo), 45 minutes. names = the student name(s) on the class.
const classAt = (id, days, series = null, names = 'Ali Test') => {
  const start = new Date(cairoDay(days) + 'T15:00:00Z');
  return {
    id, status: 'confirmed', summary: 'Arabic: ' + names,
    description: 'TeacherGroupLink: ' + TEACHER_LINK + '\nStudentGroupLink: ' + STUDENT_LINK + '\nStudentGroupName: ' + names,
    start: { dateTime: start.toISOString(), timeZone: 'America/New_York' },
    end: { dateTime: new Date(start.getTime() + 45 * 60 * 1000).toISOString(), timeZone: 'America/New_York' },
    recurringEventId: series
  };
};

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};

describe('a Full pause removes the classes by itself', { skip: H.SKIP }, () => {
  let User;
  let admin;
  let ali;
  const save = (body) => run(P.setPause, { params: { id: String(ali._id) }, body, user: admin });
  const toTeacher = () => sent.filter((m) => m.to === TEACHER_LINK);
  const toStudent = () => sent.filter((m) => m.to === STUDENT_LINK);
  const toAdmin = () => sent.filter((m) => m.to === ADMIN_GROUP);

  before(async () => {
    await H.startDb();
    User = require('../models/User');
  });
  after(async () => {
    await H.stopDb();
  });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0;
    deleted.length = 0;
    patched.length = 0;
    calendarEvents.length = 0;
    calendarFails = false;
    admin = await H.makeUser({ name: 'Admin Ayman', email: 'admin4@test.local', role: 'admin' });
    await H.makeUser({ name: 'Teacher Sara', email: 'sara4@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
    ali = await H.makeUser({ name: 'Ali Test', email: 'ali4@test.local', role: 'student', studentGroupId: STUDENT_LINK });
    // 👪 a sister on the SAME group link: a class naming them both is shared and is never removed
    await H.makeUser({ name: 'Nour Test', email: 'nour4@test.local', role: 'student', studentGroupId: STUDENT_LINK });
    await User.updateOne({ _id: ali._id }, { subscription: { status: 'active', classesUsed: 3, totalClassesBought: 8, endDate: new Date(Date.now() + 20 * DAY) } });
    const master = classAt('weekly-1', -14, null);
    master.recurrence = ['RRULE:FREQ=WEEKLY;BYDAY=MO'];
    calendarEvents.push(master, classAt('soon', 2, 'weekly-1'), classAt('in1', 6, 'weekly-1'), classAt('in2', 8), classAt('late', 13, 'weekly-1'), classAt('shared', 9, null, 'Ali Test  Nour Test'));
  });

  test('From today: the classes go at save, the series stops, the shared class stays, teacher + student are told', async () => {
    const r = await save({ kind: 'full', returnMode: 'date', returnDate: cairoDay(30) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(/removed from Google Calendar/.test(r.data.message), r.data.message);
    assert.ok(/Undo for 10 minutes|undo this for 10 minutes/.test(r.data.message), r.data.message);

    assert.deepEqual(deleted.sort(), ['in1', 'in2', 'late', 'soon']);
    assert.ok(!deleted.includes('shared')); // 👪 it also belongs to Nour
    assert.ok(/Kept 1 shared class/.test(r.data.message), r.data.message);
    assert.equal(patched.length, 1); // the weekly series is stopped, not deleted (it started before today)

    const u = await User.findById(ali._id);
    assert.equal(u.pause.kind, 'full');
    assert.equal(u.subscription.status, 'paused');
    assert.equal(u.pause.savedClassesUsed, 3);
    assert.equal(u.pause.classesRemovedCount, 4);
    assert.ok(u.pause.classesRemovedAt && u.pause.teachersToldAt && u.pause.studentToldAt);

    assert.equal(toTeacher().length, 1);
    assert.ok(/Student paused/.test(toTeacher()[0].text));
    assert.equal(toTeacher()[0].held, true); // held 1 minute, so an undo stops it
    assert.equal(toStudent().length, 1);
    assert.ok(/Classes paused/.test(toStudent()[0].text));
  });

  test('a later From: nothing is removed at save; it happens on the start day', async () => {
    const r = await save({ kind: 'full', startDate: cairoDay(5), returnMode: 'none' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(deleted.length, 0);
    assert.equal(patched.length, 0);
    assert.equal(sent.length, 0);
    let u = await User.findById(ali._id);
    assert.equal(u.plannedPause.kind, 'full');
    assert.equal(u.subscription.status, 'active');

    await User.updateOne({ _id: ali._id }, { 'plannedPause.startDate': new Date(cairoDay(0) + 'T00:00:00Z') });
    assert.deepEqual(await P.startPlannedPauses(), ['Ali Test']);
    u = await User.findById(ali._id);
    assert.equal(u.pause.kind, 'full');
    assert.equal(u.subscription.status, 'paused');
    assert.equal(u.pause.classesRemovedCount, 4);
    assert.ok(!deleted.includes('shared'));
    // the result is in the admin-group message
    assert.equal(toAdmin().length, 1);
    assert.ok(/Planned full pause started/.test(toAdmin()[0].text));
    assert.ok(/removed from Google Calendar/.test(toAdmin()[0].text), toAdmin()[0].text);
    assert.equal(toTeacher().length, 1);
  });

  test('Save again on a paused student removes the classes still left ("Pause extended")', async () => {
    await save({ kind: 'full', returnMode: 'none' });
    calendarEvents.push(classAt('extra', 11)); // booked by mistake while they are paused
    deleted.length = 0;
    sent.length = 0;

    const r = await save({ kind: 'full', returnMode: 'date', returnDate: cairoDay(40) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(/Return updated/.test(r.data.message), r.data.message);
    assert.deepEqual(deleted, ['extra']);
    const u = await User.findById(ali._id);
    assert.equal(u.pause.classesRemovedCount, 5); // 4 + 1
    assert.ok(/Pause extended/.test(toTeacher()[0].text));
  });

  test('Google Calendar down: the pause is still saved and the admin is told the classes are not removed', async () => {
    calendarFails = true;
    const r = await save({ kind: 'full', returnMode: 'none' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(/NOT removed/.test(r.data.message), r.data.message);
    assert.ok(/Show future classes to remove/.test(r.data.message));
    const u = await User.findById(ali._id);
    assert.equal(u.pause.kind, 'full'); // the pause itself is saved
    assert.equal(u.subscription.status, 'paused');
    assert.equal(sent.length, 0); // nobody is told the classes went
    assert.equal(deleted.length, 0);
  });

  test('a planned Full pause with Google Calendar down still starts, and the admin message says so', async () => {
    await save({ kind: 'full', startDate: cairoDay(5), returnMode: 'none' });
    await User.updateOne({ _id: ali._id }, { 'plannedPause.startDate': new Date(cairoDay(0) + 'T00:00:00Z') });
    calendarFails = true;
    assert.deepEqual(await P.startPlannedPauses(), ['Ali Test']);
    const u = await User.findById(ali._id);
    assert.equal(u.pause.kind, 'full');
    assert.equal(toAdmin().length, 1);
    assert.ok(/NOT removed/.test(toAdmin()[0].text), toAdmin()[0].text);
  });

  test('Away is unchanged: no class is touched', async () => {
    const r = await save({ kind: 'away', returnMode: 'date', returnDate: cairoDay(10) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(/Away saved/.test(r.data.message));
    assert.equal(deleted.length, 0);
    assert.equal(patched.length, 0);
    const u = await User.findById(ali._id);
    assert.equal(u.pause.kind, 'away');
    assert.equal(u.subscription.status, 'active');
    assert.equal(u.pause.classesRemovedCount, undefined);
    assert.equal(toStudent().length, 0);
    assert.ok(/Student away/.test(toTeacher()[0].text)); // the Away message, not the paused one
  });

  test('1 month on: the ADMIN group alone is asked to follow up, once per pause', async () => {
    await save({ kind: 'full', returnMode: 'none' });
    sent.length = 0;
    await Crons.runPausedMonthAlerts();
    assert.equal(sent.length, 0); // paused today: far too early

    await User.updateOne({ _id: ali._id }, { 'pause.startedAt': new Date(Date.now() - 31 * DAY) });
    await Crons.runPausedMonthAlerts();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, ADMIN_GROUP);
    assert.ok(/Paused for 1 month/.test(sent[0].text));
    assert.ok(/Ali Test/.test(sent[0].text));
    assert.ok(/Please follow up/.test(sent[0].text));
    assert.equal(toStudent().length, 0);
    assert.equal(toTeacher().length, 0);
    assert.ok((await User.findById(ali._id)).pause.monthAlertSentAt);

    await Crons.runPausedMonthAlerts();
    assert.equal(sent.length, 1); // once per pause

    // an Away student is never followed up this way
    await User.updateOne({ _id: ali._id }, { $set: { 'pause.kind': 'away', 'pause.startedAt': new Date(Date.now() - 60 * DAY) }, $unset: { 'pause.monthAlertSentAt': 1 } });
    await Crons.runPausedMonthAlerts();
    assert.equal(sent.length, 1);
  });

  test('🐛 Item 25: no return date = no "Welcome back" and no "Student Return Today"', async () => {
    await save({ kind: 'full', returnMode: 'none' });
    let u = await User.findById(ali._id);
    assert.equal(u.pause.returnDate, null);
    assert.equal(u.pause.returnPrecision, 'none');
    sent.length = 0;

    await Crons.runAdminReturnAlerts();
    await Crons.runStudentWelcomes();
    assert.equal(sent.length, 0);
    u = await User.findById(ali._id);
    assert.equal(u.pause.adminAlertSentAt, undefined);
    assert.equal(u.pause.studentWelcomeSentAt, undefined);

    // a date that is there but marked "not known" is skipped too
    await User.updateOne({ _id: ali._id }, { $set: { 'pause.returnDate': new Date(Date.now() - 2 * DAY), 'pause.returnPrecision': 'none' } });
    await Crons.runAdminReturnAlerts();
    await Crons.runStudentWelcomes();
    assert.equal(sent.length, 0);

    // a real return date that has come still works exactly as before
    await User.updateOne({ _id: ali._id }, { $set: { 'pause.returnPrecision': 'day' } });
    await Crons.runAdminReturnAlerts();
    await Crons.runStudentWelcomes();
    assert.ok(toAdmin().some((m) => /Student Return Today/.test(m.text)));
    assert.ok(toStudent().some((m) => /Welcome back/.test(m.text)));
    u = await User.findById(ali._id);
    assert.ok(u.pause.adminAlertSentAt && u.pause.studentWelcomeSentAt);
  });

  test('🔙 Item 39: 3 days before the return the ADMIN group gets one heads-up; a new date gets a new one; the list shows the days left', async () => {
    await save({ kind: 'away', returnMode: 'date', returnDate: cairoDay(5) });
    sent.length = 0;
    await Crons.runSoonReturnAlerts();
    assert.equal(sent.length, 0); // 5 days away: too early

    await save({ kind: 'away', returnMode: 'date', returnDate: cairoDay(3) });
    sent.length = 0;
    await Crons.runSoonReturnAlerts();
    assert.equal(toAdmin().length, 1);
    assert.equal(sent.length, 1); // admin only, never the family or the teacher
    assert.ok(/Student returns in 3 days/.test(sent[0].text));
    assert.ok(/Ali Test/.test(sent[0].text));
    assert.ok(!sent[0].text.includes('&'));
    await Crons.runSoonReturnAlerts();
    assert.equal(sent.length, 1); // once per return date

    let r = await run(P.getReturningStudents, { user: admin });
    assert.equal(r.status, 200);
    const row = r.data.students.find((s) => s.name === 'Ali Test');
    assert.equal(row.daysLeft, 3);
    assert.equal(row.kind, 'away');
    assert.ok(row.soonAlertSentAt);

    await save({ kind: 'away', returnMode: 'date', returnDate: cairoDay(1) }); // the date moved: a new heads-up
    sent.length = 0;
    await Crons.runSoonReturnAlerts();
    assert.equal(toAdmin().length, 1);
    assert.ok(/Student returns tomorrow/.test(sent[0].text));

    await save({ kind: 'away', returnMode: 'none' }); // no date: no heads-up, shown last with no days
    sent.length = 0;
    await Crons.runSoonReturnAlerts();
    assert.equal(sent.length, 0);
    r = await run(P.getReturningStudents, { user: admin });
    assert.equal(r.data.students.find((s) => s.name === 'Ali Test').daysLeft, null);
  });
});
