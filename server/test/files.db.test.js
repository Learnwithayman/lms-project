// 📎 Item 47 step 3 (25 Dec 2026): files in Google Drive: who may save, open and delete, what is refused, and Google not
// answering. Google Drive is a made-up one here: nothing is sent to the real "LMS files". (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');
const Store = require('../utils/fileStore');

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const PDF = Buffer.from('%PDF-1.4\nmade-up file for the test');
const googleError = (status, reason) => Object.assign(new Error(`Google ${status} (test)`), { response: { status, data: { error: { errors: [{ reason }] } } } });

// A small made-up Google Drive
const makeDrive = () => {
  const items = new Map();
  const d = { items, fail: null, cut: false, calls: 0 };
  const inBin = (x) => !!x && (x.trashed || inBin(items.get(x.parent)));
  const step = (what) => { d.calls += 1; if (d.fail && d.fail.on === what) throw d.fail.error; };
  d.files = {
    list: async ({ q }) => {
      step('list');
      const mark = /value='([^']+)'/.exec(q)[1];
      const parent = /'([^']+)' in parents/.exec(q)[1];
      return { data: { files: [...items.values()].filter((x) => x.mark === mark && x.parent === parent && !inBin(x)).map((x) => ({ id: x.id })) } };
    },
    create: async ({ requestBody: r, media }) => {
      step(media ? 'save' : 'folder');
      const bytes = []; if (media) for await (const c of media.body) bytes.push(c);
      const data = d.cut ? Buffer.concat(bytes).subarray(0, 10) : Buffer.concat(bytes);
      const x = { id: `drive${items.size + 1}`, name: r.name, parent: r.parents[0], mark: r.appProperties.lmsFolder, folder: !media, data, trashed: false };
      items.set(x.id, x);
      return { data: { id: x.id, size: String(data.length), trashed: inBin(x) } };
    },
    get: async ({ fileId }) => {
      step('read');
      if (!items.has(fileId)) throw googleError(404, 'notFound');
      return { data: new Uint8Array(items.get(fileId).data).buffer };
    },
    update: async ({ fileId }) => { step('bin'); if (!items.has(fileId)) throw googleError(404, 'notFound'); items.get(fileId).trashed = true; return { data: {} }; }
  };
  d.drives = { get: async () => { step('drive'); return { data: { name: 'LMS files', capabilities: { canAddChildren: true } } }; } };
  d.saved = () => [...items.values()].filter((x) => !x.folder && !inBin(x));
  d.folders = () => [...items.values()].filter((x) => x.folder && !inBin(x)).map((x) => x.name);
  return d;
};

