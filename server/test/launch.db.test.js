// 🚀 Item 47 step 12 (27 Dec 2026): the launch parts: own passwords, one full message after class, the recordings of group classes
// in Google Drive. Before the launch every real family and teacher keeps exactly what they have today. WhatsApp, Calendar
// and Google Drive are made-up here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcryptjs');
const { Readable } = require('stream');

const H = require('./owner/helpers');
const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };
const S = require('../controllers/scheduleController');
const F = require('../utils/freshStart');
const Store = require('../utils/fileStore');
const LA = require('../utils/lessonAccess');
const { STUDENT_PASSWORD, passwordText } = require('../utils/studentLogin');

const DAY = 86400000;
const link = (code) => `https://chat.whatsapp.com/${code}`;
const L = { sara: link('TESTteacherSara1'), nour: link('TESTfamilyNour12'), zed: link('TESTfamilyZed123'), group: link('TESTgroupFiqh001') };
let events = {};
S.calendar.events.get = async ({ eventId }) => ({ data: events[eventId] });
S.calendar.events.list = async ({ q }) => ({ data: { items: Object.values(events).filter((e) => !q || e.summary === q) } });

describe('🚀 The launch parts', { skip: H.SKIP }, () => {
  let User; let CS; let StoredFile; let Group; let Given; let server; let base; let admin; let sara; let omar; let nour; let zed; let group;
  let asked; let inDrive; let binned; let ranges;
  const req = (user, method, path, body, headers = {}) => fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}), ...headers }, body: body && JSON.stringify(body) });
  const call = async (...a) => { const r = await req(...a); return { status: r.status, data: await r.json().catch(() => null) }; };
  const launch = () => F.setLaunched(true);
  const login = async (email, password) => (await call(null, 'POST', '/api/users/login', { email, password }));
  const event = (id, summary, family, more = '') => {
    events[id] = { id, summary, description: `TeacherGroupLink: ${L.sara}\nStudentGroupLink: ${family}${more}`, start: { dateTime: new Date().toISOString() }, end: { dateTime: new Date(Date.now() + 3600000).toISOString() } };
  };
  const page = (over) => ({ part: 'islamic_fiqh', kind: 'read', page: '14', book: 'My book', handIn: 'writing', ...over });
  const end = (id, homework, more = {}) => call(sara, 'PUT', '/api/schedule/end', { classId: id, title: events[id].summary, studentName: events[id].summary, studentGroupId: { nour: L.nour, zed: L.zed }[id], notes: 'Good class', studyParts: ['islamic_fiqh'], homework, ...more });
  const groupClass = (days, x = {}) => CS.create({ teacher: sara._id, group: group._id, subject: 'Fiqh Group', startTime: new Date(Date.now() - days * DAY), status: 'completed', attendance: [{ student: nour._id, name: 'Nour Real', status: 'present' }], ...x });

  before(async () => {
    User = require('../models/User'); CS = require('../models/ClassSession'); StoredFile = require('../models/StoredFile'); Group = require('../models/Group'); Given = require('../models/GivenMaterial');
    await H.startDb();
    LA._setFetchEvent(async (id) => { if (!events[id]) throw new Error('not found'); return events[id]; });
    const { protect } = require('../middleware/authMiddleware');
    const app = express();
    app.use(express.json());
    app.put('/api/schedule/end', protect, S.endClass);
    app.post('/api/schedule/resend-notes', protect, S.resendNotes);
    app.use('/api/users', require('../routes/userRoutes'));
    app.use('/api/passwords', require('../routes/passwordRoutes'));
    app.use('/api/recordings', require('../routes/recordingRoutes'));
    app.use('/api/homework', require('../routes/homeworkRoutes'));
    app.use('/api/class-history', require('../routes/classHistoryRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });

  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0; events = {}; asked = []; inDrive = {}; binned = []; ranges = [];
    let n = 0;
    Store._setDrive({ files: {
      list: async () => ({ data: { files: [] } }),
      create: async () => { n += 1; return { data: { id: `folder${n}` } }; },
      update: async ({ fileId }) => { binned.push(fileId); return { data: {} }; },
      get: async ({ fileId, alt }, opts) => {
        if (!inDrive[fileId]) throw Object.assign(new Error('not found'), { code: 404 });
        if (alt !== 'media') return { data: inDrive[fileId] };
        ranges.push(opts.headers.Range || '');
        return opts.headers.Range ? { status: 206, headers: { 'content-length': '3', 'content-range': 'bytes 2-4/9' }, data: Readable.from([Buffer.from('cde')]) } : { status: 200, headers: { 'content-length': '9' }, data: Readable.from([Buffer.from('abcdefghi')]) };
      }
    } }, { request: async (o) => { asked.push(o); return { headers: new Headers({ location: 'https://google.test/up/1' }) }; } });
    admin = await H.makeUser({ name: 'The Admin', email: 'admin@test.local', role: 'admin' });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: L.sara });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher' });
    const studyParts = [{ part: 'islamic_fiqh', teacher: null }];
    const hash = await bcrypt.hash('old-password-1', 4);
    nour = await H.makeUser({ name: 'Nour Real', email: 'nour@test.local', role: 'student', studentGroupId: L.nour, studyParts });
    zed = await H.makeUser({ name: 'Zed Tester', email: 'zed@test.local', role: 'student', studentGroupId: L.zed, studyParts });
    await User.updateMany({}, { password: hash });
    group = await Group.create({ name: 'Fiqh Group', teacher: sara._id, weekday: 1, time: '10:00', whatsappLink: L.group, studyParts: ['islamic_fiqh'], members: [zed, nour].map((s) => ({ student: s._id, name: s.name, joinedAt: new Date(0) })) });
    await F.addTestStudent(zed._id);
    event('nour', 'Nour Real', L.nour); event('zed', 'Zed Tester', L.zed); event('g1', 'Fiqh Group', L.group, `\nLMSGroupID: ${group._id}`);
  });

  // 🔐 12a
  test('own password: only the test student before the launch; students and teachers after it; once', async () => {
    const mine = (u, password) => call(u, 'PUT', '/api/passwords/mine', { password });
    for (const u of [nour, sara, admin]) assert.equal((await mine(u, 'my-own-secret')).status, 404);
    await launch();
    assert.equal((await mine(admin, 'my-own-secret')).status, 404);
    for (const bad of ['12345', '', null, { $ne: 1 }, 'x'.repeat(73), 'NOUR@test.local']) assert.equal((await mine(nour, bad)).status, 400);
    const shared = await mine(nour, STUDENT_PASSWORD);
    assert.ok(shared.status === 400 && !shared.data.message.includes(STUDENT_PASSWORD));
    assert.equal((await mine(nour, 'my-own-secret')).status, 200);
    assert.equal((await mine(sara, 'my-own-secret2')).status, 200);
    assert.match((await mine(nour, 'another-secret')).data.message, /already chosen/);
    assert.equal((await login('nour@test.local', 'my-own-secret')).status, 200);
    assert.notEqual((await login('nour@test.local', 'old-password-1')).status, 200);
    const u = await User.findById(nour._id).lean();
    assert.ok(u.passwordKind === 'own' && !u.password.includes('my-own-secret'));
    assert.equal(passwordText(u).includes(STUDENT_PASSWORD), false);
    assert.equal(passwordText(zed), STUDENT_PASSWORD);
  });

  test('a temporary password: only from the admin, sent only to a group nobody else is in, then the pop-up again', async () => {
    const temp = (u, id, send) => call(u, 'POST', `/api/passwords/${id}/temporary`, { send });
    assert.equal((await temp(admin, nour._id, true)).status, 404); // before the launch
    await launch();
    for (const u of [nour, sara]) assert.equal((await temp(u, nour._id, true)).status, 403);
    assert.equal((await temp(admin, admin._id, false)).status, 404);
    await User.updateOne({ _id: nour._id }, { passwordKind: 'own' });
    const r = (await temp(admin, nour._id, true)).data;
    assert.match(r.password, /^[a-z2-9]{8}$/);
    assert.ok(r.sent && sent.length === 1 && sent[0].to === L.nour && sent[0].text.includes(r.password));
    assert.equal((await login('nour@test.local', r.password)).status, 200);
    assert.equal((await User.findById(nour._id).lean()).passwordKind, 'temp');
    assert.equal((await call(nour, 'PUT', '/api/passwords/mine', { password: 'my-own-secret' })).status, 200);
    // a brother with his own account in the same group; a teacher whose group is a course group; no group at all
    await H.makeUser({ name: 'Brother Real', email: 'b@test.local', role: 'student', studentGroupId: `${L.nour}?mode=x` });
    await Group.updateOne({ _id: group._id }, { whatsappLink: L.sara });
    for (const u of [nour, sara, omar]) { const x = (await temp(admin, u._id, true)).data; assert.ok(!x.sent && x.why && x.password); }
    assert.equal(sent.length, 1);
    assert.equal((await temp(admin, sara._id, false)).data.why, '');
  });

  test('five wrong passwords = wait, only after the launch, and only that email', async () => {
    for (let i = 0; i < 7; i += 1) assert.notEqual((await login('zed@test.local', 'wrong')).status, 429);
    assert.equal((await login('zed@test.local', 'old-password-1')).status, 200);
    await launch();
    for (let i = 0; i < 5; i += 1) assert.notEqual((await login('omar@test.local', 'wrong')).status, 429);
    const r = await login('OMAR@test.local', 'old-password-1');
    assert.ok(r.status === 429 && /5 minutes/.test(r.data.message));
    assert.equal((await login('sara@test.local', 'old-password-1')).status, 200);
    const { password } = (await call(admin, 'POST', `/api/passwords/${omar._id}/temporary`, {})).data;
    assert.equal((await login('omar@test.local', password)).status, 200);
  });

  test('the admin changes a password by hand: before the launch as always; after it the pop-up comes again', async () => {
    const put = (body) => call(admin, 'PUT', `/api/users/${nour._id}`, body);
    await put({ name: 'Nour Real', password: 'by-hand-123', passwordKind: 'own' });
    assert.equal((await User.findById(nour._id).lean()).passwordKind || '', '');
    await launch();
    await call(nour, 'PUT', '/api/passwords/mine', { password: 'my-own-secret' });
    await put({ name: 'Nour Real', passwordKind: 'temp' }); // the edit form sends it back: nothing changes
    assert.equal((await User.findById(nour._id).lean()).passwordKind, 'own');
    assert.equal((await login('nour@test.local', 'my-own-secret')).status, 200);
    await put({ name: 'Nour Real', password: 'by-hand-123' });
    assert.equal((await User.findById(nour._id).lean()).passwordKind, 'temp');
  });

  test('photos of homework wait for the family\'s own password', async () => {
    const r = await end('zed', { items: [page({ handIn: 'file' })] });
    const h = await require('../models/Homework').findOne({ session: r.data.updatedClass._id });
    const send = () => call(zed, 'POST', `/api/homework/${h._id}/files`, {});
    const no = await send();
    assert.ok(no.status === 403 && /own password/.test(no.data.message), JSON.stringify(no));
    await call(zed, 'PUT', '/api/passwords/mine', { password: 'my-own-secret' });
    assert.notEqual((await send()).status, 403);
  });

  // 💬 12b
  test('before the launch: a real student gets today\'s message, the test student the full one', async () => {
    await end('nour', { items: [page()] });
    assert.ok(sent.length === 1 && sent[0].to === L.nour && sent[0].text.includes('Google Classroom'));
    sent.length = 0;
    await end('zed', { items: [page({ note: 'Slowly' }), page({ kind: 'read', page: '20', handIn: 'class' })] });
    assert.equal(sent.length, 1);
    const t = sent[0].text;
    assert.ok(sent[0].to === L.zed && !t.includes('Classroom') && t.includes('Good class') && t.includes('Zed Tester'));
    assert.ok(t.includes('Read page 14 (My book), for the next class (write the answer)') && t.includes('_Slowly_') && t.includes('(say it in class)'), t);
    assert.ok(!/undefined|null|Late|Absent|Reminder|Alert/.test(t), t);
  });

  test('no homework; the homework could not be saved; the message sent again', async () => {
    await end('zed', { items: [], none: [{ part: 'islamic_fiqh' }] });
    assert.ok(sent[0].text.includes('No homework') && !sent[0].text.includes('undefined'), sent[0].text);
    const r = await end('zed', { items: [] });
    assert.equal(r.data.homeworkSaved, false);
    assert.ok(sent[1].text.includes('Please look in your dashboard'), sent[1].text);
    sent.length = 0;
    const again = await call(admin, 'POST', '/api/schedule/resend-notes', { classId: String(r.data.updatedClass._id), sessionId: String(r.data.updatedClass._id) });
    assert.equal(again.status, 200, JSON.stringify(again));
    assert.ok(sent[0].text.includes('(Resent)') && !sent[0].text.includes('Classroom'), sent[0].text);
  });

  test('two children: the name only where the homework is not for both; what the teacher gave is in it', async () => {
    await User.updateOne({ _id: zed._id }, { children: [{ name: 'Ali' }, { name: 'Mona' }] });
    const [ali, mona] = (await User.findById(zed._id).lean()).children.map((c) => String(c._id));
    await Given.create({ student: zed._id, classId: 'zed', give: new (require('mongoose').Types.ObjectId)(), source: 'extra', title: 'Wudu steps', kind: 'link', url: 'https://example.com/w', part: 'islamic_fiqh', teacher: sara._id, at: new Date() }).catch((e) => { throw new Error(`test data: ${e.message}`); });
    await end('zed', { items: [page({ children: [ali, mona] }), page({ page: '30', children: [mona] })] });
    const t = sent[0].text;
    assert.ok(/• Read page 14/.test(t) && /• Mona: Read page 30/.test(t), t);
    assert.equal(t.match(/page 14/g).length, 1);
    assert.ok(t.includes('New for you') && t.includes('Wudu steps (from your teacher)'), t);
  });

  test('a group class after the launch: the homework without any name; a free trial never gets it', async () => {
    await launch();
    await end('g1', { items: [page()] }, { groupAttendance: [{ studentId: String(nour._id), present: false }] });
    assert.equal(sent.length, 1);
    assert.ok(sent[0].to === L.group && sent[0].text.includes('*Class:* Fiqh Group') && sent[0].text.includes('Read page 14'), sent[0].text);
    assert.ok(!/Nour|Zed|Classroom/.test(sent[0].text), sent[0].text);
    sent.length = 0;
    event('trial', '🎁 Free trial: Lina', link('TESTlinaFamily01'));
    await end('trial', undefined, { studentGroupId: link('TESTlinaFamily01') });
    assert.ok(sent.every((m) => !m.text.includes('Class Completed')));
  });

  test('something cannot be read: the family still gets the notes', async () => {
    const M = require('../utils/materials'); const old = M.shown;
    M.shown = async () => { throw new Error('test'); };
    try { await end('zed', { items: [page()] }); } finally { M.shown = old; }
    assert.ok(sent.length === 1 && sent[0].text.includes('Good class') && sent[0].text.includes('in your dashboard'), sent[0].text);
  });

  // 🎥 12e
  const sendVideo = async (u, s, size = 5000) => {
    const r = await call(u, 'POST', '/api/recordings/start', { session: String(s._id), type: 'video/mp4', size });
    if (r.status !== 200) return r;
    const id = JSON.parse(asked[asked.length - 1].body).appProperties.lmsFile;
    const driveId = `drive-file-${asked.length}`;
    inDrive[driveId] = { size: String(size), trashed: false, driveId: Store.DRIVE_ID, appProperties: { lmsFile: id } };
    return { ...r, driveId, finish: (who = u, d = driveId) => call(who, 'POST', '/api/recordings/finish', { token: r.data.token, driveId: d }) };
  };

  test('a recording: only the teacher of that group class, only after the launch, only the first week', async () => {
    const s = await groupClass(1); const old = await groupClass(8);
    const alone = await CS.create({ teacher: sara._id, student: nour._id, subject: 'Nour Real', startTime: new Date(), status: 'completed' });
    assert.deepEqual((await call(sara, 'GET', '/api/recordings/waiting')).data.classes, []);
    assert.equal((await sendVideo(sara, s)).status, 400);
    await launch();
    assert.deepEqual((await call(sara, 'GET', '/api/recordings/waiting')).data.classes.map((c) => [c.id, c.name, c.has]), [[String(s._id), 'Fiqh Group', false]]);
    assert.deepEqual((await call(omar, 'GET', '/api/recordings/waiting')).data.classes, []);
    for (const [u, x] of [[omar, s], [sara, alone], [sara, old]]) assert.equal((await sendVideo(u, x)).status, 400);
    for (const u of [nour, null]) assert.ok([401, 403].includes((await call(u, 'POST', '/api/recordings/start', {})).status));
    assert.equal((await sendVideo(admin, old)).status, 200);
    for (const body of [{ type: 'text/html', size: 5000 }, { type: 'video/mp4', size: 0 }, { type: 'video/mp4', size: 5 * 1024 ** 3 }, { type: 'video/mp4', size: '1.5e9.' }]) assert.equal((await call(sara, 'POST', '/api/recordings/start', { session: String(s._id), ...body })).status, 400);
  });

  test('the video is saved only when Google has the whole file; a new one replaces the old one', async () => {
    await launch();
    const s = await groupClass(1);
    const v = await sendVideo(sara, s);
    assert.equal(v.data.url, 'https://google.test/up/1');
    assert.equal(asked[0].headers.Origin, 'https://lms.learnwithayman.com');
    assert.equal((await v.finish(sara, 'some-other-file')).status, 400);
    assert.equal((await v.finish(omar)).status, 400);
    inDrive[v.driveId].size = '4999';
    assert.equal((await v.finish()).status, 400);
    assert.equal(await StoredFile.countDocuments({}), 0);
    inDrive[v.driveId].size = '5000';
    assert.equal((await v.finish()).status, 200);
    assert.equal((await v.finish()).status, 200); // pressed twice
    assert.equal(await StoredFile.countDocuments({}), 1);
    assert.equal((await call(sara, 'GET', '/api/recordings/waiting')).data.classes[0].has, true);
    assert.equal((await (await sendVideo(sara, s)).finish()).status, 200);
    assert.deepEqual(binned, [v.driveId]);
  });

  test('members watch it from the class history, a piece at a time; without the link nobody', async () => {
    await launch();
    const s = await groupClass(1);
    await (await sendVideo(sara, s)).finish();
    const card = (await call(nour, 'GET', '/api/class-history/mine')).data.classes.find((c) => c.isGroup);
    assert.ok(card.recording.url.startsWith(`/api/recordings/${s._id}/watch?t=`) && card.recording.until);
    const all = await req(null, 'GET', card.recording.url);
    assert.deepEqual([all.status, all.headers.get('content-type'), await all.text()], [200, 'video/mp4', 'abcdefghi']);
    const piece = await req(null, 'GET', card.recording.url, null, { Range: 'bytes=2-4' });
    assert.deepEqual([piece.status, piece.headers.get('content-range'), await piece.text()], [206, 'bytes 2-4/9', 'cde']);
    assert.deepEqual(ranges, ['', 'bytes=2-4']);
    for (const url of [`/api/recordings/${s._id}/watch`, `/api/recordings/${s._id}/watch?t=${H.normalToken(nour)}`, card.recording.url.replace(String(s._id), String((await groupClass(2))._id))]) assert.equal((await req(null, 'GET', url)).status, 403);
  });

  test('30 days: gone for the family, then to the bin by the clean-up; "Keep" stops it', async () => {
    await launch();
    const C = require('../utils/fileCleanup');
    const make = async (days, x) => { const s = await groupClass(days, x); const v = await sendVideo(admin, s); assert.equal((await v.finish(admin)).status, 200); return { s, v }; };
    const old = await make(31); await make(29); await make(40, { recordingKeep: true });
    const due = await C.due();
    assert.deepEqual(due.map((d) => d.file.driveId), [old.v.driveId]);
    const watch = async () => (await call(nour, 'GET', '/api/class-history/mine')).data.classes.find((c) => c.id === String(old.s._id)).recording;
    assert.ok((await watch()).gone && !(await watch()).url);
    await C.run();
    assert.deepEqual(binned, [old.v.driveId]);
    const after = await CS.findById(old.s._id).lean();
    assert.ok(after.recordingDeletedAt);
    assert.equal((await watch()).deleted, true);
    assert.equal((await call(admin, 'PUT', `/api/class-history/${old.s._id}/keep`, { on: true })).status, 404);
  });
});
