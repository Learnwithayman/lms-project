// 🧩 Item 28 (15 Dec 2026): a long makeup class may be taken in shorter pieces.
// - The DEFAULT never changes: only times where the WHOLE class fits are offered.
// - If no long-enough time is free, the student may pick a shorter piece; the rest stays on the SAME credit.
// - One class is still ONE credit however it is split, and the credit is finished only when nothing is left.
// Google Calendar and WhatsApp are fakes here: nothing real is booked or sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

// ---------- fakes, in place BEFORE the controllers are loaded ----------
const calendarEvents = [];
const inserted = [];
const fakeCalendar = {
  events: {
    list: async ({ timeMin, timeMax }) => ({
      data: { items: calendarEvents.filter((e) => e.status !== 'cancelled' && new Date(e.start.dateTime) >= new Date(timeMin) && new Date(e.start.dateTime) <= new Date(timeMax)) }
    }),
    delete: async () => ({}),
    patch: async () => ({ data: {} }),
    get: async ({ eventId }) => ({ data: calendarEvents.find((e) => e.id === eventId) }),
    insert: async ({ requestBody }) => {
      const ev = { id: 'new-' + (inserted.length + 1), status: 'confirmed', ...requestBody };
      inserted.push(ev);
      calendarEvents.push(ev);
      return { data: ev };
    }
  }
};
const schedulePath = require.resolve('../controllers/scheduleController');
const fakeSchedule = new Module(schedulePath);
fakeSchedule.filename = schedulePath;
fakeSchedule.loaded = true;
fakeSchedule.exports = { calendar: fakeCalendar };
require.cache[schedulePath] = fakeSchedule;

const ADMIN_GROUP = 'https://chat.whatsapp.com/TESTonlyAdminGroup28';
process.env.ADMIN_WHATSAPP_NUMBER = ADMIN_GROUP;
const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };
W.sendMessageHeld = async (to, text) => { sent.push({ to, text, held: true }); return true; };
W.cancelHeld = async () => 0;

const R = require('../controllers/rescheduleController');

const DAY = 24 * 60 * 60 * 1000;
const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara28';
const STUDENT_LINK = 'https://chat.whatsapp.com/TESTstudentAli28';

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};

