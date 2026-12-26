// ✏️ 26 Dec 2026 (Ayman): "Change the trial" in Enrollments: make ONE booked trial 1 hour and / or give it to another
// teacher. The day and start time stay; the calendar class is changed in place; the family, the new teacher, the old
// teacher and the admin group are told. Families still book 30 minutes everywhere else.
// Google Calendar and WhatsApp are fakes here: nothing real is changed or sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

const ADMIN_GROUP = 'https://chat.whatsapp.com/TESTonlyAdminGroup3';
process.env.ADMIN_WHATSAPP_NUMBER = ADMIN_GROUP;

const calendarEvents = []; // what the calendar "has"
const patched = [];        // every change the code asked for
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: calendarEvents } }),
    get: async ({ eventId }) => {
      const ev = calendarEvents.find((e) => e.id === eventId);
      if (!ev) throw new Error('Not Found');
      return { data: ev };
    },
    patch: async ({ eventId, requestBody }) => {
      patched.push({ eventId, requestBody });
      return { data: {} };
    }
  }
};
const schedulePath = require.resolve('../controllers/scheduleController');
const fakeSchedule = new Module(schedulePath);
fakeSchedule.filename = schedulePath;
fakeSchedule.loaded = true;
fakeSchedule.exports = { calendar: fakeCalendar };
require.cache[schedulePath] = fakeSchedule;

const H = require('./owner/helpers');

const queued = [];
const W = require('../utils/whatsappBot');
W.queueMessages = async (list) => { queued.push(...list); };

const express = require('express');
const { changeTrial } = require('../controllers/trialController');
const { getLeads } = require('../controllers/leadAdminController');
const { protect, admin } = require('../middleware/authMiddleware');

const NY = 'America/New_York';
const SARA_GROUP = 'https://chat.whatsapp.com/TESTteacherSara1';
const OMAR_GROUP = 'https://chat.whatsapp.com/TESTteacherOmar1';

const serve = async () => {
  const app = express();
  app.use(express.json());
  app.get('/api/admin/leads', protect, admin, getLeads);
  app.post('/api/admin/leads/:id/change-trial', protect, admin, changeTrial);
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    res.status(res.statusCode >= 400 ? res.statusCode : 500).json({ message: err.message });
  });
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

