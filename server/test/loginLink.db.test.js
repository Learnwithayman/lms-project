// 🔗 Row 60 (31 Dec 2026): a one-click login link from the admin (forgot password).
// - It logs the person in once: they choose a new password on it, and a second click does nothing.
// - It works for 48 hours only; a new link or a temporary password stops the older link.
// - Only students and teachers get one, and only the admin can make one (the route says allowRoles('admin')).
// WhatsApp is a fake here: nothing real is sent. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret';
const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };

const C = require('../controllers/passwordController');
const P = require('../utils/ownPassword');

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { statusCode: 200, status(s) { status = s; this.statusCode = s; return this; }, json(d) { data = d; return this; } };
  let error = null;
  await fn(req, res, (err) => { error = err; });
  return { status, data, error };
};
const secretOf = (url) => new URL(url).searchParams.get('t');

describe('🔗 a one-click login link', { skip: H.SKIP }, () => {
  let User;
  let admin;
  let omnia;

  before(async () => { await H.startDb(); User = require('../models/User'); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0;
    admin = await H.makeUser({ name: 'Admin Ayman', email: 'admin60@test.local', role: 'admin' });
    omnia = await H.makeUser({ name: 'Teacher Omnia', email: 'omnia60@test.local', role: 'teacher', teacherGroupId: 'https://chat.whatsapp.com/TESTteacherOmnia60' });
  });

  test('the link opens once: a new password is saved and they are logged in; a second click fails', async () => {
    const made = await run(C.link, { params: { id: String(omnia._id) }, body: { send: true }, user: admin });
    assert.equal(made.status, 200, JSON.stringify(made.data || made.error?.message));
    assert.match(made.data.url, /^https:\/\/lms\.learnwithayman\.com\/login-link\?t=/);
    assert.match(made.data.backupUrl, /workers\.dev\/login-link\?t=/);
    assert.equal(made.data.sent, true);
    assert.ok(sent[0].text.includes(made.data.url) && sent[0].text.includes('48 hours'));
    const t = secretOf(made.data.url);

    const saved = await User.findById(omnia._id);
    assert.notEqual(saved.loginLinkHash, t); // only a hash is kept

    const check = await run(C.linkCheck, { query: { t } });
    assert.equal(check.data.name, 'Teacher Omnia');

    const used = await run(C.linkUse, { body: { t, password: 'newpass60' } });
    assert.equal(used.status, 200, JSON.stringify(used.data || used.error?.message));
    assert.ok(used.data.token);
    assert.equal(used.data.role, 'teacher');
    const after1 = await User.findById(omnia._id);
    assert.ok(await bcrypt.compare('newpass60', after1.password));
    assert.equal(after1.passwordKind, 'own');

    const again = await run(C.linkUse, { body: { t, password: 'other60x' } });
    assert.ok(again.error, 'a second use must fail');
    assert.match(again.error.message, /expired or was already used/);
    assert.ok(await bcrypt.compare('newpass60', (await User.findById(omnia._id)).password));
  });

  test('a short password is refused and the link still works afterwards', async () => {
    const t = await P.makeLink(omnia);
    const short = await run(C.linkUse, { body: { t, password: '123' } });
    assert.match(short.error.message, /at least 6/);
    const ok = await run(C.linkUse, { body: { t, password: 'goodpass' } });
    assert.equal(ok.status, 200, ok.error?.message);
  });

  test('after 48 hours the link does not work', async () => {
    const made = Date.now() - 49 * 3600000;
    const t = await P.makeLink(omnia, made);
    const check = await run(C.linkCheck, { query: { t } });
    assert.match(check.error.message, /expired/);
  });

  test('a new link or a temporary password stops the older link', async () => {
    const first = await P.makeLink(omnia);
    await P.makeLink(omnia);
    assert.ok((await run(C.linkCheck, { query: { t: first } })).error);
    const second = await P.makeLink(omnia);
    await P.temporary(await User.findById(omnia._id));
    assert.ok((await run(C.linkCheck, { query: { t: second } })).error);
  });

  test('no link for an admin account', async () => {
    const r = await run(C.link, { params: { id: String(admin._id) }, body: {}, user: admin });
    assert.ok(r.error);
    assert.match(r.error.message, /only for students and teachers/);
  });
});
