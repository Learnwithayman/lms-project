// 🗓️ Item 11 (6 Dec 2026): the trial time is already agreed with the family in a chat (Instagram, Facebook...).
// - The website form's new tick is saved on the request, and the two WhatsApp texts say so. Without the tick the
//   request and both texts are exactly as before.
// - Enrollments "📅 Book the trial": the class goes on the calendar like a website booking, the three usual WhatsApp
//   messages go out, a class the teacher already has at that time is shown first, and wrong requests are refused.
// Google Calendar and WhatsApp are fakes here: nothing real is booked or sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

// ---------- fakes, in place BEFORE the controllers are loaded ----------
const ADMIN_GROUP = 'https://chat.whatsapp.com/TESTonlyAdminGroup2';
process.env.ADMIN_WHATSAPP_NUMBER = ADMIN_GROUP;

// Google Calendar: availability.js takes `calendar` from scheduleController, so a fake module stands in for it.
const calendarEvents = []; // what the calendar "has"
const inserted = [];       // every class the code asked to create
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: calendarEvents } }),
    insert: async ({ requestBody }) => {
      inserted.push(requestBody);
      return { data: { id: `fake-event-${inserted.length}` } };
    }
  }
};
const schedulePath = require.resolve('../controllers/scheduleController');
const fakeSchedule = new Module(schedulePath);
fakeSchedule.filename = schedulePath;
fakeSchedule.loaded = true;
fakeSchedule.exports = { calendar: fakeCalendar };
require.cache[schedulePath] = fakeSchedule;

const H = require('./owner/helpers'); // the in-memory database, test users and the test JWT secret

// WhatsApp: every message is caught here instead of going to the phone queue.
const queued = [];
const W = require('../utils/whatsappBot');
W.queueMessages = async (list) => {
  queued.push(...list);
};

const express = require('express');
const { captureTrialLead } = require('../controllers/leadController');
const { listTrialTeachers, bookAgreedTrial } = require('../controllers/trialController');
const { getLeads } = require('../controllers/leadAdminController');
const { protect, admin } = require('../middleware/authMiddleware');
const A = require('../utils/availability');

const NY = 'America/New_York';