describe('a long makeup class can be split', { skip: H.SKIP }, () => {
  let User;
  let teacher;
  let ali;
  const everyDay = (start, end) => [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start, end }));

  // the student's own view of their free times, and booking one
  const slotsFor = (piece) => run(R.getStudentFreeSlots, { user: ali, query: { teacherId: String(teacher._id), ...(piece ? { pieceMinutes: String(piece) } : {}) } });
  const book = (start, piece) => run(R.bookMakeup, { user: ali, body: { teacherId: String(teacher._id), start, ...(piece ? { pieceMinutes: piece } : {}) } });
  const credit = async () => (await User.findById(ali._id)).makeupBank[0];

  const giveCredit = async (minutes) => {
    const u = await User.findById(ali._id);
    u.makeupBank = [{
      originalClassDate: new Date(Date.now() - 3 * DAY),
      expirationDate: new Date(Date.now() + 60 * DAY),
      reason: 'Postponed by the student',
      isUsed: false,
      source: 'postpone',
      teacher: teacher._id,
      teacherName: teacher.name,
      durationMinutes: minutes,
      template: { summary: 'Arabic: Ali Test', description: 'TeacherGroupLink: ' + TEACHER_LINK + '\nStudentGroupLink: ' + STUDENT_LINK + '\nStudentGroupName: Ali Test', timeZone: 'America/New_York' }
    }];
    await u.save();
    return User.findById(ali._id);
  };

  const setHours = async (start, end) => {
    teacher.availability = { weekly: everyDay(start, end), blocked: [], extra: [], confirmedAt: new Date() };
    await teacher.save();
  };

  before(async () => { await H.startDb(); User = require('../models/User'); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0; inserted.length = 0; calendarEvents.length = 0;
    teacher = await H.makeUser({ name: 'Teacher Sara', email: 'sara28@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
    await setHours('16:00', '22:00');
    ali = await H.makeUser({ name: 'Ali Test', email: 'ali28@test.local', role: 'student', studentGroupId: STUDENT_LINK });
    ali = await giveCredit(90);
  });

  test('by default only times where the WHOLE class fits are offered, and the length is said plainly', async () => {
    const r = await slotsFor(null);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.durationMinutes, 90);   // each time books the full class
    assert.equal(r.data.classMinutes, 90);
    assert.equal(r.data.minutesLeft, 90);
    assert.deepEqual(r.data.splitChoices, [90, 60, 45, 30]);
    assert.ok(r.data.slots.length > 0);
  });

  test('a shorter piece opens up more times', async () => {
    const whole = await slotsFor(null);
    const half = await slotsFor(30);
    assert.equal(half.data.durationMinutes, 30);
    assert.equal(half.data.minutesLeft, 90);    // nothing booked yet
    assert.ok(half.data.slots.length > whole.data.slots.length, whole.data.slots.length + ' vs ' + half.data.slots.length);
  });

  test("Ayman's case: no time long enough for the whole class, but a shorter piece fits", async () => {
    await setHours('16:00', '17:00'); // only one free hour a day
    const whole = await slotsFor(null);
    assert.equal(whole.data.slots.length, 0);
    assert.equal(whole.data.noSlots, true);
    assert.deepEqual(whole.data.splitChoices, [90, 60, 45, 30]); // the student is still offered the split
    const hour = await slotsFor(60);
    assert.ok(hour.data.slots.length > 0);
    assert.equal(hour.data.durationMinutes, 60);
  });

  test('booking a piece keeps the rest on the same credit, and the class is one credit all the way', async () => {
    const first = (await slotsFor(60)).data.slots[0];
    const b1 = await book(first, 60);
    assert.equal(b1.status, 200, JSON.stringify(b1.data));
    assert.equal(b1.data.minutesLeft, 30);
    assert.equal(b1.data.bookedMinutes, 60);

    let c = await credit();
    assert.equal(c.isUsed, false);               // the credit is NOT finished
    assert.equal(c.minutesLeft, 30);
    assert.equal(c.pieces.length, 1);
    assert.equal(c.pieces[0].minutes, 60);
    // the class on the calendar really is 60 minutes
    const ev = inserted[0];
    assert.equal((new Date(ev.end.dateTime) - new Date(ev.start.dateTime)) / 60000, 60);

    // now the page offers the 30 minutes that are left, as the whole of what remains
    const next = await slotsFor(null);
    assert.equal(next.data.durationMinutes, 30);
    assert.equal(next.data.minutesLeft, 30);
    assert.equal(next.data.classMinutes, 90);
    assert.deepEqual(next.data.splitChoices, [30]); // nothing smaller is offered

    const b2 = await book(next.data.slots[0], null);
    assert.equal(b2.status, 200, JSON.stringify(b2.data));
    assert.equal(b2.data.minutesLeft, 0);
    c = await credit();
    assert.equal(c.isUsed, true);                 // finished only now
    assert.equal(c.minutesLeft, 0);
    assert.equal(c.pieces.length, 2);
    assert.ok(c.usedAt && c.usedForEventId);
    assert.equal(inserted.length, 2);
    // one class, two pieces: the student still had only ever one credit
    assert.equal((await User.findById(ali._id)).makeupBank.length, 1);
  });

  test('booking the whole class works exactly as before', async () => {
    const r = await slotsFor(null);
    const b = await book(r.data.slots[0], null);
    assert.equal(b.status, 200, JSON.stringify(b.data));
    assert.equal(b.data.minutesLeft, 0);
    const c = await credit();
    assert.equal(c.isUsed, true);
    assert.equal(c.pieces.length, 1);
    assert.equal((new Date(inserted[0].end.dateTime) - new Date(inserted[0].start.dateTime)) / 60000, 90);
  });

  test('a length that was not offered is refused, in the list and in the booking', async () => {
    assert.equal((await slotsFor(20)).status, 400);   // under the 30-minute floor
    assert.equal((await slotsFor(75)).status, 400);   // would leave 15 minutes, so it is never offered
    const good = (await slotsFor(60)).data.slots[0];
    assert.equal((await book(good, 20)).status, 400);
    assert.equal(inserted.length, 0);
  });

  test('a 1 hour class splits into two halves only', async () => {
    ali = await giveCredit(60);
    const r = await slotsFor(null);
    assert.equal(r.data.classMinutes, 60);
    assert.deepEqual(r.data.splitChoices, [60, 30]); // 45 would leave 15 minutes, so it is not offered
  });

  test('the admin is told there are no free times only for the whole class, not for a split try', async () => {
    await setHours('16:00', '17:00');
    await slotsFor(30);                      // a split try finds times; nothing to report
    assert.equal(sent.length, 0);
    const whole = await slotsFor(null);      // the whole class does not fit anywhere
    assert.equal(whole.data.slots.length, 0);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, ADMIN_GROUP);
    await slotsFor(null);                    // and only once
    assert.equal(sent.length, 1);
  });
});
