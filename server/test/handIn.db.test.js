// 📥 Item 47 step 5 (26 Dec 2026): the student hands in the homework (photos, a PDF, writing, "I practiced it", a ready lesson),
// each child of a shared account has their own work and their own quiz, and a real student's lesson page stays as before.
// Google Drive is a made-up one here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const Store = require('../utils/fileStore');
const HW = require('../utils/homework');
const SL = require('../utils/sentLessons');

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const PDF = Buffer.from('%PDF-1.4\nmade-up file for the test');

describe('📥 Hand in the homework', { skip: H.SKIP }, () => {
  let Homework; let ClassSession; let SentLesson; let StoredFile; let Lesson;
  let server; let base; let sara; let zed; let twins; let real; let lesson; let drive; let ali; let mona;
  const call = async (user, method, path, body) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': raw ? 'image/jpeg' : 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: raw ? body : body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const give = async (student, items, more = {}) => {
    const session = await ClassSession.create({ teacher: sara._id, student: student._id, subject: 'T', startTime: new Date(), status: 'completed', studyParts: ['islamic_fiqh'], ...more });
    await HW.saveForSession({ session, teacher: sara, body: { items, none: items.length ? [] : [{ part: 'islamic_fiqh' }] } });
    return session;
  };
  const page = (over) => ({ part: 'islamic_fiqh', kind: 'read', page: '14', handIn: 'file', ...over });
  const one = async (q) => String((await Homework.findOne(q))._id);
  const sendLesson = async (student) => {
    const session = await ClassSession.create({ teacher: sara._id, student: student._id, subject: 'T', startTime: new Date(), status: 'completed', studyParts: ['quran_meanings'], lessons: [{ part: 'quran_meanings', course: 'c', lesson: 1, lessonId: lesson.lessonId, title: 'L', result: 'passed', next: 2 }] });
    await SL.sendFromEndClass({ session, teacher: sara, lessons: [{ part: 'quran_meanings', result: 'passed', send: { on: true, level: 'junior', lang: 'en' } }] });
    if (await HW.isOnForSession(session)) await HW.saveForSession({ session, teacher: sara, body: { items: [] } });
    return SentLesson.findOne({ student: student._id });
  };

  before(async () => {
    Homework = require('../models/Homework'); ClassSession = require('../models/ClassSession'); SentLesson = require('../models/SentLesson');
    StoredFile = require('../models/StoredFile'); Lesson = require('../models/Lesson');
    await H.startDb();
    const app = express();
    app.use(express.json());
    app.use('/api/homework', require('../routes/homeworkRoutes'));
    app.use('/api/files', require('../routes/fileRoutes'));
    app.use('/api/lessons', require('../routes/lessonRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });

  beforeEach(async () => {
    await H.clearDb();
    drive = { fail: false, saved: new Map(), bin: [], n: 0 };
    Store._setDrive({ files: {
      list: async () => ({ data: { files: [{ id: 'folder' }] } }),
      create: async ({ media }) => { if (drive.fail) throw new Error('no internet (test)'); const b = []; for await (const c of media.body) b.push(c); const id = `d${drive.n += 1}`; drive.saved.set(id, Buffer.concat(b)); return { data: { id, size: String(Buffer.concat(b).length), trashed: false } }; },
      update: async ({ fileId }) => { if (drive.fail) throw new Error('no internet (test)'); drive.bin.push(fileId); return { data: {} }; }
    } });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher' });
    zed = await H.makeUser({ name: 'Zed', email: 'zed@test.local', passwordKind: 'own', role: 'student' });
    twins = await H.makeUser({ name: 'Twins', email: 'twins@test.local', passwordKind: 'own', role: 'student', children: [{ name: 'Ali' }, { name: 'Mona' }] });
    real = await H.makeUser({ name: 'Real', email: 'real@test.local', passwordKind: 'own', role: 'student', children: [{ name: 'Ziad' }, { name: 'Huda' }] });
    [ali, mona] = twins.children.map((c) => String(c._id));
    await F.addTestStudent(zed._id); await F.addTestStudent(twins._id);
    lesson = await Lesson.create({ lessonId: 'TEST-M-1', part: 'quran_meanings', course: { key: 'c', title: 'C' }, order: 1, title: { en: 'An-Nas', ar: 'ع' }, status: 'checked',
      data: { title: { en: 'An-Nas' }, versions: { junior: { label: 'Junior', slides: [{ layout: 'discuss', body: ['1. Why?'], answers: ['Because.'] }], quiz: [{ id: 'q1', type: 'true_false', prompt: 'P', correct: true }], homework: { title: 'H', steps: ['Recite'] } } } } });
  });

  test('photos and a PDF: saved at once, counted only after "Hand in", changed later, up to 5', async () => {
    await give(zed, [page()]);
    const id = await one({ student: zed._id });
    assert.equal((await call(zed, 'PUT', `/api/homework/${id}/hand-in`, {})).status, 400); // nothing chosen
    let r = await call(zed, 'POST', `/api/homework/${id}/files`, JPG);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual([r.data.homework.files.length, r.data.homework.handedAt], [1, null]);
    r = await call(zed, 'POST', `/api/homework/${id}/files`, PDF);
    assert.equal(r.data.homework.files[1].type, 'application/pdf');
    assert.equal((await call(zed, 'POST', `/api/homework/${id}/files`, Buffer.from('GIF89a this is not allowed'))).status, 400);
    assert.equal((await call(zed, 'POST', `/api/homework/${id}/files`, Buffer.concat([JPG, Buffer.alloc(10.5 * 1024 * 1024)]))).status, 413);
    r = await call(zed, 'PUT', `/api/homework/${id}/hand-in`, { note: ' Page 14 is hard ' });
    assert.ok(r.data.homework.handedAt);
    assert.equal(r.data.homework.toTeacher, 'Page 14 is hard');
    let mine = (await call(zed, 'GET', '/api/homework/mine')).data;
    assert.deepEqual([mine.todo.length, mine.done.length, mine.done[0].files.length], [0, 1, 2]);
    const row = await StoredFile.findOne({ type: 'application/pdf' }).lean();
    assert.deepEqual([row.purpose, String(row.homework), row.part], ['homework', id, 'islamic_fiqh']);
    for (let i = 0; i < 3; i += 1) await call(zed, 'POST', `/api/homework/${id}/files`, JPG);
    assert.equal((await call(zed, 'POST', `/api/homework/${id}/files`, JPG)).status, 400);
    assert.equal(await StoredFile.countDocuments({ deletedAt: null }), 5);
    // everything taken off = to do again
    for (const f of (await call(zed, 'GET', '/api/homework/mine')).data.done[0].files) assert.equal((await call(zed, 'DELETE', `/api/homework/${id}/files/${f.id}`)).status, 200);
    mine = (await call(zed, 'GET', '/api/homework/mine')).data;
    assert.deepEqual([mine.todo.length, mine.done.length, drive.bin.length], [1, 0, 5]);
  });

  test('two photos sent at the same moment never go over 5, and the extra one is not left in Drive', async () => {
    await give(zed, [page()]);
    const id = await one({ student: zed._id });
    for (let i = 0; i < 4; i += 1) await call(zed, 'POST', `/api/homework/${id}/files`, JPG);
    const both = await Promise.all([0, 1].map(() => call(zed, 'POST', `/api/homework/${id}/files`, JPG)));
    assert.deepEqual(both.map((b) => b.status).sort(), [200, 400]);
    assert.equal((await Homework.findById(id)).work.files.length, 5);
    assert.equal(await StoredFile.countDocuments({ deletedAt: null }), 5);
  });

  test('Google does not answer: a clear message, nothing is lost, the next try works', async () => {
    await give(zed, [page()]);
    const id = await one({ student: zed._id });
    const f = (await call(zed, 'POST', `/api/homework/${id}/files`, JPG)).data.homework.files[0];
    drive.fail = true;
    const bad = await call(zed, 'POST', `/api/homework/${id}/files`, JPG);
    assert.equal(bad.status, 503);
    assert.match(bad.data.message, /NOT saved/);
    assert.equal((await call(zed, 'DELETE', `/api/homework/${id}/files/${f.id}`)).status, 503);
    assert.equal((await Homework.findById(id)).work.files.length, 1);
    drive.fail = false;
    assert.equal((await call(zed, 'POST', `/api/homework/${id}/files`, JPG)).data.homework.files.length, 2);
  });

  test('writing, and "I practiced it"', async () => {
    await give(zed, [page({ handIn: 'writing' }), page({ handIn: 'class', page: '15' })]);
    const w = await one({ handIn: 'writing' }); const c = await one({ handIn: 'class' });
    assert.equal((await call(zed, 'PUT', `/api/homework/${w}/hand-in`, { text: '  ' })).status, 400);
    assert.equal((await call(zed, 'POST', `/api/homework/${w}/files`, JPG)).status, 200); // 📎 2 Jan 2027: every kind of homework takes files
    const r = await call(zed, 'PUT', `/api/homework/${w}/hand-in`, { text: 'كتبتُ الواجب\nline 2' });
    assert.equal(r.data.homework.text, 'كتبتُ الواجب\nline 2');
    assert.equal((await call(zed, 'PUT', `/api/homework/${c}/hand-in`, { text: 'x' })).status, 400);
    const p = await call(zed, 'PUT', `/api/homework/${c}/practiced`, {});
    assert.ok(p.data.homework.practicedAt);
    assert.equal(p.data.homework.handedAt, null); // still to say in class
    assert.equal((await call(zed, 'PUT', `/api/homework/${c}/practiced`, { on: false })).data.homework.practicedAt, null);
    assert.equal((await call(zed, 'PUT', `/api/homework/${w}/practiced`, {})).status, 400);
  });

  test('nobody hands in, changes or takes off for someone else', async () => {
    await give(zed, [page()]);
    const id = await one({ student: zed._id });
    const f = (await call(zed, 'POST', `/api/homework/${id}/files`, JPG)).data.homework.files[0];
    for (const [who, code] of [[twins, 404], [real, 404], [sara, 404], [null, 401]]) {
      assert.equal((await call(who, 'POST', `/api/homework/${id}/files`, JPG)).status, code);
      assert.equal((await call(who, 'PUT', `/api/homework/${id}/hand-in`, { text: 'x' })).status, code);
      assert.equal((await call(who, 'PUT', `/api/homework/${id}/practiced`, {})).status, code);
      assert.equal((await call(who, 'DELETE', `/api/homework/${id}/files/${f.id}`)).status, code);
    }
    assert.equal((await call(zed, 'DELETE', `/api/files/${f.id}`)).status, 404); // only from the homework itself
    assert.equal((await call(zed, 'GET', '/api/files')).data.files.length, 0);
    assert.equal((await Homework.findById(id)).work.files.length, 1);
  });

  test('two children: each hands in their own work', async () => {
    await give(twins, [page({ handIn: 'writing' })]);
    const id = await one({ child: ali });
    await call(twins, 'PUT', `/api/homework/${id}/hand-in`, { text: 'Ali wrote this' });
    const mine = (await call(twins, 'GET', '/api/homework/mine')).data;
    assert.deepEqual([mine.done.map((h) => h.child), mine.todo.map((h) => h.child)], [[ali], [mona]]);
  });

  test('the teacher corrects a homework that is handed in: the words change, the work stays', async () => {
    const session = await give(zed, [page()]);
    const h = await Homework.findOne({});
    await call(zed, 'POST', `/api/homework/${h._id}/files`, JPG);
    const put = (body) => call(sara, 'PUT', `/api/homework/session/${session._id}`, body);
    const gone = await put({ items: [], none: [{ part: 'islamic_fiqh' }] });
    assert.equal(gone.status, 400);
    assert.match(gone.data.message, /already handed in/);
    assert.equal((await put({ items: [page({ page: '99' })] })).status, 400); // a new one in its place
    assert.equal((await put({ items: [page({ item: String(h.item), page: '16', handIn: 'writing' })] })).status, 200);
    const now = await Homework.findOne({}).lean();
    assert.deepEqual([String(now._id), now.page, now.handIn, now.work.files.length], [String(h._id), '16', 'file', 1]);
  });

  test('a ready lesson: the quiz first, then "I finished"; a photo is not required', async () => {
    const s = await sendLesson(zed);
    const got = (await call(zed, 'GET', `/api/lessons/mine/${s._id}`)).data;
    assert.deepEqual([got.homework.handIn, got.homework.quizDone, 'children' in got], ['lesson', false, false]);
    const early = await call(zed, 'PUT', `/api/homework/${got.homework.id}/hand-in`, {});
    assert.equal(early.status, 400);
    assert.match(early.data.message, /quiz/);
    await call(zed, 'POST', `/api/lessons/mine/${s._id}/quiz`, { answers: [true] });
    assert.ok((await call(zed, 'PUT', `/api/homework/${got.homework.id}/hand-in`, {})).data.homework.handedAt);
    // the same lesson in a later class: a new homework, the handed-in one stays
    await sendLesson(zed);
    const mine = (await call(zed, 'GET', '/api/homework/mine')).data;
    assert.deepEqual([mine.todo.length, mine.done.length], [1, 1]);
  });

  test('two children, one lesson: their own quiz and answers, also on the teacher\'s card', async () => {
    const s = await sendLesson(twins);
    const path = `/api/lessons/mine/${s._id}`;
    const who = (await call(twins, 'GET', path)).data;
    assert.deepEqual([who.children.map((c) => c.name), who.page, who.work], [['Ali', 'Mona'], undefined, undefined]);
    assert.equal((await call(twins, 'POST', `${path}/quiz`, { answers: [true] })).status, 400); // no name
    assert.equal((await call(twins, 'POST', `${path}/quiz`, { answers: [true], child: String(real.children[0]._id) })).status, 400);
    assert.deepEqual((await call(twins, 'POST', `${path}/quiz`, { answers: [true], child: ali })).data.best, 1);
    await call(twins, 'PUT', `${path}/answers`, { answers: ['Ali thinks so'], child: ali });
    const view = async (child) => (await call(twins, 'GET', `${path}?child=${child}`)).data;
    assert.deepEqual([(await view(ali)).work.quiz.tries, (await view(ali)).work.answers, (await view(ali)).homework.quizDone], [1, ['Ali thinks so'], true]);
    assert.deepEqual([(await view(mona)).work.quiz.tries, (await view(mona)).work.answers, (await view(mona)).homework.quizDone], [0, [], false]);
    const row = await SentLesson.findById(s._id).lean();
    assert.deepEqual([row.tries.length, row.answeredAt], [0, null]); // the account's own fields stay empty
    const card = async () => (await SL.cardWork({ partKeys: ['quran_meanings'], student: twins })).map((w) => [w.studentName, w.quizDone, w.answersWaiting]);
    assert.deepEqual(await card(), [['Ali', true, true], ['Mona', false, false]]);
    const access = require('../utils/lessonAccess');
    const real1 = access.teacherClassNow; access.teacherClassNow = async () => ({ ok: true });
    try {
      const open = (await call(sara, 'GET', `/api/lessons/sent/${s._id}?class=x&child=${ali}`)).data.work;
      assert.deepEqual([open.studentName, open.answers], ['Ali', ['Ali thinks so']]);
      assert.equal((await call(sara, 'PUT', `/api/lessons/sent/${s._id}/discussed`, { class: 'x', child: mona })).status, 400);
      assert.equal((await call(sara, 'PUT', `/api/lessons/sent/${s._id}/discussed`, { class: 'x', child: ali, comment: 'Good' })).status, 200);
    } finally { access.teacherClassNow = real1; }
    assert.deepEqual(await card(), [['Mona', false, false]]);
    assert.equal((await view(ali)).work.comment, 'Good');
    const list = (await call(twins, 'GET', '/api/lessons/mine')).data.lessons[0].kids;
    assert.deepEqual(list.map((k) => [k.name, k.quiz.tries, k.discussion]), [['Ali', 1, 'discussed'], ['Mona', 0, 'none']]);
  });

  test('a real family (children\'s names are saved, the new system is not on): everything as before', async () => {
    const s = await sendLesson(real);
    const path = `/api/lessons/mine/${s._id}`;
    assert.deepEqual(Object.keys((await call(real, 'GET', path)).data).sort(), ['page', 'work']);
    assert.equal((await call(real, 'POST', `${path}/quiz`, { answers: [true] })).data.tries, 1);
    await call(real, 'PUT', `${path}/answers`, { answers: ['Together'] });
    const row = await SentLesson.findById(s._id).lean();
    assert.deepEqual([row.tries.length, row.bestScore, row.answers, row.kids], [1, 1, ['Together'], []]);
    assert.equal('kids' in (await call(real, 'GET', '/api/lessons/mine')).data.lessons[0], false);
    const card = await SL.cardWork({ partKeys: ['quran_meanings'], student: real });
    assert.deepEqual(card.map((w) => Object.keys(w).sort()), [['answersWaiting', 'id', 'lessonId', 'quizDone', 'studentName', 'title']]);
    assert.equal(card[0].studentName, 'Real');
    assert.equal(await Homework.countDocuments({}), 0);
    // on the launch day the old mark stays the account's, and is never given to one child
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    assert.deepEqual((await call(real, 'GET', '/api/lessons/mine')).data.lessons[0].kids.map((k) => k.quiz.tries), [0, 0]);
    assert.deepEqual((await SL.cardWork({ partKeys: ['quran_meanings'], student: real })).map((w) => [w.studentName, w.quizDone, w.answersWaiting]), [['Real', true, true]]);
  });
});
