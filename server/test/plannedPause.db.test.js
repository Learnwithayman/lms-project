// 📅 Item 15 (7 Dec 2026): a pause can start later ("we stop from the 10th to the 20th").
// - A later From saves a PLANNED pause: nothing else changes; an Away tells the teachers "away from … until …".
// - The class lists (remove / move to the makeup bank) cover only the planned start day to the return.
// - startPlannedPauses() starts it on its day exactly like Save Pause (Full: cycle saved, subscription paused).
// - A planned pause can be cancelled; From = today works exactly as before.
// Google Calendar and WhatsApp are fakes here: nothing real is changed or sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

// ---------- fakes, in place BEFORE the controllers are loaded ----------
const calendarEvents = [];
const deleted = [];
const patched = [];
const fakeCalendar = {
  events: {
    list: async ({ timeMin, timeMax }) => ({
      data: { items: calendarEvents.filter((e) => e.status !== 'cancelled' && !e.recurrence && new Date(e.start.dateTime) >= new Date(timeMin) && new Date(e.start.dateTime) <= new Date(timeMax)) }
    }),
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

const ADMIN_GROUP = 'https://chat.whatsapp.com/TESTonlyAdminGroup3';
process.env.ADMIN_WHATSAPP_NUMBER = ADMIN_GROUP;
const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };
W.sendMessageHeld = async (to, text) => { sent.push({ to, text, held: true }); return true; };
W.cancelHeld = async () => 0;

const P = require('../controllers/pauseController');

const DAY = 24 * 60 * 60 * 1000;
const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara1';
const STUDENT_LINK = 'https://chat.whatsapp.com/TESTstudentAli1';
const cairoDay = (days) => new Date(Date.now() + days * DAY).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

// A class N days ahead at 15:00 UTC (17:00 Cairo), 45 minutes
const classAt = (id, days, series = null) => {
  const start = new Date(`${cairoDay(days)}T15:00:00Z`);
  return {
    id, status: 'confirmed', summary: 'Arabic: Ali Test',
    description: `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${STUDENT_LINK}\nStudentGroupName: Ali Test`,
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

describe('a pause can start later', { skip: H.SKIP }, () => {
  let User;
  let admin;
  let ali;
  const save = (body) => run(P.setPause, { params: { id: String(ali._id) }, body, user: admin });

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
    admin = await H.makeUser({ name: 'Admin Ayman', email: 'admin@test.local', role: 'admin' });
    await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
    ali = await H.makeUser({ name: 'Ali Test', email: 'ali@test.local', role: 'student', studentGroupId: STUDENT_LINK });
    await User.updateOne({ _id: ali._id }, { subscription: { status: 'active', classesUsed: 3, totalClassesBought: 8, endDate: new Date(Date.now() + 20 * DAY) } });
    const master = classAt('weekly-1', -14, null);
    master.recurrence = ['RRULE:FREQ=WEEKLY;BYDAY=MO'];
    calendarEvents.push(master, classAt('before', 2, 'weekly-1'), classAt('in1', 6, 'weekly-1'), classAt('in2', 8), classAt('after', 13, 'weekly-1'));
  });

  test('a later From saves a planned Away; nothing else changes; the teacher is told "away from"', async () => {
    const r = await save({ kind: 'away', startDate: cairoDay(5), returnMode: 'date', returnDate: cairoDay(10) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(r.data.message.includes('planned from'));
    const u = await User.findById(ali._id);
    assert.equal(u.plannedPause.kind, 'away');
    assert.equal(u.pause.kind, undefined); // not paused yet: reminders and everything else go on
    assert.equal(u.subscription.status, 'active');
    assert.ok(u.plannedPause.teachersToldAt);
    const toTeacher = sent.find((m) => m.to === TEACHER_LINK);
    assert.ok(toTeacher.text.includes('Away from:') && toTeacher.text.includes('Away until:'));

    // the list covers only the start day to the return: not "before", not "after"
    const list = await run(P.getAwayClasses, { params: { id: String(ali._id) } });
    assert.deepEqual(list.data.classes.map((c) => c.id), ['in1', 'in2']);
  });

  test('startPlannedPauses: nothing before the day; on the day the Away starts and the admin is told', async () => {
    await save({ kind: 'away', startDate: cairoDay(5), returnMode: 'date', returnDate: cairoDay(10) });
    assert.deepEqual(await P.startPlannedPauses(), []);
    await User.updateOne({ _id: ali._id }, { 'plannedPause.startDate': new Date(`${cairoDay(0)}T00:00:00Z`) });
    sent.length = 0;
    assert.deepEqual(await P.startPlannedPauses(), ['Ali Test']);
    const u = await User.findById(ali._id);
    assert.equal(u.pause.kind, 'away');
    assert.equal(u.plannedPause.kind, undefined);
    assert.ok(u.pause.teachersToldAt); // carried: the teachers are not told twice
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, ADMIN_GROUP);
    assert.ok(sent[0].text.includes('Planned Away started'));
  });

  test('a planned Full pause: classes removed from the start day only (series stopped the day before); on the day the cycle is saved', async () => {
    const r = await save({ kind: 'full', startDate: cairoDay(5), returnMode: 'none' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    let u = await User.findById(ali._id);
    assert.equal(u.subscription.status, 'active'); // not paused yet

    const list = await run(P.getPauseClasses, { params: { id: String(ali._id) } });
    assert.deepEqual(list.data.classes.map((c) => c.id), ['in1', 'in2', 'after']);
    const rm = await run(P.removePauseClasses, { params: { id: String(ali._id) }, body: { eventIds: ['in1', 'in2', 'after'] }, user: admin });
    assert.equal(rm.status, 200, JSON.stringify(rm.data));
    assert.equal(patched.length, 1); // the weekly series stops before the start day (the class on day 2 stays)
    const rule = patched[0].requestBody.recurrence[0];
    const until = rule.match(/UNTIL=(\d{8})T/)[1];
    assert.ok(until < cairoDay(5).replace(/-/g, ''), rule);
    assert.ok(!deleted.includes('before'));
    u = await User.findById(ali._id);
    assert.equal(u.plannedPause.classesRemovedCount, 3);

    await User.updateOne({ _id: ali._id }, { 'plannedPause.startDate': new Date(`${cairoDay(0)}T00:00:00Z`) });
    await P.startPlannedPauses();
    u = await User.findById(ali._id);
    assert.equal(u.pause.kind, 'full');
    assert.equal(u.subscription.status, 'paused');
    assert.equal(u.pause.savedClassesUsed, 3);
    assert.equal(u.pause.savedTotalClasses, 8);
    assert.equal(u.pause.classesRemovedCount, 4); // 3 carried from the plan + the class on day 2 (⏸️ Item 24: starting the pause removes whatever is still there)
  });

  test('cancel a planned Away: the plan goes and the told teacher hears it is off', async () => {
    await save({ kind: 'away', startDate: cairoDay(5), returnMode: 'date', returnDate: cairoDay(10) });
    sent.length = 0;
    const r = await run(P.cancelPlannedPause, { params: { id: String(ali._id) } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const u = await User.findById(ali._id);
    assert.equal(u.plannedPause.kind, undefined);
    assert.ok(sent.some((m) => m.to === TEACHER_LINK && m.text.includes('Plans changed')));
    const again = await run(P.cancelPlannedPause, { params: { id: String(ali._id) } });
    assert.equal(again.status, 400);
  });

  test('refused: return not after the start; a planned pause of the other kind; a bad date', async () => {
    let r = await save({ kind: 'away', startDate: cairoDay(5), returnMode: 'date', returnDate: cairoDay(5) });
    assert.equal(r.status, 400);
    r = await save({ kind: 'away', startDate: 'soon', returnMode: 'none' });
    assert.equal(r.status, 400);
    await save({ kind: 'away', startDate: cairoDay(5), returnMode: 'none' });
    r = await save({ kind: 'full', startDate: cairoDay(6), returnMode: 'none' });
    assert.equal(r.status, 400);
    assert.ok(r.data.message.includes('Cancel the planned pause'));
  });

  test('From today (or empty) works exactly as before: the pause starts now', async () => {
    const r = await save({ kind: 'full', startDate: cairoDay(0), returnMode: 'none' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const u = await User.findById(ali._id);
    assert.equal(u.pause.kind, 'full');
    assert.equal(u.subscription.status, 'paused');
    assert.equal(u.plannedPause.kind, undefined);
  });
});
