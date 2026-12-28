// 📣 Send updates (28 Dec 2026): paused / away students are skipped as before, and get the message only with the tick
// "Also send to paused and away students". WhatsApp is made-up here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };
const B = require('../controllers/broadcastController');

const link = (code) => `https://chat.whatsapp.com/${code}`;

describe('📣 Send updates', { skip: H.SKIP }, () => {
  let server; let base; let ids;
  const send = async (body) => { const r = await fetch(`${base}/students`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) }; };

  before(async () => {
    await H.startDb();
    const app = express();
    app.use(express.json());
    app.post('/students', B.sendStudents);
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
    const make = (name, pause) => H.makeUser({ name, email: `${name.toLowerCase()}@test.local`, role: 'student', studentGroupId: link(`TEST${name}Group`), ...(pause ? { pause: { kind: pause } } : {}) });
    ids = [await make('Nour'), await make('Omar', 'full'), await make('Lina', 'away')].map((u) => String(u._id));
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(() => { sent.length = 0; });

  test('without the tick: paused and away students are skipped, as before', async () => {
    for (const more of [{}, { includePaused: false }, { includePaused: 'yes' }]) {
      sent.length = 0;
      const r = await send({ message: 'Hello', studentIds: ids, ...more });
      assert.equal(r.status, 200);
      assert.deepEqual(sent.map((m) => m.to), [link('TESTNourGroup')]);
      assert.equal(r.data.pausedSkipped, 2);
    }
  });

  test('with the tick: everyone gets it, each with their own login email', async () => {
    const r = await send({ message: 'Hello', studentIds: ids, includePaused: true });
    assert.equal(r.status, 200);
    assert.equal(r.data.count, 3);
    assert.equal(sent.length, 3);
    ['Nour', 'Omar', 'Lina'].forEach((n) => assert.ok(sent.some((m) => m.to === link(`TEST${n}Group`) && m.text.includes(n) && m.text.includes(`${n.toLowerCase()}@test.local`))));
  });
});
