// 🕒 Item 54 (28 Dec 2026): the family changes a class time themselves, at once, 5+ hours before the class.
// "Change this class time" moves ONE class (within 7 days, earlier or later, a free time of the same teacher);
// "Change my weekly times" moves one weekly class for good. The family sees only their own time (no Cairo time);
// the teacher is told in Cairo time. Google Calendar and WhatsApp are fakes here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

let existing = [];
let masters = [];
const inserted = [];
const patched = [];
const deleted = [];
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: existing } }),
    insert: async ({ requestBody }) => { inserted.push(requestBody); return { data: { id: `new-${inserted.length}`, ...requestBody } }; },
    delete: async ({ eventId }) => { deleted.push(eventId); return {}; },
    get: async ({ eventId }) => ({ data: masters.find((e) => e.id === eventId) || existing.find((e) => e.id === eventId) }),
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

const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherMove01';
const OMAR_LINK = 'https://chat.whatsapp.com/TESTfamilyOmarM1';
const NOUR_LINK = 'https://chat.whatsapp.com/TESTfamilyNourM1';
const TZ = 'America/New_York';
const ALL_DAY = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '24:00' }));

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; this.headersSent = true; return this; }, headersSent: false };
  await fn(req, res);
  return { status, data };
};

// a Sunday (New York) at least 9 days ahead
const farSunday = () => {
  let day = A.addDays(A.dayIn(new Date(), TZ), 9);
  while (A.weekdayOf(day) !== 0) day = A.addDays(day, 1);
  return day;
};
const event = (id, day, hm, minutes, studentLink, name, extra = {}) => {
  const start = A.zonedToUtc(day, hm, TZ);
  return {
    id, status: 'confirmed', summary: name,
    description: `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${studentLink}\nStudentGroupName: ${name}`,
    start: { dateTime: start.toISOString(), timeZone: TZ }, end: { dateTime: new Date(start.getTime() + minutes * 60000).toISOString(), timeZone: TZ },
    ...extra
  };
};
const iso = (day, hm) => A.zonedToUtc(day, hm, TZ).toISOString();

