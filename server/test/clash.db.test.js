// 📅 Item 34 (19 Dec 2026): an admin-typed time that clashes with a class the teacher (or the student) already has is
// not booked quietly: the LMS answers 409 with the clashes, and "Book anyway" (allowClash) books it.
// Covers Set up weekly classes, Enroll "I set the times now" and Postpone with a typed time.
// Google Calendar and WhatsApp are fakes here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

let existing = [];
const inserted = [];
const patched = [];
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: existing } }),
    insert: async ({ requestBody }) => { inserted.push(requestBody); return { data: { id: `series-${inserted.length}`, ...requestBody } }; },
    delete: async () => ({}),
    get: async ({ eventId }) => ({ data: existing.find((e) => e.id === eventId) }),
    patch: async ({ eventId, requestBody }) => { patched.push({ eventId, requestBody }); return { data: {} }; }
  }
};
const schedulePath = require.resolve('../controllers/scheduleController');
const fakeSchedule = new Module(schedulePath);
fakeSchedule.filename = schedulePath;
fakeSchedule.loaded = true;
fakeSchedule.exports = { calendar: fakeCalendar };
require.cache[schedulePath] = fakeSchedule;

const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };
W.sendMessageHeld = async (to, text) => { sent.push({ to, text, held: true }); return true; };
W.cancelHeld = async () => 0;
W.queueMessages = async (list) => { sent.push(...list); };

const A = require('../utils/availability');
const R = require('../controllers/rescheduleController');
const { enrollLead } = require('../controllers/enrollController');

const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherClash1';
const OMAR_LINK = 'https://chat.whatsapp.com/TESTfamilyOmarC1';
const NOUR_LINK = 'https://chat.whatsapp.com/TESTfamilyNourC1';
const TZ = 'America/New_York';

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; this.headersSent = true; return this; }, headersSent: false };
  await fn(req, res);
  return { status, data };
};

// next Monday (in New York, at least 2 days ahead) at 17:00 New York
const nextMonday = () => {
  let day = A.addDays(A.dayIn(new Date(), TZ), 2);
  while (A.weekdayOf(day) !== 1) day = A.addDays(day, 1);
  return day;
};
const event = (id, day, hm, minutes, studentLink, name) => {
  const start = A.zonedToUtc(day, hm, TZ);
  return {
    id, status: 'confirmed', summary: `Arabic: ${name}`,
    description: `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${studentLink}\nStudentGroupName: ${name}`,
    start: { dateTime: start.toISOString(), timeZone: TZ }, end: { dateTime: new Date(start.getTime() + minutes * 60000).toISOString(), timeZone: TZ }
  };
};

describe('📅 Clash warning on admin-typed times', { skip: H.SKIP }, () => {
  let admin; let sara; let nour; let User; let Lead;
  before(async () => { await H.startDb(); User = require('../models/User'); Lead = require('../models/Lead'); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0; inserted.length = 0; patched.length = 0;
    admin = await H.makeUser({ name: 'Admin Ayman', email: 'admin.clash@test.local', role: 'admin' });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara.clash@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
    await H.makeUser({ name: 'Omar Test', email: 'omar.clash@test.local', role: 'student', studentGroupId: OMAR_LINK });
    nour = await H.makeUser({ name: 'Nour Test', email: 'nour.clash@test.local', role: 'student', studentGroupId: NOUR_LINK });
    existing = [event('omar1', nextMonday(), '17:00', 60, OMAR_LINK, 'Omar Test')]; // Sara already teaches Omar then
  });

  const setup = (body) => run(R.adminSetupWeekly, { params: { id: String(nour._id) }, body: { teacherId: String(sara._id), timeZone: TZ, sendWelcome: false, ...body }, user: admin });

  test('Set up weekly classes: a clash is warned (nothing booked, nothing sent); Book anyway books it; a free time books straight away', async () => {
    let r = await setup({ slots: [{ weekday: 1, time: '17:30', minutes: 45 }] });
    assert.equal(r.status, 409, JSON.stringify(r.data));
    assert.ok(r.data.message.includes('Teacher Sara already has "Arabic: Omar Test"'));
    assert.equal(r.data.clashes.length, 1);
    assert.equal(inserted.length, 0);
    assert.equal(sent.length, 0);

    r = await setup({ slots: [{ weekday: 1, time: '17:30', minutes: 45 }], allowClash: true });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(inserted.length, 1);

    inserted.length = 0;
    r = await setup({ slots: [{ weekday: 1, time: '18:00', minutes: 45 }] }); // starts when Omar's class ends: no clash
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(inserted.length, 1);
  });

  test('the student\'s own class with another teacher counts too', async () => {
    existing = [{ ...event('nourOther', nextMonday(), '10:00', 60, NOUR_LINK, 'Nour Test'), description: `TeacherGroupLink: https://chat.whatsapp.com/TESTotherTeacher9\nStudentGroupLink: ${NOUR_LINK}\nStudentGroupName: Nour Test` }];
    const r = await setup({ slots: [{ weekday: 1, time: '10:30', minutes: 30 }] });
    assert.equal(r.status, 409);
    assert.ok(r.data.message.includes('Nour Test already has'));
  });

  test('Enroll "I set the times now": warned with the clashes, the new account is not kept; Book anyway enrolls', async () => {
    const lead = await Lead.create({ fullName: 'Lina Family', email: 'lina.clash@test.local', whatsappNumber: '+15550100777', timezone: TZ, status: 'Trial Scheduled' });
    const body = { studentName: 'Lina Test', email: 'lina.login@test.local', studentGroupLink: 'https://chat.whatsapp.com/TESTfamilyLinaC1', timeZone: TZ, teacherId: String(sara._id), slots: [{ weekday: 1, time: '17:00', minutes: 45 }], sendWelcome: false };
    let r = await run(enrollLead, { params: { id: String(lead._id) }, body, user: admin });
    assert.equal(r.status, 409, JSON.stringify(r.data));
    assert.equal(r.data.clashes.length, 1);
    assert.equal(await User.countDocuments({ email: 'lina.login@test.local' }), 0);
    assert.equal((await Lead.findById(lead._id)).status, 'Trial Scheduled');

    r = await run(enrollLead, { params: { id: String(lead._id) }, body: { ...body, allowClash: true }, user: admin });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal((await Lead.findById(lead._id)).status, 'Enrolled');
  });

  test('Postpone with a typed time: a clash is warned, the class itself is not counted; Book anyway moves it', async () => {
    let day = A.addDays(nextMonday(), 1); // Nour on Tuesday
    existing.push(event('nour1', day, '17:00', 60, NOUR_LINK, 'Nour Test'));
    const newStart = A.zonedToUtc(nextMonday(), '17:15', TZ).toISOString();
    let r = await run(R.adminPostpone, { body: { eventId: 'nour1', mode: 'time', newStart }, user: admin });
    assert.equal(r.status, 409, JSON.stringify(r.data));
    assert.equal(patched.length, 0);

    r = await run(R.adminPostpone, { body: { eventId: 'nour1', mode: 'time', newStart: A.zonedToUtc(day, '17:30', TZ).toISOString() }, user: admin });
    assert.equal(r.status, 200, JSON.stringify(r.data)); // overlaps only its own old time: fine
    patched.length = 0;

    r = await run(R.adminPostpone, { body: { eventId: 'nour1', mode: 'time', newStart, allowClash: true }, user: admin });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(patched.length, 1);
  });
});
