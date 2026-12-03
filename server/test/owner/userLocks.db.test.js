// 💼 Item 10 (3 Dec 2026): the locks added to the normal user routes. The normal login refuses the owner account,
// and admins cannot list, create, edit or delete the owner account, or make anyone owner. (Needs the test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');

describe('the owner account is out of reach of the normal LMS', { skip: H.SKIP }, () => {
  let api;
  let User;
  let owner;
  let admin;
  let adminToken;

  before(async () => {
    api = await H.serve();
    User = require('../../models/User');
    await H.startDb();
  });
  after(async () => {
    await api.close();
    await H.stopDb();
  });
  beforeEach(async () => {
    await H.clearDb();
    owner = await H.makeOwner();
    admin = await H.makeUser({ email: 'admin@test.local', role: 'admin' });
    adminToken = H.normalToken(admin);
  });

  test('the normal login refuses the owner account (no 30-day token)', async () => {
    const r = await api.call('POST', '/api/users/login', { body: H.OWNER });
    assert.equal(r.status, 403);
    assert.equal(r.data.token, undefined);
  });

  test('the admin user list leaves the owner account out', async () => {
    const r = await api.call('GET', '/api/users', { token: adminToken });
    assert.equal(r.status, 200);
    assert.ok(r.data.some((u) => u.email === 'admin@test.local'));
    assert.ok(!r.data.some((u) => u.role === 'owner'));
  });

  test('an admin cannot create an owner account', async () => {
    const r = await api.call('POST', '/api/users', { token: adminToken, body: { name: 'X', email: 'x@test.local', password: 'x-password-123', role: 'owner' } });
    assert.equal(r.status, 403);
    assert.equal(await User.countDocuments({ role: 'owner' }), 1);
  });

  test('an admin cannot edit the owner account or make someone owner; other edits still work', async () => {
    const editOwner = await api.call('PUT', `/api/users/${owner._id}`, { token: adminToken, body: { name: 'Changed', password: 'new-password-123' } });
    assert.equal(editOwner.status, 403);
    const teacher = await H.makeUser({ email: 'teacher@test.local', role: 'teacher' });
    const promote = await api.call('PUT', `/api/users/${teacher._id}`, { token: adminToken, body: { role: 'owner' } });
    assert.equal(promote.status, 403);
    assert.equal((await User.findById(teacher._id).lean()).role, 'teacher');
    const rename = await api.call('PUT', `/api/users/${teacher._id}`, { token: adminToken, body: { name: 'New name' } });
    assert.equal(rename.status, 200);
    const fresh = await User.findById(owner._id).lean();
    assert.equal(fresh.name, 'Owner');
  });

  test('an admin cannot delete the owner account', async () => {
    const r = await api.call('DELETE', `/api/users/${owner._id}`, { token: adminToken });
    assert.equal(r.status, 403);
    assert.ok(await User.exists({ _id: owner._id }));
  });
});
