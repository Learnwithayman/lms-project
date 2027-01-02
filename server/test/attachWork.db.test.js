// 📎 2 Jan 2027 (Ayman): students attach their work freely: photos, PDF files and links with every homework, with a message or a
// question, and "Attach my work" (classwork or writing) without a homework. Only their own teacher sees it; the files are cleaned.
// Google Calendar and Drive are made-up here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const Store = require('../utils/fileStore');
const HW = require('../utils/homework');
const LA = require('../utils/lessonAccess');
const C = require('../utils/fileCleanup');

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const T = { sara: 'https://chat.whatsapp.com/TESTteacherSara1', omar: 'https://chat.whatsapp.com/TESTteacherOmar1' };
const L = { zed: 'https://chat.whatsapp.com/TESTfamilyZed123', twins: 'https://chat.whatsapp.com/TESTfamilyTwin12' };
const ago = (days) => new Date(Date.now() - days * 86400000);

describe('📎 Students attach their work', { skip: H.SKIP }, () => {
  let Homework; let StoredFile; let Question; let ClassSession;
  let server; let base; let sara; let omar; let zed; let twins; let events; let binned; let ali; let mona;
  const call = async (user, method, path, body) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': raw ? 'image/jpeg' : 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: raw ? body : body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const event = (id, summary, student, teacher = T.sara) => {
    events[id] = { id, summary, description: `TeacherGroupLink: ${teacher}\nStudentGroupLink: ${student}`, start: { dateTime: new Date(Date.now() - 300000).toISOString() }, end: { dateTime: new Date(Date.now() + 3300000).toISOString() } };
  };
  const give = async (items) => {
    const session = await ClassSession.create({ teacher: sara._id, student: zed._id, subject: 'T', startTime: ago(2), status: 'completed', studyParts: ['islamic_fiqh'] });
    await HW.saveForSession({ session, teacher: sara, body: { items: items.map((x) => ({ part: 'islamic_fiqh', kind: 'read', page: '14', ...x })) } });
  };
  const upload = async (who) => (await call(who, 'POST', '/api/classroom/attach', JPG)).data.file.id;
  const work = (who, body) => call(who, 'POST', '/api/classroom/work', { to: 'part:islamic_fiqh', work: 'classwork', ...body });
  const card = async (who, cls) => (await call(who, 'GET', `/api/classroom/questions?class=${cls}`)).data.questions;
  const answer = (who, cls, q, body) => call(who, 'PUT', `/api/classroom/questions/${q}`, { class: cls, ...body });
  const mine = async (who) => (await call(who, 'GET', '/api/homework/mine')).data;

  before(async () => {
    Homework = require('../models/Homework'); StoredFile = require('../models/StoredFile'); Question = require('../models/HomeworkQuestion'); ClassSession = require('../models/ClassSession');
    await H.startDb();
    LA._setFetchEvent(async (eventId) => { if (!events[eventId]) throw new Error('not found'); return events[eventId]; });
    const app = express();
    app.use(express.json());
    app.use('/api/homework', require('../routes/homeworkRoutes'));
    app.use('/api/classroom', require('../routes/classroomRoutes'));
    app.use('/api/files', require('../routes/fileRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });

  beforeEach(async () => {
    await H.clearDb();
    events = {}; binned = [];
    let n = 0;
    Store._setDrive({ files: {
      list: async () => ({ data: { files: [{ id: 'folder' }] } }),
      create: async ({ media }) => { const b = []; for await (const c of media.body) b.push(c); return { data: { id: `d${n += 1}`, size: String(Buffer.concat(b).length), trashed: false } }; },
      update: async ({ fileId }) => { binned.push(fileId); return { data: {} }; }
    } });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: T.sara });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher', teacherGroupId: T.omar });
    const studyParts = [{ part: 'islamic_fiqh', teacher: sara._id }, { part: 'quran_meanings', teacher: omar._id }];
    zed = await H.makeUser({ name: 'Zed Tester', email: 'zed@test.local', passwordKind: 'own', role: 'student', studentGroupId: L.zed, studyParts, assignedTeachers: [sara._id, omar._id] });
    twins = await H.makeUser({ name: 'Twins Tester', email: 'twins@test.local', passwordKind: 'own', role: 'student', studentGroupId: L.twins, studyParts, assignedTeachers: [sara._id], children: [{ name: 'Ali' }, { name: 'Mona' }] });
    [ali, mona] = twins.children.map((c) => String(c._id));
    await F.addTestStudent(zed._id); await F.addTestStudent(twins._id);
    event('zed', 'Zed Tester', L.zed); event('zedOmar', 'Zed Tester', L.zed, T.omar); event('twins', 'Twins Tester', L.twins);
  });

  test('every homework takes photos and links: writing, and "say it in class"', async () => {
    await give([{ handIn: 'writing' }, { handIn: 'class', page: '15' }, { handIn: 'file', page: '16' }]);
    const id = async (handIn) => String((await Homework.findOne({ handIn }))._id);
    const put = (hw, body) => call(zed, 'PUT', `/api/homework/${hw}/hand-in`, body);
    const [w, c, f] = [await id('writing'), await id('class'), await id('file')];
    // writing: only a photo of it is enough
    assert.equal((await call(zed, 'POST', `/api/homework/${w}/files`, JPG)).status, 200);
    assert.ok((await put(w, { text: '' })).data.homework.handedAt);
    // in class: nothing to send → refused; with a photo → handed in, the teacher sees it; the photo taken off → to do again
    assert.equal((await put(c, {})).status, 400);
    const photo = (await call(zed, 'POST', `/api/homework/${c}/files`, JPG)).data.homework.files[0].id;
    assert.ok((await put(c, {})).data.homework.handedAt);
    const rows = (await call(sara, 'GET', '/api/homework/check?class=zed')).data.rows;
    assert.deepEqual([rows.length, rows.find((r) => r.id === c).hasWork], [3, true]);
    assert.equal((await call(zed, 'DELETE', `/api/homework/${c}/files/${photo}`)).data.homework.handedAt, null);
    // links: https only, up to 3; no links in the body = they stay
    for (const links of [['http://example.com'], ['javascript:alert(1)'], ['hello'], ['https://a.com/1', 'https://a.com/2', 'https://a.com/3', 'https://a.com/4']]) assert.equal((await put(f, { links })).status, 400);
    assert.deepEqual((await put(f, { links: ['https://a.com/1', ' https://a.com/1 ', ''] })).data.homework.links, ['https://a.com/1']);
    assert.deepEqual((await put(f, { note: 'x' })).data.homework.links, ['https://a.com/1']);
    assert.deepEqual((await call(sara, 'GET', `/api/homework/${f}/work?class=zed`)).data.work.links, ['https://a.com/1']);
    assert.equal((await put(f, { links: [] })).status, 400); // nothing left
  });

  test('"Attach my work" without a homework: the teacher of that subject sees it in class and taps "Seen"', async () => {
    const photo = await upload(zed);
    const r = await work(zed, { files: [photo], links: ['https://a.com/story'], text: 'My page' });
    assert.deepEqual([r.status, r.data.question.work, r.data.question.files.length, r.data.question.links, r.data.question.open], [201, 'classwork', 1, ['https://a.com/story'], true]);
    assert.equal((await mine(zed)).questions[0].files[0].id, photo);
    const [q] = await card(sara, 'zed');
    assert.deepEqual([q.work, q.files.length, q.text, (await card(omar, 'zedOmar')).length], ['classwork', 1, 'My page', 0]);
    assert.equal((await call(sara, 'GET', '/api/homework/classrooms')).data.waiting[0].attached, 2); // the ✉️ list: 1 photo + 1 link
    assert.equal((await answer(omar, 'zedOmar', q.id, { read: true })).status, 404);
    assert.equal((await answer(sara, 'zed', q.id, { keep: true })).data.question.keep, true);
    assert.equal((await StoredFile.findById(photo)).keep, true);
    await answer(sara, 'zed', q.id, { keep: false });
    const seen = (await answer(sara, 'zed', q.id, { read: true })).data.question;
    assert.deepEqual([seen.read, seen.open, seen.answeredName], [true, false, 'Teacher Sara']);
    assert.equal((await call(zed, 'DELETE', `/api/classroom/questions/${q.id}`)).status, 400); // seen: it stays
    // a short answer works too, and Undo
    const two = (await work(zed, { work: 'writing', text: 'A story' })).data.question.id;
    assert.equal((await answer(sara, 'zed', two, { answer: 'Lovely' })).data.question.answer, 'Lovely');
    assert.equal((await answer(sara, 'zed', two, { undo: true })).data.question.open, true);
  });

  test('refused: nothing chosen, no kind, more than 5 waiting; a waiting message does not stop the work', async () => {
    assert.deepEqual([(await work(zed, {})).status, (await work(zed, { work: 'x', text: 'a' })).status, (await work(zed, { to: 'part:x', text: 'a' })).status, (await work(zed, { links: ['http://a.com'] })).status, (await work(sara, { text: 'a' })).status], [400, 400, 400, 400, 404]);
    assert.equal((await call(zed, 'POST', '/api/classroom/messages', { to: 'part:islamic_fiqh', text: 'Hi' })).status, 201);
    for (let i = 0; i < 5; i += 1) assert.equal((await work(zed, { text: `n${i}` })).status, 201);
    assert.equal((await work(zed, { text: 'six' })).status, 400);
    assert.equal((await work(zed, { to: 'part:quran_meanings', text: 'other subject' })).status, 201);
  });

  test('a message and a question with files; a file goes only once, and only its owner sends or removes it', async () => {
    const a = await upload(zed); const b = await upload(zed); const c = await upload(zed);
    const send = (who, files, more) => call(who, 'POST', '/api/classroom/messages', { to: 'part:islamic_fiqh', files, ...more });
    assert.equal((await send(twins, [a], { child: ali })).status, 400);
    assert.equal((await call(twins, 'DELETE', `/api/classroom/attach/${a}`)).status, 404);
    const m = await send(zed, [a]); // no words needed
    assert.deepEqual([m.status, m.data.question.files.length, m.data.question.post], [201, 1, true]);
    assert.deepEqual([(await work(zed, { files: [a] })).status, (await call(zed, 'DELETE', `/api/classroom/attach/${a}`)).status], [400, 404]); // already sent
    await give([{ handIn: 'writing' }]);
    const hw = String((await Homework.findOne({}))._id);
    const q = await call(zed, 'POST', `/api/classroom/homework/${hw}/question`, { text: 'Is it right?', files: [b], links: ['https://a.com'] });
    assert.deepEqual([q.status, q.data.question.files.length, q.data.question.links.length], [201, 1, 1]);
    assert.equal((await call(zed, 'POST', `/api/classroom/homework/${hw}/question`, { files: [c] })).status, 400); // a question needs words
    // taken off before sending, taken back after sending → the bin
    assert.equal((await call(zed, 'DELETE', `/api/classroom/attach/${c}`)).status, 200);
    assert.equal((await call(zed, 'DELETE', `/api/classroom/questions/${m.data.question.id}`)).status, 200);
    assert.equal(binned.length, 2);
    assert.equal((await work(zed, { files: Array(6).fill(0).map((x, i) => `${i}`.repeat(24)) })).status, 400);
  });

  test('who may upload: a student with their own password; not a teacher, not without login', async () => {
    assert.deepEqual([(await call(null, 'POST', '/api/classroom/attach', JPG)).status, (await call(sara, 'POST', '/api/classroom/attach', JPG)).status], [401, 403]);
    assert.equal((await call(zed, 'POST', '/api/classroom/attach', Buffer.from('not a picture'))).status, 400);
    assert.equal(await StoredFile.countDocuments({}), 0);
  });

  test('two children: each sends their own; the page of one does not take the name of the other', async () => {
    assert.equal((await work(twins, { text: 'x' })).status, 400); // which child?
    assert.deepEqual([(await work(twins, { child: ali, text: 'From Ali' })).status, (await work(twins, { child: mona, text: 'From Mona' })).status], [201, 201]);
    assert.deepEqual((await card(sara, 'twins')).map((q) => [q.who, q.text]).sort(), [['Ali', 'From Ali'], ['Mona', 'From Mona']]);
  });

  test('the clean-up: 90 days after it was seen; never while it waits; "Keep" stays; not sent = 2 days', async () => {
    const [seen, fresh, waits, kept, lost, today] = [await upload(zed), await upload(zed), await upload(zed), await upload(zed), await upload(zed), await upload(zed)];
    const q = (file, x) => Question.create({ homework: new (require('mongoose').Types.ObjectId)(), what: 'w', part: 'islamic_fiqh', student: zed._id, teacher: sara._id, work: 'classwork', text: '', files: [file], ...x });
    await q(seen, { open: false, read: true, answeredAt: ago(91) });
    await q(fresh, { open: false, read: true, answeredAt: ago(89) });
    await q(waits, { at: ago(200) });
    await q(kept, { open: false, read: true, answeredAt: ago(200) });
    await StoredFile.updateOne({ _id: kept }, { keep: true });
    await StoredFile.collection.updateMany({ _id: { $in: [waits, lost].map((x) => new (require('mongoose').Types.ObjectId)(x)) } }, { $set: { createdAt: ago(200) } });
    assert.deepEqual((await C.due()).map((d) => String(d.file._id)).sort(), [seen, lost].sort());
    assert.equal((await C.ofStudent(zed._id)).length, 6); // a student who left: all of them
    assert.ok(today);
  });
});
