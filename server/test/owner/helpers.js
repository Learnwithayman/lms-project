// 💼 Item 10 (3 Dec 2026): helpers for the owner tests that need a database.
// - The database is an in-memory MongoDB on this computer only (the test-only package mongodb-memory-server-core).
//   Without that package these tests are skipped; the money and maths tests still run.
// - The real .env is never loaded: test values only. Network calls through axios are blocked, so no real WhatsApp
//   message is sent and PayPal is never called. WhatsApp codes are caught by a fake sender.

process.env.JWT_SECRET = 'owner-tests-only-secret';
process.env.OWNER_WHATSAPP_TARGET = 'https://chat.whatsapp.com/TESTonlyCodeGroup1';
delete process.env.MONGO_URI;
delete process.env.PAYPAL_CLIENT_ID;
delete process.env.PAYPAL_CLIENT_SECRET;
delete process.env.BUDGET_APP_URL; // Phase 4: the link to the budget app is off unless a test turns it on
delete process.env.LWA_WEBHOOK_SECRET;
delete process.env.BUDGET_CODE_SECRET;

const axios = require('axios');
const blocked = async () => { throw new Error('Network calls are blocked in the tests.'); };
['get', 'post', 'put', 'patch', 'delete', 'request'].forEach((m) => { axios[m] = blocked; });

const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

let MMS = null;
try {
  MMS = require('mongodb-memory-server-core'); // eslint-disable-line global-require
} catch (e) {
  MMS = null;
}
const SKIP = MMS ? false : 'needs the test database package (mongodb-memory-server-core), not installed yet';

// Always this MongoDB version: the one file approved for the tests (3 Dec: mongodb-windows-x86_64-7.0.14.zip, ~620 MB,
// downloaded once into C:\Users\Ayman\.cache\mongodb-binaries). Never downloaded on Render: only the tests start it.
const MONGO_VERSION = '7.0.14';

let mongod = null;
const startDb = async () => {
  mongod = await MMS.MongoMemoryServer.create({ binary: { version: MONGO_VERSION, checkMD5: true } });
  await mongoose.connect(mongod.getUri(), { dbName: 'owner_tests' });
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init())); // unique indexes are part of the rules
};
const stopDb = async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  mongod = null;
};
const clearDb = async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
};

// The WhatsApp codes: caught here instead of being sent
const N = require('../../utils/owner/notify');
const sent = [];
N._setSender((target, text, logText) => {
  sent.push({ target, text, logText });
  return Promise.resolve(true);
});
const lastCode = () => {
  const m = sent.length ? /\*(\d{6})\*/.exec(sent[sent.length - 1].text) : null;
  return m ? m[1] : null;
};

// The owner routes, plus the normal user routes these tests need (same middleware as routes/userRoutes.js)
const makeApp = () => {
  const U = require('../../controllers/userController');
  const { protect } = require('../../middleware/authMiddleware');
  const { allowRoles } = require('../../middleware/roleMiddleware');
  const users = express.Router();
  users.post('/', protect, allowRoles('admin'), U.registerUser);
  users.get('/', protect, allowRoles('admin'), U.getAllUsers);
  users.post('/login', U.loginUser);
  users.get('/me', protect, U.getMe);
  users.put('/:id', protect, allowRoles('admin'), U.updateUserProfile);
  users.delete('/:id', protect, allowRoles('admin'), U.deleteUser);

  const app = express();
  app.use('/api/budget-link', require('../../routes/budgetLinkRoutes')); // before express.json(), as in server.js
  app.use(express.json());
  app.use('/api/users', users);
  app.use('/api/owner', require('../../routes/ownerRoutes'));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    res.status(res.statusCode >= 400 ? res.statusCode : 500).json({ message: err.message });
  });
  return app;
};

// Start the app on a free local port; call(method, path, {token, body}) → {status, data}
const serve = async () => {
  const app = makeApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { token, body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    return { status: res.status, data };
  };
  return { call, base, close: () => new Promise((resolve) => server.close(resolve)) };
};

const User = require('../../models/User');

const OWNER = { email: 'owner@test.local', password: 'owner-test-password-1' };
const makeOwner = () => User.create({ name: 'Owner', email: OWNER.email, password: OWNER.password, role: 'owner' });
const makeUser = (fields) => User.create({ name: 'Test user', password: 'user-test-password-1', ...fields });
const normalToken = (user) => jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '30d' });

// Full owner login (password, then the WhatsApp code) → owner token
const ownerLogin = async (call) => {
  const start = await call('POST', '/api/owner/login/start', { body: OWNER });
  if (start.status !== 200) throw new Error(`login start: ${start.status} ${start.data && start.data.message}`);
  const verify = await call('POST', '/api/owner/login/verify', { body: { challengeId: start.data.challengeId, code: lastCode() } });
  if (verify.status !== 200) throw new Error(`login verify: ${verify.status} ${verify.data && verify.data.message}`);
  return verify.data.token;
};

module.exports = { SKIP, startDb, stopDb, clearDb, sent, lastCode, serve, OWNER, makeOwner, makeUser, normalToken, ownerLogin };
