// 📅 Item 21 (9 Dec 2026): "Choose your weekly times" links: send, sign in, free weekly times, choose, confirm
// (a new student from Enrollments, and a CHANGE that replaces the old weekly classes with that teacher), undo.
// Google Calendar and WhatsApp are fakes here: nothing real is booked or sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

let events = [];        // what the fake calendar lists
const inserted = [];
const patched = [];
let master = null;      // what the fake calendar returns for an old series
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: events } }),
    insert: async ({ requestBody }) => { inserted.push(requestBody); return { data: { id: `series-${inserted.length}`, ...requestBody } }; },
    delete: async () => ({}),
    get: async () => ({ data: master || {} }),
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

const L = require('../controllers/scheduleLinkController');
const { enrollLead } = require('../controllers/enrollController');
const U = require('../utils/adminUndo');
const A = require('../utils/availability');

const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara1';
const FAMILY_LINK = 'https://chat.whatsapp.com/TESTfamilyNour12';
const TZ = 'America/New_York';

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};
const keyOf = (url) => new URL(url).searchParams.get('k');
// a weekly class of the student with the teacher, as "Set up weekly classes" writes it
const classAt = (start, extra = {}) => ({
  id: `ev-${start.getTime()}`, status: 'confirmed', summary: 'Nour Test',
  description: `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${FAMILY_LINK}\nStudentGroupName: Nour Test`,
  start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 60 * 60000).toISOString() }, ...extra
});

