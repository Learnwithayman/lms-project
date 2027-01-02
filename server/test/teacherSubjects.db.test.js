// 📘 2 Jan 2027: the teacher chooses the subjects of their student (or group) in the class: only at class time, only their own
// class, never another teacher's subject; the admin is told. Google Calendar is made-up. (Needs the in-memory test database.)
const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const W = require('../utils/whatsappBot');
const sent = [];
W.sendMessage = async (to, text) => { sent.push(text); return true; };
const LA = require('../utils/lessonAccess');
const SP = require('../utils/studyParts');
const F = require('../utils/freshStart');
const MIN = 60000;
const T = { sara: 'https://chat.whatsapp.com/TESTteacherSara1', omar: 'https://chat.whatsapp.com/TESTteacherOmar1' };
const Z = 'https://chat.whatsapp.com/TESTfamilyZed123';

describe('📘 The teacher chooses the subjects', { skip: H.SKIP }, () => {
  let server; let base; let sara; let omar; let zed; let User; let Group; const events = {};
  const put = async (user, body) => { const r = await fetch(`${base}/api/study-parts/class`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${H.normalToken(user)}` }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
  const event = (id, from, teacher = T.sara, more = '') => { events[id] = { id, summary: 'Zed Ali', description: `TeacherGroupLink: ${teacher}\nStudentGroupLink: ${Z}${more}`, start: { dateTime: new Date(Date.now() + from * MIN).toISOString() }, end: { dateTime: new Date(Date.now() + (from + 60) * MIN).toISOString() } }; };
  const parts = async () => (await User.findById(zed._id).lean()).studyParts.map((e) => `${e.part}:${e.teacher ? (String(e.teacher) === String(sara._id) ? 'sara' : 'omar') : '-'}`);

  before(async () => {
    await H.startDb(); User = require('../models/User'); Group = require('../models/Group');
    LA._setFetchEvent(async (id) => { if (!events[id]) throw new Error('not found'); return events[id]; });
    const app = express(); app.use(express.json()); app.use('/api/study-parts', require('../routes/studyPartRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb(); sent.length = 0;
    sara = await H.makeUser({ name: 'Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: T.sara });
    omar = await H.makeUser({ name: 'Omar', email: 'omar@test.local', role: 'teacher', teacherGroupId: T.omar });
    zed = await H.makeUser({ name: 'Zed Ali', email: 'zed@test.local', role: 'student', studentGroupId: Z, studyParts: [{ part: 'islamic_hadith', teacher: omar._id }, { part: 'islamic_fiqh', teacher: null }, { part: 'quran_tajweed', teacher: null }] });
    await F.setLaunched(true);
    event('now', -5);
  });

  test('adding: saved with the teacher, the admin reads one line, a second press changes nothing', async () => {
    const r = await put(sara, { class: 'now', part: 'islamic_seerah', on: true });
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.changed, true);
    assert.ok((await parts()).includes('islamic_seerah:sara'));
    assert.equal(sent.length, 1); assert.match(sent[0], /added/); assert.match(sent[0], /Sara/); assert.match(sent[0], /Zed Ali/);
    const again = await put(sara, { class: 'now', part: 'islamic_seerah', on: true });
    assert.equal(again.data.changed, false); assert.equal(sent.length, 1);
    assert.equal((await parts()).filter((p) => p.startsWith('islamic_seerah')).length, 1);
  });

  test('a subject without a teacher becomes theirs; another teacher\'s is not touched', async () => {
    await put(sara, { class: 'now', part: 'quran_tajweed', on: true });
    assert.ok((await parts()).includes('quran_tajweed:sara'));
    for (const on of [true, false]) { const r = await put(sara, { class: 'now', part: 'islamic_hadith', on }); assert.equal(r.status, 409); }
    assert.match((await put(sara, { class: 'now', part: 'islamic_hadith', on: true })).data.message, /Omar/);
    assert.ok((await parts()).includes('islamic_hadith:omar'));
  });

  test('Fiqh: a school must be chosen, and it replaces the general one (not another teacher\'s)', async () => {
    await require('../models/Setting').create({ key: 'studyPartsExtra', value: [{ key: 'islamic_fiqh_hanafi', subject: 'islamicStudies', label: 'Fiqh: Hanafi' }] });
    assert.equal((await put(sara, { class: 'now', part: 'islamic_fiqh', on: true })).status, 400);
    assert.equal((await put(sara, { class: 'now', part: 'islamic_fiqh_hanafi', on: true })).status, 200);
    assert.deepEqual((await parts()).filter((p) => p.startsWith('islamic_fiqh')), ['islamic_fiqh_hanafi:sara']);
    await User.updateOne({ _id: zed._id }, { studyParts: [{ part: 'islamic_fiqh', teacher: omar._id }] });
    await put(sara, { class: 'now', part: 'islamic_fiqh_hanafi', on: true });
    assert.deepEqual((await parts()).sort(), ['islamic_fiqh:omar', 'islamic_fiqh_hanafi:sara']);
  });

  test('taking away: only their own', async () => {
    assert.equal((await put(sara, { class: 'now', part: 'quran_tajweed', on: false })).status, 409); // nobody's yet
    await put(sara, { class: 'now', part: 'quran_tajweed', on: true });
    assert.equal((await put(sara, { class: 'now', part: 'quran_tajweed', on: false })).status, 200);
    assert.ok(!(await parts()).some((p) => p.startsWith('quran_tajweed')));
    assert.match(sent.at(-1), /taken away/);
  });

  test('refused: another teacher\'s class, outside class time, a student, an unknown subject', async () => {
    event('omar', -5, T.omar); event('later', 30); event('past', -95);
    for (const id of ['omar', 'later', 'past', 'nothing', undefined]) assert.equal((await put(sara, { class: id, part: 'islamic_seerah', on: true })).status, 403, String(id));
    assert.equal((await put(zed, { class: 'now', part: 'islamic_seerah', on: true })).status, 403);
    for (const x of [{ part: 'magic', on: true }, { part: 'islamic_seerah' }, { part: { $ne: '' }, on: true }]) assert.equal((await put(sara, { class: 'now', ...x })).status, 400);
    assert.equal((await parts()).length, 3); assert.equal(sent.length, 0);
    event('just', -85); // 25 minutes after the end
    assert.equal((await put(sara, { class: 'just', part: 'islamic_seerah', on: true })).status, 200);
  });

  test('a group class: the list of the group, for everyone in it; the card says which ones may be taken away', async () => {
    const g = await Group.create({ name: 'Girls', time: '18:00', weekday: 1, teacher: sara._id, studyParts: ['islamic_hadith'], members: [{ student: zed._id }] });
    event('grp', -5, T.sara, `\nLMSGroupID: ${g._id}`);
    assert.equal((await put(sara, { class: 'grp', part: 'islamic_seerah', on: true })).status, 200);
    assert.equal((await put(sara, { class: 'grp', part: 'islamic_hadith', on: false })).status, 200);
    assert.deepEqual((await Group.findById(g._id).lean()).studyParts, ['islamic_seerah']);
    assert.match(sent[0], /Girls/); assert.equal((await parts()).length, 3);
    const card = { id: 'c', title: 'Zed Ali', studentGroupId: Z };
    await put(sara, { class: 'now', part: 'quran_tajweed', on: true });
    await SP.attachToCards([card], await User.findById(sara._id), true);
    assert.deepEqual(card.studyParts.options.map((o) => `${o.key}:${!!o.own}`).sort(), ['islamic_fiqh:false', 'quran_tajweed:true']);
  });
});
