// 🎒 Row 59 (30 Dec 2026): a student with two teachers. A makeup credit from a class missed with Teacher Islam
// can be booked by the family ONLY with Islam, never with the other teacher; a credit with no teacher saved fits
// either; the admin (Manage window) can still book any teacher.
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

const ADMIN_GROUP = 'https://chat.whatsapp.com/TESTonlyAdminGroup59';
process.env.ADMIN_WHATSAPP_NUMBER = ADMIN_GROUP;
const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };
W.sendMessageHeld = async (to, text) => { sent.push({ to, text, held: true }); return true; };
W.cancelHeld = async () => 0;

const R = require('../controllers/rescheduleController');

const DAY = 24 * 60 * 60 * 1000;
const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara59';
const STUDENT_LINK = 'https://chat.whatsapp.com/TESTstudentAli59';

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};

const OTHER_LINK = 'https://chat.whatsapp.com/TESTteacherOmar59';

describe('🎒 a makeup stays with the teacher of the missed class', { skip: H.SKIP }, () => {
  let User;
  let islam;
  let other;
  let admin;
  let celina;
  const everyDay = (start, end) => [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start, end }));

  const slotsWith = (t) => run(R.getStudentFreeSlots, { user: celina, query: { teacherId: String(t._id) } });
  const bookWith = (t, start) => run(R.bookMakeup, { user: celina, body: { teacherId: String(t._id), start } });

  const giveCredit = async (teacher) => {
    const u = await User.findById(celina._id);
    u.makeupBank.push({
      originalClassDate: new Date(Date.now() - 3 * DAY),
      expirationDate: new Date(Date.now() + 60 * DAY),
      reason: 'Postponed by the student',
      isUsed: false,
      source: 'postpone',
      ...(teacher ? { teacher: teacher._id, teacherName: teacher.name } : {}),
      durationMinutes: 60,
      template: { summary: 'Celina Test', description: 'TeacherGroupLink: ' + TEACHER_LINK + '\nStudentGroupLink: ' + STUDENT_LINK + '\nStudentGroupName: Celina Test', timeZone: 'America/New_York' }
    });
    await u.save();
    celina = await User.findById(celina._id);
  };

  before(async () => { await H.startDb(); User = require('../models/User'); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0; inserted.length = 0; calendarEvents.length = 0;
    const hours = { weekly: everyDay('16:00', '22:00'), blocked: [], extra: [], confirmedAt: new Date() };
    islam = await H.makeUser({ name: 'Teacher Islam', email: 'islam59@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK, availability: hours });
    other = await H.makeUser({ name: 'Teacher Omar', email: 'omar59@test.local', role: 'teacher', teacherGroupId: OTHER_LINK, availability: hours });
    admin = await H.makeUser({ name: 'Admin Ayman', email: 'admin59@test.local', role: 'admin' });
    celina = await H.makeUser({ name: 'Celina Test', email: 'celina59@test.local', role: 'student', studentGroupId: STUDENT_LINK });
  });

  test("Islam's credit: the other teacher shows no times and can't be booked; Islam can", async () => {
    await giveCredit(islam);
    const withOther = await slotsWith(other);
    assert.equal(withOther.data.noCredit, true, JSON.stringify(withOther.data));
    assert.equal((withOther.data.slots || []).length, 0);

    const withIslam = await slotsWith(islam);
    assert.ok(withIslam.data.slots.length > 0, JSON.stringify(withIslam.data));
    const start = withIslam.data.slots[0];

    const wrong = await bookWith(other, start);
    assert.equal(wrong.status, 400, JSON.stringify(wrong.data));
    assert.match(wrong.data.message, /with this teacher/);
    assert.equal((await User.findById(celina._id)).makeupBank[0].isUsed, false); // Islam's credit is untouched

    const right = await bookWith(islam, start);
    assert.equal(right.status, 200, JSON.stringify(right.data));
  });

  test('a credit with no teacher saved can be booked with either teacher', async () => {
    await giveCredit(null);
    const withOther = await slotsWith(other);
    assert.ok(withOther.data.slots.length > 0, JSON.stringify(withOther.data));
    const b = await bookWith(other, withOther.data.slots[0]);
    assert.equal(b.status, 200, JSON.stringify(b.data));
  });

  test("the admin can still book Islam's credit with the other teacher", async () => {
    await giveCredit(islam);
    const start = new Date(Date.now() + 3 * DAY);
    start.setUTCHours(20, 0, 0, 0);
    const r = await run(R.adminBookClass, { user: admin, body: { studentId: String(celina._id), teacherId: String(other._id), start: start.toISOString(), useCredit: true, allowClash: true } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await User.findById(celina._id)).makeupBank[0].isUsed, true);
  });
});
