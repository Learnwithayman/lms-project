// 🧹 Item 47 step 11 (27 Dec 2026): the clean-up: homework files go to the bin 90 days after the teacher has gone over them, and
// NOTHING else: not the samples (first and last of every 90 days), not "Keep", not work that still waits. Off until the admin
// turns it on. Google Drive is made-up here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const Store = require('../utils/fileStore');
const LA = require('../utils/lessonAccess');
const C = require('../utils/fileCleanup');

const DAY = 86400000;
const T = 'https://chat.whatsapp.com/TESTteacherSara1';
const FAMILY = 'https://chat.whatsapp.com/TESTfamilyZed123';
const ago = (days) => new Date(Date.now() - days * DAY);
const oid = () => new (require('mongoose').Types.ObjectId)();

describe('🧹 The clean-up of files', { skip: H.SKIP }, () => {
  let Homework; let StoredFile; let Given; let CS; let User; let server; let base; let admin; let sara; let zed; let binned; let fail; let n;
  const call = async (user, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const file = async (x = {}) => {
    n += 1;
    const f = await StoredFile.create({ account: zed._id, purpose: 'homework', part: 'islamic_fiqh', driveId: `d${n}`, name: `p${n}`, type: 'image/jpeg', size: 1000, ...x });
    if (x.createdAt) await StoredFile.collection.updateOne({ _id: f._id }, { $set: { createdAt: x.createdAt } });
    return f;
  };
  // One homework with photos: handed in / gone over so many days ago
  const work = async (handed, checked, x = {}, photos = 1) => {
    const files = [];
    for (let i = 0; i < photos; i += 1) files.push((await file({ child: x.child || null, account: x.student || zed._id }))._id);
    return Homework.create({ student: zed._id, session: oid(), item: oid(), teacher: sara._id, part: 'islamic_fiqh', kind: 'other', text: 'Draw it', handIn: 'file', status: checked === null ? 'handedIn' : 'done', handedAt: ago(handed), work: { files }, checks: checked === null ? [] : [{ result: 'done', comment: 'Good', at: ago(checked) }], ...x });
  };
  const names = async (list) => (await StoredFile.find({ _id: { $in: list } }).sort({ _id: 1 }).lean()).map((f) => f.driveId);
  const dueNow = async () => (await C.due()).map((d) => d.file.driveId).sort((a, b) => a.slice(1) - b.slice(1));

  before(async () => {
    Homework = require('../models/Homework'); StoredFile = require('../models/StoredFile'); Given = require('../models/GivenMaterial'); CS = require('../models/ClassSession'); User = require('../models/User');
    await H.startDb();
    LA._setFetchEvent(async () => ({ id: 'now', summary: 'Zed Tester', description: `TeacherGroupLink: ${T}\nStudentGroupLink: ${FAMILY}`, start: { dateTime: ago(0).toISOString() }, end: { dateTime: new Date(Date.now() + 3600000).toISOString() } }));
    const app = express();
    app.use(express.json());
    app.use('/api/file-cleanup', require('../routes/fileCleanupRoutes'));
    app.use('/api/homework', require('../routes/homeworkRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    binned = []; fail = Infinity; n = 0;
    Store._setDrive({ files: { update: async ({ fileId }) => { if (binned.length >= fail) throw new Error('Google does not answer (test)'); binned.push(fileId); return { data: {} }; } } });
    admin = await H.makeUser({ name: 'The Admin', email: 'admin@test.local', role: 'admin' });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: T });
    zed = await H.makeUser({ name: 'Zed Tester', email: 'zed@test.local', role: 'student', studentGroupId: FAMILY, studyParts: [{ part: 'islamic_fiqh', teacher: sara._id }] });
    await F.addTestStudent(zed._id);
    await CS.create({ teacher: sara._id, student: zed._id, subject: 'Zed Tester', startTime: ago(2), status: 'completed' });
  });

  test('only files gone over more than 90 days ago; the first and last of the period, "Keep" and waiting work stay', async () => {
    await work(200, 199, {}, 3); // first of period 1: d1 stays, d2 d3 go
    await work(180, 179, {}, 2); // d4 d5 go
    const special = await work(170, 169); await StoredFile.updateMany({ _id: { $in: special.work.files } }, { keep: true }); // d6
    await work(160, null); // d7 not gone over yet
    await work(150, 149, { status: 'todo', handedAt: null, checks: [{ result: 'again', at: ago(149) }] }); // d8 "Do again"
    await work(140, 89); // d9 gone over 89 days ago
    await work(130, 91, { status: 'closed' }); // d10 goes
    await work(115, 114); // last of period 1: d11 stays
    await work(100, 99); // first of period 2: d12 stays
    await work(95, 94); // d13 goes
    await work(30, 29); // last of period 2: d14 stays
    assert.deepEqual(await dueNow(), ['d2', 'd3', 'd4', 'd5', 'd10', 'd13']);
    const r = await C.run();
    assert.deepEqual([r.done, r.stopped, binned.length], [6, false, 6]);
    assert.deepEqual(await dueNow(), []); // and it stays like this: the samples do not change after the others are gone
    const box = (await call(zed, 'GET', '/api/homework/mine')).data.boxes.find((b) => b.key === 'islamic_fiqh');
    assert.equal(box.samples.length, 2);
    assert.equal((await Homework.countDocuments({ 'checks.comment': 'Good' })) > 5, true); // the record stays
  });

  test('each child and each subject has their own samples; the same picture is not shown twice', async () => {
    zed.children = [{ name: 'Ali' }, { name: 'Mona' }]; await zed.save();
    const [ali, mona] = zed.children.map((c) => c._id);
    await work(200, 199, { child: ali }); await work(199, 198, { child: mona }); await work(198, 197, { child: ali }); await work(197, 196, { child: ali }); await work(196, 195, { child: ali, part: 'arabic_language' });
    assert.deepEqual(await dueNow(), ['d3']);
    const box = (await call(zed, 'GET', '/api/homework/mine')).data.boxes.find((b) => b.key === 'islamic_fiqh');
    assert.deepEqual(box.samples.map((s) => s.child), [String(ali)]); // Mona has only one piece: nothing to compare yet
  });

  test('off at first; on = every night; Google does not answer = it stops and nothing is lost', async () => {
    await work(200, 199, {}, 4); // d1 stays, 3 due
    assert.equal(await C.nightly(), null);
    assert.equal(binned.length, 0);
    let page = (await call(admin, 'GET', '/api/file-cleanup')).data;
    assert.deepEqual([page.auto, page.due.files, page.due.bytes, page.due.list[0].who, page.due.list[0].what], [false, 3, 3000, 'Zed Tester', 'Draw it']);
    page = (await call(admin, 'PUT', '/api/file-cleanup/auto', { on: true })).data;
    assert.equal(page.auto, true);
    fail = 1;
    assert.deepEqual(await C.nightly(), { done: 1, bytes: 1000, left: 2, stopped: true });
    assert.equal(await StoredFile.countDocuments({ deletedAt: null }), 3);
    fail = Infinity;
    assert.equal((await C.nightly()).done, 2);
    await call(admin, 'PUT', '/api/file-cleanup/auto', { on: false });
    assert.equal(await C.nightly(), null);
    // the setting cannot be read = nothing is deleted
    const Setting = require('../models/Setting'); const { findOne } = Setting; await work(200, 199, {}, 2);
    Setting.findOne = () => { throw new Error('test'); };
    try { assert.equal(await C.nightly(), null); } finally { Setting.findOne = findOne; }
  });

  test('"Keep": the teacher in class and the admin', async () => {
    const h = await work(200, 0.001, {}, 2); // gone over just now
    assert.equal((await call(sara, 'GET', `/api/homework/${h._id}/work?class=now`)).data.work.keep, false);
    assert.equal((await call(sara, 'PUT', `/api/homework/${h._id}/keep`, { class: 'now', on: true })).status, 200);
    assert.equal(await StoredFile.countDocuments({ keep: true }), 2);
    assert.equal((await call(sara, 'GET', `/api/homework/${h._id}/work?class=now`)).data.work.keep, true);
    assert.equal((await call(zed, 'PUT', `/api/homework/${h._id}/keep`, { class: 'now', on: true })).status, 403);
    const page = (await call(admin, 'PUT', `/api/file-cleanup/keep/${h.work.files[0]}`, { on: false })).data;
    assert.equal(page.kept.length, 1);
  });

  test('a student without classes for 90 days is only listed; the admin deletes all of it, but not what others have', async () => {
    const gone = await H.makeUser({ name: 'Gone Student', email: 'gone@test.local', role: 'student' });
    await CS.create({ teacher: sara._id, student: gone._id, subject: 'Gone', startTime: ago(95), status: 'completed' });
    await work(300, 299, { student: gone._id }); await work(100, null, { student: gone._id });
    await work(10, 9); // of Zed, who still studies
    const alone = await file({ purpose: 'extra', account: sara._id }); const both = await file({ purpose: 'extra', account: sara._id });
    const give = (student, f) => Given.create({ give: oid(), student, teacher: sara._id, source: 'extra', title: 'x', file: f._id });
    await give(gone._id, alone); await give(gone._id, both); await give(zed._id, both);
    let page = (await call(admin, 'GET', '/api/file-cleanup')).data;
    assert.deepEqual([page.due.files, page.quiet.map((s) => [s.name, s.files])], [0, [['Gone Student', 3]]]);
    await User.updateOne({ _id: gone._id }, { pause: { kind: 'full', returnDate: ago(-10) } });
    assert.equal((await call(admin, 'GET', '/api/file-cleanup')).data.quiet[0].paused, true);
    assert.deepEqual((await call(admin, 'GET', `/api/file-cleanup/student/${gone._id}`)).data, { name: 'Gone Student', files: 3, bytes: 3000 });
    page = (await call(admin, 'DELETE', `/api/file-cleanup/student/${gone._id}`)).data;
    assert.deepEqual([page.result.done, page.quiet.length, [...binned].sort()], [3, 0, ['d1', 'd2', 'd4']]);
    assert.equal(await Given.countDocuments({ removedAt: null, file: both._id }), 2);
    assert.equal((await StoredFile.findOne({ driveId: 'd3' })).deletedAt, null);
  });

  test('a file marked by the library goes too, unless it is used again; files nobody knows wait 90 days', async () => {
    const a = await file({ purpose: 'library', deleteAfter: ago(1) }); const b = await file({ purpose: 'library', deleteAfter: ago(1) });
    await file({ purpose: 'library' }); await file({ purpose: 'test', createdAt: ago(300) });
    await require('../models/LibraryItem').create({ title: 'Sheet', part: 'islamic_fiqh', file: b._id, addedBy: admin._id });
    await file({ createdAt: ago(91) }); await file({ createdAt: ago(80) });
    assert.deepEqual(await dueNow(), [(await names([a._id]))[0], 'd5']);
  });

  test('only the admin opens the page', async () => {
    const paths = [['GET', ''], ['PUT', '/auto'], ['POST', '/run'], ['PUT', `/keep/${oid()}`], ['GET', `/student/${zed._id}`], ['DELETE', `/student/${zed._id}`]];
    for (const [m, p] of paths) {
      assert.equal((await call(null, m, `/api/file-cleanup${p}`)).status, 401);
      for (const who of [sara, zed]) assert.equal((await call(who, m, `/api/file-cleanup${p}`)).status, 403);
    }
    assert.equal((await call(admin, 'GET', '/api/file-cleanup/student/abc')).status, 404);
    assert.equal((await call(admin, 'GET', `/api/file-cleanup/student/${oid()}`)).status, 404);
  });
});