describe('📎 Files in Google Drive', { skip: H.SKIP }, () => {
  let User; let StoredFile; let drive;
  let server; let base;
  let admin; let teacher; let family; let tester; let owner;
  const call = async (user, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { ...(body ? { 'Content-Type': 'image/jpeg' } : {}), ...(user ? { Authorization: `Bearer ${H.normalToken(user)}` } : {}) }, body });
    const raw = Buffer.from(await res.arrayBuffer());
    let data = null; try { data = JSON.parse(raw); } catch (e) { data = null; }
    return { status: res.status, data, raw, headers: res.headers };
  };
  const send = (user, body = JPG) => call(user, 'POST', '/api/files', body);

  before(async () => {
    User = require('../models/User'); StoredFile = require('../models/StoredFile');
    await H.startDb();
    const app = express();
    app.use(express.json());
    app.use('/api/files', require('../routes/fileRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    drive = makeDrive(); Store._setDrive(drive);
    admin = await H.makeUser({ name: 'Boss Admin', email: 'admin@test.local', role: 'admin' });
    teacher = await H.makeUser({ name: 'Omar Teacher', email: 'omar@test.local', role: 'teacher' });
    family = await H.makeUser({ name: 'Nour Family', email: 'nour@test.local', role: 'student' });
    tester = await H.makeUser({ name: 'Zzfirst Zzlast', email: 'zz@test.local', role: 'student' });
    owner = await H.makeOwner();
    await F.addTestStudent(tester._id);
  });

  test('before the launch a family, a teacher, an owner and a visitor get nothing', async () => {
    const id = (await send(tester)).data.file.id;
    const before = drive.calls;
    for (const [user, code] of [[family, 404], [teacher, 404], [owner, 404], [null, 401]]) {
      assert.equal((await send(user)).status, code);
      assert.equal((await call(user, 'GET', '/api/files')).status, code);
      assert.equal((await call(user, 'GET', '/api/files/status')).status, code);
      assert.equal((await call(user, 'DELETE', `/api/files/${id}`)).status, code);
    }
    assert.equal((await call(tester, 'GET', '/api/files/status')).status, 403);
    assert.equal(drive.calls, before); // Google was never asked
  });

  test('save, see, open, delete: the same bytes come back, in the student\'s folder of the month', async () => {
    for (const [body, type] of [[JPG, 'image/jpeg'], [PDF, 'application/pdf']]) {
      const { status, data } = await send(tester, body);
      assert.equal(status, 201);
      assert.equal(data.file.type, type);
      const opened = await call(null, 'GET', data.file.open);
      assert.deepEqual([opened.status, opened.headers.get('content-type'), opened.headers.get('cache-control'), opened.headers.get('x-content-type-options')], [200, type, 'private, no-store', 'nosniff']);
      assert.ok(opened.raw.equals(body));
    }
    const month = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).slice(0, 7);
    assert.deepEqual(drive.folders(), ['Zzfirst Zzlast', month]); // made once
    const { files } = (await call(tester, 'GET', '/api/files')).data;
    assert.equal(files.length, 2);
    assert.equal((await call(tester, 'DELETE', `/api/files/${files[0].id}`)).status, 200);
    assert.equal((await call(null, 'GET', files[0].open)).status, 404); // an old link too
    assert.equal((await call(tester, 'GET', '/api/files')).data.files.length, 1);
    assert.equal(drive.saved().length, 1);
    assert.equal((await call(tester, 'DELETE', `/api/files/${files[0].id}`)).status, 404);
  });

  test('nobody opens or deletes a file of someone else; the admin sees all', async () => {
    const other = await H.makeUser({ name: 'Yyfirst Yylast', email: 'yy@test.local', role: 'student' });
    await F.addTestStudent(other._id);
    const mine = (await send(tester)).data.file;
    const theirs = (await send(other)).data.file;
    assert.deepEqual((await call(other, 'GET', '/api/files')).data.files.map((f) => f.id), [theirs.id]);
    assert.equal((await call(other, 'DELETE', `/api/files/${mine.id}`)).status, 404);
    assert.equal((await call(other, 'DELETE', '/api/files/not-an-id')).status, 404);
    const key = theirs.open.split('?t=')[1];
    const sign = (what, options) => jwt.sign(what, process.env.JWT_SECRET, options);
    for (const t of [key, '', 'x', H.normalToken(other), sign({ openFile: mine.id }, { expiresIn: -5 }), jwt.sign({ openFile: mine.id }, 'another secret')]) {
      const r = await call(null, 'GET', `/api/files/${mine.id}/open?t=${t}`);
      assert.equal(r.status, 403);
      assert.match(r.raw.toString(), /expired/);
    }
    assert.equal((await call(other, 'GET', `/api/files?t=${key}`)).data.files.length, 1);
    const all = (await call(admin, 'GET', '/api/files')).data;
    assert.deepEqual(all.files.map((f) => f.whose).sort(), ['Yyfirst Yylast', 'Zzfirst Zzlast']);
    assert.equal((await call(admin, 'DELETE', `/api/files/${mine.id}`)).status, 200);
    assert.deepEqual((await call(admin, 'GET', '/api/files/status')).data, { connected: true, files: 1, bytes: JPG.length });
  });

  test('a wrong type, a renamed file, an empty one and one over 10 MB are refused; just under 10 MB is fine', async () => {
    for (const body of ['<html><script>alert(1)</script></html>', 'MZ made-up program file', Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(50)]), Buffer.from([0xff, 0xd8])]) {
      const r = await send(tester, body);
      assert.equal(r.status, 400);
      assert.match(r.data.message, /Only photos/);
    }
    assert.equal((await send(tester, Buffer.alloc(0))).status, 400);
    const big = await send(tester, Buffer.concat([JPG, Buffer.alloc(10 * 1024 * 1024)]));
    assert.equal(big.status, 413);
    assert.match(big.data.message, /bigger than 10 MB/);
    assert.deepEqual([drive.items.size, await StoredFile.countDocuments()], [0, 0]);
    assert.equal((await send(tester, Buffer.concat([JPG, Buffer.alloc(10 * 1024 * 1024 - JPG.length)]))).status, 201);
  });

  test('Google not answering, full, or keeping half a file: a clear message and nothing counted as saved', async () => {
    for (const on of ['list', 'folder', 'save']) {
      drive.fail = { on, error: new Error('timeout (test)') };
      const r = await send(tester);
      assert.equal(r.status, 503);
      assert.match(r.data.message, /NOT saved/);
      drive.fail = null; drive.items.clear(); Store._setDrive(drive);
    }
    drive.fail = { on: 'save', error: googleError(403, 'storageQuotaExceeded') };
    assert.match((await send(tester)).data.message, /full/);
    drive.fail = null;
    drive.cut = true;
    assert.equal((await send(tester)).status, 503);
    assert.equal(drive.saved().length, 0); // the half file is in the bin
    drive.cut = false;
    assert.equal(await StoredFile.countDocuments(), 0);
    assert.equal((await send(tester)).status, 201); // "Try again" works

    const { files } = (await call(tester, 'GET', '/api/files')).data;
    drive.fail = { on: 'bin', error: new Error('timeout (test)') };
    assert.match((await call(tester, 'DELETE', `/api/files/${files[0].id}`)).data.message, /NOT deleted/);
    assert.equal((await call(tester, 'GET', '/api/files')).data.files.length, 1);
    drive.fail = { on: 'read', error: new Error('timeout (test)') };
    assert.equal((await call(null, 'GET', files[0].open)).status, 503);
    drive.fail = { on: 'drive', error: new Error('timeout (test)') };
    assert.equal((await call(admin, 'GET', '/api/files/status')).data.connected, false);
  });

  test('the list cannot be written: the file goes to the bin, never kept in secret', async () => {
    const old = StoredFile.create;
    StoredFile.create = async () => { throw new Error('database down (test)'); };
    try { assert.equal((await send(tester)).status, 500); } finally { StoredFile.create = old; }
    assert.equal(drive.saved().length, 0);
  });

  test('a folder deleted by hand is made again; a file deleted by hand can still be taken off the list', async () => {
    await send(tester);
    [...drive.items.values()].find((x) => x.folder).trashed = true;
    const again = await send(tester);
    assert.equal(again.status, 201);
    assert.equal(drive.saved().length, 1);
    drive.items.clear();
    const third = await send(tester); // folders gone for good
    assert.equal(third.status, 201);
    assert.equal((await call(null, 'GET', again.data.file.open)).status, 404);
    assert.equal((await call(tester, 'DELETE', `/api/files/${again.data.file.id}`)).status, 200);
  });

  test('five photos sent together share one folder', async () => {
    const all = await Promise.all([1, 2, 3, 4, 5].map(() => send(tester)));
    assert.deepEqual(all.map((r) => r.status), [201, 201, 201, 201, 201]);
    assert.equal(drive.folders().length, 2);
    Store._setDrive(drive); // the server restarts: the same folders are found again
    await send(tester);
    assert.equal(drive.folders().length, 2);
  });
});
