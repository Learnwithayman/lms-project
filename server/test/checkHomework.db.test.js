// ✅ Item 47 step 6 (27 Dec 2026): the teacher goes over the homework in class: Done / Do again / Close it, the comment, Undo;
// only at class time, only their own class and subjects; the work is never lost; a real student's card stays as before.
// Google Calendar and Drive are made-up here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const Store = require('../utils/fileStore');
const HW = require('../utils/homework');
const SL = require('../utils/sentLessons');
const LA = require('../utils/lessonAccess');

const W = require('../utils/whatsappBot');
const sent = [];
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const T = { sara: 'https://chat.whatsapp.com/TESTteacherSara1', omar: 'https://chat.whatsapp.com/TESTteacherOmar1' };
const L = { zed: 'https://chat.whatsapp.com/TESTfamilyZed123', twins: 'https://chat.whatsapp.com/TESTfamilyTwin12', real: 'https://chat.whatsapp.com/TESTfamilyReal12' };
const MIN = 60000;

describe('✅ Go over the homework in class', { skip: H.SKIP }, () => {
  let Homework; let ClassSession; let SentLesson; let StoredFile; let Lesson; let Group;
  let server; let base; let sara; let omar; let zed; let twins; let real; let events; let ali; let mona;
  const call = async (user, method, path, body) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': raw ? 'image/jpeg' : 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: raw ? body : body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  // A Calendar class: starts `from` minutes from now, 60 minutes long
  const event = (id, summary, student, from = -5, teacher = T.sara, more = '') => {
    events[id] = { id, summary, description: `TeacherGroupLink: ${teacher}\nStudentGroupLink: ${student}${more}`, start: { dateTime: new Date(Date.now() + from * MIN).toISOString() }, end: { dateTime: new Date(Date.now() + (from + 60) * MIN).toISOString() } };
  };
  const give = async (student, items, more = {}) => {
    const session = await ClassSession.create({ teacher: sara._id, student: student?._id || null, subject: 'T', startTime: new Date(Date.now() - 2 * 86400000), status: 'completed', studyParts: ['islamic_fiqh'], ...more });
    await HW.saveForSession({ session, teacher: more.by || sara, body: { items } });
    return session;
  };
  const page = (over) => ({ part: 'islamic_fiqh', kind: 'read', page: '14', handIn: 'writing', ...over });
  const id = async (q) => String((await Homework.findOne(q))._id);
  const list = async (who, cls) => (await call(who, 'GET', `/api/homework/check?class=${cls}`));
  const tap = (who, cls, hw, result, comment) => call(who, 'PUT', `/api/homework/${hw}/check`, { class: cls, result, comment });
  const write = (who, hw, text) => call(who, 'PUT', `/api/homework/${hw}/hand-in`, { text });
  const mine = async (who) => (await call(who, 'GET', '/api/homework/mine')).data;

  before(async () => {
    Homework = require('../models/Homework'); ClassSession = require('../models/ClassSession'); SentLesson = require('../models/SentLesson');
    StoredFile = require('../models/StoredFile'); Lesson = require('../models/Lesson'); Group = require('../models/Group');
    await H.startDb();
    LA._setFetchEvent(async (eventId) => { if (!events[eventId]) throw new Error('not found'); return events[eventId]; });
    const app = express();
    app.use(express.json());
    app.use('/api/homework', require('../routes/homeworkRoutes'));
    app.use('/api/classroom', require('../routes/classroomRoutes'));
    app.use('/api/files', require('../routes/fileRoutes'));
    app.use('/api/class-history', require('../routes/classHistoryRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });

  beforeEach(async () => {
    await H.clearDb();
    events = {};
    const files = new Map(); let n = 0;
    Store._setDrive({ files: {
      list: async () => ({ data: { files: [{ id: 'folder' }] } }),
      create: async ({ media }) => { const b = []; for await (const c of media.body) b.push(c); const f = `d${n += 1}`; files.set(f, Buffer.concat(b)); return { data: { id: f, size: String(Buffer.concat(b).length), trashed: false } }; },
      update: async () => ({ data: {} }), get: async ({ fileId }) => ({ data: files.get(fileId) })
    } });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: T.sara });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher', teacherGroupId: T.omar });
    const studyParts = [{ part: 'islamic_fiqh', teacher: null }, { part: 'quran_meanings', teacher: null }];
    zed = await H.makeUser({ name: 'Zed Tester', email: 'zed@test.local', passwordKind: 'own', role: 'student', studentGroupId: L.zed, studyParts });
    twins = await H.makeUser({ name: 'Twins Tester', email: 'twins@test.local', passwordKind: 'own', role: 'student', studentGroupId: L.twins, studyParts, children: [{ name: 'Ali' }, { name: 'Mona' }] });
    real = await H.makeUser({ name: 'Real Student', email: 'real@test.local', passwordKind: 'own', role: 'student', studentGroupId: L.real, studyParts });
    [ali, mona] = twins.children.map((c) => String(c._id));
    await F.addTestStudent(zed._id); await F.addTestStudent(twins._id);
    event('zed', 'Zed Tester', L.zed); event('twins', 'Twins Tester', L.twins); event('real', 'Real Student', L.real);
  });

  test('Done with a comment: the student sees it and cannot change the work any more', async () => {
    await give(zed, [page()]);
    const hw = await id({});
    assert.equal((await tap(sara, 'zed', hw, 'done')).status, 400); // not handed in yet
    await write(zed, hw, 'My homework');
    const rows = (await list(sara, 'zed')).data.rows;
    assert.deepEqual([rows.length, rows[0].what, rows[0].who, rows[0].partLabel, rows[0].hasWork, rows[0].checked], [1, 'Read page 14', '', 'Fiqh', true, null]);
    assert.equal('text' in rows[0], false); // the writing opens only with "See it"
    assert.equal((await call(sara, 'GET', `/api/homework/${hw}/work?class=zed`)).data.work.text, 'My homework');
    assert.equal((await tap(sara, 'zed', hw, 'done', ' Very good ')).data.row.checked.result, 'done');
    const m = await mine(zed);
    assert.deepEqual([m.todo.length, m.done.length, m.done[0].checked.result, m.done[0].checked.comment], [0, 1, 'done', 'Very good']);
    const no = await write(zed, hw, 'changed');
    assert.equal(no.status, 400);
    assert.match(no.data.message, /already gone over/);
    assert.equal((await Homework.findById(hw)).work.text, 'My homework');
    assert.equal((await tap(sara, 'zed', hw, 'again')).status, 400); // undo first
  });

  test('Do again: back to do with the comment, the photos stay, and it can be handed in again', async () => {
    await give(zed, [page({ handIn: 'file', due: new Date(Date.now() + 86400000).toISOString().slice(0, 10) })]);
    const hw = await id({});
    await call(zed, 'POST', `/api/homework/${hw}/files`, JPG);
    await write(zed, hw);
    const work = (await call(sara, 'GET', `/api/homework/${hw}/work?class=zed`)).data.work;
    const file = await fetch(`${base}${work.files[0].open}`);
    assert.deepEqual([file.status, file.headers.get('content-type')], [200, 'image/jpeg']);
    await tap(sara, 'zed', hw, 'again', 'Color the second line');
    let m = await mine(zed);
    assert.deepEqual([m.todo.length, m.todo[0].checked.result, m.todo[0].checked.comment, m.todo[0].files.length, m.todo[0].handedAt, m.todo[0].due], [1, 'again', 'Color the second line', 1, null, '']);
    assert.equal((await call(zed, 'POST', `/api/homework/${hw}/files`, JPG)).data.homework.files.length, 2);
    await write(zed, hw);
    m = await mine(zed);
    assert.deepEqual([m.todo.length, m.done.length, m.done[0].checked], [0, 1, null]);
    await tap(sara, 'zed', hw, 'done');
    assert.deepEqual((await Homework.findById(hw)).checks.map((c) => c.result), ['again', 'done']); // every tap is kept for the report
  });

  test('Undo and the comment: only in the class where it was tapped', async () => {
    await give(zed, [page({ handIn: 'class' })]);
    const hw = await id({});
    await call(zed, 'PUT', `/api/homework/${hw}/practiced`, {});
    await tap(sara, 'zed', hw, 'again');
    assert.equal((await tap(sara, 'zed', hw, 'comment', 'Slowly')).data.row.checked.comment, 'Slowly');
    const back = (await tap(sara, 'zed', hw, 'undo')).data.row;
    assert.deepEqual([back.checked, !!back.practicedAt], [null, true]);
    await tap(sara, 'zed', hw, 'done');
    await Homework.updateOne({ _id: hw }, { 'checks.0.at': new Date(Date.now() - 86400000) }); // the class of yesterday
    assert.equal((await tap(sara, 'zed', hw, 'undo')).status, 400);
    assert.equal((await list(sara, 'zed')).data.rows.length, 0);
  });

  test('Undo of "Do again" after the student handed it in again keeps the new work', async () => {
    await give(zed, [page()]);
    const hw = await id({});
    await write(zed, hw, 'one'); await tap(sara, 'zed', hw, 'again'); await write(zed, hw, 'two');
    await tap(sara, 'zed', hw, 'undo');
    const h = await Homework.findById(hw);
    assert.deepEqual([h.status, h.work.text, h.checks.length], ['handedIn', 'two', 0]);
  });

  test('not handed in: it waits, or "Close it" takes it off the student\'s list', async () => {
    const later = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    await give(zed, [page(), page({ page: '20', due: later })]);
    const rows = (await list(sara, 'zed')).data.rows;
    assert.deepEqual(rows.map((r) => r.what), ['Read page 14']); // the one for a later day is not late yet
    assert.equal((await tap(sara, 'zed', rows[0].id, 'closed')).status, 200);
    const m = await mine(zed);
    assert.deepEqual([m.todo.map((h) => h.what), m.done.length], [['Read page 20'], 0]);
    await write(zed, await id({ page: '20' }), 'early'); // handed in early = it can be gone over
    assert.deepEqual((await list(sara, 'zed')).data.rows.map((r) => [r.what, r.checked?.result || '']), [['Read page 14', 'closed'], ['Read page 20', '']]);
    assert.equal((await tap(sara, 'zed', await id({ page: '20' }), 'closed')).status, 400);
    assert.equal((await tap(sara, 'zed', await id({ page: '20' }), 'nonsense')).status, 400);
  });

  test('only at class time, only in this class, only a teacher of it', async () => {
    await give(zed, [page()]);
    const hw = await id({});
    await write(zed, hw, 'x');
    const all = async (who, cls) => [(await list(who, cls)).status, (await call(who, 'GET', `/api/homework/${hw}/work?class=${cls}`)).status, (await tap(who, cls, hw, 'done')).status];
    event('soon', 'Zed Tester', L.zed, 11); event('ready', 'Zed Tester', L.zed, 9); event('late', 'Zed Tester', L.zed, -85); event('over', 'Zed Tester', L.zed, -91);
    assert.deepEqual(await all(sara, 'soon'), [403, 403, 403]);
    assert.deepEqual(await all(sara, 'over'), [403, 403, 403]);
    assert.deepEqual(await all(sara, 'none'), [403, 403, 403]);
    assert.deepEqual(await all(sara, ''), [403, 403, 403]);
    assert.deepEqual(await all(omar, 'zed'), [403, 403, 403]); // not Omar's class
    assert.deepEqual(await all(zed, 'zed'), [403, 403, 403]);
    assert.deepEqual(await all(null, 'zed'), [401, 401, 401]);
    assert.deepEqual(await all(sara, 'twins'), [200, 404, 404]); // Sara's class, but another student
    assert.equal((await list(sara, 'ready')).status, 200);
    assert.equal((await list(sara, 'late')).data.rows.length, 1); // End Class pressed a little late
  });

  test('a subject of another teacher is not shown; the homework I gave myself is', async () => {
    await require('../models/User').updateOne({ _id: zed._id }, { studyParts: [{ part: 'islamic_fiqh', teacher: omar._id }, { part: 'quran_meanings', teacher: sara._id }] });
    await give(zed, [page()], { teacher: omar._id, by: omar });
    await give(zed, [page({ page: '30' })]);
    event('omar', 'Zed Tester', L.zed, -5, T.omar);
    assert.deepEqual((await list(sara, 'zed')).data.rows.map((r) => r.what), ['Read page 30']);
    assert.deepEqual((await list(omar, 'omar')).data.rows.map((r) => r.what).sort(), ['Read page 14', 'Read page 30']);
    assert.equal((await tap(sara, 'zed', await id({ page: '14' }), 'closed')).status, 404);
  });

  test('two children: one line for each, with the name', async () => {
    await give(twins, [page({ handIn: 'class' })]);
    const rows = (await list(sara, 'twins')).data.rows;
    assert.deepEqual(rows.map((r) => r.who).sort(), ['Ali', 'Mona']);
    await tap(sara, 'twins', rows.find((r) => r.who === 'Ali').id, 'done');
    const m = await mine(twins);
    assert.deepEqual([m.done.map((h) => h.child), m.todo.map((h) => h.child)], [[ali], [mona]]);
  });

  test('a correction never takes off what was gone over; its words can change', async () => {
    const session = await give(zed, [page({ handIn: 'class' })]);
    session.startTime = new Date(Date.now() - 3600000); await session.save();
    const h = await Homework.findOne({});
    await tap(sara, 'zed', String(h._id), 'again', 'Again please');
    const put = (body) => call(sara, 'PUT', `/api/homework/session/${session._id}`, body);
    const gone = await put({ items: [], none: [{ part: 'islamic_fiqh' }] });
    assert.equal(gone.status, 400);
    assert.match(gone.data.message, /gone over/);
    assert.equal((await put({ items: [page({ item: String(h.item), page: '16', handIn: 'class' })] })).status, 200);
    const now = await Homework.findOne({}).lean();
    assert.deepEqual([now.page, now.checks.length], ['16', 1]);
  });

  test('a ready lesson: the quiz is on the same line, and "Do again" moves on when the lesson is given again', async () => {
    const lesson = await Lesson.create({ lessonId: 'TEST-M-1', part: 'quran_meanings', course: { key: 'c', title: 'C' }, order: 1, title: { en: 'An-Nas', ar: 'ع' }, status: 'checked',
      data: { title: { en: 'An-Nas' }, versions: { junior: { label: 'Junior', slides: [], quiz: [{ id: 'q1', type: 'true_false', prompt: 'P', correct: true }], homework: { title: 'H', steps: ['Recite'] } } } } });
    const send = async () => {
      const session = await ClassSession.create({ teacher: sara._id, student: zed._id, subject: 'T', startTime: new Date(), status: 'completed', studyParts: ['quran_meanings'], lessons: [{ part: 'quran_meanings', course: 'c', lesson: 1, lessonId: lesson.lessonId, title: 'L', result: 'repeat', next: 1 }] });
      await SL.sendFromEndClass({ session, teacher: sara, lessons: [{ part: 'quran_meanings', result: 'repeat', send: { on: true, level: 'junior', lang: 'en' } }] });
      await HW.saveForSession({ session, teacher: sara, body: { items: [] } });
    };
    await send();
    const card = async () => { const w = await SL.cardWork({ partKeys: ['quran_meanings'], student: zed }); await HW.markListed(w); return w.map((x) => [x.quizDone, !!x.inHomework]); };
    assert.deepEqual(await card(), [[false, true]]); // the quiz is said once: in "Homework to check"
    assert.equal((await list(sara, 'zed')).data.rows[0].quizDone, false);
    await SentLesson.updateOne({}, { $push: { tries: { answers: [true], score: 1, total: 1 } } });
    const first = await id({});
    await call(zed, 'POST', `/api/homework/${first}/files`, JPG);
    await write(zed, first, 'done');
    await tap(sara, 'zed', first, 'again', 'Recite it once more');
    await send();
    const all = await Homework.find({}).lean();
    assert.deepEqual([all.length, all[0].checks[0].comment, all[0].work.files.length, all[0].status], [1, 'Recite it once more', 1, 'todo']);
    assert.equal(String((await StoredFile.findOne({})).homework), String(all[0]._id));
    // handed in and not gone over: it stays, beside the new one
    await write(zed, String(all[0]._id), 'done');
    await send();
    assert.deepEqual((await Homework.find({}).sort({ createdAt: 1 })).map((h) => h.status), ['handedIn', 'todo']);
  });

  test('a group class: each student on their own line, Done for all who handed in', async () => {
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    const group = await Group.create({ name: 'Group A', weekday: 1, time: '18:00', teacher: sara._id, studyParts: ['islamic_fiqh'], members: [{ student: zed._id, name: 'Zed Tester' }, { student: real._id, name: 'Real Student' }, { student: twins._id, name: 'Twins Tester' }] });
    await give(null, [page()], { group: group._id });
    event('group', 'Group A', 'https://chat.whatsapp.com/TESTgroupLinkAAA', -5, T.sara, `\nLMSGroupID: ${group._id}`);
    assert.deepEqual((await list(sara, 'group')).data.rows.map((r) => r.who).sort(), ['Ali (Twins Tester)', 'Mona (Twins Tester)', 'Real Student', 'Zed Tester']);
    assert.equal((await list(sara, 'zed')).data.rows.length, 0); // not in the private class
    const item = String((await Homework.findOne({})).item);
    assert.equal((await call(sara, 'PUT', '/api/homework/check-all', { class: 'group', item })).status, 400);
    await write(zed, await id({ student: zed._id }), 'x'); await write(real, await id({ student: real._id }), 'y');
    const r = await call(sara, 'PUT', '/api/homework/check-all', { class: 'group', item });
    assert.deepEqual(r.data.rows.filter((x) => x.checked).map((x) => x.who).sort(), ['Real Student', 'Zed Tester']);
    assert.deepEqual((await Homework.find({}).lean()).map((h) => h.status).sort(), ['done', 'done', 'todo', 'todo']);
    assert.equal((await tap(sara, 'group', await id({ student: zed._id }), 'undo')).data.row.checked, null);
  });

  test('🏫 LWA Classroom: the teacher sees the page of the student in class, with the work and the quiz', async () => {
    await give(zed, [page()]);
    await write(zed, await id({}), 'My homework');
    await SentLesson.create({ student: zed._id, part: 'quran_meanings', lessonId: 'QURM-103', title: { en: 'Al-Asr' }, level: 'young', quizTotal: 6, bestScore: 5, tries: [{ answers: [], score: 5, total: 6 }] });
    const open = (who, cls) => call(who, 'GET', `/api/homework/classroom?class=${cls}`);
    const { status, data } = await open(sara, 'zed');
    assert.deepEqual([status, data.group, data.students.map((s) => s.name)], [200, false, ['Zed Tester']]);
    const p = data.students[0].page;
    assert.deepEqual([p.todo.length, p.done[0].text], [0, 'My homework']);
    const lesson = p.boxes.find((b) => b.key === 'quran_meanings').lessons[0];
    assert.deepEqual([lesson.lessonId, lesson.quiz['']], ['QURM-103', { tries: 1, best: 5, total: 6 }]);
    const own = await mine(zed); // the student's own page has the quiz too, but not the number of the slides
    assert.deepEqual([own.boxes.find((b) => b.key === 'quran_meanings').lessons[0].quiz[''].best, 'lessonId' in own.boxes.find((b) => b.key === 'quran_meanings').lessons[0]], [5, false]);
    // two children: the names, and nothing outside the class, for another teacher, a student or a real student
    assert.deepEqual((await open(sara, 'twins')).data.students[0].page.children.map((c) => c.name), ['Ali', 'Mona']);
    event('later', 'Zed Tester', L.zed, 120);
    for (const [who, cls] of [[sara, 'later'], [omar, 'zed'], [zed, 'zed'], [sara, 'real'], [sara, 'nothing']]) assert.equal((await open(who, cls)).status, 403, cls);
  });

  test('🏫 LWA Classroom: what was sent to another teacher stays closed; a group class shows only the group', async () => {
    zed.studyParts = [{ part: 'islamic_fiqh', teacher: omar._id }, { part: 'quran_meanings', teacher: sara._id }];
    await zed.save();
    await give(zed, [page()], { by: omar, teacher: omar._id });
    await write(zed, await id({}), 'For Omar only');
    const seen = (await call(sara, 'GET', '/api/homework/classroom?class=zed')).data.students[0].page.done[0];
    assert.deepEqual([seen.what, seen.text, seen.files, seen.toTeacher], ['Read page 14', '', [], '']);
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    const group = await Group.create({ name: 'Group A', weekday: 1, time: '18:00', teacher: sara._id, studyParts: ['islamic_fiqh'], members: [{ student: zed._id, name: 'Zed Tester' }, { student: real._id, name: 'Real Student' }] });
    await give(null, [page({ page: '20' })], { group: group._id });
    event('group', 'Group A', 'https://chat.whatsapp.com/TESTgroupLinkAAA', -5, T.sara, `\nLMSGroupID: ${group._id}`);
    const g = (await call(sara, 'GET', '/api/homework/classroom?class=group')).data;
    assert.deepEqual([g.group, g.students.map((s) => s.name).sort()], [true, ['Real Student', 'Zed Tester']]);
    const z = g.students.find((s) => s.name === 'Zed Tester').page;
    assert.deepEqual([z.todo.map((h) => h.what), z.done.length, z.boxes.map((b) => b.key)], [['Read page 20'], 0, ['islamic_fiqh']]);
  });

  test('🏫 LWA Classroom, any day: the list of my students, and only theirs', async () => {
    const names = async (who) => { const { data } = await call(who, 'GET', '/api/homework/classrooms'); return [data.students.map((s) => s.name), data.groups.map((g) => g.name)]; };
    const open = async (who, q) => (await call(who, 'GET', `/api/homework/classroom?${q}`)).status;
    zed.assignedTeachers = [sara._id]; await zed.save();
    real.assignedTeachers = [sara._id]; real.subscription = { status: 'active' }; await real.save();
    assert.deepEqual(await names(sara), [['Zed Tester'], []]); // before the launch: only the test student
    assert.deepEqual(await names(omar), [[], []]);
    assert.deepEqual([await open(sara, `student=${zed._id}`), await open(sara, `student=${real._id}`), await open(omar, `student=${zed._id}`), await open(zed, `student=${zed._id}`), await open(sara, 'student=x'), await open(sara, 'student[$ne]=x')], [200, 403, 403, 403, 403, 403]);
    // a substitute: for 24 hours after a class they ended
    await give(zed, [page()], { by: omar, teacher: omar._id, startTime: new Date(Date.now() - 2 * 3600000) });
    assert.deepEqual(await names(omar), [['Zed Tester'], []]);
    const fixable = (await call(omar, 'GET', '/api/homework/recent')).data.classes[0];
    assert.deepEqual([fixable.student, fixable.group], [String(zed._id), '']);
    // after the launch: every active student, and my groups
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    const group = await Group.create({ name: 'Group A', weekday: 1, time: '18:00', teacher: sara._id, studyParts: ['islamic_fiqh'], members: [{ student: zed._id, name: 'Zed Tester' }] });
    assert.deepEqual(await names(sara), [['Real Student', 'Zed Tester'], ['Group A']]);
    assert.deepEqual([await open(sara, `student=${real._id}`), await open(sara, `group=${group._id}`), await open(omar, `group=${group._id}`), await open(omar, `student=${real._id}`)], [200, 200, 403, 403]);
    const history = async (who, q) => (await call(who, 'GET', `/api/class-history/taught?${q}`)).status;
    assert.deepEqual([await history(sara, `student=${zed._id}`), await history(sara, `group=${group._id}`), await history(omar, `student=${real._id}`), await history(zed, `student=${zed._id}`)], [200, 200, 403, 403]);
  });

  test('📢 announcements: the teacher posts, the family gets one short message without the text, only the teacher changes it', async () => {
    sent.length = 0;
    zed.assignedTeachers = [sara._id]; await zed.save();
    const url = '/api/classroom/announcements';
    const posts = async (who) => (await mine(who)).announcements;
    const post = (who, body) => call(who, 'POST', url, { student: String(zed._id), ...body });
    const made = await post(sara, { text: ' Bring your Mushaf ', url: 'youtube.com/watch?v=abcdefghijk' });
    assert.deepEqual([made.status, made.data.messaged, made.data.announcements.length, made.data.announcements[0].mine], [201, true, 1, true]);
    assert.deepEqual([sent.length, sent[0].to, /New announcement for Zed Tester/.test(sent[0].text), /Mushaf/.test(sent[0].text)], [1, L.zed, true, false]);
    let seen = await posts(zed);
    assert.deepEqual([seen.length, seen[0].text, seen[0].teacherName, seen[0].mine, seen[0].attached.youtube], [1, 'Bring your Mushaf', 'Teacher Sara', false, 'abcdefghijk']);
    assert.equal((await posts(twins)).length, 0);
    // refused: empty, a bad link, another teacher, a student, a real student before the launch
    const status = async (p) => (await p).status;
    assert.deepEqual([await status(post(sara, { text: ' ' })), await status(post(sara, { text: 'a', url: 'http://x.com' })), await status(post(omar, { text: 'a' })), await status(post(zed, { text: 'a' })), await status(post(null, { text: 'a' }))], [400, 400, 403, 403, 401]);
    real.assignedTeachers = [sara._id]; await real.save();
    assert.equal(await status(call(sara, 'POST', url, { student: String(real._id), text: 'a' })), 403);
    // from the class card, another teacher of the class: can post, cannot change what is not theirs
    const one = made.data.id;
    assert.equal(await status(call(omar, 'PUT', `${url}/${one}`, { student: String(zed._id), text: 'x' })), 403);
    zed.studyParts[1].teacher = omar._id; await zed.save();
    assert.equal(await status(call(omar, 'PUT', `${url}/${one}`, { student: String(zed._id), text: 'x' })), 404);
    // a photo in place of the link, then changed without it
    const file = await call(sara, 'PUT', `${url}/${one}/file?student=${zed._id}`, JPG);
    assert.equal(file.status, 200);
    seen = await posts(zed);
    assert.deepEqual([seen[0].url, seen[0].attached.type, (await fetch(`${base}${seen[0].attached.open}`)).status], ['', 'image/jpeg', 200]);
    await call(sara, 'PUT', `${url}/${one}`, { student: String(zed._id), text: 'New words' });
    seen = await posts(zed);
    assert.deepEqual([seen[0].text, seen[0].edited, seen[0].attached.type], ['New words', true, 'image/jpeg']);
    await call(sara, 'PUT', `${url}/${one}`, { student: String(zed._id), text: 'New words', noFile: true });
    assert.deepEqual([(await posts(zed))[0].attached, !!(await StoredFile.findOne({})).deletedAt, sent.length], [null, true, 1]);
    // up to 5 a day, and taken off for the student too
    for (let i = 0; i < 4; i += 1) assert.equal(await status(post(sara, { text: `n${i}` })), 201);
    assert.equal(await status(post(sara, { text: 'too many' })), 400);
    assert.equal(await status(call(sara, 'DELETE', `${url}/${one}?student=${zed._id}`)), 200);
    assert.equal((await posts(zed)).length, 4);
    // the admin sees all and can remove
    const boss = await H.makeUser({ name: 'Boss', email: 'boss@test.local', role: 'admin' });
    const all = (await call(boss, 'GET', '/api/classroom/all')).data;
    assert.deepEqual([all.announcements.length, all.announcements[0].to, (await call(sara, 'GET', '/api/classroom/all')).status], [4, 'Zed Tester', 403]);
    await call(boss, 'DELETE', `/api/classroom/all/${all.announcements[0].id}`);
    assert.equal((await posts(zed)).length, 3);
  });

  test('❓ a question about homework: one question, one answer, no message, not a chat', async () => {
    sent.length = 0;
    zed.assignedTeachers = [sara._id]; await zed.save();
    await give(zed, [page()]);
    const hw = await id({});
    const ask = (who, text) => call(who, 'POST', `/api/classroom/homework/${hw}/question`, { text });
    const q = await ask(zed, ' Which page? ');
    assert.deepEqual([q.status, q.data.question.text, q.data.question.open], [201, 'Which page?', true]);
    assert.deepEqual([(await ask(zed, 'again')).status, (await ask(twins, 'x')).status, (await ask(real, 'x')).status, (await ask(zed, '')).status], [400, 404, 404, 400]);
    const one = q.data.question.id;
    const url = `/api/classroom/questions/${one}`;
    const card = async (who, c = 'zed') => (await call(who, 'GET', `/api/classroom/questions?class=${c}`));
    assert.deepEqual((await card(sara)).data.questions.map((x) => [x.text, x.what]), [['Which page?', 'Read page 14']]);
    assert.equal((await card(omar)).status, 403);
    const list = (await call(sara, 'GET', '/api/homework/classrooms')).data;
    assert.deepEqual([list.students[0].questions, list.waiting.map((x) => [x.kind, x.room, x.name, x.what, x.text])], [1, [['student', String(zed._id), 'Zed Tester', 'Read page 14', 'Which page?']]]);
    // another teacher of the student, for another subject: not theirs, so no number
    zed.assignedTeachers = [sara._id, omar._id]; zed.studyParts[0].teacher = sara._id; await zed.save();
    const other = (await call(omar, 'GET', '/api/homework/classrooms')).data;
    assert.deepEqual([other.students.length, other.students[0].questions, other.waiting], [1, 0, []]);
    zed.assignedTeachers = [sara._id]; await zed.save();
    assert.equal((await call(omar, 'PUT', url, { class: 'zed', inClass: true })).status, 403);
    // answered in class, undone, then in writing on any day
    assert.equal((await call(sara, 'PUT', url, { class: 'zed', answer: ' ' })).status, 400);
    assert.equal((await call(sara, 'PUT', url, { class: 'zed', inClass: true })).data.question.open, false);
    assert.equal((await call(sara, 'PUT', url, { class: 'zed', undo: true })).data.question.open, true);
    assert.equal((await call(sara, 'PUT', url, { student: String(zed._id), answer: 'Page 14, the top half' })).status, 200);
    let m = await mine(zed);
    assert.deepEqual([m.questions[0].open, m.questions[0].answer, m.questions[0].answeredName], [false, 'Page 14, the top half', 'Teacher Sara']);
    assert.equal((await call(zed, 'DELETE', url)).status, 400); // answered: it stays
    assert.equal((await card(sara)).data.questions.length, 0);
    assert.deepEqual((await call(sara, 'GET', '/api/homework/classrooms')).data.waiting, []); // answered: it leaves the list
    // a new one after the answer, taken back
    const two = await ask(zed, 'And the colors?');
    assert.equal(two.status, 201);
    assert.equal((await call(sara, 'PUT', url, { class: 'zed', undo: true })).status, 400); // a newer question waits
    assert.equal((await call(twins, 'DELETE', `/api/classroom/questions/${two.data.question.id}`)).status, 400);
    assert.equal((await call(zed, 'DELETE', `/api/classroom/questions/${two.data.question.id}`)).status, 200);
    m = await mine(zed);
    assert.deepEqual([m.questions.length, sent.length], [1, 0]);
    // gone over = no new question
    await write(zed, hw, 'My homework');
    await tap(sara, 'zed', hw, 'done');
    assert.equal((await ask(zed, 'late')).status, 400);
  });

  test('✏️ write to your teacher: one waiting message for each subject, read or answered, private', async () => {
    sent.length = 0;
    const url = '/api/classroom/messages';
    const write2 = (who, body) => call(who, 'POST', url, body);
    assert.equal((await mine(zed)).writeTo.length, 0); // no teacher yet
    assert.equal((await write2(zed, { to: 'part:islamic_fiqh', text: 'x' })).status, 400);
    zed.assignedTeachers = [sara._id]; zed.studyParts[1].teacher = omar._id; await zed.save();
    assert.deepEqual((await mine(zed)).writeTo, [{ to: 'part:islamic_fiqh', label: 'Fiqh', teacherName: 'Teacher Sara' }, { to: 'part:quran_meanings', label: (await mine(zed)).writeTo[1].label, teacherName: 'Teacher Omar' }]);
    const m = await write2(zed, { to: 'part:quran_meanings', text: ' I lost my book ' });
    assert.deepEqual([m.status, m.data.question.text, m.data.question.post, m.data.question.open], [201, 'I lost my book', true, true]);
    assert.deepEqual([(await write2(zed, { to: 'part:quran_meanings', text: 'again' })).status, (await write2(zed, { to: 'part:islamic_fiqh', text: 'other subject' })).status, (await write2(zed, { to: 'part:x', text: 'a' })).status, (await write2(real, { to: 'part:islamic_fiqh', text: 'a' })).status], [400, 201, 400, 404]);
    // each teacher sees only their own subject
    const waits = async (who) => (await call(who, 'GET', '/api/homework/classrooms')).data.waiting.map((x) => x.text);
    assert.deepEqual([await waits(sara), await waits(omar)], [['other subject'], ['I lost my book']]);
    const one = `/api/classroom/questions/${m.data.question.id}`;
    const student = String(zed._id);
    assert.equal((await call(sara, 'PUT', one, { student, read: true })).status, 404);
    assert.deepEqual([(await call(omar, 'PUT', one, { student, read: true })).data.question.read, (await call(omar, 'PUT', one, { student, undo: true })).data.question.open], [true, true]);
    await call(omar, 'PUT', one, { student, read: true });
    assert.deepEqual([(await mine(zed)).questions.find((q) => q.text === 'I lost my book').answeredName, await waits(omar), sent.length], ['Teacher Omar', [], 0]);
    // closed: a new one may be written; then the old one cannot be opened again
    assert.equal((await write2(zed, { to: 'part:quran_meanings', text: 'Thank you' })).status, 201);
    assert.equal((await call(omar, 'PUT', one, { student, undo: true })).status, 400);
    // a question about a homework cannot be only "Read"
    await give(zed, [page()]);
    const q = await call(zed, 'POST', `/api/classroom/homework/${await id({})}/question`, { text: 'Which?' });
    assert.equal((await call(sara, 'PUT', `/api/classroom/questions/${q.data.question.id}`, { student, read: true })).status, 400);
    // two children: each writes for themselves
    twins.assignedTeachers = [sara._id]; await twins.save();
    const kid = (child) => write2(twins, { to: 'part:islamic_fiqh', child, text: 'Hi' });
    assert.deepEqual([(await kid('')).status, (await kid(ali)).status, (await kid(mona)).status, (await kid(ali)).status], [400, 201, 201, 400]);
    assert.deepEqual((await call(sara, 'GET', '/api/homework/classrooms')).data.waiting.filter((x) => x.text === 'Hi').map((x) => x.name), ['Ali', 'Mona']);
  });

  test('📢❓ a group class after the launch: the announcement is for everybody, a question only for its student', async () => {
    sent.length = 0;
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    const link = 'https://chat.whatsapp.com/TESTgroupClassA1';
    const group = await Group.create({ name: 'Group A', weekday: 1, time: '18:00', teacher: sara._id, whatsappLink: link, studyParts: ['islamic_fiqh'], members: [{ student: zed._id, name: 'Zed Tester' }, { student: real._id, name: 'Real Student' }] });
    assert.equal((await call(sara, 'POST', '/api/classroom/announcements', { group: String(group._id), text: 'Hello all' })).status, 201);
    assert.deepEqual([sent.length, sent[0].to, / for /.test(sent[0].text)], [1, link, false]);
    assert.deepEqual([(await mine(zed)).announcements[0].group, (await mine(real)).announcements.length, (await mine(twins)).announcements.length], [true, 1, 0]);
    await give(null, [page()], { group: group._id, attendance: [{ student: zed._id, name: 'Zed Tester', present: true }, { student: real._id, name: 'Real Student', present: true }] });
    const hw = await id({ student: zed._id });
    assert.equal((await call(zed, 'POST', `/api/classroom/homework/${hw}/question`, { text: 'Mine only' })).status, 201);
    // ✏️ to the teacher of the group: private too
    const m = await call(zed, 'POST', '/api/classroom/messages', { to: `group:${group._id}`, text: 'Late today' });
    assert.deepEqual([m.status, m.data.question.what, (await mine(real)).questions.length], [201, 'Message about Group A', 0]);
    assert.equal((await call(sara, 'PUT', `/api/classroom/questions/${m.data.question.id}`, { group: String(group._id), answer: 'No problem' })).status, 200);
    assert.deepEqual([(await mine(zed)).questions.length, (await mine(real)).questions.length], [2, 0]);
    const waits = (await call(sara, 'GET', `/api/classroom/questions?group=${group._id}`)).data.questions;
    assert.deepEqual(waits.map((x) => [x.who, x.text]), [['Zed Tester', 'Mine only']]);
    const list = (await call(sara, 'GET', '/api/homework/classrooms')).data;
    assert.deepEqual([list.groups[0].questions, list.waiting.map((x) => [x.kind, x.room, x.name])], [1, [['group', String(group._id), 'Zed Tester, Group A']]]);
  });

  test('🛡️ the admin opens every classroom, only to look; before the launch only the test student', async () => {
    const boss = await H.makeUser({ name: 'Boss', email: 'boss@test.local', role: 'admin' });
    zed.assignedTeachers = [sara._id]; zed.studyParts[1].teacher = omar._id; await zed.save();
    const all = async () => (await call(boss, 'GET', '/api/homework/classrooms')).data;
    const open = (who, q) => call(who, 'GET', `/api/homework/classroom?${q}`);
    await give(zed, [page({ part: 'quran_meanings' })], { by: omar, teacher: omar._id, studyParts: ['quran_meanings'] });
    const hw = await id({});
    await write(zed, hw, 'For Omar');
    await call(zed, 'POST', `/api/classroom/homework/${hw}/question`, { text: 'Is it right?' });
    await call(sara, 'POST', '/api/classroom/announcements', { student: String(zed._id), text: 'Hello' });
    let list = await all();
    assert.deepEqual([list.admin, list.students.map((s) => [s.name, s.teacher, s.questions]), list.groups], [true, [['Twins Tester', '', 0], ['Zed Tester', 'Teacher Sara, Teacher Omar', 1]], []]);
    assert.deepEqual([(await open(boss, `student=${real._id}`)).status, (await open(boss, 'student=x')).status, (await open(boss, 'class=zed')).status, (await open(boss, `student=${sara._id}`)).status], [403, 403, 403, 403]);
    // the whole classroom, also what is between the student and one teacher
    const { data } = await open(boss, `student=${zed._id}`);
    const p = data.students[0].page;
    assert.deepEqual([data.admin, p.done[0].text, p.questions[0].text, p.announcements[0].text, p.announcements[0].mine], [true, 'For Omar', 'Is it right?', 'Hello', false]);
    assert.equal((await open(sara, `student=${zed._id}`)).data.students[0].page.done[0].text, ''); // a teacher: as before
    assert.equal((await call(boss, 'GET', `/api/class-history/taught?student=${zed._id}`)).status, 200);
    // only to look
    const q = p.questions[0].id;
    assert.deepEqual([(await call(boss, 'POST', '/api/classroom/announcements', { student: String(zed._id), text: 'x' })).status, (await call(boss, 'PUT', `/api/classroom/questions/${q}`, { student: String(zed._id), answer: 'x' })).status, (await tap(boss, 'zed', hw, 'done')).status], [403, 403, 403]);
    // after the launch: every active student and group
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    real.subscription = { status: 'active' }; await real.save();
    const group = await Group.create({ name: 'Group A', weekday: 1, time: '18:00', teacher: omar._id, studyParts: ['islamic_fiqh'], members: [{ student: zed._id, name: 'Zed Tester' }, { student: real._id, name: 'Real Student' }] });
    list = await all();
    assert.deepEqual([list.students.map((s) => s.name), list.groups.map((g) => [g.name, g.teacher])], [['Real Student', 'Twins Tester', 'Zed Tester'], [['Group A', 'Teacher Omar']]]);
    const g = (await open(boss, `group=${group._id}`)).data;
    assert.deepEqual([g.group, g.students.length, g.students[0].page.questions.length, g.students[0].page.done.length], [true, 2, 0, 0]); // only what is of the group
  });

  test('a real student (the new system is not on): the card is as before and nothing opens', async () => {
    const cards = () => [{ id: 'real', title: 'Real Student', studentGroupId: 'TESTfamilyReal12', startTime: new Date(), teacherCodes: [] }, { id: 'zed', title: 'Zed Tester', studentGroupId: 'TESTfamilyZed123', startTime: new Date(), teacherCodes: [] }];
    await Lesson.create({ lessonId: 'TEST-M-1', part: 'quran_meanings', course: { key: 'c', title: 'C' }, order: 1, title: { en: 'An-Nas' }, status: 'checked', data: {} });
    await SentLesson.create({ student: real._id, studentName: 'Real Student', lessonId: 'TEST-M-1', part: 'quran_meanings', level: 'junior', lang: 'en', title: { en: 'An-Nas' }, quizTotal: 3, sentAt: new Date() });
    const list1 = cards();
    await require('../utils/studyParts').attachToCards(list1, sara, true);
    assert.equal('homework' in list1[0], false);
    assert.deepEqual(Object.keys(list1[0].sentWork[0]).sort(), ['answersWaiting', 'id', 'lessonId', 'quizDone', 'studentName', 'title']);
    assert.equal('homework' in list1[1], true);
    assert.equal((await list(sara, 'real')).status, 403);
  });
});
