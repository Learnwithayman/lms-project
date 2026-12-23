// 📚 Item 45 (23 Dec 2026): when a lesson is really saved to a student at End Class, the student group gets ONE more
// message ("A new lesson is ready!") after "Class Completed". Nothing was saved, or a free trial = no message.
// Google Calendar and WhatsApp are fakes here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };

const S = require('../controllers/scheduleController');
const SL = require('../utils/sentLessons');

const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara1';
const FAMILY_LINK = 'https://chat.whatsapp.com/TESTfamilyNour12';
const GROUP_LINK = 'https://chat.whatsapp.com/TESTgroupTafsir1';
const ADMIN = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

let eventsById = {};
S.calendar.events.get = async ({ eventId }) => ({ data: eventsById[eventId] });
S.calendar.events.list = async ({ q }) => ({ data: { items: Object.values(eventsById).filter((e) => !q || e.summary === q) } });

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await fn(req, res);
  return { status, data };
};
const flush = () => new Promise((r) => setTimeout(r, 20));
const isReady = (m) => /(is|are) ready!/.test(m.text);

describe('📚 "A new lesson is ready" message at End Class', { skip: H.SKIP }, () => {
  let sara; let nour;
  let Lesson; let SentLesson; let Group;
  before(async () => {
    Lesson = require('../models/Lesson'); SentLesson = require('../models/SentLesson'); Group = require('../models/Group');
    await H.startDb();
  });
  after(async () => { await H.stopDb(); });

  const version = (label) => ({ label, slides: [], quiz: [{ id: 'q1', type: 'true_false', prompt: 'P', correct: true }], homework: { title: 'H', steps: [] } });
  const makeLesson = (part, order, en, status = 'checked') => Lesson.create({
    lessonId: `TEST-${part}-${order}`, part, course: { key: `course_${part}`, title: part }, order, title: { en, ar: 'عنوان' }, status,
    data: { versions: { junior: { ...version('Junior'), ar: version('Junior') } } }
  });
  const event = (id, summary, description) => {
    eventsById[id] = { id, summary, description, start: { dateTime: new Date().toISOString() }, end: { dateTime: new Date(Date.now() + 3600000).toISOString() } };
  };
  const taught = (part, send = { on: true, level: 'junior', lang: 'en' }) => ({ part, taught: 1, result: 'passed', next: 2, send });
  const endNour = (lessons) => run(S.endClass, { user: { _id: sara._id }, body: { classId: 'c1', title: 'Nour Test', studentName: 'Nour Test', studentGroupId: FAMILY_LINK, notes: 'Good class', lessons } });

  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0;
    eventsById = {};
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
    nour = await H.makeUser({ name: 'Nour Test', email: 'nour@test.local', role: 'student', studentGroupId: FAMILY_LINK });
    event('c1', 'Nour Test', `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${FAMILY_LINK}`);
    await makeLesson('quran_meanings', 1, 'Surah An-Nas: The Safe Place');
  });

  test('a lesson is saved: Class Completed first, then ONE lesson message to the same group', async () => {
    const r = await endNour([taught('quran_meanings', { on: true, level: 'junior', lang: 'ar' })]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await flush();
    assert.equal(await SentLesson.countDocuments({ student: nour._id }), 1);
    assert.equal(sent.length, 2, JSON.stringify(sent));
    assert.ok(sent[0].text.includes('Class Completed') && sent[0].text.includes('Good class') && !isReady(sent[0]));
    assert.deepEqual(sent.map((m) => m.to), [FAMILY_LINK, FAMILY_LINK]);
    const t = sent[1].text;
    ['A new lesson is ready!', '*Student:* Nour Test', '*Lesson:* Surah An-Nas: The Safe Place', 'Lesson summary', 'Quiz', 'Homework', 'https://lms.learnwithayman.com'].forEach((s) => assert.ok(t.includes(s), s));
    assert.ok(!t.includes('&')); // the phone cuts a message at "&"
    assert.ok(!/Late|Absent|Reminder|Alert/.test(t)); // never an urgent message: it stays behind Class Completed
  });

  test('two lessons in one class: still one message, with both', async () => {
    await makeLesson('arabic', 1, 'The Arabic Letters');
    await endNour([taught('quran_meanings'), taught('arabic')]);
    await flush();
    assert.equal(await SentLesson.countDocuments({ student: nour._id }), 2);
    assert.equal(sent.filter(isReady).length, 1);
    const t = sent.find(isReady).text;
    assert.ok(t.includes('New lessons are ready!') && t.includes('• Surah An-Nas: The Safe Place') && t.includes('• The Arabic Letters'));
  });

  test('nothing saved = no lesson message (send is off, the lesson is a draft, or no lesson)', async () => {
    await endNour([taught('quran_meanings', { on: false, level: 'junior', lang: 'en' })]);
    await Lesson.updateMany({}, { status: 'draft' });
    await endNour([taught('quran_meanings')]);
    await endNour(undefined);
    await flush();
    assert.equal(await SentLesson.countDocuments({}), 0);
    assert.equal(sent.length, 3);
    assert.ok(sent.every((m) => m.text.includes('Class Completed')));
  });

  test('a free trial: only the admin report', async () => {
    event('t1', '🎁 Free trial: Lina', `TeacherGroupLink: ${TEACHER_LINK}\nFreeTrialFor: Lina\nParentWhatsApp: +15550100999`);
    await run(S.endClass, { user: { _id: sara._id }, body: { classId: 't1', title: '🎁 Free trial: Lina', studentName: '🎁 Free trial: Lina', studentGroupId: FAMILY_LINK, notes: 'x', lessons: [taught('quran_meanings')] } });
    await flush();
    assert.deepEqual(sent.map((m) => m.to), [ADMIN]);
  });

  test('a group class: saved for every member, ONE message to the course group', async () => {
    const adam = await H.makeUser({ name: 'Adam Test', email: 'adam@test.local', role: 'student' });
    const g = await Group.create({ name: 'Tafsir Group', teacher: sara._id, weekday: 1, time: '10:00', whatsappLink: GROUP_LINK, members: [{ student: nour._id, name: 'Nour Test', joinedAt: new Date(0) }, { student: adam._id, name: 'Adam Test', joinedAt: new Date(0) }] });
    event('g1', 'Tafsir Group', `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${GROUP_LINK}\nLMSGroupID: ${g._id}`);
    await run(S.endClass, { user: { _id: sara._id }, body: { classId: 'g1', title: 'Tafsir Group', studentName: 'Tafsir Group', notes: 'ok', lessons: [taught('quran_meanings')] } });
    await flush();
    assert.equal(await SentLesson.countDocuments({}), 2);
    const ready = sent.filter(isReady);
    assert.equal(ready.length, 1);
    assert.equal(ready[0].to, GROUP_LINK);
    assert.ok(ready[0].text.includes('Tafsir Group'));
  });

  test('a problem while saving the lesson never stops End Class', async () => {
    const real = SL.sendFromEndClass;
    SL.sendFromEndClass = async () => { throw new Error('test problem'); };
    try {
      const r = await endNour([taught('quran_meanings')]);
      assert.equal(r.status, 200);
      await flush();
      assert.equal(sent.length, 1);
      assert.ok(sent[0].text.includes('Class Completed'));
    } finally { SL.sendFromEndClass = real; }
  });
});
