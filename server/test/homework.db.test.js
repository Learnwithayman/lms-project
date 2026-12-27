// 🏠 Item 47 step 4 (25 Dec 2026): the homework given at End Class: a real student sees no change, the test student gets
// it, wrong forms are refused, children and group members get their own copy, and nobody reads or writes for someone else.
// Google Calendar and WhatsApp are fakes here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };

const S = require('../controllers/scheduleController');
const F = require('../utils/freshStart');
const HW = require('../utils/homework');

const TEACHER_LINK = 'https://chat.whatsapp.com/TESTteacherSara1';
const LINKS = { nour: 'https://chat.whatsapp.com/TESTfamilyNour12', zed: 'https://chat.whatsapp.com/TESTfamilyZed123' };
let events = {};
S.calendar.events.get = async ({ eventId }) => ({ data: events[eventId] });
S.calendar.events.list = async ({ q }) => ({ data: { items: Object.values(events).filter((e) => !q || e.summary === q) } });

const verses = (over) => ({ part: 'quran_recitation', kind: 'memorize', from: { surah: 67, ayah: 1 }, to: { surah: 67, ayah: 5 }, handIn: 'class', ...over });
const page = (over) => ({ part: 'islamic_fiqh', kind: 'read', page: '14', book: 'My book', handIn: 'writing', ...over });

