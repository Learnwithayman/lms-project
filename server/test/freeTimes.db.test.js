// 🔗 Row 51 (26 Dec 2026): a teacher's "free spots" link (view only). From Teacher hours the admin copies a link for
// 30-minute or 1-hour spots; the public page shows the teacher's free times for the next 2 weeks in the visitor's zone,
// with Cairo time beside them. The link never expires; "New link" turns the old one off. Nothing is booked.
// Google Calendar is a fake here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

const calendarEvents = [];
const writes = [];
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: calendarEvents } }),
    insert: async (x) => { writes.push(x); return { data: { id: 'x' } }; },
    patch: async (x) => { writes.push(x); return { data: {} }; }
  }
};
const schedulePath = require.resolve('../controllers/scheduleController');
const fakeSchedule = new Module(schedulePath);
fakeSchedule.filename = schedulePath;
fakeSchedule.loaded = true;
fakeSchedule.exports = { calendar: fakeCalendar };
require.cache[schedulePath] = fakeSchedule;

const H = require('./owner/helpers');
const express = require('express');
const { listLinks, getLink, openLink, shortName } = require('../controllers/freeTimesController');
const { protect, admin } = require('../middleware/authMiddleware');
const A = require('../utils/availability');

const SARA_GROUP = 'https://chat.whatsapp.com/TESTteacherSara1';
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '16:00', end: '18:00' })); // Cairo time

const serve = async () => {
  const app = express();
  app.use(express.json());
  app.get('/api/free-times/open', openLink);
  app.get('/api/free-times/links', protect, admin, listLinks);
  app.post('/api/free-times/links', protect, admin, getLink);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { token, body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    return { status: res.status, data };
  };
  return { call, close: () => new Promise((resolve) => server.close(resolve)) };
};

describe('teacher free-spots links (view only)', { skip: H.SKIP }, () => {
  let api;
  let adminToken;
  let teacherToken;
  let sara;

  before(async () => { api = await serve(); await H.startDb(); });
  after(async () => { await api.close(); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    calendarEvents.length = 0;
    writes.length = 0;
    const boss = await H.makeUser({ name: 'Admin Ayman', email: 'admin@test.local', role: 'admin' });
    adminToken = H.normalToken(boss);
    sara = await H.makeUser({ name: 'Sara Ahmed', email: 'sara@test.local', role: 'teacher', teacherGroupId: SARA_GROUP, availability: { weekly: ALL_WEEK } });
    teacherToken = H.normalToken(sara);
  });

  const keyOf = (url) => new URL(url).searchParams.get('k');
  const linkFor = (minutes, extra = {}) => api.call('POST', '/api/free-times/links', { token: adminToken, body: { teacherId: String(sara._id), minutes, ...extra } });

  test('names: the first name, or a title and the first name', () => {
    assert.equal(shortName('Sara Ahmed'), 'Sara');
    assert.equal(shortName('Ustadha Sara Ahmed'), 'Ustadha Sara');
    assert.equal(shortName(''), 'Teacher');
  });

  test('the same link is given again; a 30-minute and a 1-hour link are different; only admins get them', async () => {
    const a = await linkFor(30);
    assert.equal(a.status, 201, JSON.stringify(a.data));
    assert.match(a.data.url, /\/free-times\?k=/);
    const again = await linkFor(30);
    assert.equal(again.status, 200);
    assert.equal(again.data.url, a.data.url, 'copying twice gives the same link');
    const hour = await linkFor(60);
    assert.notEqual(hour.data.url, a.data.url);
    const list = await api.call('GET', '/api/free-times/links', { token: adminToken });
    assert.equal(list.data.links.length, 2);
    assert.equal((await linkFor(45)).status, 400);
    const teacherTry = await api.call('POST', '/api/free-times/links', { token: teacherToken, body: { teacherId: String(sara._id), minutes: 30 } });
    assert.ok(teacherTry.status >= 401 && teacherTry.status <= 403, 'a teacher cannot make links');
  });

  test('the page shows 2 weeks of free spots in the visitor zone with Cairo time; classes are left out; nothing is written', async () => {
    const hourLink = await linkFor(60);
    const halfLink = await linkFor(30);
    // a class of Sara's tomorrow + 2 days at 16:00 Cairo
    const day = A.addDays(A.dayIn(new Date(), A.CAIRO_TZ), 3);
    const classStart = A.zonedToUtc(day, '16:00', A.CAIRO_TZ);
    calendarEvents.push({ id: 'c1', summary: 'Quran: Ali', description: `TeacherGroupLink: ${SARA_GROUP}`,
      start: { dateTime: classStart.toISOString() }, end: { dateTime: new Date(classStart.getTime() + 30 * 60000).toISOString() } });

    const r = await api.call('GET', `/api/free-times/open?k=${keyOf(hourLink.data.url)}&tz=Europe/London`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.teacherName, 'Sara');
    assert.equal(r.data.minutes, 60);
    assert.equal(r.data.timeZone, 'Europe/London');
    assert.ok(r.data.days.length >= 12 && r.data.days.length <= 15, `about 2 weeks of days (${r.data.days.length})`);
    const all = r.data.days.flatMap((d) => d.times);
    assert.ok(all.every((t) => /PM|AM/.test(t.label) && /PM|AM/.test(t.cairo)));
    const london = A.fmtTime(new Date(all[0].start), 'Europe/London');
    assert.ok(london.includes(all[0].label), 'the label is the visitor\'s own time');
    assert.ok(!all.some((t) => t.start === classStart.toISOString()), 'a time with a class is not free');
    const lastDay = r.data.days.find((d) => d.day === A.dayIn(classStart, 'Europe/London'));
    assert.ok(lastDay && lastDay.times.some((t) => t.start === new Date(classStart.getTime() + 30 * 60000).toISOString()), 'the hour after the class is free');

    const half = await api.call('GET', `/api/free-times/open?k=${keyOf(halfLink.data.url)}&tz=Not/AZone`);
    assert.equal(half.data.timeZone, A.STUDENT_TZ, 'an unknown zone falls back to the family default');
    assert.ok(half.data.days.flatMap((d) => d.times).length > all.length, 'more 30-minute spots than 1-hour spots');
    assert.equal(writes.length, 0, 'nothing is booked or changed');
    assert.ok(!JSON.stringify(r.data).includes('Ali'), 'no student or class name on the page');
  });

  test('"New link" turns the old link off; a wrong key is refused', async () => {
    const old = await linkFor(30);
    const fresh = await linkFor(30, { renew: true });
    assert.notEqual(fresh.data.url, old.data.url);
    assert.equal((await api.call('GET', `/api/free-times/open?k=${keyOf(old.data.url)}`)).status, 410);
    assert.equal((await api.call('GET', `/api/free-times/open?k=${keyOf(fresh.data.url)}`)).status, 200);
    assert.equal((await api.call('GET', '/api/free-times/open?k=nope')).status, 404);
    assert.equal((await api.call('GET', '/api/free-times/open')).status, 404);
  });
});