describe('change a booked trial (1 hour, another teacher)', { skip: H.SKIP }, () => {
  let api;
  let Lead;
  let adminToken;
  let sara;
  let omar;
  let lead;
  let start;

  const trialEvent = (extra = {}) => ({
    id: 'trial-1',
    summary: '🎁 Free trial: Yusuf Test',
    description: `TeacherGroupLink: ${SARA_GROUP}\nFreeTrialFor: Yusuf Test\nParentWhatsApp: +1 555 010 0001\nFamilyTimeZone: ${NY}\n\nBooked by the family from the website (free trial, 30 minutes).`,
    start: { dateTime: start.toISOString(), timeZone: NY },
    end: { dateTime: new Date(start.getTime() + 30 * 60000).toISOString(), timeZone: NY },
    ...extra
  });

  before(async () => {
    api = await serve();
    Lead = require('../models/Lead');
    await H.startDb();
  });
  after(async () => {
    await api.close();
    await H.stopDb();
  });
  beforeEach(async () => {
    await H.clearDb();
    queued.length = 0;
    patched.length = 0;
    calendarEvents.length = 0;
    const boss = await H.makeUser({ name: 'Admin Ayman', email: 'admin@test.local', role: 'admin' });
    adminToken = H.normalToken(boss);
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', gender: 'female', teacherGroupId: SARA_GROUP });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher', gender: 'male', teacherGroupId: OMAR_GROUP });
    start = new Date(Math.ceil((Date.now() + 2 * 86400000) / 3600000) * 3600000);
    calendarEvents.push(trialEvent());
    lead = await Lead.create({ fullName: 'Yusuf Test', email: 'family@test.local', whatsappNumber: '+1 555 010 0001', timezone: NY,
      status: 'Trial Scheduled', trialStart: start, trialTeacher: sara._id, trialTeacherName: 'Teacher Sara', trialEventId: 'trial-1' });
  });

  const change = (body) => api.call('POST', `/api/admin/leads/${lead._id}/change-trial`, { token: adminToken, body });

  test('1 hour with another teacher: the class changes in place and all four are told', async () => {
    const r = await change({ minutes: 60, teacherId: String(omar._id) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(patched.length, 1);
    const p = patched[0];
    assert.equal(p.eventId, 'trial-1');
    assert.equal(new Date(p.requestBody.end.dateTime) - start, 60 * 60000, 'ends 1 hour after the same start');
    assert.equal(p.requestBody.start, undefined, 'the start time is not touched');
    assert.ok(p.requestBody.description.includes(`TeacherGroupLink: ${OMAR_GROUP}`));
    assert.ok(!p.requestBody.description.includes(SARA_GROUP), 'the old teacher is gone from the class');
    assert.ok(p.requestBody.description.includes('FreeTrialFor: Yusuf Test'), 'the family lines stay');
    assert.ok(p.requestBody.description.includes('(free trial, 1 hour)'));

    const saved = await Lead.findById(lead._id).lean();
    assert.equal(String(saved.trialTeacher), String(omar._id));
    assert.equal(saved.trialTeacherName, 'Teacher Omar');
    assert.equal(saved.trialMinutes, 60);

    assert.deepEqual(queued.map((m) => m.to), ['+1 555 010 0001', OMAR_GROUP, SARA_GROUP, ADMIN_GROUP]);
    assert.match(queued[0].text, /\*Teacher:\* Teacher Omar/);
    assert.match(queued[0].text, /\*Length:\* 1 hour/);
    assert.match(queued[1].text, /given to you/);
    assert.match(queued[2].text, /given to another teacher/);
    assert.match(queued[3].text, /was Teacher Sara/);

    const list = await api.call('GET', '/api/admin/leads', { token: adminToken });
    const row = list.data.leads.find((l) => l.fullName === 'Yusuf Test');
    assert.deepEqual({ teacher: row.trialTeacherName, minutes: row.trialMinutes }, { teacher: 'Teacher Omar', minutes: 60 });
  });

  test('only the length: the same teacher is told the new length, no message to an old teacher', async () => {
    const r = await change({ minutes: 60, teacherId: String(sara._id) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(patched[0].requestBody.description.includes(`TeacherGroupLink: ${SARA_GROUP}`));
    assert.deepEqual(queued.map((m) => m.to), ['+1 555 010 0001', SARA_GROUP, ADMIN_GROUP]);
    assert.match(queued[1].text, /now \*1 hour\* \(was 30 minutes\)/);
  });

  test('a class the new teacher has in the longer time is shown first; "Change anyway" changes it', async () => {
    calendarEvents.push({ id: 'omar-class', summary: 'Quran: Ali', description: `TeacherGroupLink: ${OMAR_GROUP}`,
      start: { dateTime: new Date(start.getTime() + 30 * 60000).toISOString() }, end: { dateTime: new Date(start.getTime() + 90 * 60000).toISOString() } });
    const r = await change({ minutes: 60, teacherId: String(omar._id) });
    assert.equal(r.status, 409);
    assert.equal(r.data.clash, true);
    assert.equal(patched.length, 0);
    assert.equal(queued.length, 0);
    const again = await change({ minutes: 60, teacherId: String(omar._id), changeAnyway: true });
    assert.equal(again.status, 200, JSON.stringify(again.data));
  });

  test('the trial itself never counts as a clash for its own teacher', async () => {
    const r = await change({ minutes: 60, teacherId: String(sara._id) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  });

  test('wrong requests are refused and change nothing', async () => {
    assert.equal((await change({ minutes: 45, teacherId: String(omar._id) })).status, 400, 'only 30 or 60');
    assert.equal((await change({ minutes: 30, teacherId: String(sara._id) })).status, 400, 'nothing to change');
    const noGroup = await H.makeUser({ name: 'Teacher NoGroup', email: 'ng@test.local', role: 'teacher' });
    assert.equal((await change({ minutes: 60, teacherId: String(noGroup._id) })).status, 400, 'a teacher who could not be told');
    calendarEvents[0] = trialEvent({ start: { dateTime: new Date(Date.now() - 60000).toISOString() } });
    assert.equal((await change({ minutes: 60, teacherId: String(omar._id) })).status, 400, 'a trial that has started');
    const noTrial = await Lead.create({ fullName: 'No Trial', email: 'nt@test.local', whatsappNumber: '+1 555 010 0002' });
    const r = await api.call('POST', `/api/admin/leads/${noTrial._id}/change-trial`, { token: adminToken, body: { minutes: 60 } });
    assert.equal(r.status, 400, 'no trial booked yet');
    assert.equal(patched.length, 0);
    assert.equal(queued.length, 0);
  });
});
