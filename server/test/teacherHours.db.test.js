// 🗓️ Item 16 (10 Dec 2026): the admin's teacher hours week view (read only).
// Google Calendar is a fake here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

let events = [];
let writes = 0;
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: events } }),
    insert: async () => { writes++; return { data: {} }; },
    delete: async () => { writes++; return {}; },
    get: async () => ({ data: {} }),
    patch: async () => { writes++; return { data: {} }; }
  }
};
const schedulePath = require.resolve('../controllers/scheduleController');
const fakeSchedule = new Module(schedulePath);
fakeSchedule.filename = schedulePath;
fakeSchedule.loaded = true;
fakeSchedule.exports = { calendar: fakeCalendar };
require.cache[schedulePath] = fakeSchedule;

const H = require('./owner/helpers');
const { getTeacherHours, _test } = require('../controllers/teacherHoursController');
const A = require('../utils/availability');

const SARA_LINK = 'https://chat.whatsapp.com/TESTteacherSara1';
const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};

describe('🗓️ Teacher hours week view', { skip: H.SKIP }, () => {
  before(async () => { await H.startDb(); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => { await H.clearDb(); events = []; writes = 0; });

  test('the Monday of any day, and touching hours join up', () => {
    assert.equal(_test.mondayOf('2026-12-10'), '2026-12-07'); // Thursday
    assert.equal(_test.mondayOf('2026-12-13'), '2026-12-07'); // Sunday
    assert.equal(_test.mondayOf('2026-12-07'), '2026-12-07');
    assert.deepEqual(_test.mergeRanges([[600, 720], [700, 800], [900, 960]]), [[600, 800], [900, 960]]);
  });

  test('a week: free hours per day, blocked day, extra hours, classes (one outside the hours), not confirmed list', async () => {
    const week = '2026-12-07';
    await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: SARA_LINK, availability: {
      weekly: [{ day: 1, start: '16:00', end: '21:00' }, { day: 3, start: '16:00', end: '21:00' }, { day: 3, start: '21:00', end: '24:00' }],
      blocked: ['2026-12-09'], extra: [{ date: '2026-12-12', start: '10:00', end: '12:00' }], confirmedAt: new Date('2026-11-01')
    } });
    await H.makeUser({ name: 'Teacher Old', email: 'old@test.local', role: 'teacher' });
    const at = (day, hm) => A.zonedToUtc(day, hm, A.CAIRO_TZ).toISOString();
    events = [
      { id: 'e1', summary: 'Nour Test', description: `TeacherGroupLink: ${SARA_LINK}`, start: { dateTime: at('2026-12-07', '17:00') }, end: { dateTime: at('2026-12-07', '18:00') } },
      { id: 'e2', summary: 'Late Kid', description: `TeacherGroupLink: ${SARA_LINK}`, start: { dateTime: at('2026-12-07', '22:00') }, end: { dateTime: at('2026-12-07', '22:30') } },
      { id: 'e3', summary: 'Other teacher', description: 'TeacherGroupLink: https://chat.whatsapp.com/TESTsomeoneElse1', start: { dateTime: at('2026-12-07', '17:00') }, end: { dateTime: at('2026-12-07', '18:00') } }
    ];
    const r = await run(getTeacherHours, { query: { week: '2026-12-10' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.week, week);
    assert.equal(r.data.days.length, 7);
    assert.equal(r.data.teachers.length, 1);
    assert.deepEqual(r.data.noHours, ['Teacher Old']);
    const sara = r.data.teachers[0];
    const mon = sara.days[0];
    assert.deepEqual(mon.free, [[960, 1260]]);
    assert.equal(mon.classes.length, 2);
    assert.equal(mon.classes[0].title, 'Nour Test');
    assert.equal(mon.classes[0].start, 1020);
    assert.equal(mon.classes[0].outside, false);
    assert.equal(mon.classes[1].outside, true);
    const wed = sara.days[2];
    assert.equal(wed.blocked, true);
    assert.deepEqual(wed.free, []);
    assert.deepEqual(sara.days[5].free, [[600, 720]]); // Saturday extra hours
    assert.deepEqual(r.data.notConfirmed.map((t) => t.name), ['Teacher Sara']);
    assert.equal(writes, 0); // read only
  });
});
