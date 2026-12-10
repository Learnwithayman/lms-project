// 🎁 Item 22 (10 Dec 2026): ending a FREE TRIAL sends the teacher's trial report to the ADMIN GROUP ONLY
// (never the teacher group, never the family) and turns the Enrollments card to "Trial Done".
// A normal class still sends "Class Completed" to the family group.
// Google Calendar and WhatsApp are fakes here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };

const S = require('../controllers/scheduleController');
const TR = require('../utils/trialReport');

const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara1';
const FAMILY_LINK = 'https://chat.whatsapp.com/TESTfamilyNour12';
const ADMIN = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

let eventsById = {};
S.calendar.events.get = async ({ eventId }) => ({ data: eventsById[eventId] });
S.calendar.events.list = async () => ({ data: { items: Object.values(eventsById) } });

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};
const flush = () => new Promise((r) => setTimeout(r, 20));

describe('🎁 Free trial report on End class', { skip: H.SKIP }, () => {
  let sara;
  let Lead;
  before(async () => { await H.startDb(); Lead = require('../models/Lead'); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0;
    eventsById = {};
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
  });

  const answers = {
    level: 'Beginner', canDo: 'Knows most letters', strengths: 'Very focused', workOn: 'Joining letters',
    syllabus: 'Noorani Qaida', roadmap: 'Month 1: letters\nMonth 2: joining', howClasses: 'Review, new lesson, reading',
    perWeek: '2', minutes: '30', extra: ''
  };

  test('a trial: the report goes to the admin group only, is saved as the notes, and the card turns Trial Done', async () => {
    const lead = await Lead.create({ fullName: 'Lina Family', email: 'lina@test.local', whatsappNumber: '+15550100999', status: 'Trial Scheduled' });
    const start = new Date(Date.now() - 40 * 60000);
    eventsById.trial1 = {
      id: 'trial1', summary: '🎁 Free trial: Lina Family',
      description: `TeacherGroupLink: ${TEACHER_LINK}\nFreeTrialFor: Lina Family\nParentWhatsApp: +15550100999\nFamilyTimeZone: America/New_York\nLeadId: ${lead._id}`,
      start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 30 * 60000).toISOString() }
    };
    const r = await run(S.endClass, { user: { _id: sara._id }, body: { classId: 'trial1', title: '🎁 Free trial: Lina Family', studentName: '🎁 Free trial: Lina Family', whatsappGroupId: TEACHER_LINK, notes: '', trial: answers } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await flush();
    assert.equal(sent.length, 1, JSON.stringify(sent));
    assert.equal(sent[0].to, ADMIN);
    assert.ok(!sent.some((m) => m.to === TEACHER_LINK));
    const t = sent[0].text;
    ['Free trial report', 'Lina Family', 'Teacher Sara', '+15550100999', 'Beginner', 'Noorani Qaida', 'Month 2: joining', '2 classes a week × 30 min'].forEach((s) => assert.ok(t.includes(s), s));
    assert.equal((await Lead.findById(lead._id)).status, 'Trial Done');
    assert.equal(r.data.updatedClass.durationMinutes, 30);
    assert.ok(r.data.updatedClass.notes.includes('Noorani Qaida'));

    // Resend notes: the admin group again, never the teacher group
    sent.length = 0;
    const re = await run(S.resendNotes, { body: { classId: String(r.data.updatedClass._id) } });
    assert.equal(re.status, 200);
    await flush();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, ADMIN);
    assert.ok(sent[0].text.includes('(Resent)') && sent[0].text.includes('Noorani Qaida'));
  });

  test('an Enrolled card is never moved back to Trial Done', async () => {
    const lead = await Lead.create({ fullName: 'Done Family', email: 'done@test.local', whatsappNumber: '+15550100998', status: 'Enrolled' });
    eventsById.trial2 = { id: 'trial2', summary: '🎁 Free trial: Done Family', description: `TeacherGroupLink: ${TEACHER_LINK}\nFreeTrialFor: Done Family\nParentWhatsApp: +15550100998\nLeadId: ${lead._id}`, start: { dateTime: new Date().toISOString() }, end: { dateTime: new Date(Date.now() + 1800000).toISOString() } };
    await run(S.endClass, { user: { _id: sara._id }, body: { classId: 'trial2', title: '🎁 Free trial: Done Family', trial: answers } });
    assert.equal((await Lead.findById(lead._id)).status, 'Enrolled');
  });

  test('a normal class: "Class Completed" still goes to the family group', async () => {
    eventsById.c1 = { id: 'c1', summary: 'Nour Test', description: `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${FAMILY_LINK}`, start: { dateTime: new Date().toISOString() }, end: { dateTime: new Date(Date.now() + 3600000).toISOString() } };
    const r = await run(S.endClass, { user: { _id: sara._id }, body: { classId: 'c1', title: 'Nour Test', studentName: 'Nour Test', notes: 'Good class' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await flush();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, FAMILY_LINK);
    assert.ok(sent[0].text.includes('Class Completed') && sent[0].text.includes('Good class'));
  });

  test('answers are tidied: unknown level / count dropped', () => {
    const a = TR.cleanAnswers({ level: 'Expert', perWeek: '9', minutes: '50', strengths: '  ok  ' });
    assert.equal(a.level, '');
    assert.equal(a.perWeek, null);
    assert.equal(a.minutes, null);
    assert.equal(a.strengths, 'ok');
  });
});
