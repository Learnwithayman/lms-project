// 🔤 Item 47 step 8 (27 Dec 2026): the pronunciation tracker: the teacher marks letters in class, the marks stay from class to
// class, every change keeps its date and teacher, a wrong tap leaves nothing; the student sees "My letters".
// Google Calendar is made-up here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const LA = require('../utils/lessonAccess');
const L = require('../utils/letters');

const T = { sara: 'https://chat.whatsapp.com/TESTteacherSara1', omar: 'https://chat.whatsapp.com/TESTteacherOmar1' };
const FAMILY = { zed: 'https://chat.whatsapp.com/TESTfamilyZed123', twins: 'https://chat.whatsapp.com/TESTfamilyTwin12', real: 'https://chat.whatsapp.com/TESTfamilyReal12' };
const MIN = 60000;

test('🔤 29 letters + 5 sounds, each once, the hard ones first', () => {
  assert.deepEqual([L.LIST.hard.length, L.LIST.hard.length + L.LIST.others.length, L.LIST.sounds.length, new Set(L.ALL).size], [9, 29, 5, 34]);
});

describe('🔤 The pronunciation tracker', { skip: H.SKIP }, () => {
  let LetterMark; let User; let server; let base; let sara; let omar; let zed; let twins; let real; let events; let ali; let mona;
  const call = async (user, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const event = (id, summary, student, from = -5, teacher = T.sara, more = '') => {
    events[id] = { id, summary, description: `TeacherGroupLink: ${teacher}\nStudentGroupLink: ${student}${more}`, start: { dateTime: new Date(Date.now() + from * MIN).toISOString() }, end: { dateTime: new Date(Date.now() + (from + 60) * MIN).toISOString() } };
  };
  const look = (who, cls) => call(who, 'GET', `/api/letters/class?class=${cls}`);
  const tap = (who, cls, sound, state, student = zed, child = '') => call(who, 'PUT', '/api/letters/class', { class: cls, student: String(student._id), child, sound, state });
  const box = async (who, child = '') => (await call(who, 'GET', '/api/homework/mine')).data.boxes.find((b) => b.letters)?.letters[child];

  before(async () => {
    LetterMark = require('../models/LetterMark'); User = require('../models/User');
    await H.startDb();
    await LetterMark.init();
    LA._setFetchEvent(async (eventId) => { if (!events[eventId]) throw new Error('not found'); return events[eventId]; });
    const app = express();
    app.use(express.json());
    app.use('/api/homework', require('../routes/homeworkRoutes'));
    app.use('/api/letters', require('../routes/letterRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    events = {};
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: T.sara });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher', teacherGroupId: T.omar });
    const studyParts = [{ part: 'quran_recitation', teacher: sara._id }, { part: 'islamic_fiqh', teacher: omar._id }];
    const student = (name, x) => H.makeUser({ name: `${name} Tester`, email: `${name}@test.local`, role: 'student', studyParts, ...x });
    zed = await student('Zed', { studentGroupId: FAMILY.zed });
    twins = await student('Twins', { studentGroupId: FAMILY.twins, children: [{ name: 'Ali' }, { name: 'Mona' }] });
    real = await student('Real', { studentGroupId: FAMILY.real });
    [ali, mona] = twins.children.map((c) => String(c._id));
    await F.addTestStudent(zed._id); await F.addTestStudent(twins._id);
    event('one', 'Zed Tester', FAMILY.zed); event('two', 'Zed Tester', FAMILY.zed); event('twins', 'Twins Tester', FAMILY.twins); event('real', 'Real Tester', FAMILY.real);
  });

  test('mark, change, and the next class: the marks stay, each class keeps one change', async () => {
    await tap(sara, 'one', 'ح', 'work');
    let r = await tap(sara, 'one', 'ق', 'work');
    r = await tap(sara, 'one', 'ق', 'ok');
    assert.deepEqual([r.status, r.data.person.marks['ح'].state, r.data.person.marks['ق'].state, r.data.person.today.length], [200, 'work', 'ok', 2]);
    let row = await LetterMark.findOne({ sound: 'ق' }).lean();
    assert.deepEqual(row.changes.map((c) => [c.from, c.to, c.teacherName]), [['', 'ok', 'Teacher Sara']]);
    const p = (await look(sara, 'two')).data.people[0]; // the next class
    assert.deepEqual([p.marks['ح'].state, p.marks['ح'].by, p.today.length], ['work', 'Teacher Sara', 0]);
    await tap(sara, 'two', 'ح', 'ok');
    row = await LetterMark.findOne({ sound: 'ح' }).lean();
    assert.deepEqual([row.state, row.changes.map((c) => `${c.from}>${c.to}`)], ['ok', ['>work', 'work>ok']]);
    assert.deepEqual(await box(zed), { work: [], ok: ['ح', 'ق'] });
    await tap(sara, 'two', 'tanween', 'work');
    assert.deepEqual(await box(zed), { work: ['Tanween'], ok: ['ح', 'ق'] });
  });

  test('a wrong tap put right leaves nothing; many taps at once are all kept', async () => {
    await tap(sara, 'one', 'ع', 'work'); await tap(sara, 'one', 'ع', 'ok'); await tap(sara, 'one', 'ع', '');
    assert.deepEqual([(await LetterMark.findOne({ sound: 'ع' })).changes.length, await box(zed)], [0, undefined]);
    await Promise.all(['ب', 'ت', 'ث', 'ج', 'ب'].map((s) => tap(sara, 'one', s, 'work')));
    assert.deepEqual((await box(zed)).work, ['ب', 'ت', 'ث', 'ج']);
    assert.equal((await LetterMark.findOne({ sound: 'ب' })).changes.length, 1);
    for (const [s, state] of [['x', 'work'], ['ب', 'great'], [{ $ne: '' }, 'ok']]) assert.equal((await tap(sara, 'one', s, state)).status, 400);
  });

  test('two children: each has their own letters', async () => {
    assert.equal((await tap(sara, 'twins', 'ح', 'work', twins, ali)).status, 200);
    assert.deepEqual((await look(sara, 'twins')).data.people.map((p) => [p.name, Object.keys(p.marks).length]), [['Ali', 1], ['Mona', 0]]);
    assert.deepEqual([(await box(twins, ali)).work, (await box(twins, mona)).work], [['ح'], []]);
    assert.equal((await tap(sara, 'twins', 'ح', 'work', twins, '')).status, 404); // which child?
    assert.equal((await tap(sara, 'twins', 'ح', 'work', zed)).status, 404); // not in this class
  });

  test('only in class, only Qur\'an and Arabic, only the test student', async () => {
    event('later', 'Zed Tester', FAMILY.zed, 30); event('old', 'Zed Tester', FAMILY.zed, -100); event('fiqh', 'Zed Tester', FAMILY.zed, -5, T.omar);
    for (const [who, cls, student] of [[sara, 'later'], [sara, 'old'], [sara, 'none'], [omar, 'one'], [omar, 'fiqh'], [sara, 'real', real], [zed, 'one']]) {
      assert.equal((await look(who, cls)).status, 403, `${who.name} ${cls}`);
      assert.equal((await tap(who, cls, 'ح', 'ok', student)).status, 403, `${who.name} ${cls}`);
    }
    assert.equal((await look(null, 'one')).status, 401);
    assert.equal(await LetterMark.countDocuments(), 0);
  });

  test('a group class: each member on their own; a student with only Arabic has the letters there', async () => {
    const Group = require('../models/Group');
    const group = await Group.create({ name: 'Group A', weekday: 1, time: '18:00', teacher: omar._id, studyParts: ['arabic_language'], members: [{ student: zed._id, name: 'Zed' }, { student: real._id, name: 'Real' }] });
    event('group', 'Group A', 'https://chat.whatsapp.com/TESTgroupLinkAAA', -5, T.omar, `\nLMSGroupID: ${group._id}`);
    assert.equal((await look(omar, 'group')).status, 403); // before the launch
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    assert.deepEqual((await look(omar, 'group')).data.people.map((p) => p.name).sort(), ['Real Tester', 'Zed Tester']);
    await User.updateOne({ _id: real._id }, { studyParts: [{ part: 'arabic_language', teacher: null }] });
    await tap(omar, 'group', 'ض', 'work', real);
    const boxes = (await call(real, 'GET', '/api/homework/mine')).data.boxes;
    assert.deepEqual(boxes.map((b) => [b.key, b.letters?.['']?.work]), [['arabic_language', ['ض']]]);
  });
});
