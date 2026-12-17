// 📧 Item 38 (17 Dec 2026): the Newsletter emails list. One row per real email from students' Personal
// email, the free-trial form, the website quizzes and PayPal payers; LMS login emails are never listed;
// Remove keeps an email off, Put back returns it. Enroll copies the trial-form email. (In-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');
const N = require('../controllers/newsletterController');

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  await new Promise((resolve, reject) => { const out = fn(req, res, (e) => (e ? reject(e) : resolve())); Promise.resolve(out).then(resolve, reject); });
  return { status, data };
};

describe('📧 Newsletter emails', { skip: H.SKIP }, () => {
  let Lead; let QuizResult; let PaypalTxn;
  before(async () => {
    await H.startDb();
    Lead = require('../models/Lead');
    QuizResult = require('../models/QuizResult');
    PaypalTxn = require('../models/owner/PaypalTxn');
  });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => { await H.clearDb(); });

  test('one row per email from every source, no login emails, Remove and Put back', async () => {
    await H.makeUser({ name: 'Adam Kid', email: 'adam.login@test.local', role: 'student', personalEmail: 'Family.One@Example.com' });
    await H.makeUser({ name: 'No Personal', email: 'nopersonal.login@test.local', role: 'student' });
    await Lead.create({ fullName: 'Family One', email: 'family.one@example.com', whatsappNumber: '+15550100111' });
    await Lead.create({ fullName: 'Trial Only', email: 'trial.only@example.com', whatsappNumber: '+15550100112' });
    await QuizResult.create({ email: 'quiz.person@example.com', name: 'Quiz Person', quizId: 'quran', score: 2, total: 3 });
    await QuizResult.create({ email: 'quiz.person@example.com', quizId: 'arabic', score: 3, total: 3 });
    await QuizResult.create({ email: 'not-an-email', quizId: 'arabic' });
    await PaypalTxn.create({ txnId: 'T1', date: new Date(), month: '2026-12', kind: 'payment', grossCents: 5000, netCents: 4800, currency: 'USD', payerEmail: 'payer@example.com', payerName: 'Pay Er' });
    await PaypalTxn.create({ txnId: 'T2', date: new Date(), month: '2026-12', kind: 'refund', grossCents: -5000, netCents: -5000, currency: 'USD', payerEmail: 'refund.only@example.com' });

    let r = await run(N.listEmails, {});
    assert.equal(r.status, 200);
    const by = Object.fromEntries(r.data.emails.map((e) => [e.email, e]));
    assert.deepEqual(Object.keys(by).sort(), ['family.one@example.com', 'payer@example.com', 'quiz.person@example.com', 'trial.only@example.com']);
    assert.deepEqual(by['family.one@example.com'].sources.sort(), ['Free-trial form', 'Student']);
    assert.equal(by['payer@example.com'].name, 'Pay Er');
    assert.equal(r.data.active, 4);
    assert.ok(!JSON.stringify(r.data).includes('login@test.local'));
    assert.ok(!JSON.stringify(r.data).includes('5000'));

    await run(N.removeEmail, { body: { email: 'Trial.Only@example.com' }, user: null });
    r = await run(N.listEmails, {});
    assert.equal(r.data.active, 3);
    assert.equal(r.data.removed, 1);
    assert.equal(r.data.emails.find((e) => e.email === 'trial.only@example.com').removed, true);

    await run(N.restoreEmail, { body: { email: 'trial.only@example.com' } });
    r = await run(N.listEmails, {});
    assert.equal(r.data.active, 4);

    await assert.rejects(() => run(N.removeEmail, { body: { email: 'nope' } }));
  });
});
