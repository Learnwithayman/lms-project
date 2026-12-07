// 🎒 Item 12 (7 Dec 2026): an Away student's classes go to the makeup bank (Ayman chose A: a button, tick the classes).
// - The list shows only the student's classes until the return date; a class shared with another student is marked.
// - Moving: each chosen class comes off the calendar (that class only) and becomes one makeup with the same teacher and
//   length, lasting 90 days from the return date. The teacher and the student group are told (held messages).
// - Undo: the classes come back and the makeups go; refused when a makeup was already used.
// Google Calendar and WhatsApp are fakes here: nothing real is removed or sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

// ---------- fakes, in place BEFORE the controllers are loaded ----------
const calendarEvents = []; // what the calendar "has"
const deleted = [];
const patched = [];
const fakeCalendar = {
  events: {
    list: async ({ timeMin, timeMax }) => ({
      data: { items: calendarEvents.filter((e) => e.status !== 'cancelled' && new Date(e.start.dateTime) >= new Date(timeMin) && new Date(e.start.dateTime) <= new Date(timeMax)) }
    }),
    delete: async ({ eventId }) => {
      const ev = calendarEvents.find((e) => e.id === eventId);
      if (!ev) { const err = new Error('gone'); err.code = 404; throw err; }
      ev.status = 'cancelled';
      deleted.push(eventId);
      return {};
    },
    patch: async ({ eventId, requestBody }) => {
      const ev = calendarEvents.find((e) => e.id === eventId);
      if (ev) Object.assign(ev, requestBody);
      patched.push({ eventId, requestBody });
      return { data: ev };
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

const H = require('./owner/helpers'); // the in-memory database, test users and the test JWT secret

// WhatsApp: every message is caught here (held messages too), before adminUndo and pauseController load it
const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text, held: false }); return true; };
W.sendMessageHeld = async (to, text) => { sent.push({ to, text, held: true }); return true; };
W.cancelHeld = async () => 0;

const { getAwayClasses, moveAwayToBank, awayCreditExpiry } = require('../controllers/pauseController');
const U = require('../utils/adminUndo');

const DAY = 24 * 60 * 60 * 1000;
const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara1';
const STUDENT_LINK = 'https://chat.whatsapp.com/TESTstudentAli1';
const OTHER_LINK = 'https://chat.whatsapp.com/TESTstudentOmar1';

// A class N days ahead at 15:00 UTC, 45 minutes
const classAt = (id, days, { student = STUDENT_LINK, name = 'Ali Test', series = null, extraStudent = null } = {}) => {
  const start = new Date(Math.floor(Date.now() / DAY) * DAY + days * DAY + 15 * 60 * 60 * 1000);
  return {
    id,
    status: 'confirmed',
    summary: `Arabic: ${name}`,
    description: [`TeacherGroupLink: ${TEACHER_LINK}`, `StudentGroupLink: ${student}`, extraStudent ? `StudentGroupLink: ${extraStudent}` : null, `StudentGroupName: ${name}`].filter(Boolean).join('\n'),
    start: { dateTime: start.toISOString(), timeZone: 'America/New_York' },
    end: { dateTime: new Date(start.getTime() + 45 * 60 * 1000).toISOString(), timeZone: 'America/New_York' },
    recurringEventId: series
  };
};

// Calls a controller like Express would, and returns { status, data }
const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};

