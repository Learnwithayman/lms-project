// 💼 Item 10 Phase 4 (6 Dec 2026): the link to the personal budget app (owner plan 3m and 6). (Needs the test database.)
// - Owner's pay and bonuses: signed, sent at once, tried again after 1 and 5 minutes, 30 minutes, 2 and 6 hours,
//   then "Failed" until "Send again"; sent once the link is set up; voided ones never; never voided while being sent.
// - The budget app's WhatsApp codes: only a signed, fresh request is passed on, as a secret message; 10 an hour.
// A fake budget app on this computer checks each signature with its own code (not budgetLink.sign), so a mistake in
// the signing shows here. Test-only secrets; nothing leaves this computer.

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const http = require('http');
const H = require('./helpers');
const B = require('../../utils/owner/budgetLink');
const { currentMonth, addMonths } = require('../../utils/owner/time');

const cur = currentMonth();
const prev = addMonths(cur, -1);
const PAY_SECRET = `pay-link-test-only-${'p'.repeat(20)}`;
const CODE_SECRET = `code-link-test-only-${'c'.repeat(20)}`;
const hmac = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex');

// The fake budget app: checks the address, the signature and the time, then answers like the real one
const fake = { answer: 'ok', got: [], refused: 0 };
const startFake = () => new Promise((resolve) => {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const ts = req.headers['x-lwa-timestamp'];
      const fresh = Math.abs(Date.now() / 1000 - Number(ts)) < 300;
      const good = req.method === 'POST' && req.url === '/api/webhooks/lms' && fresh && req.headers['x-lwa-signature'] === hmac(PAY_SECRET, `${ts}.${raw}`);
      const send = (status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      if (!good) {
        fake.refused += 1;
        send(401, { message: 'Refused.' });
      } else if (fake.answer === 'down') {
        send(503, { message: 'Waking up' });
      } else {
        fake.got.push(JSON.parse(raw));
        send(200, { ok: true, status: 'received' });
      }
    });
  });
  server.listen(0, '127.0.0.1', () => resolve(server));
});

// The tests block axios, so the link sends with fetch here
const fetchPoster = async (url, body, headers) => {
  const r = await fetch(url, { method: 'POST', headers, body });
  let data = null;
  try { data = await r.json(); } catch (e) { data = null; }
  return { status: r.status, data };
};

