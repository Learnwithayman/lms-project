// 💼 Item 10 (4 Dec 2026): the easier owner start. scripts/ownerSetup.js makes the owner account (a password nobody
// knows) and opens "Set your password" for 48 hours; the new password is saved only after the WhatsApp code; then it
// closes. With no code group saved and none on Render, owner codes go to the admin WhatsApp group.
// (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');

describe('owner "Set your password"', { skip: H.SKIP }, () => {
  let api;
  let L;
  let N;
  let User;
  let OwnerSettings;

  const EMAIL = 'new-owner@test.local';
  const NEW_PASSWORD = 'my-new-owner-password-1';
  const wrongCode = (code) => (code === '000000' ? '111111' : '000000');

  before(async () => {
    api = await H.serve();
    L = require('../../utils/owner/ownerLogin');
    N = require('../../utils/owner/notify');
    User = require('../../models/User');
    OwnerSettings = require('../../models/owner/OwnerSettings');
    await H.startDb();
  });
  after(async () => {
    await api.close();
    await H.stopDb();
  });
  beforeEach(async () => {
    await H.clearDb();
    H.sent.length = 0;
  });

  test('the setup makes the owner account with a password nobody knows and opens "Set your password" for 48 hours', async () => {
    const r = await L.openPasswordSetup({ email: 'New-Owner@test.local' });
    assert.equal(r.created, true);
    const owners = await User.find({ role: 'owner' }).lean();
    assert.equal(owners.length, 1);
    assert.equal(owners[0].email, EMAIL);
    const hours = (r.until.getTime() - Date.now()) / 3600000;
    assert.ok(hours > 47.9 && hours <= 48, `open for 48 hours (got ${hours})`);
    const login = await api.call('POST', '/api/owner/login/start', { body: { email: EMAIL, password: NEW_PASSWORD } });
    assert.equal(login.status, 401, 'no password works before one is set');
    assert.equal(H.sent.length, 0);
  });

  test('the new password is saved only after the WhatsApp code; then the owner is logged in and it closes', async () => {
    await L.openPasswordSetup({ email: EMAIL });
    const short = await api.call('POST', '/api/owner/set-password/start', { body: { email: EMAIL, password: 'too-short' } });
    assert.equal(short.status, 400);
    assert.equal(H.sent.length, 0);

    const start = await api.call('POST', '/api/owner/set-password/start', { body: { email: EMAIL, password: NEW_PASSWORD } });
    assert.equal(start.status, 200);
    assert.equal(start.data.sent, true);
    const code = H.lastCode();
    assert.match(code, /^\d{6}$/);
    assert.ok(!H.sent[H.sent.length - 1].logText.includes(code), 'the log text must not contain the code');

    const wrong = await api.call('POST', '/api/owner/set-password/verify', { body: { challengeId: start.data.challengeId, code: wrongCode(code), password: NEW_PASSWORD } });
    assert.equal(wrong.status, 401);
    const notYet = await api.call('POST', '/api/owner/login/start', { body: { email: EMAIL, password: NEW_PASSWORD } });
    assert.equal(notYet.status, 401, 'nothing is saved before the right code');

    const verify = await api.call('POST', '/api/owner/set-password/verify', { body: { challengeId: start.data.challengeId, code, password: NEW_PASSWORD } });
    assert.equal(verify.status, 200);
    assert.ok(verify.data.token);
    const me = await api.call('GET', '/api/owner/session', { token: verify.data.token });
    assert.equal(me.status, 200);

    assert.equal((await OwnerSettings.findOne({ key: 'main' }).lean()).passwordSetupUntil, null, 'closed after use');
    const again = await api.call('POST', '/api/owner/set-password/start', { body: { email: EMAIL, password: 'another-password-123' } });
    assert.equal(again.status, 401);

    const login = await api.call('POST', '/api/owner/login/start', { body: { email: EMAIL, password: NEW_PASSWORD } });
    assert.equal(login.status, 200, 'the normal login works with the new password');
  });

  test('refused when it is not open, for another email, or after 48 hours; no code is sent', async () => {
    await H.makeOwner(); // an owner made the old way: nothing is open
    const notOpen = await api.call('POST', '/api/owner/set-password/start', { body: { email: H.OWNER.email, password: NEW_PASSWORD } });
    assert.equal(notOpen.status, 401);

    await L.openPasswordSetup({ email: H.OWNER.email }); // e.g. a forgotten password: reopened for the same email
    const otherEmail = await api.call('POST', '/api/owner/set-password/start', { body: { email: 'someone-else@test.local', password: NEW_PASSWORD } });
    assert.equal(otherEmail.status, 401);

    await OwnerSettings.updateOne({ key: 'main' }, { passwordSetupUntil: new Date(Date.now() - 1000) });
    const late = await api.call('POST', '/api/owner/set-password/start', { body: { email: H.OWNER.email, password: NEW_PASSWORD } });
    assert.equal(late.status, 401);
    assert.equal(H.sent.length, 0, 'no code is sent');
  });

  test('the setup never makes a second owner and never takes an email used by another LMS account', async () => {
    await H.makeUser({ email: 'teacher@test.local', role: 'teacher' });
    await assert.rejects(L.openPasswordSetup({ email: 'Teacher@test.local' }), /already uses this email/);
    assert.equal(await User.countDocuments({ role: 'owner' }), 0);
    await assert.rejects(L.openPasswordSetup({ email: 'not-an-email' }), /does not look like an email/);

    await L.openPasswordSetup({ email: EMAIL });
    await assert.rejects(L.openPasswordSetup({ email: 'other-owner@test.local' }), /already exists with another email/);
    assert.equal(await User.countDocuments({ role: 'owner' }), 1);
  });

  test('a reopened setup keeps the old password until the code is typed, and a new password ends older owner logins', async () => {
    await H.makeOwner();
    const oldToken = await H.ownerLogin(api.call);
    await L.openPasswordSetup({ email: H.OWNER.email });

    const stillOld = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    assert.equal(stillOld.status, 200, 'the old password works until the new one is saved');

    const start = await api.call('POST', '/api/owner/set-password/start', { body: { email: H.OWNER.email, password: NEW_PASSWORD } });
    assert.equal(start.status, 200);
    const verify = await api.call('POST', '/api/owner/set-password/verify', { body: { challengeId: start.data.challengeId, code: H.lastCode(), password: NEW_PASSWORD } });
    assert.equal(verify.status, 200);

    const old = await api.call('GET', '/api/owner/session', { token: oldToken });
    assert.equal(old.status, 401, 'the older login has ended');
    const oldPassword = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    assert.equal(oldPassword.status, 401, 'the old password no longer works');
  });

  test('with no code group saved and none on Render, owner codes go to the admin WhatsApp group (Settings says so)', async () => {
    const savedTarget = process.env.OWNER_WHATSAPP_TARGET;
    const savedAdmin = process.env.ADMIN_WHATSAPP_NUMBER;
    delete process.env.OWNER_WHATSAPP_TARGET;
    process.env.ADMIN_WHATSAPP_NUMBER = 'https://chat.whatsapp.com/TESTonlyAdminGroup1';
    try {
      assert.equal(await N.codeTarget(), 'https://chat.whatsapp.com/TESTonlyAdminGroup1');
      await L.openPasswordSetup({ email: EMAIL });
      const start = await api.call('POST', '/api/owner/set-password/start', { body: { email: EMAIL, password: NEW_PASSWORD } });
      assert.equal(start.status, 200);
      assert.equal(H.sent[H.sent.length - 1].target, 'https://chat.whatsapp.com/TESTonlyAdminGroup1');
      const verify = await api.call('POST', '/api/owner/set-password/verify', { body: { challengeId: start.data.challengeId, code: H.lastCode(), password: NEW_PASSWORD } });
      assert.equal(verify.status, 200);
      const settings = await api.call('GET', '/api/owner/settings', { token: verify.data.token });
      assert.equal(settings.status, 200);
      assert.equal(settings.data.codeGroup.from, 'admin');
      assert.equal(settings.data.codeGroup.set, true);
      assert.ok(!settings.data.codeGroup.link.includes('TESTonlyAdminGroup1'), 'the link is shown masked');
    } finally {
      process.env.OWNER_WHATSAPP_TARGET = savedTarget;
      if (savedAdmin === undefined) delete process.env.ADMIN_WHATSAPP_NUMBER;
      else process.env.ADMIN_WHATSAPP_NUMBER = savedAdmin;
    }
  });
});