describe('🏠 Homework at End Class', { skip: H.SKIP }, () => {
  let User; let Homework; let ClassSession; let Lesson; let SentLesson; let Group;
  let server; let base; let sara; let other; let nour; let zed; let admin;
  const call = async (user, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  const event = (id, summary, link, more = '') => {
    events[id] = { id, summary, description: `TeacherGroupLink: ${TEACHER_LINK}\nStudentGroupLink: ${link}${more}`, start: { dateTime: new Date().toISOString() }, end: { dateTime: new Date(Date.now() + 3600000).toISOString() } };
  };
  const end = (who, homework, studyParts, more = {}) => {
    const name = who === 'nour' ? 'Nour Real' : 'Zed Tester';
    return call(sara, 'PUT', '/api/schedule/end', { classId: who, title: name, studentName: name, studentGroupId: LINKS[who], notes: 'Good class', studyParts, homework, ...more });
  };

  before(async () => {
    User = require('../models/User'); Homework = require('../models/Homework'); ClassSession = require('../models/ClassSession');
    Lesson = require('../models/Lesson'); SentLesson = require('../models/SentLesson'); Group = require('../models/Group');
    await H.startDb();
    const { protect } = require('../middleware/authMiddleware');
    const app = express();
    app.use(express.json());
    app.put('/api/schedule/end', protect, S.endClass);
    app.use('/api/homework', require('../routes/homeworkRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });

  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0;
    events = {};
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: TEACHER_LINK });
    other = await H.makeUser({ name: 'Teacher Other', email: 'other@test.local', role: 'teacher' });
    admin = await H.makeUser({ name: 'Admin', email: 'admin@test.local', role: 'admin' });
    const studyParts = [{ part: 'quran_recitation', teacher: null }, { part: 'islamic_fiqh', teacher: null }];
    nour = await H.makeUser({ name: 'Nour Real', email: 'nour@test.local', role: 'student', studentGroupId: LINKS.nour, studyParts });
    zed = await H.makeUser({ name: 'Zed Tester', email: 'zed@test.local', role: 'student', studentGroupId: LINKS.zed, studyParts });
    await F.addTestStudent(zed._id);
    event('nour', 'Nour Real', LINKS.nour);
    event('zed', 'Zed Tester', LINKS.zed);
  });

  test('a real student: End Class, its record, its message and its card stay exactly as before', async () => {
    const r = await end('nour', { items: [verses()] }, ['quran_recitation']);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.data).sort(), ['message', 'updatedClass']);
    assert.equal(r.data.updatedClass.homework, '');
    assert.equal(await Homework.countDocuments({}), 0);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].text.includes('Class Completed') && sent[0].text.includes('Google Classroom'));
    const cards = [{ title: 'Nour Real', studentGroupId: LINKS.nour, studentGroupName: 'Nour Real' }, { title: 'Zed Tester', studentGroupId: LINKS.zed, studentGroupName: 'Zed Tester' }];
    await require('../utils/studyParts').attachToCards(cards, sara, true);
    assert.equal('homework' in cards[0], false);
    assert.deepEqual(cards[1].homework, { children: [], last: {} });
    assert.equal((await call(nour, 'GET', '/api/homework/mine')).status, 404);
    assert.deepEqual((await call(sara, 'GET', '/api/homework/recent')).data, { classes: [] });
    assert.equal((await call(sara, 'PUT', `/api/homework/session/${r.data.updatedClass._id}`, { items: [verses()] })).status, 404);
  });

  test('the test student gets the homework as fields, one full message (step 12b), and sees only their own page', async () => {
    const r = await end('zed', { items: [verses({ note: ' Slowly ' }), page()], none: [] }, ['quran_recitation', 'islamic_fiqh']);
    assert.equal(r.data.homeworkSaved, true, JSON.stringify(r.data));
    assert.equal(r.data.updatedClass.homework, 'Memorize Al-Mulk 1-5; Read page 14 (My book)');
    assert.equal(sent.length, 1);
    assert.ok(sent[0].text.includes('Memorize Al-Mulk 1-5') && !sent[0].text.includes('Google Classroom'));
    const h = await Homework.findOne({ part: 'quran_recitation' }).lean();
    assert.deepEqual([h.from, h.to, h.note, h.handIn, h.due, h.teacherName, h.status], [{ surah: 67, ayah: 1 }, { surah: 67, ayah: 5 }, 'Slowly', 'class', '', 'Teacher Sara', 'todo']);
    const mine = (await call(zed, 'GET', '/api/homework/mine')).data;
    assert.deepEqual(mine.todo.map((x) => x.what).sort(), ['Memorize Al-Mulk 1-5', 'Read page 14 (My book)']);
    assert.deepEqual(mine.boxes.map((b) => [b.key, b.at['']]), [['quran_recitation', 'Al-Mulk 5'], ['islamic_fiqh', 'page 14 (My book)']]);
    const last = await HW.lastOf(zed._id);
    assert.equal(last.quran_recitation.kinds.memorize.to.ayah, 5);
    assert.equal(last.islamic_fiqh.kinds.read.book, 'My book');
  });

  test('an empty or wrong form: the class IS ended, the homework is not saved, "Save again" works', async () => {
    const r = await end('zed', { items: [] }, ['quran_recitation']);
    assert.equal(r.status, 200);
    assert.equal(r.data.homeworkSaved, false);
    assert.match(r.data.homeworkMessage, /No homework today/);
    assert.equal(r.data.updatedClass.status, 'completed');
    const put = (body, who = sara) => call(who, 'PUT', `/api/homework/session/${r.data.updatedClass._id}`, body);
    const wrong = [
      verses({ to: { surah: 67, ayah: 31 } }), verses({ from: { surah: 115, ayah: 1 } }), verses({ from: { surah: 67, ayah: 6 } }), verses({ from: null }),
      verses({ kind: 'copy' }), verses({ handIn: 'post' }), verses({ due: '2020-01-01' }), verses({ due: '2027-02-31' }), verses({ kind: 'other', text: ' ' }), verses({ part: 'nothing' }), page({ page: '' })
    ];
    for (const w of wrong) {
      const bad = await put({ items: [w] });
      assert.equal(bad.status, 400, JSON.stringify(w));
      assert.ok(bad.data.message);
    }
    assert.equal((await put({ items: [verses(), verses(), verses(), verses()] })).status, 400); // up to 3
    assert.equal(await Homework.countDocuments({}), 0);
    assert.equal((await call(sara, 'GET', '/api/homework/recent')).data.classes[0].words, '');
    assert.equal((await put({ items: [verses()] })).status, 200);
    assert.equal(await Homework.countDocuments({}), 1);
    assert.equal((await put({ items: [], none: [{ part: 'quran_recitation' }] })).data.words, 'No homework today');
    assert.equal(await Homework.countDocuments({}), 0);
  });

  test('a database problem while saving the homework never stops End Class', async () => {
    const real = Homework.findOneAndUpdate;
    Homework.findOneAndUpdate = async () => { throw new Error('test problem'); };
    try {
      const r = await end('zed', { items: [verses()] }, ['quran_recitation']);
      assert.deepEqual([r.status, r.data.homeworkSaved, r.data.homeworkMessage], [200, false, 'Please try again.']);
      assert.equal(await ClassSession.countDocuments({ status: 'completed' }), 1);
    } finally { Homework.findOneAndUpdate = real; }
  });

  test('correcting: the same homework is changed (not doubled), only by its teacher, only for 24 hours', async () => {
    const id = (await end('zed', { items: [verses()] }, ['quran_recitation'])).data.updatedClass._id;
    const cls = (await call(sara, 'GET', '/api/homework/recent')).data.classes[0];
    assert.equal(cls.sessionId, id);
    const before1 = await Homework.findOne({}).lean();
    const fixed = await call(sara, 'PUT', `/api/homework/session/${id}`, { items: [{ ...cls.items[0], to: { surah: 67, ayah: 8 } }] });
    assert.equal(fixed.data.words, 'Memorize Al-Mulk 1-8');
    const rows = await Homework.find({}).lean();
    assert.deepEqual([rows.length, String(rows[0]._id), rows[0].to.ayah], [1, String(before1._id), 8]);
    assert.equal((await call(other, 'PUT', `/api/homework/session/${id}`, { items: [verses()] })).status, 404);
    assert.equal((await call(zed, 'PUT', `/api/homework/session/${id}`, { items: [verses()] })).status, 403);
    assert.equal((await call(null, 'PUT', `/api/homework/session/${id}`, { items: [verses()] })).status, 401);
    assert.equal((await call(admin, 'GET', '/api/homework/mine')).status, 404);
    assert.deepEqual((await call(other, 'GET', '/api/homework/recent')).data.classes, []);
    await ClassSession.updateOne({ _id: id }, { startTime: new Date(Date.now() - 25 * 3600000) });
    assert.equal((await call(sara, 'PUT', `/api/homework/session/${id}`, { items: [verses()] })).status, 403);
    assert.deepEqual((await call(sara, 'GET', '/api/homework/recent')).data.classes, []);
  });

  test('two children in one account: the same for both, then different, and "none" for one', async () => {
    zed.children = [{ name: 'Ali' }, { name: 'Mona' }, { name: 'Gone', active: false }];
    await zed.save();
    const [ali, mona, gone] = zed.children.map((c) => String(c._id));
    const id = (await end('zed', { items: [verses()] }, ['quran_recitation'])).data.updatedClass._id;
    assert.deepEqual((await Homework.find({}).lean()).map((h) => String(h.child)).sort(), [ali, mona].sort());
    const put = (body) => call(sara, 'PUT', `/api/homework/session/${id}`, body);
    const item = (await call(sara, 'GET', '/api/homework/recent')).data.classes[0].items;
    assert.equal(item.length, 1); // one homework for two children
    // "Different for Mona": both start from the same homework, then one is changed
    assert.equal((await put({ items: [{ ...item[0], children: [ali] }, { ...item[0], children: [mona], to: { surah: 67, ayah: 2 } }] })).status, 200);
    const cls = (await call(sara, 'GET', '/api/homework/recent')).data.classes[0];
    assert.deepEqual(cls.items.map((i) => [i.children, i.to.ayah]).sort((a, b) => b[1] - a[1]), [[[ali], 5], [[mona], 2]]);
    assert.equal((await put({ items: [verses({ children: [ali] })] })).status, 400); // Mona forgotten
    assert.equal((await put({ items: [verses({ children: [gone] })] })).status, 400);
    assert.equal((await put({ items: [verses({ children: [ali] })], none: [{ part: 'quran_recitation', child: mona }] })).status, 200);
    assert.deepEqual((await Homework.find({}).lean()).map((h) => String(h.child)), [ali]);
    const box = (await call(zed, 'GET', '/api/homework/mine')).data.boxes.find((b) => b.key === 'quran_recitation');
    assert.deepEqual(box.at, { [ali]: 'Al-Mulk 5', [mona]: '' }); // each child's own place
  });

  test('a ready lesson sent to the student is the homework by itself, even when the first save fails', async () => {
    await Lesson.create({ lessonId: 'TEST-M-1', part: 'quran_meanings', course: { key: 'c_m', title: 'M' }, order: 1, title: { en: 'Surah An-Nas', ar: 'ع' }, status: 'checked', data: { versions: { junior: { label: 'Junior', slides: [], quiz: [], homework: { title: 'H', steps: [] } } } } });
    const lessons = [{ part: 'quran_meanings', taught: 1, result: 'passed', next: 2, send: { on: true, level: 'junior', lang: 'en' } }];
    const r = await end('zed', { items: [], none: [] }, ['quran_meanings'], { lessons });
    assert.equal(r.data.homeworkSaved, true, JSON.stringify(r.data));
    const mine = (await call(zed, 'GET', '/api/homework/mine')).data;
    assert.deepEqual([mine.todo[0].what, mine.todo[0].handIn, !!mine.todo[0].lesson], ['Surah An-Nas', 'lesson', true]);
    assert.equal(mine.boxes.find((b) => b.key === 'quran_meanings').at[''], 'Lesson 2');
    await Homework.deleteMany({});
    assert.deepEqual((await call(sara, 'GET', '/api/homework/recent')).data.classes[0].lessonParts, ['quran_meanings']);
    // taught again: still one homework for this lesson
    await end('zed', { items: [], none: [] }, ['quran_meanings'], { lessons });
    assert.equal(await Homework.countDocuments({}), 1);
  });

  test('a student with no subjects gets one "General" homework; a free trial gets none', async () => {
    zed.studyParts = [];
    await zed.save();
    const r = await end('zed', { items: [page({ part: '' })] }, undefined);
    assert.equal(r.data.homeworkSaved, true, JSON.stringify(r.data));
    assert.deepEqual((await call(zed, 'GET', '/api/homework/mine')).data.boxes.map((b) => b.label), ['General']);
    event('trial', '🎁 Free trial: Zed', LINKS.zed, '\nFreeTrialFor: Zed');
    const t = await call(sara, 'PUT', '/api/schedule/end', { classId: 'trial', title: '🎁 Free trial: Zed', studentGroupId: LINKS.zed, notes: 'x', homework: { items: [page({ part: '' })] } });
    assert.equal('homeworkSaved' in t.data, false);
    assert.equal(await Homework.countDocuments({}), 1);
  });

  test('a group class: nothing before the launch; after it every member gets a copy, also the absent one', async () => {
    const link = 'https://chat.whatsapp.com/TESTgroupTafsir1';
    const g = await Group.create({ name: 'Fiqh Group', teacher: sara._id, weekday: 1, time: '10:00', whatsappLink: link, studyParts: ['islamic_fiqh'], members: [zed, nour].map((s) => ({ student: s._id, name: s.name, joinedAt: new Date(0) })) });
    event('g1', 'Fiqh Group', link, `\nLMSGroupID: ${g._id}`);
    const endGroup = () => call(sara, 'PUT', '/api/schedule/end', { classId: 'g1', title: 'Fiqh Group', studentName: 'Fiqh Group', notes: 'ok', studyParts: ['islamic_fiqh'], homework: { items: [page()] }, groupAttendance: [{ studentId: String(nour._id), present: false }] });
    assert.equal('homeworkSaved' in (await endGroup()).data, false);
    assert.equal(await Homework.countDocuments({}), 0);
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    assert.equal((await endGroup()).data.homeworkSaved, true);
    assert.deepEqual((await Homework.find({}).lean()).map((h) => String(h.student)).sort(), [zed, nour].map((s) => String(s._id)).sort());
    assert.equal((await call(nour, 'GET', '/api/homework/mine')).data.todo.length, 1);
  });
});
