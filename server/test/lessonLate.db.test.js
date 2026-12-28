// 🔒 A teacher's lesson stays open 5 minutes after the class (28 Dec 2026, Ayman: "sometimes I stay a little bit more").
// Google Calendar is made-up here. (Needs the in-memory test database.)

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const LA = require('../utils/lessonAccess');
const MIN = 60000;
const LINK = 'https://chat.whatsapp.com/TESTteacherSara1';

describe('🔒 The lesson closes 5 minutes after the class', { skip: H.SKIP }, () => {
  let server; let base; let sara; let start; let end;
  const open = async () => { const r = await fetch(`${base}/api/lessons/TEST-01?class=c1`, { headers: { Authorization: `Bearer ${H.normalToken(sara)}` } }); return { status: r.status, data: await r.json() }; };
  const classWas = (from, to) => { start = new Date(Date.now() + from * MIN); end = new Date(Date.now() + to * MIN); };

  before(async () => {
    await H.startDb();
    LA._setFetchEvent(async () => ({ id: 'c1', summary: 'Nour', description: `TeacherGroupLink: ${LINK}`, start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }));
    const app = express();
    app.use(express.json());
    app.use('/api/lessons', require('../routes/lessonRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
    sara = await H.makeUser({ name: 'Sara', email: 'sara@test.local', role: 'teacher', teacherGroupId: LINK });
    await require('../models/Lesson').create({ lessonId: 'TEST-01', part: 'islamic_seerah', course: { key: 'seerah', title: 'Seerah' }, order: 1, title: { en: 'Test' }, status: 'checked', data: { versions: {} } });
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });

  test('during the class, and up to 5 minutes after it: open, and the page is told to close 5 minutes after the end', async () => {
    for (const [from, to] of [[-30, 30], [-60, -1], [-64, -4]]) {
      classWas(from, to);
      const r = await open();
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.equal(new Date(r.data.access.until) - end, 5 * MIN);
    }
  });

  test('6 minutes after the class, and more than 10 minutes before it: closed', async () => {
    classWas(-66, -6);
    const late = await open();
    assert.equal(late.status, 403); assert.match(late.data.message, /has ended/);
    classWas(12, 72);
    assert.equal((await open()).status, 403);
  });
});
