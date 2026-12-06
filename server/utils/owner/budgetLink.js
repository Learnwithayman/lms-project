// 💼 Item 10 Phase 4 (6 Dec 2026): THE LINK to Ayman's personal budget app (owner plan sections 3m and 6).
// - Each owner's pay and bonus is sent to the budget app after it is saved, signed with LWA_WEBHOOK_SECRET:
//   X-LWA-Timestamp (seconds) and X-LWA-Signature = HMAC-SHA256 of "timestamp.body" (hex). The budget app refuses
//   anything unsigned, wrongly signed, older than 5 minutes or from the future, and saves the same id only once.
// - What is sent: { id, kind, amount (cents), currency: 'USD', date: 'YYYY-MM-DD', month: 'YYYY-MM' }. Nothing else.
// - Sent at once; if it does not arrive, again after 1 minute, 5 minutes, 30 minutes, 2 hours and 6 hours, then
//   "Failed" until "Send again". A pay or bonus saved before the link was set up is sent once it is (voided ones never).
// - Nothing is sent until BUDGET_APP_URL and LWA_WEBHOOK_SECRET are both set on Render.
// - The other way: the budget app asks the LMS to send its WhatsApp login code, signed with its own secret
//   (BUDGET_CODE_SECRET); checkSigned below checks it (controllers/owner/budgetLinkController.js).

const crypto = require('crypto');
const axios = require('axios');
const OwnerPayout = require('../../models/owner/OwnerPayout');
const { dayIn } = require('./time');

const RETRY_MINUTES = [1, 5, 30, 120, 360];
const TRIES = RETRY_MINUTES.length + 1; // the first send + 5 more
const MAX_AGE_SEC = 5 * 60;             // a signed request older than this is refused
const FUTURE_SLACK_SEC = 60;            // "from the future": more than a minute ahead (the two servers' clocks differ a little)
const SEND_TIMEOUT_MS = 60 * 1000;      // the free Render plan can take about a minute to wake the budget app
const LEASE_MS = 2 * 60 * 1000;         // while one send is running, nothing else sends or voids that payout

const MIN_SECRET = 16;

// The address and secret from Render. on: both set (https, or a local address on a developer computer)
const configOf = (env = process.env) => {
  const url = String(env.BUDGET_APP_URL || '').trim().replace(/\/+$/, '');
  const secret = String(env.LWA_WEBHOOK_SECRET || '');
  const okUrl = /^https:\/\/[^\s/?#]+$/.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?$/.test(url);
  return { on: okUrl && secret.length >= MIN_SECRET, url, secret };
};
const isOn = () => configOf().on;

// HMAC-SHA256 of "timestamp.body", hex
const sign = (secret, timestamp, body) => crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

// A signed request from the budget app: { ok: true } or { ok: false, why }
const checkSigned = ({ secret, timestamp, signature, body, now = Date.now() }) => {
  if (!secret || String(secret).length < MIN_SECRET) return { ok: false, why: 'not set up' };
  const ts = String(timestamp || '');
  if (!/^\d{9,11}$/.test(ts)) return { ok: false, why: 'no time' };
  const age = Math.floor(now / 1000) - Number(ts);
  if (age > MAX_AGE_SEC) return { ok: false, why: 'too old' };
  if (age < -FUTURE_SLACK_SEC) return { ok: false, why: 'from the future' };
  const sig = String(signature || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sig)) return { ok: false, why: 'no signature' };
  const expected = Buffer.from(sign(secret, ts, String(body || '')), 'hex');
  if (!crypto.timingSafeEqual(expected, Buffer.from(sig, 'hex'))) return { ok: false, why: 'wrong signature' };
  return { ok: true };
};

// The exact text that is signed and sent
const bodyOf = (p) => JSON.stringify({
  id: p.eventId,
  kind: p.kind,
  amount: p.amountCents,
  currency: p.currency || 'USD',
  date: dayIn(p.paidAt),
  month: p.month
});

// The HTTP call (tests and the owner demo put their own here: the tests block axios)
let poster = (url, body, headers) => axios.post(url, body, {
  headers,
  timeout: SEND_TIMEOUT_MS,
  maxRedirects: 0,
  transformRequest: [(d) => d], // send the signed text exactly as it is
  validateStatus: () => true
}).then((r) => ({ status: r.status, data: r.data }));
const _setPoster = (fn) => { poster = fn; }; // tests and the owner demo only

const short = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);