describe('🕒 Item 54: the family changes a class time', { skip: H.SKIP }, () => {
  let admin; let nour; let sun;
  before(async () => { await H.startDb(); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0; inserted.length = 0; patched.length = 0; deleted.length = 0;
    admin = await H.makeUser({ name: 'Admin Ayman', email: 'admin.move@test.local', role: 'admin' });
    await H.makeUser({ name: 'Teacher Sara', email: 'sara.move@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK, availability: { weekly: ALL_DAY, blocked: [], extra: [] } });
    await H.makeUser({ name: 'Omar Test', email: 'omar.move@test.local', role: 'student', studentGroupId: OMAR_LINK, timezone: TZ });
    nour = await H.makeUser({ name: 'Nour Test', email: 'nour.move@test.local', role: 'student', studentGroupId: NOUR_LINK, timezone: TZ });
    sun = farSunday();
    // Nour: every Sunday 10:00 New York (4 weeks shown); Sara teaches Omar on that Sunday at 13:00, and at 15:00 in week 3 only
    existing = [0, 1, 2, 3].map((k) => event(`n${k + 1}`, A.addDays(sun, 7 * k), '10:00', 60, NOUR_LINK, 'Nour Test', { recurringEventId: 'nourSeries' }));
    existing.push(event('omar1', sun, '13:00', 60, OMAR_LINK, 'Omar Test'));
    existing.push(event('omar3', A.addDays(sun, 14), '15:00', 60, OMAR_LINK, 'Omar Test'));
    masters = [{ ...existing[0], id: 'nourSeries', recurrence: ['RRULE:FREQ=WEEKLY'] }];
  });

  test('one class: free times are within 7 days, earlier or later, the same day too; it moves at once and both sides are told', async () => {
    const r = await run(R.getChangeTimeOptions, { query: { eventId: 'n1' }, body: {}, user: nour });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const slots = r.data.slots.map((d) => new Date(d).toISOString());
    assert.ok(slots.includes(iso(sun, '12:00')), 'the same day, later');
    assert.ok(slots.includes(iso(A.addDays(sun, -2), '10:00')), 'earlier in the week');
    assert.ok(!slots.includes(iso(sun, '10:00')), 'not its own time');
    assert.ok(!slots.includes(iso(sun, '13:00')), "not when the teacher teaches Omar");
    assert.ok(!slots.includes(iso(A.addDays(sun, 8), '10:00')), 'not more than 7 days away');

    const m = await run(R.studentChangeTime, { body: { eventId: 'n1', start: iso(sun, '12:00') }, user: nour });
    assert.equal(m.status, 200, JSON.stringify(m.data));
    assert.equal(patched.length, 1);
    assert.equal(patched[0].eventId, 'n1');
    assert.equal(patched[0].requestBody.start.dateTime, iso(sun, '12:00'));
    const fam = sent.find((x) => x.to === NOUR_LINK);
    const tea = sent.find((x) => x.to === TEACHER_LINK);
    assert.ok(fam && fam.text.includes('New York time') && !fam.text.includes('Cairo'), fam && fam.text);
    assert.ok(tea && tea.text.includes('Cairo') && tea.text.includes('this class only'), tea && tea.text);
  });

  test('one class: a busy time is refused, and under 5 hours or a group class cannot be changed online', async () => {
    let r = await run(R.studentChangeTime, { body: { eventId: 'n1', start: iso(sun, '13:00') }, user: nour });
    assert.equal(r.status, 409);
    assert.equal(patched.length, 0);

    const soon = new Date(Date.now() + 2 * 3600000);
    existing.push({ ...event('soon', A.dayIn(soon, TZ), '10:00', 60, NOUR_LINK, 'Nour Test'), start: { dateTime: soon.toISOString(), timeZone: TZ }, end: { dateTime: new Date(soon.getTime() + 3600000).toISOString(), timeZone: TZ } });
    r = await run(R.getChangeTimeOptions, { query: { eventId: 'soon' }, body: {}, user: nour });
    assert.equal(r.status, 400);

    existing.push(event('grp', A.addDays(sun, 1), '10:00', 60, NOUR_LINK, 'Nour Test', { description: `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${NOUR_LINK}\nStudentGroupName: Nour Test\nLMSGroupID: abc` }));
    r = await run(R.getChangeTimeOptions, { query: { eventId: 'grp' }, body: {}, user: nour });
    assert.equal(r.status, 400);
    assert.ok(r.data.message.includes('group class'));
  });

  test('every week: free weekly times must be free in each of 4 weeks; the change makes a new weekly class and stops the old one', async () => {
    const o = await run(R.getWeeklyChangeOptions, { query: {}, body: {}, user: nour });
    assert.equal(o.status, 200, JSON.stringify(o.data));
    assert.equal(o.data.weekly.length, 1);
    assert.equal(o.data.weekly[0].label, 'Sunday 10:00 AM');
    assert.equal(o.data.weekly[0].next.length, 4);
    const from = new Date(o.data.weekly[0].next[0]).toISOString();

    const f = await run(R.getWeeklyChangeFree, { query: { seriesId: 'nourSeries', from }, body: {}, user: nour });
    assert.equal(f.status, 200, JSON.stringify(f.data));
    const labels = f.data.times.map((x) => x.label);
    assert.ok(labels.includes('Sunday 12:00 PM'));
    assert.ok(!labels.includes('Sunday 1:00 PM'), 'Omar has Sara then');
    assert.ok(!labels.includes('Sunday 3:00 PM'), 'busy in week 3 only: not free every week');
    assert.ok(!labels.includes('Sunday 10:00 AM'), 'not the same time');

    const c = await run(R.studentWeeklyChange, { body: { seriesId: 'nourSeries', from, weekday: 0, time: '12:00' }, user: nour });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].start.dateTime, `${sun}T12:00:00`);
    assert.equal(inserted[0].start.timeZone, TZ);
    assert.deepEqual(inserted[0].recurrence, ['RRULE:FREQ=WEEKLY']);
    assert.ok(inserted[0].description.includes(NOUR_LINK));
    assert.ok(deleted.includes('nourSeries') || patched.some((p) => p.eventId === 'nourSeries'), 'the old weekly class stops');
    const fam = sent.find((x) => x.to === NOUR_LINK);
    const tea = sent.find((x) => x.to === TEACHER_LINK);
    assert.ok(fam && fam.text.includes('every *Sunday 12:00 PM*') && fam.text.includes('every Sunday 10:00 AM') && !fam.text.includes('Cairo'), fam && fam.text);
    assert.ok(tea && tea.text.includes('Cairo') && tea.text.includes('Nour Test'), tea && tea.text);

    const busy = await run(R.studentWeeklyChange, { body: { seriesId: 'nourSeries', from, weekday: 0, time: '15:00' }, user: nour });
    assert.equal(busy.status, 409);
  });

  test('every week: the admin can do it from the Manage window (undo + messages held 1 minute)', async () => {
    const o = await run(R.getAdminWeeklyChangeOptions, { query: { studentId: String(nour._id) }, body: {}, user: admin });
    assert.equal(o.status, 200, JSON.stringify(o.data));
    const from = new Date(o.data.weekly[0].next[1]).toISOString(); // from the second week
    const c = await run(R.adminWeeklyChange, { body: { studentId: String(nour._id), seriesId: 'nourSeries', from, weekday: 1, time: '09:00' }, user: admin });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].start.dateTime, `${A.addDays(sun, 8)}T09:00:00`);
    assert.ok(patched.some((p) => p.eventId === 'nourSeries' && /UNTIL=/.test(p.requestBody.recurrence[0])), 'the old weekly class stops after the first week');
    assert.ok(c.data.message.includes('undo'));
    assert.ok(sent.every((x) => x.held), 'admin messages wait 1 minute');
  });
});