describe('the link to the personal budget app', { skip: H.SKIP }, () => {
  const OwnerPayout = require('../../models/owner/OwnerPayout');
  const OwnerAudit = require('../../models/owner/OwnerAudit');
  let api;
  let fakeServer;
  let fakeBase;
  let call;

  const linkOn = () => {
    process.env.BUDGET_APP_URL = fakeBase;
    process.env.LWA_WEBHOOK_SECRET = PAY_SECRET;
  };
  const linkOff = () => {
    delete process.env.BUDGET_APP_URL;
    delete process.env.LWA_WEBHOOK_SECRET;
  };
  const record = (body) => call('POST', '/api/owner/payouts', { kind: 'owner_pay', month: prev, amount: '1200', date: `${prev}-28`, ...body });
  const payoutIn = async (id) => (await call('GET', '/api/owner/payouts')).data.items.find((p) => p.id === id);

  before(async () => {
    api = await H.serve();
    fakeServer = await startFake();
    fakeBase = `http://127.0.0.1:${fakeServer.address().port}`;
    B._setPoster(fetchPoster);
    await H.startDb();
  });
  after(async () => {
    linkOff();
    delete process.env.BUDGET_CODE_SECRET;
    await api.close();
    await new Promise((resolve) => fakeServer.close(resolve));
    await H.stopDb();
  });
  beforeEach(async () => {
    linkOff();
    await B.deliverDue(); // let any run from the last test finish
    await H.clearDb();
    fake.answer = 'ok';
    fake.got.length = 0;
    fake.refused = 0;
    await H.makeOwner();
    const token = await H.ownerLogin(api.call);
    call = (method, path, body) => api.call(method, path, { token, body });
    await call('PUT', '/api/owner/settings', { ownerPay: '1500', bufferStart: '6000', startMonth: prev });
    H.sent.length = 0; // the owner login code above is not one of the budget app codes
  });

  test('without the link on Render nothing is sent, and the screens are told so', async () => {
    const r = await record();
    assert.equal(r.status, 201);
    assert.equal(r.data.payout.delivery.status, 'not_sent');
    assert.equal((await call('GET', '/api/owner/payouts')).data.link.on, false);
    assert.equal((await call('GET', `/api/owner/summary?month=${prev}`)).data.budgetLink.on, false);
    assert.equal((await call('GET', '/api/owner/settings')).data.budgetAppUrl, '', '17 Dec: no "My Money" button without the link');
    const run = await B.deliverDue();
    assert.equal(run.delivered, 0);
    assert.equal(fake.got.length, 0);
    assert.equal((await call('POST', `/api/owner/payouts/${r.data.payout.id}/resend`, {})).status, 409);
  });

  test('a pay is signed, sent at once and marked delivered; only the 6 agreed fields are sent', async () => {
    linkOn();
    assert.equal((await call('GET', '/api/owner/payouts')).data.link.on, true);
    assert.equal((await call('GET', '/api/owner/settings')).data.budgetAppUrl, fakeBase, '17 Dec: the "My Money" button opens the budget app');
    const r = await record({ note: 'private note, never sent' });
    assert.equal(r.status, 201);
    assert.equal(r.data.payout.delivery.status, 'waiting');
    await B.deliverDue();

    const p = await payoutIn(r.data.payout.id);
    assert.equal(p.delivery.status, 'delivered');
    assert.ok(p.delivery.deliveredAt);
    assert.equal(p.delivery.attempts, 1);
    const saved = await OwnerPayout.findById(r.data.payout.id).lean();
    assert.equal(fake.got.length, 1);
    assert.deepEqual(fake.got[0], { id: saved.eventId, kind: 'owner_pay', amount: 120000, currency: 'USD', date: `${prev}-28`, month: prev });
    assert.equal(fake.refused, 0);

    await B.deliverDue();
    assert.equal(fake.got.length, 1, 'a delivered one is never sent again');
    const v = await call('POST', `/api/owner/payouts/${r.data.payout.id}/void`, { reason: 'Mistake' });
    assert.equal(v.status, 409, 'a delivered one is undone in the budget app, not voided here');
  });

  test('if it does not arrive: again after 1, 5, 30 minutes, 2 and 6 hours, then Failed; Send again starts over', async () => {
    linkOn();
    fake.answer = 'down';
    const r = await record({ kind: 'bonus', amount: '300' });
    const id = r.data.payout.id;
    await B.deliverDue();
    let d = (await OwnerPayout.findById(id).lean()).delivery;
    assert.equal(d.status, 'waiting');
    assert.equal(d.attempts, 1);
    assert.ok(d.lastError.includes('503'));
    assert.ok(Math.abs(d.nextAttemptAt.getTime() - (Date.now() + 60 * 1000)) < 5000, 'the next try is in about 1 minute');

    for (const [i, minutes] of [5, 30, 120, 360].entries()) {
      const due = d.nextAttemptAt.getTime();
      await B.deliverDue({ now: new Date(due - 10 * 1000) });
      assert.equal((await OwnerPayout.findById(id).lean()).delivery.attempts, i + 1, 'not before its time');
      await B.deliverDue({ now: new Date(due + 1000) });
      d = (await OwnerPayout.findById(id).lean()).delivery;
      assert.equal(d.attempts, i + 2);
      assert.equal(d.status, 'waiting');
      assert.equal(d.nextAttemptAt.getTime(), due + 1000 + minutes * 60 * 1000);
    }
    await B.deliverDue({ now: new Date(d.nextAttemptAt.getTime() + 1000) });
    d = (await OwnerPayout.findById(id).lean()).delivery;
    assert.equal(d.attempts, 6);
    assert.equal(d.status, 'failed');
    assert.equal(d.nextAttemptAt, null);
    const shown = await payoutIn(id);
    assert.equal(shown.delivery.status, 'failed');
    assert.ok(shown.delivery.lastError.includes('503'));
    assert.ok(!JSON.stringify(shown).includes(PAY_SECRET), 'the secret is never shown');

    await B.deliverDue({ now: new Date(Date.now() + 48 * 3600 * 1000) });
    assert.equal((await OwnerPayout.findById(id).lean()).delivery.attempts, 6, 'a failed one waits for Send again');

    fake.answer = 'ok';
    const again = await call('POST', `/api/owner/payouts/${id}/resend`, {});
    assert.equal(again.status, 200);
    assert.equal(again.data.payout.delivery.status, 'waiting');
    assert.equal(again.data.payout.delivery.attempts, 0);
    await B.deliverDue();
    assert.equal((await payoutIn(id)).delivery.status, 'delivered');
    assert.equal(fake.got.length, 1);
    assert.equal(fake.got[0].kind, 'bonus');
    assert.equal((await call('POST', `/api/owner/payouts/${id}/resend`, {})).status, 409, 'only a failed one is sent again');
    assert.ok((await OwnerAudit.find({ action: 'payout-send-again' }).lean()).length === 1);
  });

  test('one saved before the link was set up is sent once it is; a voided one never', async () => {
    const a = await record({ amount: '1000' });
    const b = await record({ kind: 'bonus', amount: '200' });
    assert.equal((await call('POST', `/api/owner/payouts/${b.data.payout.id}/void`, { reason: 'Typed twice' })).status, 200);
    linkOn();
    await B.deliverDue();
    assert.equal(fake.got.length, 1);
    assert.equal(fake.got[0].amount, 100000);
    assert.equal((await payoutIn(a.data.payout.id)).delivery.status, 'delivered');
    assert.equal((await OwnerPayout.findById(b.data.payout.id).lean()).delivery.status, 'not_sent');
  });

  test('never voided or sent twice while a send is running', async () => {
    const r = await record();
    const id = r.data.payout.id;
    await OwnerPayout.updateOne({ _id: id }, { $set: { 'delivery.status': 'waiting', 'delivery.sendingSince': new Date() } });
    linkOn();
    await B.deliverDue();
    assert.equal(fake.got.length, 0, 'the running send is left alone');
    const busy = await call('POST', `/api/owner/payouts/${id}/void`, { reason: 'Mistake' });
    assert.equal(busy.status, 409);
    assert.ok(busy.data.message.includes('right now'));

    linkOff();
    await OwnerPayout.updateOne({ _id: id }, { $set: { 'delivery.sendingSince': new Date(Date.now() - B.LEASE_MS - 1000) } });
    assert.equal((await call('POST', `/api/owner/payouts/${id}/void`, { reason: 'Mistake' })).status, 200, 'a send that stopped long ago does not block');
  });

  describe('the budget app WhatsApp codes', () => {
    const post = async (raw, { secret = CODE_SECRET, ts = Math.floor(Date.now() / 1000), sign = true, signedText } = {}) => {
      const headers = { 'Content-Type': 'application/json' };
      if (sign) {
        headers['X-LWA-Timestamp'] = String(ts);
        headers['X-LWA-Signature'] = hmac(secret, `${ts}.${signedText === undefined ? raw : signedText}`);
      }
      const r = await fetch(`${api.base}/api/budget-link/code`, { method: 'POST', headers, body: raw });
      return { status: r.status, data: await r.json().catch(() => null) };
    };
    const body = (code, purpose = 'login') => JSON.stringify({ purpose, code });

    test('refused when not set up, unsigned, wrongly signed, changed, too old or from the future', async () => {
      delete process.env.BUDGET_CODE_SECRET;
      assert.equal((await post(body('482913'))).status, 503);
      process.env.BUDGET_CODE_SECRET = CODE_SECRET;
      assert.equal((await post(body('482913'), { sign: false })).status, 401);
      assert.equal((await post(body('482913'), { secret: `${CODE_SECRET}x` })).status, 401);
      assert.equal((await post(body('482913'), { signedText: body('111111') })).status, 401);
      assert.equal((await post(body('482913'), { ts: Math.floor(Date.now() / 1000) - 6 * 60 })).status, 401);
      assert.equal((await post(body('482913'), { ts: Math.floor(Date.now() / 1000) + 3 * 60 })).status, 401);
      assert.equal((await post(body('48291'))).status, 400);
      assert.equal((await post(body('482913', 'transfer'))).status, 400);
      assert.equal(H.sent.length, 0, 'nothing was sent');
    });

    test('a signed request is passed on as a secret message to the code group; the code is in no log', async () => {
      process.env.BUDGET_CODE_SECRET = CODE_SECRET;
      const r = await post(body('482913'));
      assert.equal(r.status, 200);
      assert.equal(r.data.ok, true);
      assert.equal(H.sent.length, 1);
      assert.equal(H.sent[0].target, process.env.OWNER_WHATSAPP_TARGET);
      assert.ok(H.sent[0].text.includes('*482913*'));
      assert.ok(H.sent[0].text.includes('Budget app login code'));
      assert.equal(H.sent[0].logText, '🔐 Budget app login code [code hidden]');
      const audits = await OwnerAudit.find({ action: 'budget-code-sent' }).lean();
      assert.equal(audits.length, 1);
      assert.equal(audits[0].detail.purpose, 'login');
      assert.ok(!JSON.stringify(audits).includes('482913'));

      assert.equal((await post(body('551177', 'set_password'))).status, 200);
      assert.ok(H.sent[1].text.includes('Budget app password code'));
      assert.ok(!H.sent[1].logText.includes('551177'));
    });

    test('at most 10 codes an hour', async () => {
      process.env.BUDGET_CODE_SECRET = CODE_SECRET;
      for (let i = 0; i < 10; i += 1) assert.equal((await post(body(String(100000 + i)))).status, 200);
      const r = await post(body('999999'));
      assert.equal(r.status, 429);
      assert.equal(H.sent.length, 10);
    });
  });
});