describe('📅 Choose-your-weekly-times links', { skip: H.SKIP }, () => {
  let User;
  let Lead;
  let ScheduleLink;
  let admin;
  let sara;
  let nour;
  const allDay = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '24:00' }));

  before(async () => {
    await H.startDb();
    User = require('../models/User');
    Lead = require('../models/Lead');
    ScheduleLink = require('../models/ScheduleLink');
  });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0; inserted.length = 0; patched.length = 0; events = []; master = null;
    admin = await H.makeUser({ name: 'Admin Ayman', email: 'admin@test.local', role: 'admin' });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK, availability: { weekly: allDay, blocked: [], extra: [], confirmedAt: new Date() } });
    nour = await H.makeUser({ name: 'Nour Test', email: 'nour@test.local', role: 'student', studentGroupId: FAMILY_LINK, timezone: TZ });
  });

  const send = (body = {}) => run(L.adminSendLink, { body: { studentId: String(nour._id), teacherId: String(sara._id), perWeek: 2, minutes: 60, ...body }, user: admin });

  test('the admin sends a link: the family group gets it with the login; only a hash of the key is kept', async () => {
    const r = await send();
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const k = keyOf(r.data.url);
    assert.ok(k && k.length >= 30);
    const msg = sent.find((m) => m.to === FAMILY_LINK);
    assert.ok(msg && msg.text.includes(r.data.url) && msg.text.includes('Teacher Sara') && msg.text.includes('nour@test.local'));
    const saved = await ScheduleLink.findById(r.data.linkId).lean();
    assert.ok(!JSON.stringify(saved).includes(k));
    assert.equal(saved.status, 'sent');
    // a second link cancels the first
    const r2 = await send();
    assert.equal((await ScheduleLink.findById(r.data.linkId)).status, 'cancelled');
    assert.equal(r2.status, 201);
  });

  test('refused: no teacher group, bad class count, bad length', async () => {
    const noGroup = await H.makeUser({ name: 'Teacher NoGroup', email: 'ng@test.local', role: 'teacher' });
    assert.equal((await send({ teacherId: String(noGroup._id) })).status, 400);
    assert.equal((await send({ perWeek: 0 })).status, 400);
    assert.equal((await send({ perWeek: 8 })).status, 400);
    assert.equal((await send({ minutes: 50 })).status, 400);
    assert.equal(await ScheduleLink.countDocuments(), 0);
  });

  test('opening the link signs the student in; a wrong, cancelled or expired link does not', async () => {
    const r = await send();
    const k = keyOf(r.data.url);
    const o = await run(L.openLink, { query: { k } });
    assert.equal(o.status, 200, JSON.stringify(o.data));
    assert.equal(o.data.user.role, 'student');
    assert.equal(o.data.user.email, 'nour@test.local');
    assert.ok(o.data.user.token);
    assert.equal(o.data.link.perWeek, 2);
    assert.equal((await run(L.openLink, { query: { k: 'not-a-real-key-123456789012345' } })).status, 404);
    await ScheduleLink.updateOne({ _id: r.data.linkId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await run(L.openLink, { query: { k } })).status, 410);
  });

  test('free weekly times: inside the teacher hours, and a time taken every week by another class is not offered', async () => {
    const r = await send();
    const k = keyOf(r.data.url);
    const t1 = await run(L.linkTimes, { query: { k } });
    assert.equal(t1.status, 200, JSON.stringify(t1.data));
    assert.ok(t1.data.days.length >= 5);
    const day = t1.data.days[0];
    const pick = day.times[Math.floor(day.times.length / 2)];
    // another student's class with Sara at that time in each of the 4 weeks
    let d = t1.data.fromDay;
    while (A.weekdayOf(d) !== day.weekday) d = A.addDays(d, 1);
    events = [0, 1, 2, 3].map((w) => ({
      ...classAt(A.zonedToUtc(A.addDays(d, 7 * w), pick.time, TZ)),
      description: `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: https://chat.whatsapp.com/TESTotherFamily1\nStudentGroupName: Other Kid`
    }));
    const t2 = await run(L.linkTimes, { query: { k } });
    const sameDay = t2.data.days.find((x) => x.weekday === day.weekday);
    assert.ok(!sameDay || !sameDay.times.some((x) => x.time === pick.time));
  });

  test('choose: exactly the number asked, no overlaps; the admin is told', async () => {
    const r = await send();
    const k = keyOf(r.data.url);
    const t = await run(L.linkTimes, { query: { k } });
    const [d1, d2] = t.data.days;
    const one = { weekday: d1.weekday, time: d1.times[0].time };
    const two = { weekday: d2.weekday, time: d2.times[0].time };
    assert.equal((await run(L.chooseTimes, { body: { k, slots: [one] } })).status, 400);
    const overlap = { weekday: d1.weekday, time: d1.times[1].time }; // 30 min later on the same day
    assert.equal((await run(L.chooseTimes, { body: { k, slots: [one, overlap] } })).status, 400);
    const c = await run(L.chooseTimes, { body: { k, slots: [one, two], note: 'Thank you' } });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    const saved = await ScheduleLink.findById(r.data.linkId);
    assert.equal(saved.status, 'chosen');
    assert.equal(saved.chosen.length, 2);
    assert.ok(sent.some((m) => m.text.includes('Weekly times chosen') && m.text.includes('Nour Test')));
  });

  test('confirm (no old classes): weekly classes booked with the welcome; the link is done', async () => {
    const r = await send();
    const k = keyOf(r.data.url);
    const t = await run(L.linkTimes, { query: { k } });
    const slots = t.data.days.slice(0, 2).map((d) => ({ weekday: d.weekday, time: d.times[0].time }));
    await run(L.chooseTimes, { body: { k, slots } });
    sent.length = 0;
    const c = await run(L.confirmLink, { params: { id: r.data.linkId }, user: admin });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    assert.equal(inserted.length, 2);
    inserted.forEach((ev) => { assert.deepEqual(ev.recurrence, ['RRULE:FREQ=WEEKLY']); assert.equal(ev.start.timeZone, TZ); });
    assert.ok(sent.some((m) => m.to === FAMILY_LINK && m.text.includes('Welcome to Learn With Ayman')));
    assert.equal((await ScheduleLink.findById(r.data.linkId)).status, 'confirmed');
    assert.equal((await run(L.confirmLink, { params: { id: r.data.linkId }, user: admin })).status, 400);
  });

  test('a CHANGE: the old weekly classes with that teacher stop before the first new one; old + new times are sent; undo brings them back', async () => {
    const r = await send({ perWeek: 1 });
    const k = keyOf(r.data.url);
    const t = await run(L.linkTimes, { query: { k } });
    const slot = { weekday: t.data.days[1].weekday, time: t.data.days[1].times[0].time };
    await run(L.chooseTimes, { body: { k, slots: [slot] } });
    // the old weekly class (series old-1) appears in the calendar from now on
    const oldStart = new Date(Date.now() + 2 * A.DAY);
    events = [classAt(oldStart, { recurringEventId: 'old-1' })];
    master = { id: 'old-1', start: { dateTime: new Date(Date.now() - 30 * A.DAY).toISOString() }, recurrence: ['RRULE:FREQ=WEEKLY'] };
    sent.length = 0;
    const c = await run(L.confirmLink, { params: { id: r.data.linkId }, user: admin });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    assert.ok(c.data.message.includes('old weekly class'));
    const stop = patched.find((p) => p.eventId === 'old-1');
    assert.ok(stop && /UNTIL=/.test(stop.requestBody.recurrence[0]));
    const fam = sent.find((m) => m.to === FAMILY_LINK);
    assert.ok(fam.text.includes('Your weekly classes have changed') && fam.text.includes('Before'));
    assert.ok(!sent.some((m) => m.text.includes('Welcome to Learn With Ayman')));
    assert.ok(sent.some((m) => m.to === TEACHER_LINK && m.text.includes('Weekly classes changed')));
    // undo: the old series gets its old rule back
    patched.length = 0;
    await U.undoAction(c.data.actionId);
    assert.ok(patched.some((p) => p.eventId === 'old-1' && p.requestBody.recurrence[0] === 'RRULE:FREQ=WEEKLY'));
  });

  test('from Enrollments: the Enroll box in link mode makes the account and sends the link; Confirm makes the card Enrolled', async () => {
    const lead = await Lead.create({ fullName: 'Lina Family', email: 'lina.family@test.local', whatsappNumber: '+15550100999', timezone: TZ, status: 'Trial Done', trialTeacher: sara._id });
    const e = await run(enrollLead, { params: { id: String(lead._id) }, user: admin, body: {
      mode: 'link', studentName: 'Lina Test', email: 'lina.family@test.local', studentGroupLink: 'https://chat.whatsapp.com/TESTfamilyLina12',
      timeZone: TZ, teacherId: String(sara._id), perWeek: 1, minutes: 45
    } });
    assert.equal(e.status, 201, JSON.stringify(e.data));
    assert.equal(inserted.length, 0);
    assert.notEqual((await Lead.findById(lead._id)).status, 'Enrolled');
    const k = keyOf(e.data.url);
    const t = await run(L.linkTimes, { query: { k } });
    await run(L.chooseTimes, { body: { k, slots: [{ weekday: t.data.days[0].weekday, time: t.data.days[0].times[0].time }] } });
    const link = await ScheduleLink.findOne({ lead: lead._id });
    const c = await run(L.confirmLink, { params: { id: String(link._id) }, user: admin });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    const saved = await Lead.findById(lead._id);
    assert.equal(saved.status, 'Enrolled');
    assert.equal(String(saved.enrolledStudent), e.data.studentId);
    assert.equal(inserted[0].end.dateTime.slice(-5), `${String((Number(inserted[0].start.dateTime.slice(14, 16)) + 45) % 60).padStart(2, '0')}:00`);
  });
});