describe('Away: classes go to the makeup bank', { skip: H.SKIP }, () => {
  let User;
  let admin;
  let sara;
  let ali;
  const returnIn = 10; // days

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
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
    ali = await H.makeUser({ name: 'Ali Test', email: 'ali@test.local', role: 'student', studentGroupId: STUDENT_LINK });
    await H.makeUser({ name: 'Omar Test', email: 'omar@test.local', role: 'student', studentGroupId: OTHER_LINK });
    await User.updateOne({ _id: ali._id }, { pause: { kind: 'away', startedAt: new Date(), returnDate: new Date(Date.now() + returnIn * DAY), returnPrecision: 'day' } });
    calendarEvents.push(
      classAt('c1', 2, { series: 'weekly-1' }),
      classAt('c2', 5, { series: 'weekly-1' }),
      classAt('shared', 6, { name: 'Ali Test  Omar Test', extraStudent: OTHER_LINK }),
      classAt('after-return', returnIn + 3, { series: 'weekly-1' }),
      classAt('someone-else', 3, { student: OTHER_LINK, name: 'Omar Test' })
    );
  });

  test('the list has only this student\'s classes until the return date, the shared one marked', async () => {
    const r = await run(getAwayClasses, { params: { id: String(ali._id) } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.classes.map((c) => c.id), ['c1', 'c2', 'shared']);
    assert.deepEqual(r.data.classes.map((c) => c.shared), [false, false, true]);
  });

  test('moving: each class comes off the calendar and becomes one makeup; teacher and student told; undo puts it all back', async () => {
    const r = await run(moveAwayToBank, { params: { id: String(ali._id) }, body: { eventIds: ['c1', 'c2', 'shared'] }, user: admin });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.moved, 2);
    assert.deepEqual(deleted, ['c1', 'c2']); // the shared class stays; the series is not stopped (no patch)
    assert.equal(patched.length, 0);
    assert.ok(r.data.message.includes('Kept 1 shared class'));

    const saved = await User.findById(ali._id);
    const bank = saved.makeupBank.filter((c) => c.source === 'away');
    assert.equal(bank.length, 2);
    const expires = new Date(saved.pause.returnDate.getTime() + 90 * DAY).getTime();
    bank.forEach((c) => {
      assert.equal(String(c.teacher), String(sara._id));
      assert.equal(c.teacherName, 'Teacher Sara');
      assert.equal(c.durationMinutes, 45);
      assert.equal(c.isUsed, false);
      assert.equal(new Date(c.expirationDate).getTime(), expires);
      assert.equal(c.template.timeZone, 'America/New_York');
    });

    assert.equal(sent.length, 2);
    assert.ok(sent.every((m) => m.held));
    const toTeacher = sent.find((m) => m.to === TEACHER_LINK);
    const toStudent = sent.find((m) => m.to === STUDENT_LINK);
    assert.ok(toTeacher.text.includes('Classes moved to the makeup bank') && toTeacher.text.includes('Ali Test'));
    assert.equal((toTeacher.text.match(/^• /gm) || []).length, 2);
    assert.ok(toStudent.text.includes('*2 classes* are saved'));

    // undo within 10 minutes: the classes come back, the makeups go
    const u = await U.undoAction(r.data.actionId);
    assert.ok(u.message.includes('2 class(es) back'));
    assert.equal(calendarEvents.find((e) => e.id === 'c1').status, 'confirmed');
    assert.equal(calendarEvents.find((e) => e.id === 'c2').status, 'confirmed');
    const after = await User.findById(ali._id);
    assert.equal(after.makeupBank.filter((c) => c.source === 'away').length, 0);
  });

  test('undo is refused when one of the makeups was already used', async () => {
    const r = await run(moveAwayToBank, { params: { id: String(ali._id) }, body: { eventIds: ['c1'] }, user: admin });
    assert.equal(r.status, 200);
    const s = await User.findById(ali._id);
    s.makeupBank.find((c) => c.source === 'away').isUsed = true;
    await s.save();
    await assert.rejects(U.undoAction(r.data.actionId), /already used/);
  });

  test('refused: not Away, nothing chosen, only shared or unknown classes; nothing removed or sent', async () => {
    let r = await run(moveAwayToBank, { params: { id: String(ali._id) }, body: { eventIds: [] }, user: admin });
    assert.equal(r.status, 400);
    r = await run(moveAwayToBank, { params: { id: String(ali._id) }, body: { eventIds: ['shared'] }, user: admin });
    assert.equal(r.status, 400);
    assert.ok(r.data.message.includes('shared'));
    r = await run(moveAwayToBank, { params: { id: String(ali._id) }, body: { eventIds: ['after-return', 'someone-else'] }, user: admin });
    assert.equal(r.status, 400);
    await User.updateOne({ _id: ali._id }, { $unset: { pause: 1 } });
    r = await run(moveAwayToBank, { params: { id: String(ali._id) }, body: { eventIds: ['c1'] }, user: admin });
    assert.equal(r.status, 400);
    r = await run(getAwayClasses, { params: { id: String(ali._id) } });
    assert.equal(r.status, 400);
    assert.equal(deleted.length, 0);
    assert.equal(sent.length, 0);
  });

  test('expiry: 90 days from the return date; with no return date, from the last moved class', () => {
    const ret = new Date('2027-01-10T00:00:00Z');
    const classes = [{ startTime: '2026-12-20T15:00:00Z' }, { startTime: '2026-12-27T15:00:00Z' }];
    assert.equal(awayCreditExpiry({ returnDate: ret, returnPrecision: 'day' }, classes).toISOString(), '2027-04-10T00:00:00.000Z');
    assert.equal(awayCreditExpiry({ returnDate: null, returnPrecision: 'none' }, classes).toISOString(), '2027-03-27T15:00:00.000Z');
  });
});
