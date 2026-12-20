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

  // 📧 Item 39 (18 Dec 2026): "do you want our newsletter?" on the trial form and the quizzes.
  // Subscribed / Not subscribed / Not asked. Everything collected before the question existed
  // counts as subscribed (Ayman's decision), and a real answer always beats an assumed one.
  test('three categories: a real answer always beats an assumed one, and the newest answer wins', async () => {
    const OLD = new Date('2026-12-01T10:00:00Z');   // before the question existed
    const NEW = new Date('2026-12-20T10:00:00Z');   // after it existed
    // mongoose keeps createdAt immutable, so move it with the raw driver to stand for an older row
    const at = async (Model, id, when) => Model.collection.updateOne({ _id: id }, { $set: { createdAt: when } });

    // never asked, but it was already on the list → counts as yes
    const older = await Lead.create({ fullName: 'Was Here Before', email: 'before@example.com', whatsappNumber: '+15550100201' });
    await at(Lead, older._id, OLD);
    // asked and ticked the box
    const yes = await Lead.create({ fullName: 'Said Yes', email: 'yes@example.com', whatsappNumber: '+15550100202', wantsNewsletter: true, newsletterAskedAt: NEW });
    await at(Lead, yes._id, NEW);
    // asked and left it unticked
    const no = await Lead.create({ fullName: 'Said No', email: 'no@example.com', whatsappNumber: '+15550100203', wantsNewsletter: false, newsletterAskedAt: NEW });
    await at(Lead, no._id, NEW);
    // came in after the question existed but answered nothing at all
    const quiet = await QuizResult.create({ email: 'quiet@example.com', quizId: 'quran', score: 1, total: 3 });
    await at(QuizResult, quiet._id, NEW);
    // a student never sees a form to tick, and is a customer
    await H.makeUser({ name: 'Real Student', email: 'student.login@test.local', role: 'student', personalEmail: 'student@example.com' });

    const r = await run(N.listEmails, {});
    const by = Object.fromEntries(r.data.emails.map((e) => [e.email, e]));
    assert.equal(by['before@example.com'].status, 'Subscribed');
    assert.equal(by['yes@example.com'].status, 'Subscribed');
    assert.equal(by['no@example.com'].status, 'Not subscribed');
    assert.equal(by['quiet@example.com'].status, 'Not asked');
    assert.equal(by['student@example.com'].status, 'Subscribed');

    // only the one who ticked it himself is marked as having chosen
    assert.equal(by['yes@example.com'].saidYesThemselves, true);
    assert.equal(by['before@example.com'].saidYesThemselves, false);
    assert.equal(r.data.byStatus.Subscribed, 3);
    assert.equal(r.data.byStatus['Not subscribed'], 1);
    assert.equal(r.data.byStatus['Not asked'], 1);
  });

  test('a no on one form beats being a student, until the same person later says yes', async () => {
    const EARLY = new Date('2026-12-20T10:00:00Z');
    const LATER = new Date('2026-12-22T10:00:00Z');

    // a student (counted in by default) who said NO under a quiz
    await H.makeUser({ name: 'Careful Parent', email: 'careful.login@test.local', role: 'student', personalEmail: 'careful@example.com' });
    await QuizResult.create({ email: 'careful@example.com', quizId: 'tajweed', score: 2, total: 3, wantsNewsletter: false, newsletterAskedAt: EARLY });

    let r = await run(N.listEmails, {});
    let row = r.data.emails.find((e) => e.email === 'careful@example.com');
    assert.equal(row.status, 'Not subscribed', 'an explicit no must beat being a student');

    // the same person later ticks yes on the trial form: the newest answer wins
    await Lead.create({ fullName: 'Careful Parent', email: 'careful@example.com', whatsappNumber: '+15550100204', wantsNewsletter: true, newsletterAskedAt: LATER });
    r = await run(N.listEmails, {});
    row = r.data.emails.find((e) => e.email === 'careful@example.com');
    assert.equal(row.status, 'Subscribed');

    // Remove still takes anyone off, whatever they ticked
    await run(N.removeEmail, { body: { email: 'careful@example.com' }, user: null });
    r = await run(N.listEmails, {});
    assert.equal(r.data.emails.find((e) => e.email === 'careful@example.com').removed, true);
    assert.equal(r.data.byStatus.Subscribed, 0, 'a removed email counts in no category');
  });

  // 📥 Item 38 (20 Dec 2026): bringing old addresses in from a file.
  test('import adds old addresses as a fifth source, and a dry run writes nothing', async () => {
    await Lead.create({ fullName: 'Known Already', email: 'known@example.com', whatsappNumber: '+15550100301' });

    const rows = [
      { email: 'Old.Payer@Example.com', name: 'Old Payer' },
      { email: 'another.old@example.com', name: '' },
      { email: 'known@example.com', name: 'Known Already' },
      { email: 'not-an-email', name: 'Rubbish' }
    ];

    // a dry run only counts; nothing is saved
    const dry = await run(N.importEmails, { body: { rows, dryRun: true } });
    assert.equal(dry.status, 200);
    assert.equal(dry.data.added, 2, 'two are new');
    assert.equal(dry.data.alreadyThere, 1, 'the lead is already known');
    assert.equal(dry.data.notAnEmail, 1, 'rubbish is skipped');
    let list = await run(N.listEmails, {});
    assert.equal(list.data.emails.some((e) => e.email === 'old.payer@example.com'), false, 'a dry run must not save');

    // the real thing
    const real = await run(N.importEmails, { body: { rows, note: 'PayPal invoice emails' } });
    assert.equal(real.data.added, 2);
    list = await run(N.listEmails, {});
    const old = list.data.emails.find((e) => e.email === 'old.payer@example.com');
    assert.ok(old, 'the imported address is on the list');
    assert.equal(old.name, 'Old Payer');
    assert.deepEqual(old.sources, ['Imported']);
    assert.equal(old.status, 'Subscribed', 'ticked as subscribed on import');
    assert.equal(old.saidYesThemselves, false, 'but it was never a real yes from them');
    assert.equal(list.data.bySource.Imported, 2);

    // importing the same file twice changes nothing
    const again = await run(N.importEmails, { body: { rows } });
    assert.equal(again.data.added, 0, 'nothing new the second time');
    list = await run(N.listEmails, {});
    assert.equal(list.data.emails.filter((e) => e.email === 'old.payer@example.com').length, 1, 'still one row');
  });

  test('an import never overrides somebody who said no, and can be brought in unsubscribed', async () => {
    // she ticked NO under a quiz, and her address also sits in the old PayPal file
    await QuizResult.create({ email: 'saidno@example.com', name: 'Said No', quizId: 'quran', score: 1, total: 3, wantsNewsletter: false, newsletterAskedAt: new Date() });
    await run(N.importEmails, { body: { rows: [{ email: 'saidno@example.com', name: 'Said No' }] } });
    let list = await run(N.listEmails, {});
    const her = list.data.emails.find((e) => e.email === 'saidno@example.com');
    assert.equal(her.status, 'Not subscribed', 'a real no beats an import every time');

    // a file Ayman is not sure about: brought in, but not subscribed
    await run(N.importEmails, { body: { rows: [{ email: 'unsure@example.com', name: 'Un Sure' }], countsAsSubscribed: false } });
    list = await run(N.listEmails, {});
    const u = list.data.emails.find((e) => e.email === 'unsure@example.com');
    assert.equal(u.status, 'Not asked', 'on the list, but out of Copy all and Download');

    // and an empty import is refused rather than silently doing nothing
    const empty = await run(N.importEmails, { body: { rows: [] } }).catch((e) => ({ threw: e }));
    assert.ok(empty.threw || empty.status === 400, 'an empty import is an error');
  });
});
