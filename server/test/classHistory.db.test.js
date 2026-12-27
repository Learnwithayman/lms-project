// 🕰 Item 47 step 9 (27 Dec 2026): class history: every class of the STUDENT, newest first: attendance, notes, lesson, homework
// and its result, extras, recording (30 days, "Keep"). Google Calendar is made-up here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const LA = require('../utils/lessonAccess');
const HW = require('../utils/homework');

const T = { sara: 'https://chat.whatsapp.com/TESTteacherSara1', omar: 'https://chat.whatsapp.com/TESTteacherOmar1' };
const FAMILY = 'https://chat.whatsapp.com/TESTfamilyZed123';
const DAY = 86400000;

describe('🕰 Class history', { skip: H.SKIP }, () => {
  let CS; let Given; let server; let base; let admin; let sara; let omar; let zed; let brother; let twins; let events;
  const call = async (user, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const mine = async (who, q = '') => (await call(who, 'GET', `/api/class-history/mine${q}`)).data;
  const held = (student, days, x = {}) => CS.create({ teacher: sara._id, student: student?._id || null, subject: student?.name || 'Group A', startTime: new Date(Date.now() - days * DAY), status: 'completed', studyParts: ['quran_recitation'], notes: `Notes of ${days}`, ...x });
  const event = (id, student, from = -5, teacher = T.sara, more = '') => {
    events[id] = { id, summary: student, description: `TeacherGroupLink: ${teacher}\nStudentGroupLink: ${FAMILY}${more}`, start: { dateTime: new Date(Date.now() + from * 60000).toISOString() }, end: { dateTime: new Date(Date.now() + (from + 60) * 60000).toISOString() } };
  };

  before(async () => {
    CS = require('../models/ClassSession'); Given = require('../models/GivenMaterial');
    await H.startDb();
    LA._setFetchEvent(async (eventId) => { if (!events[eventId]) throw new Error('not found'); return events[eventId]; });
    const app = express();
    app.use(express.json());
    app.use('/api/class-history', require('../routes/classHistoryRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    events = {};
    admin = await H.makeUser({ name: 'The Admin', email: 'admin@test.local', role: 'admin' });
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: T.sara });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher', teacherGroupId: T.omar });
    const student = (name, x) => H.makeUser({ name: `${name} Tester`, email: `${name}@test.local`, role: 'student', studentGroupId: FAMILY, studyParts: [{ part: 'quran_recitation', teacher: null }], ...x });
    zed = await student('Zed'); brother = await student('Brother'); twins = await student('Twins', { children: [{ name: 'Ali' }, { name: 'Mona' }] });
    for (const s of [zed, brother, twins]) await F.addTestStudent(s._id);
  });

  test('one card per class, newest first; a brother with the same WhatsApp group has his own; no free trials', async () => {
    await held(zed, 3); await held(zed, 1, { studyParts: ['islamic_fiqh'], durationMinutes: 30 }); await held(zed, 2, { notes: 'Student marked Absent. Class fully counted for teacher payroll.' });
    await held(zed, 4, { status: 'cancelled', notes: '' }); await held(brother, 1, { studentGroupName: FAMILY }); await held(zed, 0, { status: 'started' });
    await held(zed, 5, { subject: '🎁 Free trial: Zed' });
    const page = await mine(zed);
    assert.deepEqual(page.classes.map((c) => [c.status, c.notes, c.parts[0], c.teacherName, c.minutes]), [
      ['attended', 'Notes of 1', 'Fiqh', 'Teacher Sara', 30], ['absent', '', 'Recitation & memorization', 'Teacher Sara', 60],
      ['attended', 'Notes of 3', 'Recitation & memorization', 'Teacher Sara', 60], ['cancelled', '', 'Recitation & memorization', 'Teacher Sara', 60]
    ]);
    assert.deepEqual(page.parts.map((p) => p.key), ['islamic_fiqh', 'quran_recitation']);
    assert.deepEqual((await mine(zed, '?part=islamic_fiqh')).classes.map((c) => c.notes), ['Notes of 1']);
    assert.equal((await mine(brother)).classes.length, 1);
  });

  test('older classes come with "Show older"', async () => {
    for (let i = 1; i <= 23; i += 1) await held(zed, i);
    const a = await mine(zed);
    assert.deepEqual([a.classes.length, a.more], [20, true]);
    const b = await mine(zed, `?before=${encodeURIComponent(a.classes[19].at)}`);
    assert.deepEqual([b.classes.map((c) => c.notes), b.more], [['Notes of 21', 'Notes of 22', 'Notes of 23'], false]);
  });

  test('the homework with its result, per child; the extras given in that class', async () => {
    const s = await held(twins, 0, { calendarId: 'cal1', studyParts: ['islamic_fiqh'] });
    const [ali, mona] = twins.children.map((c) => c._id);
    await HW.saveForSession({ session: s, teacher: sara, body: { items: [{ part: 'islamic_fiqh', kind: 'read', page: '3', book: 'My book', handIn: 'writing' }] } });
    const Homework = require('../models/Homework');
    await Homework.updateOne({ child: ali }, { status: 'done', checks: [{ result: 'done', comment: 'Well done' }] });
    await Homework.updateOne({ child: mona }, { checks: [{ result: 'again', comment: 'Once more' }] });
    const give = new (require('mongoose').Types.ObjectId)();
    const extra = (child, x) => Given.create({ give, student: twins._id, child, teacher: sara._id, classId: 'cal1', part: 'islamic_fiqh', source: 'extra', title: 'A site', url: 'https://example.com/a', ...x });
    await extra(ali); await extra(mona); await extra(ali, { give: s._id, title: 'Taken off', removedAt: new Date() }); await extra(ali, { give: zed._id, title: 'Another class', classId: 'cal2' });
    const c = (await mine(twins)).classes[0];
    assert.deepEqual(c.homework.map((h) => [h.child === String(ali) ? 'Ali' : 'Mona', h.what, h.state, h.again, h.comment]), [['Ali', 'Read page 3 (My book)', 'done', false, 'Well done'], ['Mona', 'Read page 3 (My book)', 'todo', true, 'Once more']]);
    assert.deepEqual(c.materials.map((m) => m.title), ['A site', 'A site']);
    event('now', 'Twins Tester');
    const seen = await call(sara, 'GET', '/api/class-history/class?class=now');
    assert.deepEqual([seen.status, seen.data.name, seen.data.children.length, seen.data.classes[0].materials.length], [200, 'Twins Tester', 2, 1]);
  });

  test('recording: 30 days for the family; the admin still has it and can keep it', async () => {
    const fresh = await held(zed, 29, { recordingLink: 'https://example.com/new' }); const old = await held(zed, 31, { recordingLink: 'https://example.com/old' });
    await held(zed, 32, { recordingLink: 'javascript:alert(1)' });
    let r = (await mine(zed)).classes.map((c) => c.recording);
    assert.deepEqual(r.map((x) => x && [x.url, x.gone]), [['https://example.com/new', false], ['', true], null]);
    assert.equal(Math.round((new Date(r[0].until) - fresh.startTime) / DAY), 30);
    assert.equal((await call(admin, 'GET', `/api/class-history/student/${zed._id}`)).data.classes[1].recording.url, 'https://example.com/old');
    for (const who of [zed, sara]) assert.ok((await call(who, 'PUT', `/api/class-history/${old._id}/keep`, { on: true })).status >= 401);
    assert.equal((await call(admin, 'PUT', `/api/class-history/${old._id}/keep`, { on: true })).data.recording.keep, true);
    r = (await mine(zed)).classes.map((c) => c.recording);
    assert.deepEqual([r[1].url, r[1].until], ['https://example.com/old', null]);
    await call(admin, 'PUT', `/api/class-history/${old._id}/keep`, { on: false });
    assert.equal((await mine(zed)).classes[1].recording.gone, true);
  });

  test('a group class: the member sees their own attendance only; the teacher sees the whole group', async () => {
    const group = await require('../models/Group').create({ name: 'Group A', weekday: 1, time: '18:00', teacher: omar._id, studyParts: ['islamic_fiqh'], members: [{ student: zed._id, name: 'Zed' }, { student: brother._id, name: 'Brother' }] });
    await require('../models/Setting').updateOne({ key: F.KEY }, { 'value.launched': true });
    const s = await held(null, 1, { group: group._id, teacher: omar._id, studyParts: ['islamic_fiqh'], attendance: [{ student: zed._id, name: 'Zed', status: 'present' }, { student: brother._id, name: 'Brother', status: 'absent' }] });
    await HW.saveForSession({ session: s, teacher: omar, body: { items: [{ part: 'islamic_fiqh', kind: 'read', page: '3', handIn: 'writing' }] } });
    await require('../models/Homework').updateOne({ student: zed._id }, { status: 'done' });
    const [a, b, c] = [await mine(zed), await mine(brother), await mine(twins)];
    assert.deepEqual([a.classes[0].status, b.classes[0].status, a.classes[0].attendance, a.classes[0].homework.length, c.classes.length], ['attended', 'absent', [], 1, 0]);
    event('group', 'Group A', -5, T.omar, `\nLMSGroupID: ${group._id}`);
    const g = (await call(omar, 'GET', '/api/class-history/class?class=group')).data;
    assert.deepEqual([g.name, g.classes[0].attendance.map((x) => x.status), g.classes[0].homework[0].done, g.classes[0].homework[0].of, g.classes[0].homework[0].notYet], ['Group A', ['present', 'absent'], 1, 2, ['Brother Tester']]);
  });

  test('who may not open it', async () => {
    await held(zed, 1);
    event('now', 'Zed Tester'); event('later', 'Zed Tester', 60); event('real', 'Real Tester');
    const real = await H.makeUser({ name: 'Real Tester', email: 'real@test.local', role: 'student', studentGroupId: 'https://chat.whatsapp.com/TESTfamilyReal12' });
    events.real.description = events.real.description.replace(FAMILY, 'https://chat.whatsapp.com/TESTfamilyReal12');
    const tries = [[null, 'mine', 401], [real, 'mine', 404], [omar, 'class?class=now', 403], [sara, 'class?class=later', 403], [sara, 'class?class=real', 403], [sara, `student/${zed._id}`, 403], [zed, `student/${brother._id}`, 403], [admin, 'student/abc', 404], [sara, 'class?class=now', 200]];
    for (const [who, path, code] of tries) assert.equal((await call(who, 'GET', `/api/class-history/${path}`)).status, code, `${who?.name} ${path}`);
  });

  test('End Class remembers the Calendar class only for the new system', async () => {
    const real = await H.makeUser({ name: 'Real Tester', email: 'real@test.local', role: 'student' });
    for (const [student, id] of [[zed, 'calZ'], [real, '']]) {
      const s = await held(student, 0);
      await HW.saveFromEndClass({ session: s, teacher: sara, classId: 'calZ', body: { items: [], none: [{ part: 'quran_recitation' }] } });
      assert.equal((await CS.findById(s._id)).calendarId, id);
    }
  });
});
