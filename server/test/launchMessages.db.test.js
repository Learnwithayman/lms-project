// 🚀 LAUNCH sends the launch message by itself (28 Dec 2026): every teacher, every student (paused too), once; UNDO stops the
// rest. The messages only wait here (the first would go at 4 PM in Cairo, or after one minute): nothing is sent. (Needs the in-memory test database.)

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const link = (code) => `https://chat.whatsapp.com/${code}`;

describe('🚀 LAUNCH sends the messages', { skip: H.SKIP }, () => {
  let server; let base; let admin; let Q; let User;
  const call = async (method, path, body) => { const r = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${H.normalToken(admin)}` }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json().catch(() => null) }; };
  const launch = (on) => call('POST', '/api/fresh-start/launch', { on, word: on ? 'LAUNCH' : 'UNDO' });
  const rows = (status = 'held') => Q.find({ actionId: 'launch', status }).sort({ releaseAt: 1 }).lean();

  before(async () => {
    await H.startDb();
    User = require('../models/User'); Q = require('../models/QueuedMessage');
    const app = express();
    app.use(express.json());
    app.use('/api/fresh-start', require('../routes/freshStartRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
    admin = await H.makeUser({ name: 'Admin', email: 'admin@test.local', role: 'admin' });
    await H.makeUser({ name: 'Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: link('TESTsara') });
    await H.makeUser({ name: 'Omar', email: 'omar@test.local', role: 'teacher', teacherGroupId: link('TESTomar') });
    await H.makeUser({ name: 'NoGroup', email: 'none@test.local', role: 'teacher' });
    const st = (name, more = {}) => H.makeUser({ name, email: `${name.split(' ')[0].toLowerCase()}@test.local`, role: 'student', studentGroupId: link(`TESTfam${name.split(' ')[0]}`), ...more });
    await st('Nour & Ali', { subscription: { status: 'active' } });
    await st('Lina', { studentGroupId: link('TESTfamNour') }); // a sister: the same family group, her own login
    await st('Hamza', { pause: { kind: 'full' }, subscription: { status: 'paused' } });
    await st('Karam', { pause: { kind: 'away' } });
    const made = await st('Made Up');
    await F.addTestStudent(made._id);
  });
  after(async () => { await require('../utils/launchMessages').stop(); await new Promise((r) => server.close(r)); await H.stopDb(); });

  test('before the launch: the page says who gets it, and nothing waits', async () => {
    const { data } = await call('GET', '/api/fresh-start');
    assert.equal(data.messages.teachers, 2); assert.equal(data.messages.students, 4); assert.equal(data.messages.waiting, 0);
    assert.deepEqual(data.messages.noGroup, ['NoGroup']);
    assert.ok(data.messages.teacherText.includes('/watch/teachers') && data.messages.familyText.includes('/watch/students'));
    assert.equal((await call('POST', '/api/fresh-start/launch', { on: true, word: 'no' })).status, 400);
    assert.equal(await Q.countDocuments({}), 0);
  });

  test('LAUNCH: teachers first, then all students, from 4 PM in Cairo and 30 seconds apart; the test student not', async () => {
    const { firstWait } = require('../utils/launchMessages');
    const due = Date.now() + firstWait();
    const r = await launch(true);
    assert.equal(r.data.launched, true);
    assert.deepEqual([r.data.messages.teachers, r.data.messages.students], [2, 4]);
    const all = await rows();
    assert.equal(all.length, 6);
    assert.ok(all.slice(0, 2).every((m) => m.messageBody.includes('/watch/teachers') && !m.messageBody.includes('Password')));
    const fam = all.slice(2);
    ['nour', 'lina', 'hamza', 'karam'].forEach((n) => assert.equal(fam.filter((m) => m.messageBody.includes(`${n}@test.local`) && m.messageBody.includes('/watch/students')).length, 1));
    assert.ok(!all.some((m) => m.messageBody.includes('made@test.local') || m.messageBody.includes('&') || m.urgent));
    assert.ok(Math.abs(all[0].releaseAt - due) < 10000);
    all.slice(1).forEach((m, i) => assert.ok(m.releaseAt - all[i].releaseAt >= 29900));
    assert.equal((await call('GET', '/api/fresh-start')).data.messages.waiting, 6);
  });

  test('the first message: 4 PM in Cairo, and one minute later than that', () => {
    const { firstWait } = require('../utils/launchMessages');
    const min = (iso) => firstWait(new Date(iso)) / 60000;
    assert.equal(min('2026-12-28T09:00:00Z'), 300); // 11 AM in Cairo
    assert.equal(min('2026-12-27T22:05:00Z'), 955); // five past midnight
    assert.equal(min('2026-12-28T13:59:30Z'), 1); // half a minute before 4 PM
    assert.equal(min('2026-12-28T14:00:00Z'), 1); assert.equal(min('2026-12-28T20:00:00Z'), 1);
  });

  test('a second press sends nothing twice', async () => {
    const r = await launch(true);
    assert.equal(r.data.messages, null);
    assert.equal(await Q.countDocuments({ actionId: 'launch' }), 6);
  });

  test('UNDO stops what still waits; a new launch sends only to those who did not get it', async () => {
    const [first] = await rows();
    await Q.updateOne({ _id: first._id }, { status: 'done' }); // the first teacher has it already
    const u = await launch(false);
    assert.deepEqual([u.data.launched, u.data.messages.stopped], [false, 5]);
    assert.equal((await rows()).length, 0);
    const again = await launch(true);
    assert.deepEqual([again.data.messages.teachers, again.data.messages.students], [1, 4]);
    assert.ok(!(await rows()).some((m) => m.recipient === first.recipient));
  });
});
