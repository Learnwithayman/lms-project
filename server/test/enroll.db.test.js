// 🎓 Item 17 (7 Dec 2026): "🎓 Enroll" in Enrollments: student account + weekly classes, then the card is Enrolled.
// Google Calendar and WhatsApp are fakes here: nothing real is booked or sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

const inserted = [];
let calendarFails = false;
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: [] } }),
    insert: async ({ requestBody }) => {
      if (calendarFails) throw new Error('calendar down');
      inserted.push(requestBody);
      return { data: { id: `series-${inserted.length}`, ...requestBody } };
    },
    delete: async () => ({}),
    get: async () => ({ data: {} }),
    patch: async () => ({ data: {} })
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

const { enrollLead } = require('../controllers/enrollController');

const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara1';
const FAMILY_LINK = 'https://chat.whatsapp.com/TESTfamilyNour12';

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};

describe('🎓 Enroll from Enrollments', { skip: H.SKIP }, () => {
  let User;
  let Lead;
  let admin;
  let sara;
  let lead;
  const enroll = (body) => run(enrollLead, { params: { id: String(lead._id) }, body, user: admin });
  const goodBody = () => ({
    studentName: 'Nour Test', email: 'Nour.Family@test.local', studentGroupLink: FAMILY_LINK, timeZone: 'America/New_York',
    teacherId: String(sara._id), slots: [{ weekday: 1, time: '17:00', minutes: 45 }, { weekday: 3, time: '17:00', minutes: 45 }], sendWelcome: true
  });

  before(async () => {
    await H.startDb();
    User = require('../models/User');
    Lead = require('../models/Lead');
  });
  after(async () => {
    await H.stopDb();
  });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0;
    inserted.length = 0;
    calendarFails = false;
    admin = await H.makeUser({ name: 'Admin Ayman', email: 'admin@test.local', role: 'admin' });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
    lead = await Lead.create({ fullName: 'Nour Family', email: 'nour.family@test.local', whatsappNumber: '+15550100123', timezone: 'America/New_York', status: 'Trial Scheduled', trialTeacher: sara._id });
  });

  test('makes the account, books 2 weekly recurring classes, tells family + teacher, and the card is Enrolled', async () => {
    const r = await enroll(goodBody());
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const student = await User.findById(r.data.studentId);
    assert.equal(student.role, 'student');
    assert.equal(student.name, 'Nour Test');
    assert.equal(student.email, 'nour.family@test.local');
    assert.equal(student.studentGroupId, FAMILY_LINK);
    assert.equal(student.whatsappNumber, '+15550100123');
    assert.equal(student.personalEmail, 'nour.family@test.local'); // 📧 Item 38: the trial-form email
    assert.ok(student.assignedTeachers.some((t) => String(t) === String(sara._id)));
    assert.equal(inserted.length, 2);
    inserted.forEach((ev) => {
      assert.deepEqual(ev.recurrence, ['RRULE:FREQ=WEEKLY']);
      assert.equal(ev.start.timeZone, 'America/New_York');
      assert.ok(ev.description.includes(`StudentGroupLink: ${FAMILY_LINK}`) && ev.description.includes(`TeacherGroupLink: ${TEACHER_LINK}`));
    });
    assert.ok(sent.some((m) => m.to === FAMILY_LINK));
    assert.ok(sent.some((m) => m.to === TEACHER_LINK));
    const saved = await Lead.findById(lead._id);
    assert.equal(saved.status, 'Enrolled');
    assert.equal(String(saved.enrolledStudent), r.data.studentId);
    assert.ok(saved.enrolledAt);
    // a second press is refused
    const again = await enroll(goodBody());
    assert.equal(again.status, 409);
  });

  test('Item 18: a new student with a taken email is refused; the picked existing student is used, not made twice', async () => {
    const old = await H.makeUser({ name: 'Nour Old', email: 'nour.family@test.local', role: 'student', studentGroupId: FAMILY_LINK });
    let r = await enroll(goodBody());
    assert.equal(r.status, 409);
    assert.ok(r.data.message.includes('Nour Old'));
    assert.equal(inserted.length, 0);
    r = await enroll({ ...goodBody(), studentId: String(old._id), email: '', classroomLink: 'https://classroom.google.com/c/TEST123' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.studentId, String(old._id));
    assert.ok(r.data.message.includes('existing student'));
    assert.equal(await User.countDocuments({ role: 'student' }), 1);
    assert.equal((await User.findById(old._id)).classroomLink, 'https://classroom.google.com/c/TEST123');
    assert.equal((await User.findById(old._id)).personalEmail, 'nour.family@test.local'); // 📧 Item 38: filled when empty
  });

  test('Item 18: the Classroom link is saved and the welcome has it, the quick rules and the policy link', async () => {
    const r = await enroll({ ...goodBody(), classroomLink: 'https://classroom.google.com/c/TEST123' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal((await User.findById(r.data.studentId)).classroomLink, 'https://classroom.google.com/c/TEST123');
    const welcome = sent.find((m) => m.to === FAMILY_LINK);
    assert.ok(welcome.text.includes('https://classroom.google.com/c/TEST123'));
    assert.ok(welcome.text.includes('Quick rules') && welcome.text.includes('15 minutes') && welcome.text.includes('Postpone'));
    assert.ok(welcome.text.includes('https://learnwithayman.com/student-policy/'));
    assert.ok(welcome.text.includes('How-to videos')); // Item 1 (7 Dec): the students' how-to videos
    assert.ok(sent.find((m) => m.to === TEACHER_LINK).text.includes('https://classroom.google.com/c/TEST123'));
    const bad = await enroll({ ...goodBody(), classroomLink: 'classroom please' });
    assert.equal(bad.status, 409); // already enrolled is checked first
  });

  test('Item 47: after the launch the welcome says what the WhatsApp group is for and what the LMS is for, no Google Classroom', async () => {
    await require('../utils/freshStart').setLaunched(true);
    try {
      const r = await enroll({ ...goodBody(), classroomLink: 'https://classroom.google.com/c/TEST123' });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      const { text } = sent.find((m) => m.to === FAMILY_LINK);
      if (process.env.SHOW_WELCOME) console.log(text);
      assert.ok(text.includes('This WhatsApp group') && text.includes('LWA Classroom') && text.includes('/watch/students'));
      assert.ok(text.includes('before every class') && text.includes('choose your own password') && text.includes('15 minutes'));
      assert.ok(!text.includes('Google Classroom') && !text.includes('classroom.google.com'));
    } finally { await require('../utils/freshStart').setLaunched(false); }
  });

  test('Item 18: a bad Classroom link is refused before anything is made', async () => {
    const r = await enroll({ ...goodBody(), classroomLink: 'classroom please' });
    assert.equal(r.status, 400);
    assert.equal(await User.countDocuments({ role: 'student' }), 0);
    assert.equal(inserted.length, 0);
  });

  test('the calendar refuses: nothing half done (no new account, the card not Enrolled)', async () => {
    calendarFails = true;
    const r = await enroll(goodBody());
    assert.equal(r.status, 500);
    assert.ok(r.data.message.includes('not kept'));
    assert.equal(await User.countDocuments({ role: 'student' }), 0);
    assert.equal((await Lead.findById(lead._id)).status, 'Trial Scheduled');
  });

  test('refused: no group link, bad email, an email of a teacher, no teacher, no classes', async () => {
    let r = await enroll({ ...goodBody(), studentGroupLink: '' });
    assert.equal(r.status, 400);
    r = await enroll({ ...goodBody(), email: 'not-an-email' });
    assert.equal(r.status, 400);
    r = await enroll({ ...goodBody(), email: 'sara@test.local' });
    assert.equal(r.status, 400);
    r = await enroll({ ...goodBody(), teacherId: '' });
    assert.equal(r.status, 400);
    r = await enroll({ ...goodBody(), slots: [] });
    assert.equal(r.status, 400);
    assert.equal(inserted.length, 0);
    assert.equal(await User.countDocuments({ role: 'student' }), 0); // the accounts made for the refused tries were removed
    assert.equal((await Lead.findById(lead._id)).status, 'Trial Scheduled');
  });
});
