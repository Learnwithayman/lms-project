// ☕ Item 40 (19 Dec 2026): "Late after break". For a class of 1 hour or more, from the middle of the class the teacher
// can tell the student group the break is over (Zoom link + Meeting ID + passcode); again only 3 minutes after the last one.
// Google Calendar and WhatsApp are fakes here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };

const S = require('../controllers/scheduleController');
S.calendar.events.list = async () => ({ data: { items: [] } });
const L = require('../controllers/lateController');

const FAMILY_LINK = 'https://chat.whatsapp.com/TESTfamilyBreak1';
const ZOOM = 'https://us06web.zoom.us/j/1234567890?pwd=TESTONLY';
const MIN = 60 * 1000;

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};

describe('☕ Late after break', { skip: H.SKIP }, () => {
  let teacher;
  before(async () => { await H.startDb(); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0;
    require('../utils/zoomInfo').clearZoomCache();
    teacher = await H.makeUser({ name: 'Teacher Sara', email: 'sara.break@test.local', role: 'teacher', zoomLink: ZOOM, zoomMeetingId: '1234567890', zoomPasscode: '555' });
    await H.makeUser({ name: 'Omar Test', email: 'omar.break@test.local', role: 'student', studentGroupId: FAMILY_LINK });
  });

  const body = (startMinAgo, minutes = 60) => {
    const start = new Date(Date.now() - startMinAgo * MIN);
    return { classId: 'evBreak1', startTime: start.toISOString(), endTime: new Date(start.getTime() + minutes * MIN).toISOString(), studentGroupId: FAMILY_LINK, studentGroupName: 'Omar Test', title: 'Arabic: Omar Test', zoomLink: ZOOM };
  };
  const send = (b) => run(L.sendLateAfterBreak, { body: b, user: { _id: teacher._id } });

  test('closed before the middle and for short classes; from the middle it sends the link, ID and passcode once, again after 3 minutes', async () => {
    let r = await send(body(20));
    assert.equal(r.status, 400); // minute 20 of 60: too early
    r = await send(body(40, 30));
    assert.equal(r.status, 400); // a 30-minute class has no break
    assert.equal(sent.length, 0);

    r = await send(body(31));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, FAMILY_LINK);
    assert.ok(/The break is over/.test(sent[0].text));
    assert.ok(sent[0].text.includes('Teacher Sara'));
    assert.ok(sent[0].text.includes('Omar Test'));
    assert.ok(sent[0].text.includes(ZOOM));
    assert.ok(/Meeting ID:\* 123 456 7890/.test(sent[0].text));
    assert.ok(/Passcode:\* 555/.test(sent[0].text));
    assert.equal(r.data.progress.breakReminders.length, 1);

    r = await send(body(32));
    assert.equal(r.status, 400); // again too soon
    assert.equal(sent.length, 1);

    const LateProgress = require('../models/LateProgress');
    await LateProgress.updateOne({ classId: 'evBreak1' }, { $set: { 'breakReminders.0.sentAt': new Date(Date.now() - 4 * MIN) } });
    r = await send(body(35));
    assert.equal(r.status, 200);
    assert.equal(sent.length, 2);

    r = await send(body(70)); // the class ended 10 minutes ago
    assert.equal(r.status, 400);
  });

  test('👥 Item 42: a group class names who is late, or says no one has joined; the names are saved', async () => {
    const g = { ...body(10), classId: 'evGroup1', title: '👥 Quran Group', studentGroupName: '👥 Quran Group' };
    let r = await run(L.sendLateReminder, { body: { ...g, step: 1, lateNames: ['Kareem', 'Adam', 'Kareem'] }, user: { _id: teacher._id } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(sent[0].text.includes('*Kareem and Adam*'));
    assert.deepEqual(r.data.progress.reminders[0].names, ['Kareem', 'Adam']);

    r = await run(L.sendLateReminder, { body: { ...g, step: 2, noneJoined: true }, user: { _id: teacher._id } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(sent[1].text.includes('No one has joined the class yet.'));
    assert.ok(sent[1].text.includes('👥 Quran Group'));
    assert.equal(r.data.progress.reminders[1].none, true);

    r = await send({ ...body(31), classId: 'evGroup2', title: '👥 Quran Group', studentGroupName: '👥 Quran Group', lateNames: ['Sara'] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(sent[2].text.includes('*Sara*, ☕'));
    assert.ok(sent[2].text.includes(ZOOM));
  });
});
