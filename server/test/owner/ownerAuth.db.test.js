// 💼 Item 10 (3 Dec 2026): owner login, WhatsApp codes, backup codes, the lock after wrong tries, the session limits,
// and owner / normal tokens never opening each other's routes. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');

describe('owner login and owner-only routes', { skip: H.SKIP }, () => {
  let api;
  let OwnerSession;
  let OwnerLoginCode;
  let makeBackupCodes;

  before(async () => {
    api = await H.serve();
    OwnerSession = require('../../models/owner/OwnerSession');
    OwnerLoginCode = require('../../models/owner/OwnerLoginCode');
    ({ makeBackupCodes } = require('../../utils/owner/ownerLogin'));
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

  test('password, then the WhatsApp code, gives an owner token; the code is never kept in plain text', async () => {
    await H.makeOwner();
    const start = await api.call('POST', '/api/owner/login/start', { body: { ...H.OWNER, email: 'OWNER@test.local' } });
    assert.equal(start.status, 200);
    assert.equal(start.data.sent, true);
    assert.equal(H.sent.length, 1);
    const code = H.lastCode();
    assert.match(code, /^\d{6}$/);
    assert.equal(H.sent[0].target, process.env.OWNER_WHATSAPP_TARGET);
    assert.ok(!H.sent[0].logText.includes(code), 'the log text must not contain the code');
    const saved = await OwnerLoginCode.findById(start.data.challengeId).lean();
    assert.ok(saved.codeHash && !saved.codeHash.includes(code));

    const verify = await api.call('POST', '/api/owner/login/verify', { body: { challengeId: start.data.challengeId, code } });
    assert.equal(verify.status, 200);
    assert.ok(verify.data.token);
    const me = await api.call('GET', '/api/owner/session', { token: verify.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.idleMinutes, 15);
  });

  test('a wrong password is refused, and 5 wrong tries lock the owner login for 15 minutes', async () => {
    await H.makeOwner();
    for (let i = 0; i < 5; i += 1) {
      const r = await api.call('POST', '/api/owner/login/start', { body: { email: H.OWNER.email, password: 'wrong-password' } });
      assert.equal(r.status, 401);
    }
    const locked = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    assert.equal(locked.status, 429);
    assert.equal(locked.data.code, 'LOCKED');
    assert.equal(H.sent.length, 0, 'no code is sent while locked');
  });

  test('a non-owner account cannot use the owner login', async () => {
    await H.makeUser({ email: 'admin@test.local', role: 'admin', password: 'admin-test-password' });
    const r = await api.call('POST', '/api/owner/login/start', { body: { email: 'admin@test.local', password: 'admin-test-password' } });
    assert.equal(r.status, 401);
  });

  test('a code works once, a wrong code is refused, and an old code has expired', async () => {
    await H.makeOwner();
    const start = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    const code = H.lastCode();
    const wrong = await api.call('POST', '/api/owner/login/verify', { body: { challengeId: start.data.challengeId, code: code === '000000' ? '111111' : '000000' } });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.data.code, 'WRONG_CODE');
    const ok = await api.call('POST', '/api/owner/login/verify', { body: { challengeId: start.data.challengeId, code } });
    assert.equal(ok.status, 200);
    const again = await api.call('POST', '/api/owner/login/verify', { body: { challengeId: start.data.challengeId, code } });
    assert.equal(again.status, 401);
    assert.equal(again.data.code, 'EXPIRED');

    const start2 = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    const code2 = H.lastCode();
    await OwnerLoginCode.updateOne({ _id: start2.data.challengeId }, { expiresAt: new Date(Date.now() - 1000) });
    const late = await api.call('POST', '/api/owner/login/verify', { body: { challengeId: start2.data.challengeId, code: code2 } });
    assert.equal(late.status, 401);
    assert.equal(late.data.code, 'EXPIRED');
  });

  test('asking again within a minute does not send a second code', async () => {
    await H.makeOwner();
    const a = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    const b = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    assert.equal(a.data.challengeId, b.data.challengeId);
    assert.equal(H.sent.length, 1);
  });

  test('each backup code works once', async () => {
    const owner = await H.makeOwner();
    const codes = await makeBackupCodes(owner._id, 10);
    assert.equal(new Set(codes).size, 10);
    const start = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    const ok = await api.call('POST', '/api/owner/login/verify', { body: { challengeId: start.data.challengeId, code: codes[0].toLowerCase() } });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.backupCodesLeft, 9);
    const start2 = await api.call('POST', '/api/owner/login/start', { body: H.OWNER });
    const reused = await api.call('POST', '/api/owner/login/verify', { body: { challengeId: start2.data.challengeId, code: codes[0] } });
    assert.equal(reused.status, 401);
  });

  test('owner routes refuse no token, a normal LMS token and an admin token', async () => {
    const admin = await H.makeUser({ email: 'admin@test.local', role: 'admin' });
    const student = await H.makeUser({ email: 'student@test.local', role: 'student' });
    for (const token of [undefined, H.normalToken(admin), H.normalToken(student), 'not-a-token']) {
      const r = await api.call('GET', '/api/owner/summary', { token });
      assert.equal(r.status, 401);
      assert.equal(r.data.code, 'OWNER_LOGIN');
    }
  });

  test('normal LMS routes refuse the owner token', async () => {
    await H.makeOwner();
    const token = await H.ownerLogin(api.call);
    const r = await api.call('GET', '/api/users/me', { token });
    assert.equal(r.status, 401);
  });

  test('the owner session ends after 15 minutes of no use, after 8 hours, and on log out', async () => {
    await H.makeOwner();
    const t1 = await H.ownerLogin(api.call);
    await OwnerSession.updateMany({}, { lastSeenAt: new Date(Date.now() - 16 * 60 * 1000) });
    const idle = await api.call('GET', '/api/owner/session', { token: t1 });
    assert.equal(idle.status, 401);
    assert.equal((await OwnerSession.findOne({}).lean()).endReason, 'idle');

    await OwnerSession.deleteMany({});
    const t2 = await H.ownerLogin(api.call);
    await OwnerSession.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    const max = await api.call('GET', '/api/owner/session', { token: t2 });
    assert.equal(max.status, 401);

    const t3 = await H.ownerLogin(api.call);
    assert.equal((await api.call('POST', '/api/owner/logout', { token: t3 })).status, 200);
    assert.equal((await api.call('GET', '/api/owner/session', { token: t3 })).status, 401);
  });

  test('the code group changes only after the test code sent to the new group is typed in', async () => {
    const N = require('../../utils/owner/notify');
    await H.makeOwner();
    const token = await H.ownerLogin(api.call);
    const bad = await api.call('POST', '/api/owner/settings/code-group/start', { token, body: { link: 'https://example.com/x' } });
    assert.equal(bad.status, 400);

    const newLink = 'https://chat.whatsapp.com/TESTonlyNewGroup22';
    const start = await api.call('POST', '/api/owner/settings/code-group/start', { token, body: { link: newLink } });
    assert.equal(start.status, 200);
    assert.equal(H.sent[H.sent.length - 1].target, newLink);
    const code = H.lastCode();
    assert.equal(await N.codeTarget(), process.env.OWNER_WHATSAPP_TARGET, 'not changed before the code is typed');

    const ok = await api.call('POST', '/api/owner/settings/code-group/confirm', { token, body: { challengeId: start.data.challengeId, code } });
    assert.equal(ok.status, 200);
    assert.equal(await N.codeTarget(), newLink);
    assert.equal(H.sent[H.sent.length - 1].target, process.env.OWNER_WHATSAPP_TARGET, 'the old group is told');
  });
});