const serve = async () => {
  const app = express();
  app.use(express.json());
  app.post('/api/leads/trial', captureTrialLead);
  app.get('/api/admin/leads', protect, admin, getLeads);
  app.get('/api/admin/leads/trial-teachers', protect, admin, listTrialTeachers);
  app.post('/api/admin/leads/:id/book-trial', protect, admin, bookAgreedTrial);
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    res.status(res.statusCode >= 400 ? res.statusCode : 500).json({ message: err.message });
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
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

// A day some days ahead, as the admin types it ('YYYY-MM-DD' in the family's zone)
const dayAhead = (days, zone = NY) => A.dayIn(new Date(Date.now() + days * A.DAY), zone);

describe('trial time already agreed in a chat', { skip: H.SKIP }, () => {
  let api;
  let Lead;
  let adminToken;
  let sara;
  let omar;
  let student;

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
    inserted.length = 0;
    calendarEvents.length = 0;
    const boss = await H.makeUser({ name: 'Admin Ayman', email: 'admin@test.local', role: 'admin' });
    adminToken = H.normalToken(boss);
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', gender: 'female', trialsOpen: true, teacherGroupId: 'https://chat.whatsapp.com/TESTteacherSara1' });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher', gender: 'male' });
    student = await H.makeUser({ name: 'A Student', email: 'student@test.local', role: 'student' });
  });

  const family = (extra = {}) => ({
    fullName: 'Yusuf Test', email: 'family@test.local', whatsappNumber: '+1 555 010 0001',
    preferredSubjects: ['Quran'], referral: 'Instagram', ...extra
  });
  const agreedLead = (extra = {}) => Lead.create({ ...family(), timeAgreedInChat: true, timezone: NY, teacherGender: 'female', ...extra });

  test('19:00 in New York in winter is 00:00 UTC the next day and 2:00 AM in Cairo', () => {
    const when = A.zonedToUtc('2026-12-20', '19:00', NY);
    assert.equal(when.toISOString(), '2026-12-21T00:00:00.000Z');
    assert.match(A.fmtTime(when, A.CAIRO_TZ), /Dec 21, 2:00 AM/);
  });

  test('the form tick is saved and both WhatsApp texts say the time is already agreed', async () => {
    const r = await api.call('POST', '/api/leads/trial', { body: family({ timeAgreed: true, timezone: NY, teacherGender: 'Male' }) });
    assert.equal(r.status, 201);
    const lead = await Lead.findOne({ fullName: 'Yusuf Test' }).lean();
    assert.equal(lead.timeAgreedInChat, true);
    assert.equal(lead.timezone, NY);
    assert.equal(lead.teacherGender, 'male');
    assert.equal(lead.status, 'New Request');

    assert.equal(queued.length, 2);
    assert.equal(queued[0].to, '+1 555 010 0001');
    assert.match(queued[0].text, /at the time we already agreed with you in our chat/);
    assert.doesNotMatch(queued[0].text, /will reach out shortly to schedule/);
    assert.equal(queued[1].to, ADMIN_GROUP);
    assert.match(queued[1].text, /Time already agreed in chat/);
    assert.match(queued[1].text, /Book the trial/);
    assert.equal(inserted.length, 0, 'the form alone books nothing');
  });

  test('without the tick the request and both WhatsApp texts are exactly as before', async () => {
    const r = await api.call('POST', '/api/leads/trial', { body: family({ timezone: 'Not/AZone', teacherGender: 'anyone' }) });
    assert.equal(r.status, 201);
    const lead = await Lead.findOne({ fullName: 'Yusuf Test' }).lean();
    assert.equal(lead.timeAgreedInChat, false);
    assert.equal(lead.timezone, '', 'a time zone we do not know is not saved');
    assert.equal(lead.teacherGender, '');

    const oldWelcome = 'السلام عليكم / Assalamu Alaikum Yusuf Test! ✨\n\nWelcome to Learn With Ayman! We have successfully received your request for a Free Trial class.\n\nOur admin team is currently reviewing your preferred subjects and will reach out shortly to schedule your session.\n\nIf you have any immediate questions, feel free to reply to this message! 📚\n\nWarm regards,\n*Learn With Ayman Support Team*';
    const oldAlert = '🚨 *New Trial Request!*\n\n*Name:* Yusuf Test\n*Phone:* +1 555 010 0001\n*Subjects:* Quran\n*Told about us by:* Instagram\n\nPlease check the dashboard to schedule them.';
    assert.deepEqual(queued, [{ to: '+1 555 010 0001', text: oldWelcome }, { to: ADMIN_GROUP, text: oldAlert }]);
  });

  test('the admin can choose any teacher; one without a WhatsApp group is marked', async () => {
    const r = await api.call('GET', '/api/admin/leads/trial-teachers', { token: adminToken });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.teachers.map((t) => t.name), ['Teacher Omar', 'Teacher Sara']);
    const s = r.data.teachers.find((t) => t.name === 'Teacher Sara');
    assert.deepEqual({ gender: s.gender, trialsOpen: s.trialsOpen, hasGroup: s.hasGroup }, { gender: 'female', trialsOpen: true, hasGroup: true });
    assert.equal(r.data.teachers.find((t) => t.name === 'Teacher Omar').hasGroup, false);
  });

  test('"Book the trial" puts the class on the calendar like a website booking and sends the three usual messages', async () => {
    const lead = await agreedLead();
    const day = dayAhead(3);
    const when = A.zonedToUtc(day, '19:00', NY);
    const r = await api.call('POST', `/api/admin/leads/${lead._id}/book-trial`, { token: adminToken, body: { day, time: '19:00', timeZone: NY, teacherId: String(sara._id) } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.match(r.data.message, /Booked: Yusuf Test with Teacher Sara/);

    assert.equal(inserted.length, 1);
    const ev = inserted[0];
    assert.equal(ev.summary, '🎁 Free trial: Yusuf Test');
    assert.equal(ev.start.dateTime, when.toISOString());
    assert.equal(new Date(ev.end.dateTime) - new Date(ev.start.dateTime), 30 * 60 * 1000, '30 minutes');
    assert.equal(ev.start.timeZone, NY);
    for (const line of ['TeacherGroupLink: https://chat.whatsapp.com/TESTteacherSara1', 'FreeTrialFor: Yusuf Test', 'ParentWhatsApp: +1 555 010 0001',
      `FamilyTimeZone: ${NY}`, `LeadId: ${lead._id}`, 'ToldAboutUsBy: Instagram', 'agreed with the family in a chat']) {
      assert.ok(ev.description.includes(line), `the calendar note has "${line}"`);
    }

    const saved = await Lead.findById(lead._id).lean();
    assert.equal(saved.status, 'Trial Scheduled');
    assert.equal(saved.trialEventId, 'fake-event-1');
    assert.equal(saved.trialTeacherName, 'Teacher Sara');
    assert.equal(new Date(saved.trialStart).toISOString(), when.toISOString());

    assert.deepEqual(queued.map((m) => m.to), ['+1 555 010 0001', 'https://chat.whatsapp.com/TESTteacherSara1', ADMIN_GROUP]);
    assert.ok(queued[0].text.includes(`*Teacher:* Teacher Sara\n🗓️ *When:* ${A.fmtTime(when, NY)} (your time)`), 'the family reads the teacher and their own time');
    assert.ok(queued[1].text.includes(`${A.fmtTime(when, A.CAIRO_TZ)} Cairo`), 'the teacher reads Cairo time');
    assert.match(queued[2].text, /\*Booked by:\* Admin Ayman/);

    const list = await api.call('GET', '/api/admin/leads', { token: adminToken });
    const row = list.data.leads.find((l) => l.fullName === 'Yusuf Test');
    assert.deepEqual({ booked: row.trialBooked, agreed: row.timeAgreedInChat, asked: row.teacherGender }, { booked: true, agreed: true, asked: 'female' });

    const again = await api.call('POST', `/api/admin/leads/${lead._id}/book-trial`, { token: adminToken, body: { day, time: '19:00', timeZone: NY, teacherId: String(sara._id) } });
    assert.equal(again.status, 409, 'a family with a trial on the calendar is not booked twice');
    assert.equal(inserted.length, 1);
    assert.equal(queued.length, 3);
  });

  test('a class the teacher already has at that time is shown first; "Book anyway" books it', async () => {
    const lead = await agreedLead();
    const day = dayAhead(4);
    const when = A.zonedToUtc(day, '19:00', NY);
    const later = (min) => new Date(when.getTime() + min * 60 * 1000).toISOString();
    // Another teacher's class at the same time does not matter; Sara's own class from 18:30 to 19:30 does.
    calendarEvents.push({ summary: 'Quran with Ali', description: 'TeacherGroupLink: https://chat.whatsapp.com/TESTotherTeacher9', start: { dateTime: later(0) }, end: { dateTime: later(60) }, status: 'confirmed' });
    const body = { day, time: '19:00', timeZone: NY, teacherId: String(sara._id) };
    calendarEvents.push({ summary: 'Arabic with Mona', description: 'TeacherGroupLink: https://chat.whatsapp.com/TESTteacherSara1', start: { dateTime: later(-30) }, end: { dateTime: later(30) }, status: 'confirmed' });

    const clash = await api.call('POST', `/api/admin/leads/${lead._id}/book-trial`, { token: adminToken, body });
    assert.equal(clash.status, 409);
    assert.equal(clash.data.clash, true);
    assert.match(clash.data.message, /Teacher Sara already has a class then: "Arabic with Mona"/);
    assert.equal(inserted.length, 0);
    assert.equal(queued.length, 0);
    assert.equal((await Lead.findById(lead._id).lean()).status, 'New Request');

    const anyway = await api.call('POST', `/api/admin/leads/${lead._id}/book-trial`, { token: adminToken, body: { ...body, bookAnyway: true } });
    assert.equal(anyway.status, 201);
    assert.equal(inserted.length, 1);
    assert.equal(queued.length, 3);
  });

  test('wrong requests are refused, and nothing is booked or sent', async () => {
    const lead = await agreedLead();
    const url = `/api/admin/leads/${lead._id}/book-trial`;
    const ok = { day: dayAhead(3), time: '19:00', timeZone: NY, teacherId: String(sara._id) };

    assert.equal((await api.call('POST', url, { body: ok })).status, 401, 'not logged in');
    assert.equal((await api.call('POST', url, { token: H.normalToken(student), body: ok })).status, 401, 'not an admin');
    assert.equal((await api.call('POST', url, { token: H.normalToken(sara), body: ok })).status, 401, 'a teacher is not an admin');

    const refused = async (body, status, pattern) => {
      const r = await api.call('POST', url, { token: adminToken, body });
      assert.equal(r.status, status, JSON.stringify(r.data));
      assert.match(r.data.message, pattern);
    };
    await refused({ ...ok, day: dayAhead(-1) }, 400, /already passed/);
    await refused({ ...ok, day: dayAhead(70) }, 400, /more than 60 days away/);
    await refused({ ...ok, day: '7/12/2026' }, 400, /choose the day and the time/);
    await refused({ ...ok, time: '7 PM' }, 400, /choose the day and the time/);
    await refused({ ...ok, teacherId: '' }, 400, /choose the teacher/);
    await refused({ ...ok, teacherId: String(student._id) }, 400, /choose the teacher/);
    await refused({ ...ok, teacherId: String(omar._id) }, 400, /Teacher Omar has no WhatsApp group link/);

    const missing = await api.call('POST', '/api/admin/leads/0123456789abcdef01234567/book-trial', { token: adminToken, body: ok });
    assert.equal(missing.status, 404);

    assert.equal(inserted.length, 0);
    assert.equal(queued.length, 0);
    assert.equal((await Lead.findById(lead._id).lean()).status, 'New Request');
  });
});