// One try: { ok } or { ok: false, error } (the error is shown on the owner page; it never holds the secret)
const sendOnce = async (p, cfg) => {
  const body = bodyOf(p);
  const ts = String(Math.floor(Date.now() / 1000));
  try {
    const r = await poster(`${cfg.url}/api/webhooks/lms`, body, {
      'Content-Type': 'application/json',
      'X-LWA-Timestamp': ts,
      'X-LWA-Signature': sign(cfg.secret, ts, body)
    });
    if (r.status >= 200 && r.status < 300 && r.data && r.data.ok === true) return { ok: true };
    const said = r.data && typeof r.data.message === 'string' ? `: ${r.data.message}` : '';
    return { ok: false, error: short(`The budget app answered ${r.status}${said}`) };
  } catch (e) {
    if (e && (e.code === 'ECONNABORTED' || /timeout/i.test(String(e.message)))) return { ok: false, error: 'No answer from the budget app within a minute.' };
    return { ok: false, error: short(`Could not reach the budget app (${(e && (e.code || e.message)) || 'unknown error'}).`) };
  }
};

// Not being sent right now (or the send stopped more than LEASE_MS ago, e.g. the server restarted mid-send)
const notSending = (nowMs = Date.now()) => ({
  $or: [{ 'delivery.sendingSince': null }, { 'delivery.sendingSince': { $lt: new Date(nowMs - LEASE_MS) } }]
});
const isSending = (p, nowMs = Date.now()) => !!(p && p.delivery && p.delivery.sendingSince) && nowMs - new Date(p.delivery.sendingSince).getTime() < LEASE_MS;

// Due now: never sent (saved before the link was set up), or waiting with its next try due
const dueFilter = (now) => ({
  voidedAt: null,
  $and: [
    { $or: [{ 'delivery.status': { $in: ['not_sent', null] } }, { 'delivery.status': 'waiting', 'delivery.nextAttemptAt': { $lte: now } }, { 'delivery.status': 'waiting', 'delivery.nextAttemptAt': null }] },
    notSending()
  ]
});

// Take one due payout for this run (so two runs never send the same one at the same time)
const claimNext = (now) => OwnerPayout.findOneAndUpdate(
  dueFilter(now),
  { $set: { 'delivery.status': 'waiting', 'delivery.sendingSince': new Date(), 'delivery.lastAttemptAt': now } },
  { new: true, sort: { paidAt: 1, createdAt: 1 } }
).lean();

// Save how the try went: delivered, the next try, or failed after the last one
const saveResult = async (p, result, now) => {
  const tries = ((p.delivery && p.delivery.attempts) || 0) + 1;
  const set = { 'delivery.attempts': tries, 'delivery.sendingSince': null };
  if (result.ok) {
    Object.assign(set, { 'delivery.status': 'delivered', 'delivery.deliveredAt': now, 'delivery.nextAttemptAt': null, 'delivery.lastError': '' });
  } else if (tries < TRIES) {
    Object.assign(set, { 'delivery.status': 'waiting', 'delivery.nextAttemptAt': new Date(now.getTime() + RETRY_MINUTES[tries - 1] * 60 * 1000), 'delivery.lastError': result.error });
  } else {
    Object.assign(set, { 'delivery.status': 'failed', 'delivery.nextAttemptAt': null, 'delivery.lastError': result.error });
  }
  await OwnerPayout.updateOne({ _id: p._id }, { $set: set });
  return { tries, status: set['delivery.status'] };
};

// Send everything that is due (the every-minute job, and right after a pay or bonus is saved).
// One run at a time: a second call while one is running waits for that run.
let current = null;
const deliverDue = ({ now = null, limit = 20 } = {}) => {
  if (current) return current;
  const cfg = configOf();
  if (!cfg.on) return Promise.resolve({ delivered: 0, notYet: 0, skipped: 'the link is not set up' });
  current = (async () => {
    let delivered = 0;
    let notYet = 0;
    try {
      for (let i = 0; i < limit; i += 1) {
        const at = now || new Date();
        const p = await claimNext(at);
        if (!p) break;
        const result = await sendOnce(p, cfg);
        const saved = await saveResult(p, result, now || new Date());
        if (result.ok) delivered += 1;
        else {
          notYet += 1;
          console.warn(`💼 Budget app link: ${p.kind} for ${p.month} did not arrive (try ${saved.tries} of ${TRIES}): ${result.error}`);
        }
      }
      if (delivered) console.log(`💼 Budget app link: ${delivered} delivered`);
    } catch (e) {
      console.error('💼 Budget app link: the send job failed:', e.message);
    }
    return { delivered, notYet };
  })();
  return current.finally(() => { current = null; });
};

// Right after a pay or bonus is saved, or after "Send again" (not awaited: the owner page answers at once)
const deliverSoon = () => {
  if (!isOn()) return;
  setImmediate(() => { deliverDue().catch(() => {}); });
};

module.exports = {
  RETRY_MINUTES, TRIES, MAX_AGE_SEC, LEASE_MS,
  configOf, isOn, sign, checkSigned, bodyOf, sendOnce, notSending, isSending, deliverDue, deliverSoon, _setPoster
};
