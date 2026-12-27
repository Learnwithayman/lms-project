// 📚 Item 47 step 7 (27 Dec 2026): the library (admin) and the teacher's extras: who may add, give, open and take off; class time
// only; a real student stays as before; a homework that opens a library material; "Done, shown in class".
// Google Calendar and Drive are made-up here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const Store = require('../utils/fileStore');
const HW = require('../utils/homework');
const LA = require('../utils/lessonAccess');
const M = require('../utils/materials');

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const PDF = Buffer.from('%PDF-1.4\nmade-up file for the test');
const T = { sara: 'https://chat.whatsapp.com/TESTteacherSara1', omar: 'https://chat.whatsapp.com/TESTteacherOmar1' };
const L = { zed: 'https://chat.whatsapp.com/TESTfamilyZed123', twins: 'https://chat.whatsapp.com/TESTfamilyTwin12', real: 'https://chat.whatsapp.com/TESTfamilyReal12' };
const MIN = 60000;
const VIDEO = 'https://www.youtube.com/watch?v=abcdefghijk';

describe('🔗 Links', () => {
  test('only safe, complete addresses; a YouTube video is known', () => {
    assert.equal(M.cleanUrl(' www.example.com/page '), 'https://www.example.com/page');
    for (const bad of ['', 'http://example.com', 'javascript:alert(1)', 'data:text/html,x', 'https://localhost/x', 'https://10.0.0.1/x', 'https://user:pw@example.com', 'hello', null, {}]) assert.throws(() => M.cleanUrl(bad), (e) => e.forPage === true, String(bad));
    for (const u of [VIDEO, 'https://youtu.be/abcdefghijk?si=x', 'https://m.youtube.com/shorts/abcdefghijk', 'https://www.youtube.com/live/abcdefghijk']) assert.equal(M.youtubeId(u), 'abcdefghijk');
    for (const u of ['https://www.youtube.com/playlist?list=x', 'https://example.com/watch?v=abcdefghijk', 'https://youtube.com.example.com/watch?v=abcdefghijk']) assert.equal(M.youtubeId(u), '');
  });
});

