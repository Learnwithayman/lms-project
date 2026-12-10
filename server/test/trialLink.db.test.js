// 🎁 Item 23 (11 Dec 2026): free-trial links (no website form): make, open, book once.
// Google Calendar and WhatsApp are fakes here: nothing real is booked or sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

const ADMIN_GROUP = 'https://chat.whatsapp.com/TESTonlyAdminGroup2';
process.env.ADMIN_WHATSAPP_NUMBER = ADMIN_GROUP;
let events = [];
let inserted = [];
let calendarFails = false;
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: events } }),
    insert: async ({ requestBody }) => {
      if (calendarFails) throw new Error('calendar down');
      inserted.push(requestBody);
      return { data: { id: `ev-${inserted.length}` } };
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
let queued = [];
const W = require('../utils/whatsappBot');
W.queueMessages = async (list) => { queued.push(...list); };

const { makeLink, openLink, bookLink } = require('../controllers/trialLinkController');

const NY = 'America/New_York';
const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};
const keyOf = (url) => new URL(url).searchParams.get('k');

describe('🎁 Free-trial links', { skip: H.SKIP }, () => {
  let Lead;
  let TrialLink;
  let admin;
  let sara;
  let omar;
  let parent;
  const allDay = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '24:00' }));
  const teacher = (name, gender, n, extra = {}) => H.makeUser({
    name, email: `${n}@test.local`, role: 'teacher', gender, trialsOpen: true, teacherGroupId: `https://chat.whatsapp.com/TESTteacher${n}00001`,
    availability: { weekly: allDay, blocked: [], extra: [], confirmedAt: new Date() }, ...extra
  });
  const make = (body) => run(makeLink, { body, user: admin });
  const open = (k) => run(openLink, { query: { k, tz: NY } });
  const book = (k, start) => run(bookLink, { body: { k, start, tz: NY } });
  const times = (r) => r.data.days.flatMap((d) => d.times.map((t) => t.start));

  before(async () => { await H.startDb(); Lead = require('../models/Lead'); TrialLink = require('../models/TrialLink'); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    events = []; inserted = []; queued = []; calendarFails = false;
    admin = await H.makeUser({ name: 'Admin', email: 'admin@test.local', role: 'admin' });
    sara = await teacher('Teacher Sara', 'female', 'Sara');
    omar = await teacher('Teacher Omar', 'male', 'Omar');
    parent = await Lead.create({ fullName: 'Lina Family', email: 'lina@test.local', whatsappNumber: '+15550100999', timezone: NY, status: 'Trial Done', trialEventId: 'old-event' });
  });

  test('a brother: new card with the copied details; the parent opens, books, and everyone is told', async () => {
    const m = await make({ leadId: String(parent._id), childName: 'Adam', kind: 'teacher', teacherId: String(omar._id) });
    assert.equal(m.status, 201, JSON.stringify(m.data));
    const k = keyOf(m.data.url);
    const lead = await Lead.findOne({ fullName: 'Adam' });
    assert.equal(lead.whatsappNumber, '+15550100999');
    assert.equal(lead.email, 'lina@test.local');
    assert.ok(!JSON.stringify(await TrialLink.find().lean()).includes(k)); // only a hash is kept
    assert.equal(queued.length, 0); // making a link sends nothing

    const o = await open(k);
    assert.equal(o.status, 200);
    assert.equal(o.data.teacherName, 'Teacher Omar');
    assert.equal(o.data.timeZone, NY);
    assert.ok(!JSON.stringify(o.data).includes('5550100999')); // the phone is never shown
    const start = times(o)[5];
    const b = await book(k, start);
    assert.equal(b.status, 201, JSON.stringify(b.data));
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].summary, '🎁 Free trial: Adam');
    assert.ok(inserted[0].description.includes('FreeTrialFor: Adam') && inserted[0].description.includes(`LeadId: ${lead._id}`));
    const saved = await Lead.findById(lead._id);
    assert.equal(saved.status, 'Trial Scheduled');
    assert.equal(saved.trialTeacherName, 'Teacher Omar');
    assert.deepEqual(queued.map((q) => q.to), ['+15550100999', omar.teacherGroupId, ADMIN_GROUP]);
    assert.equal((await Lead.findById(parent._id)).trialEventId, 'old-event'); // the first child's card is untouched

    assert.equal((await book(k, times(o)[8])).status, 409); // one booking only
    assert.equal(inserted.length, 1);
    assert.equal((await open(k)).data.booked.teacherName, 'Teacher Omar');
  });

  test('a double tap books once', async () => {
    const k = keyOf((await make({ leadId: String(parent._id), childName: 'Adam', kind: 'male' })).data.url);
    const start = times(await open(k))[3];
    const both = await Promise.all([book(k, start), book(k, start)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
    assert.equal(inserted.length, 1);
  });

  test('a family with no card: name + WhatsApp is enough; any female teacher', async () => {
    assert.equal((await make({ childName: 'Zaid', whatsappNumber: '5550100123', kind: 'female' })).status, 400); // no country code
    const m = await make({ childName: 'Zaid', whatsappNumber: '+1 555 010 0123', kind: 'female' });
    assert.equal(m.status, 201, JSON.stringify(m.data));
    const k = keyOf(m.data.url);
    const b = await book(k, times(await open(k))[0]);
    assert.equal(b.status, 201, JSON.stringify(b.data));
    assert.equal(b.data.booked.teacherName, 'Teacher Sara');
    // making it again for the same child does not make a second card, and the older link stops working
    const a1 = await make({ childName: 'Huda', whatsappNumber: '+15550100124', kind: 'female' });
    const a2 = await make({ childName: 'huda', whatsappNumber: '+1 555 010 0124', kind: 'male' });
    assert.equal(await Lead.countDocuments({ fullName: /huda/i }), 1);
    assert.equal((await open(keyOf(a1.data.url))).status, 410);
    assert.equal((await open(keyOf(a2.data.url))).status, 200);
  });

  test('one teacher by name: no trial tick and old hours still work, with a warning; a gender link needs both', async () => {
    omar.trialsOpen = false;
    omar.availability.confirmedAt = new Date('2026-01-01');
    await omar.save();
    const m = await make({ leadId: String(parent._id), childName: 'Adam', kind: 'teacher', teacherId: String(omar._id) });
    assert.equal(m.status, 201);
    assert.ok(/not confirmed/.test(m.data.warning));
    assert.ok(times(await open(keyOf(m.data.url))).length > 0);
    const g = await make({ leadId: String(parent._id), childName: 'Adam', kind: 'male' });
    assert.ok(/no times yet/.test(g.data.warning));
    assert.equal(times(await open(keyOf(g.data.url))).length, 0);
  });

  test('refused: wrong / expired / deleted-card links, a taken time, and the same child twice', async () => {
    assert.equal((await open('nope')).status, 404);
    assert.equal((await make({ leadId: String(parent._id), childName: 'lina family', kind: 'female' })).status, 409);
    const k = keyOf((await make({ leadId: String(parent._id), childName: 'Adam', kind: 'female' })).data.url);
    const start = times(await open(k))[4];
    events = [{ id: 'x', status: 'confirmed', summary: 'Other Kid', description: `TeacherGroupLink: ${sara.teacherGroupId}`, start: { dateTime: start }, end: { dateTime: new Date(new Date(start).getTime() + 3600000).toISOString() } }];
    assert.equal((await book(k, start)).status, 409);
    assert.equal((await book(k, new Date(Date.now() + 3600000).toISOString())).status, 409); // under 5 hours
    assert.equal(inserted.length, 0);
    await TrialLink.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await open(k)).status, 410);
    await Lead.deleteMany({ fullName: 'Adam' });
    assert.equal((await book(k, start)).status, 410);
  });

  test('if Google Calendar fails, nothing is booked or sent and the link still works', async () => {
    const k = keyOf((await make({ leadId: String(parent._id), childName: 'Adam', kind: 'female' })).data.url);
    const start = times(await open(k))[2];
    calendarFails = true;
    assert.equal((await book(k, start)).status, 500);
    assert.equal(queued.length, 0);
    calendarFails = false;
    assert.equal((await book(k, start)).status, 201);
  });

  test('the website form still needs an email', async () => {
    await assert.rejects(() => Lead.create({ fullName: 'No Email', whatsappNumber: '+15550100777' }));
  });
});
