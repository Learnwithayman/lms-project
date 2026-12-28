// 🌱 Item 47 step 2 (24 Dec 2026): the hidden part: who sees the new system, the test student, the pay, the children's names.
// (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');

const GROUP = (code) => `https://chat.whatsapp.com/${code}`;

describe('🌱 Fresh start (hidden part)', { skip: H.SKIP }, () => {
  let User; let Setting; let ClassSession; let Group; let schedule;
  let server; let base;
  let admin; let teacher; let real; let owner;
  const call = async (user, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const good = { name: 'Zzfirst Zzlast', email: 'made-up@test.local', password: 'only-for-ayman-1', group: GROUP('TESTmadeUpGroup0001') };
  const makeTest = async () => User.findById((await call(admin, 'POST', '/api/fresh-start/test-student', good)).data.testStudent.id);

  before(async () => {
    User = require('../models/User'); Setting = require('../models/Setting'); ClassSession = require('../models/ClassSession'); Group = require('../models/Group');
    schedule = require('../controllers/scheduleController');
    await H.startDb();
    const { protect } = require('../middleware/authMiddleware');
    const app = express();
    app.use(express.json());
    app.use('/api/fresh-start', require('../routes/freshStartRoutes'));
    app.get('/earnings', protect, schedule.getTeacherEarnings);
    app.get('/payroll', protect, schedule.getAdminPayrollReport);
    app.get('/recipients', protect, require('../controllers/broadcastController').getRecipients);
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    admin = await H.makeUser({ name: 'Boss Admin', email: 'admin@test.local', role: 'admin' });
    teacher = await H.makeUser({ name: 'Omar Teacher', email: 'omar@test.local', role: 'teacher', hourlyRate: 5, teacherGroupId: GROUP('TESTteacherOmar0001') });
    real = await H.makeUser({ name: 'Nour Family', email: 'nour@test.local', role: 'student', studentGroupId: GROUP('TESTnourFamily00001') });
    owner = await H.makeOwner();
  });

  test('OFF: only the test student gets in; everyone else gets "not found"', async () => {
    const made = await makeTest();
    assert.equal((await call(made, 'GET', '/api/fresh-start/mine')).status, 200);
    for (const u of [real, teacher, admin, owner]) assert.equal((await call(u, 'GET', '/api/fresh-start/mine')).status, 404);
    assert.equal((await call(null, 'GET', '/api/fresh-start/mine')).status, 401);
  });

  test('it goes by the student, never by the teacher; ON opens it for every student', async () => {
    const made = await makeTest();
    assert.deepEqual([await F.isOnFor(made), await F.isOnFor(real), await F.isOnFor(teacher), await F.isOnFor(null)], [true, false, false, false]);
    await Setting.updateOne({ key: F.KEY }, { 'value.launched': true });
    assert.deepEqual([await F.isOnFor(real), await F.isOnFor(teacher)], [true, false]);
  });

  test('setting missing, damaged or not readable = OFF', async () => {
    assert.equal(await F.isOnFor(real), false);
    for (const value of ['yes', null, { launched: 'true', testStudents: 'x' }]) {
      await Setting.findOneAndUpdate({ key: F.KEY }, { value }, { upsert: true });
      assert.equal(await F.isOnFor(real), false);
    }
    const old = Setting.findOne;
    Setting.findOne = () => { throw new Error('database down (test)'); };
    try {
      assert.equal(await F.isOnFor(real), false);
      await assert.rejects(F.realClassesOnly()); // the pay never goes on with a guess
    } finally { Setting.findOne = old; }
  });

  test('🚀 the launch and "undo": only with the typed word, only the admin; the test student and the work stay', async () => {
    const made = await makeTest();
    for (const body of [{}, { on: true }, { on: true, word: 'UNDO' }, { on: 'true', word: 'LAUNCH' }, { word: 'LAUNCH' }]) assert.equal((await call(admin, 'POST', '/api/fresh-start/launch', body)).status, 400);
    for (const u of [real, teacher, made]) assert.equal((await call(u, 'POST', '/api/fresh-start/launch', { on: true, word: 'LAUNCH' })).status, 403);
    assert.equal((await call(admin, 'GET', '/api/fresh-start')).data.launched, false);
    const me = async (u) => (await call(u, 'GET', '/api/fresh-start/me')).data;
    assert.deepEqual(await me(real), { launched: false, on: false, choosePassword: false });
    assert.deepEqual(await me(teacher), { launched: false, on: false, choosePassword: false });
    assert.deepEqual(await me(made), { launched: false, on: true, choosePassword: true });
    assert.deepEqual(await me(admin), { launched: false, on: false, choosePassword: false, testStudents: [String(made._id)] });
    assert.equal((await call(null, 'GET', '/api/fresh-start/me')).status, 401);

    assert.equal((await call(admin, 'POST', '/api/fresh-start/launch', { on: true, word: ' launch ' })).data.launched, true);
    const page = (await call(admin, 'GET', '/api/fresh-start')).data;
    assert.ok(page.launched && Date.now() - new Date(page.launchedAt) < 60000);
    assert.deepEqual(page.notChosen.includes('Omar Teacher'), true);
    assert.deepEqual(await me(real), { launched: true, on: true, choosePassword: true });
    assert.deepEqual(await me(teacher), { launched: true, on: false, choosePassword: true });
    assert.equal((await me(admin)).choosePassword, false);
    assert.equal((await call(real, 'GET', '/api/fresh-start/mine')).status, 200);

    assert.equal((await call(admin, 'POST', '/api/fresh-start/launch', { on: false, word: 'LAUNCH' })).status, 400);
    assert.equal((await call(admin, 'POST', '/api/fresh-start/launch', { on: false, word: 'UNDO' })).data.launched, false);
    assert.deepEqual(await me(real), { launched: false, on: false, choosePassword: false });
    assert.equal(await F.isOnFor(made), true);
  });

  test('🚀 the list before the launch: active students without subjects, shared accounts without names', async () => {
    const S = (name, status, x) => H.makeUser({ name, email: `${name.replace(/\W/g, '')}@test.local`, role: 'student', subscription: { status }, ...x });
    await S('Ready One', 'active', { studyParts: [{ part: 'quran_recitation', teacher: null }] });
    await S('Bare One', 'active');
    await S('Stopped One', 'paused');
    await S('Adam & Mona', 'active', { studyParts: [{ part: 'quran_recitation', teacher: null }] });
    const { ready, notChosen } = (await call(admin, 'GET', '/api/fresh-start')).data;
    assert.deepEqual([ready.active, ready.noSubjects, ready.noNames, notChosen], [3, ['Bare One'], ['Adam & Mona'], []]);
  });

  test('only the admin reaches the page', async () => {
    for (const u of [real, teacher]) {
      assert.equal((await call(u, 'GET', '/api/fresh-start')).status, 403);
      assert.equal((await call(u, 'POST', '/api/fresh-start/test-student', good)).status, 403);
      assert.equal((await call(u, 'PUT', `/api/fresh-start/children/${real._id}`, { children: [] })).status, 403);
    }
  });

  test('the test student: one only, and nothing in common with a real person', async () => {
    await Group.collection.insertOne({ name: 'G', whatsappLink: GROUP('TESTcourseGroup0001') });
    const bad = async (change) => (await call(admin, 'POST', '/api/fresh-start/test-student', { ...good, ...change })).status;
    assert.equal(await bad({ name: 'Zzfirst' }), 400);
    assert.equal(await bad({ name: 'Nour Zzlast' }), 400); // a real first name
    assert.equal(await bad({ email: 'NOUR@test.local' }), 400);
    assert.equal(await bad({ password: 'short' }), 400);
    assert.equal(await bad({ password: require('../utils/studentLogin').STUDENT_PASSWORD }), 400);
    assert.equal(await bad({ group: 'my group' }), 400);
    for (const g of ['TESTnourFamily00001', 'TESTteacherOmar0001', 'TESTcourseGroup0001']) assert.equal(await bad({ group: GROUP(g) }), 400);
    assert.match((await call(admin, 'POST', '/api/fresh-start/test-student', { ...good, group: 'x' })).data.message, /invite link/); // the reason reaches the page
    assert.equal(await User.countDocuments({ role: 'student' }), 1);
    assert.equal((await call(admin, 'POST', '/api/fresh-start/test-student', good)).status, 201);
    assert.equal((await call(admin, 'POST', '/api/fresh-start/test-student', { ...good, email: 'b@test.local' })).status, 409);
    const page = (await call(admin, 'GET', '/api/fresh-start')).data;
    assert.equal(page.testStudent.email, good.email);
    assert.equal(JSON.stringify({ ...page, messages: null }).includes('assword'), false); // (the text of the launch message says "choose your own password")
    assert.equal(JSON.stringify(page).includes(require('../utils/studentLogin').STUDENT_PASSWORD), false);
  });

  test('pay is the same with and without made-up classes (earnings, payroll page, monthly slip, Owner Dashboard)', async () => {
    const now = new Date();
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12);
    const cls = (student, startTime, minutes) => ({ teacher: teacher._id, student, subject: 'X', startTime, durationMinutes: minutes, status: 'completed' });
    await ClassSession.create([cls(real._id, now, 60), cls(null, now, 30), cls(real._id, lastMonth, 60), cls(null, lastMonth, 60)]);
    const { payrollForMonth } = require('../utils/owner/payroll');
    const key = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const all = async () => JSON.stringify([
      (await call(teacher, 'GET', '/earnings')).data,
      (await call(admin, 'GET', '/payroll')).data,
      await payrollForMonth(key, null)
    ]);
    const first = await all();
    assert.equal(JSON.parse(first)[0].baseEarnings, '7.50');
    const made = await makeTest();
    await ClassSession.create([cls(made._id, now, 60), cls(made._id, lastMonth, 60)]);
    assert.equal(await all(), first);
    await User.deleteOne({ _id: made._id }); // also after the test student is deleted
    assert.equal(await all(), first);

    const PayrollHistory = require('../models/PayrollHistory');
    await User.updateOne({ _id: teacher._id }, { teacherGroupId: '' }); // no slip message in the test
    await require('../utils/payrollCron').runMonthlyPayroll();
    assert.deepEqual((await PayrollHistory.find({}).lean()).map((p) => [p.totalHours, p.finalEarnings]), [[2, 10]]);
  });

  test('left out of the plan / report duties and of "Send updates"; real students stay', async () => {
    const made = await makeTest();
    const D = require('../utils/reportDuties');
    const event = (id, name, code) => ({ id, summary: name, description: `TeacherGroupLink: ${GROUP('TESTteacherOmar0001')}\nStudentGroupLink: ${GROUP(code)}\nStudentGroupName: ${name}`, start: { dateTime: '2026-12-10T15:00:00Z' } });
    const m = await D.buildMonthDuties('2026-12', { events: [event('1', made.name, 'TESTmadeUpGroup0001'), event('2', real.name, 'TESTnourFamily00001')] });
    assert.deepEqual([m.duties.map((d) => d.student.name), m.unmatched.length], [['Nour Family'], 0]);
    assert.deepEqual((await call(admin, 'GET', '/recipients')).data.students.map((s) => s.name), ['Nour Family']);
  });

  test("children's names: add, rename (same id), take off (kept), bring back (same id)", async () => {
    const save = (children, id = real._id) => call(admin, 'PUT', `/api/fresh-start/children/${id}`, { children });
    const one = (await save([{ name: ' Adam ' }, { name: 'Selim' }, { name: '' }])).data.student.children;
    assert.deepEqual(one.map((c) => c.name), ['Adam', 'Selim']);
    const two = (await save([{ id: one[0].id, name: 'Adam K' }, one[1], { name: 'Lina' }])).data.student.children;
    assert.deepEqual([two[0].id, two[0].name, two.length], [one[0].id, 'Adam K', 3]);
    assert.equal((await save([two[0], two[2]])).data.student.children.length, 2);
    assert.equal((await User.findById(real._id)).children.length, 3); // Selim is hidden, not deleted
    const back = (await save([two[0], two[2], { name: 'selim' }])).data.student.children;
    assert.equal(back[2].id, one[1].id);
    assert.equal((await save([{ name: 'Adam' }, { name: 'adam' }])).status, 400);
    assert.equal((await save([{ name: 'Adam' }])).status, 400);
    assert.equal((await save([{ id: String(admin._id), name: 'X' }, { name: 'Y' }])).status, 409);
    assert.equal((await save([{ name: 'A' }, { name: 'B' }], teacher._id)).status, 404);
    assert.deepEqual((await save([])).data.student.children, []);
    const after = await User.findById(real._id);
    assert.deepEqual([after.name, after.email, after.studentGroupId], [real.name, real.email, real.studentGroupId]);
  });
});