describe('📚 The library and the extras', { skip: H.SKIP }, () => {
  let Homework; let ClassSession; let LibraryItem; let GivenMaterial; let StoredFile; let Group;
  let server; let base; let admin; let sara; let omar; let zed; let twins; let real; let events; let ali; let mona; let drive;
  const call = async (user, method, path, body) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': raw ? 'image/jpeg' : 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: raw ? body : body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const event = (id, summary, student, from = -5, teacher = T.sara, more = '') => {
    events[id] = { id, summary, description: `TeacherGroupLink: ${teacher}\nStudentGroupLink: ${student}${more}`, start: { dateTime: new Date(Date.now() + from * MIN).toISOString() }, end: { dateTime: new Date(Date.now() + (from + 60) * MIN).toISOString() } };
  };
  const q = (x) => new URLSearchParams(x).toString();
  const addFile = async (x = {}, body = PDF) => call(admin, 'POST', `/api/library?${q({ title: 'Fiqh lesson 4', part: 'islamic_fiqh', ...x })}`, body);
  const addLink = async (x = {}) => call(admin, 'POST', '/api/library/link', { title: 'A video', part: 'islamic_fiqh', url: VIDEO, ...x });
  const box = (who, cls) => call(who, 'GET', `/api/library/class?class=${cls}`);
  const give = (who, cls, item, children) => call(who, 'POST', '/api/library/class/give', { class: cls, item, children });
  const extra = (who, cls, x = {}, body = JPG) => call(who, 'POST', `/api/library/class/extra?${q({ class: cls, title: 'My drawing', part: 'islamic_fiqh', ...x })}`, body);
  const link = (who, cls, x = {}) => call(who, 'POST', '/api/library/class/extra-link', { class: cls, title: 'A video', part: 'islamic_fiqh', url: VIDEO, ...x });
  const mine = async (who) => (await call(who, 'GET', '/api/homework/mine')).data;
  const inDrive = () => [...drive.files.values()].filter((f) => !f.bin).length;

  before(async () => {
    Homework = require('../models/Homework'); ClassSession = require('../models/ClassSession'); LibraryItem = require('../models/LibraryItem');
    GivenMaterial = require('../models/GivenMaterial'); StoredFile = require('../models/StoredFile'); Group = require('../models/Group');
    await H.startDb();
    await GivenMaterial.init();
    LA._setFetchEvent(async (eventId) => { if (!events[eventId]) throw new Error('not found'); return events[eventId]; });
    const app = express();
    app.use(express.json());
    app.use('/api/homework', require('../routes/homeworkRoutes'));
    app.use('/api/files', require('../routes/fileRoutes'));
    app.use('/api/library', require('../routes/libraryRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });

  beforeEach(async () => {
    await H.clearDb();
    events = {};
    drive = { files: new Map(), folders: [], fail: false };
    let n = 0;
    const down = () => { if (drive.fail) throw new Error('Google does not answer (test)'); };
    Store._setDrive({ files: {
      list: async () => { down(); return { data: { files: [] } }; },
      create: async ({ requestBody, media }) => {
        down();
        if (!media) { drive.folders.push(requestBody.name); return { data: { id: `f${drive.folders.length}` } }; }
        const b = []; for await (const c of media.body) b.push(c);
        const id = `d${n += 1}`; drive.files.set(id, { data: Buffer.concat(b), bin: false });
        return { data: { id, size: String(Buffer.concat(b).length), trashed: false } };
      },
      update: async ({ fileId }) => { down(); drive.files.get(fileId).bin = true; return { data: {} }; },
      get: async ({ fileId }) => ({ data: drive.files.get(fileId).data })
    } });
    admin = await H.makeUser({ name: 'The Admin', email: 'admin@test.local', role: 'admin' });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: T.sara });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher', teacherGroupId: T.omar });
    const studyParts = [{ part: 'islamic_fiqh', teacher: null }, { part: 'islamic_hadith', teacher: omar._id }];
    zed = await H.makeUser({ name: 'Zed Tester', email: 'zed@test.local', role: 'student', studentGroupId: L.zed, studyParts });
    twins = await H.makeUser({ name: 'Twins Tester', email: 'twins@test.local', role: 'student', studentGroupId: L.twins, studyParts, children: [{ name: 'Ali' }, { name: 'Mona' }] });
    real = await H.makeUser({ name: 'Real Student', email: 'real@test.local', role: 'student', studentGroupId: L.real, studyParts });
    [ali, mona] = twins.children.map((c) => String(c._id));
    await F.addTestStudent(zed._id); await F.addTestStudent(twins._id);
    event('zed', 'Zed Tester', L.zed); event('twins', 'Twins Tester', L.twins); event('real', 'Real Student', L.real);
  });

  test('only the admin fills the library; a wrong file, subject or link is refused and nothing is saved', async () => {
    for (const who of [null, sara, zed, real]) {
      const code = who ? 403 : 401;
      assert.equal((await call(who, 'GET', '/api/library')).status, code);
      assert.equal((await call(who, 'GET', '/api/library/extras')).status, code);
      assert.equal((await call(who, 'POST', '/api/library?title=x&part=islamic_fiqh', PDF)).status, code);
    }
    assert.equal((await addFile({ title: ' ' })).status, 400);
    assert.equal((await addFile({ part: 'nothing' })).status, 400);
    assert.equal((await addFile({ level: 'expert' })).status, 400);
    assert.equal((await addFile({}, Buffer.from('this is not a real pdf file'))).status, 400);
    assert.equal((await addLink({ url: 'http://example.com' })).status, 400);
    assert.deepEqual([await LibraryItem.countDocuments(), inDrive()], [0, 0]);
    const made = await addFile({ level: 'junior', lang: 'en' });
    assert.deepEqual([made.status, made.data.item.title, made.data.item.type, made.data.item.level], [201, 'Fiqh lesson 4', 'application/pdf', 'junior']);
    assert.equal(drive.folders[0], 'Library');
    assert.equal((await fetch(`${base}${made.data.item.open}`)).status, 200);
    assert.equal((await addLink()).data.item.youtube, 'abcdefghijk');
    assert.equal((await call(admin, 'GET', '/api/library')).data.items.length, 2);
    assert.equal((await call(admin, 'GET', '/api/files')).data.files.length, 0); // not in the "Try a file" list, so it cannot be deleted there
    assert.equal((await call(admin, 'DELETE', `/api/files/${(await StoredFile.findOne())._id}`)).status, 404);
  });

  test('Google does not answer: a clear message and nothing half saved', async () => {
    drive.fail = true;
    const r = await addFile();
    assert.deepEqual([r.status, /NOT saved/.test(r.data.message)], [503, true]);
    assert.equal((await extra(sara, 'zed')).status, 503);
    assert.deepEqual([await LibraryItem.countDocuments(), await GivenMaterial.countDocuments(), await StoredFile.countDocuments()], [0, 0, 0]);
  });

  test('the teacher gives a material: only their subject, seen at once, never twice, taken off again', async () => {
    const id = (await addFile()).data.item.id;
    const hadith = (await addFile({ title: 'Hadith 1', part: 'islamic_hadith' })).data.item.id;
    const b = (await box(sara, 'zed')).data;
    assert.deepEqual([b.parts.map((p) => p.key), b.items.map((i) => i.title), b.left], [['islamic_fiqh'], ['Fiqh lesson 4'], 3]);
    assert.equal((await give(sara, 'zed', hadith)).status, 404); // Omar's subject
    assert.equal((await give(sara, 'zed', id)).data.items[0].has, 'all');
    await Promise.all([give(sara, 'zed', id), give(sara, 'zed', id)]);
    assert.equal(await GivenMaterial.countDocuments(), 1);
    let m = await mine(zed);
    assert.deepEqual(m.materials.map((x) => [x.title, x.source, x.part, x.type]), [['Fiqh lesson 4', 'library', 'islamic_fiqh', 'application/pdf']]);
    assert.equal((await fetch(`${base}${m.materials[0].open}`)).status, 200);
    assert.equal((await mine(twins)).materials.length, 0);
    assert.equal((await call(sara, 'DELETE', `/api/library/class/library/${id}?class=zed`)).data.items[0].has, '');
    assert.equal((await mine(zed)).materials.length, 0);
    await give(sara, 'zed', id); // and again
    m = await mine(zed);
    assert.deepEqual([m.materials.length, await GivenMaterial.countDocuments()], [1, 1]);
  });

  test('outside class time, another teacher, or a real student: nothing opens and nothing is saved', async () => {
    const id = (await addFile()).data.item.id;
    event('later', 'Zed Tester', L.zed, 30); event('old', 'Zed Tester', L.zed, -95); event('justOver', 'Zed Tester', L.zed, -80);
    for (const [who, cls] of [[sara, 'later'], [sara, 'old'], [sara, 'none'], [sara, ''], [omar, 'zed'], [sara, 'real']]) {
      for (const r of [await box(who, cls), await give(who, cls, id), await extra(who, cls), await link(who, cls)]) assert.equal(r.status, 403, `${who.name} ${cls}`);
    }
    for (const who of [zed, admin]) assert.equal((await box(who, 'zed')).status, 403);
    assert.equal((await box(sara, 'justOver')).status, 200); // End Class pressed a little late
    assert.deepEqual([await GivenMaterial.countDocuments(), await StoredFile.countDocuments({ purpose: 'extra' })], [0, 0]);
    assert.equal((await call(real, 'GET', '/api/homework/mine')).status, 404);
  });

  test('extras: a photo, a PDF and a link, 3 in one class; the teacher takes off only their own', async () => {
    assert.equal((await extra(sara, 'zed', { title: '' })).status, 400);
    assert.equal((await extra(sara, 'zed', { part: 'islamic_hadith' })).status, 400);
    assert.equal((await extra(sara, 'zed', {}, Buffer.from('not a picture at all'))).status, 400);
    assert.equal((await link(sara, 'zed', { url: 'javascript:alert(1)' })).status, 400);
    const one = await extra(sara, 'zed');
    assert.deepEqual([one.status, one.data.left, one.data.extras[0].title, one.data.extras[0].today], [200, 2, 'My drawing', true]);
    await extra(sara, 'zed', { title: 'A sheet' }, PDF);
    const three = await link(sara, 'zed');
    assert.deepEqual([three.data.left, three.data.extras[0].youtube], [0, 'abcdefghijk']);
    const four = await extra(sara, 'zed', { title: 'One more' });
    assert.deepEqual([four.status, four.data.message, inDrive()], [400, 'Up to 3 extras in one class.', 2]);
    assert.deepEqual((await mine(zed)).materials.map((m) => [m.title, m.source, m.teacherName]), [['A video', 'extra', 'Teacher Sara'], ['A sheet', 'extra', 'Teacher Sara'], ['My drawing', 'extra', 'Teacher Sara']]);
    event('omar', 'Zed Tester', L.zed, -5, T.omar);
    const id = one.data.extras[0].id;
    assert.equal((await call(omar, 'DELETE', `/api/library/class/extra/${id}?class=omar`)).status, 404);
    assert.equal((await call(sara, 'DELETE', `/api/library/class/extra/${id}?class=zed`)).data.left, 1);
    assert.deepEqual([(await mine(zed)).materials.length, inDrive()], [2, 1]); // the file is in the bin too
    assert.equal(drive.folders.includes('Extras from teachers'), true);
  });

  test('brothers and sisters: to one child or to all', async () => {
    const id = (await addFile()).data.item.id;
    const r = await give(sara, 'twins', id, [ali]);
    assert.deepEqual([r.data.items[0].has, r.data.items[0].who], ['some', ['Ali']]);
    assert.deepEqual((await mine(twins)).materials.map((m) => m.child), [ali]);
    assert.equal((await give(sara, 'twins', id)).data.items[0].has, 'all');
    await extra(sara, 'twins', { children: mona });
    assert.deepEqual((await mine(twins)).materials.filter((m) => m.source === 'extra').map((m) => m.child), [mona]);
    assert.equal((await extra(sara, 'twins', { children: String(zed._id) })).status, 400);
  });

  test('the admin sees every extra once, adds a good one to the library, removes a bad one', async () => {
    await extra(sara, 'twins'); await link(sara, 'zed', { title: 'Bad video' });
    let list = (await call(admin, 'GET', '/api/library/extras')).data.extras;
    assert.deepEqual(list.map((x) => [x.title, x.teacherName, x.who]), [['Bad video', 'Teacher Sara', ['Zed Tester']], ['My drawing', 'Teacher Sara', ['Twins Tester (Ali)', 'Twins Tester (Mona)']]]);
    assert.equal((await call(admin, 'DELETE', `/api/library/extras/${list[0].id}`)).status, 200);
    assert.equal((await mine(zed)).materials.length, 0);
    const up = (x) => call(admin, 'POST', `/api/library/extras/${x.id}/library`, { title: 'The letter haa', part: 'islamic_fiqh', level: 'young' });
    assert.equal((await up(list[1])).status, 201);
    assert.equal((await up(list[1])).status, 400); // already there
    list = (await call(admin, 'GET', '/api/library/extras')).data.extras;
    assert.deepEqual([list.length, list[0].inLibrary], [1, true]);
    await call(admin, 'DELETE', `/api/library/extras/${list[0].id}`);
    assert.equal(inDrive(), 1); // the library still uses the file
    assert.deepEqual((await box(sara, 'zed')).data.items.map((i) => i.title), ['The letter haa']);
  });

  test('replace and hide: everyone gets the new file; a hidden one stays with those who have it', async () => {
    const id = (await addFile()).data.item.id;
    await give(sara, 'zed', id);
    await call(admin, 'PUT', `/api/library/${id}/file`, JPG);
    const m = (await mine(zed)).materials[0];
    assert.deepEqual([m.type, inDrive()], ['image/jpeg', 1]);
    const f = { title: 'New name', part: 'islamic_fiqh', level: '', lang: '', hidden: true };
    assert.equal((await call(admin, 'PUT', `/api/library/${id}`, f)).data.item.students, 1);
    assert.equal((await mine(zed)).materials[0].title, 'New name');
    assert.deepEqual([(await box(sara, 'zed')).data.items.length, (await box(sara, 'twins')).data.items.length], [1, 0]);
    assert.equal((await give(sara, 'twins', id)).status, 404);
    const l = (await addLink()).data.item.id;
    assert.equal((await call(admin, 'PUT', `/api/library/${l}/file`, JPG)).status, 400);
  });

  test('a homework from the library: it opens there, page not needed, and the material stays on the page', async () => {
    const id = (await addFile()).data.item.id;
    const session = await ClassSession.create({ teacher: sara._id, student: twins._id, subject: 'T', startTime: new Date(), status: 'completed', studyParts: ['islamic_fiqh'] });
    const item = { part: 'islamic_fiqh', kind: 'read', page: '', book: 'x', library: id, handIn: 'class', children: [ali] };
    await HW.saveForSession({ session, teacher: sara, body: { items: [item], none: [{ part: 'islamic_fiqh', child: mona }] } });
    assert.equal((await HW.lastOf(twins._id)).islamic_fiqh.kinds.read.library, id); // the next form starts from it
    await HW.saveForSession({ session, teacher: sara, body: { items: [item, { ...item, library: '', book: '', page: '7', children: [mona] }] } });
    let m = await mine(twins);
    const h = m.todo.find((x) => x.child === ali);
    assert.deepEqual([h.what, h.library, m.materials.length, m.materials[0].library, m.materials[0].child], ['Read Fiqh lesson 4', id, 1, id, ali]);
    assert.equal(m.boxes.find((b) => b.key === 'islamic_fiqh').at[ali], 'Fiqh lesson 4');
    const fix = (await call(sara, 'GET', '/api/homework/recent')).data.classes[0];
    assert.equal(fix.items.find((i) => i.children[0] === ali).library, id);
    // not in the library any more (or never): End Class still works, the typed name stays
    await HW.saveForSession({ session, teacher: sara, body: { items: [{ ...item, children: [], page: '3', book: 'Old book', library: '0123456789abcdef01234567' }] } });
    m = await mine(twins);
    assert.deepEqual([...new Set(m.todo.map((x) => `${x.what}|${x.library}`))], ['Read page 3 (Old book)|']);
    await assert.rejects(HW.saveForSession({ session, teacher: sara, body: { items: [{ ...item, library: 'nonsense', children: [] }] } }), /Type the page/);
  });

  test('a group class: every member gets it, only after the launch', async () => {
    const group = await Group.create({ name: 'Group A', weekday: 1, time: '18:00', teacher: sara._id, studyParts: ['islamic_fiqh'], members: [{ student: zed._id, name: 'Zed Tester' }, { student: real._id, name: 'Real Student' }, { student: twins._id, name: 'Twins Tester' }] });
    event('group', 'Group A', 'https://chat.whatsapp.com/TESTgroupLinkAAA', -5, T.sara, `\nLMSGroupID: ${group._id}`);
    const id = (await addFile()).data.item.id;
    assert.equal((await give(sara, 'group', id)).status, 403);
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    assert.equal((await give(sara, 'group', id)).data.items[0].has, 'all');
    await extra(sara, 'group');
    assert.deepEqual([(await mine(real)).materials.length, (await mine(twins)).materials.length, inDrive()], [2, 4, 2]);
    assert.equal((await call(admin, 'GET', '/api/library/extras')).data.extras.length, 1);
    assert.equal((await box(sara, 'zed')).data.extras.length, 0); // the extra of the group is not in the private class
  });

  test('"Done, shown in class": counted as done, remembered as not sent, and Undo', async () => {
    const session = await ClassSession.create({ teacher: sara._id, student: zed._id, subject: 'T', startTime: new Date(Date.now() - 86400000), status: 'completed', studyParts: ['islamic_fiqh'] });
    await HW.saveForSession({ session, teacher: sara, body: { items: [{ part: 'islamic_fiqh', kind: 'answer', page: '4', handIn: 'file' }, { part: 'islamic_fiqh', kind: 'read', page: '5', handIn: 'class' }] } });
    const [file, say] = (await Homework.find().sort({ _id: 1 })).map((h) => String(h._id));
    const tap = (id, result, comment) => call(sara, 'PUT', `/api/homework/${id}/check`, { class: 'zed', result, comment });
    assert.equal((await tap(file, 'done')).status, 400); // still not possible by mistake
    assert.equal((await tap(say, 'shown')).status, 400);
    const r = await tap(file, 'shown', 'Nice writing');
    assert.deepEqual([r.data.row.checked.result, r.data.row.checked.shown], ['done', true]);
    const m = await mine(zed);
    assert.deepEqual([m.done.length, m.done[0].checked.result, m.done[0].checked.comment, m.done[0].handedAt], [1, 'done', 'Nice writing', null]);
    const saved = await Homework.findById(file).lean();
    assert.deepEqual([saved.status, saved.checks[0].shown, saved.handedAt], ['done', true, null]);
    assert.equal((await tap(file, 'undo')).data.row.checked, null);
    assert.equal((await Homework.findById(file)).status, 'todo');
  });
});
