// 🏅 Row 48 (24 Dec 2026): certificates of appreciation. A teacher issues one only to their own students; both
// languages are made; the family group gets both links; the admin group gets a heads-up; the admin posts it
// (Meta is faked here: no real post). The pictures are really drawn. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');

const sent = [];
const W = require('../utils/whatsappBot');
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };

const Meta = require('../utils/metaPost');
const posted = [];
Meta.postFacebook = async (urls, caption) => { posted.push({ where: 'fb', urls, caption }); return 'fb_1'; };
Meta.postInstagram = async (urls, caption) => { posted.push({ where: 'ig', urls, caption }); return 'ig_1'; };

const C = require('../controllers/certificateController');

const FAMILY = 'https://chat.whatsapp.com/TESTfamilyNour12';
const ADMIN = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

const run = async (fn, req) => {
  let status = 200;
  let data = null;
  let headers = {};
  const res = {
    status(s) { status = s; return this; },
    json(d) { data = d; return this; },
    send(d) { data = d; return this; },
    set(k, v) { headers[k] = v; return this; }
  };
  await fn({ params: {}, query: {}, body: {}, ...req }, res);
  return { status, data, headers };
};

describe('🏅 Certificates of appreciation', { skip: H.SKIP }, () => {
  let sara; let nour; let other; let admin; let Certificate; let Group;
  before(async () => {
    Certificate = require('../models/Certificate'); Group = require('../models/Group');
    await H.startDb();
  });
  after(async () => { await H.stopDb(); });

  beforeEach(async () => {
    await H.clearDb();
    sent.length = 0; posted.length = 0;
    delete process.env.META_PAGE_ID;
    sara = await H.makeUser({ name: 'Sara Ahmed', email: 'sara@test.local', role: 'teacher', gender: 'female' });
    admin = await H.makeUser({ name: 'Ayman', email: 'admin@test.local', role: 'admin' });
    nour = await H.makeUser({ name: 'Nour Hassan', email: 'nour@test.local', role: 'student', assignedTeachers: [sara._id], studentGroupId: FAMILY });
    other = await H.makeUser({ name: 'Omar Other', email: 'omar@test.local', role: 'student' });
  });

  const body = (extra = {}) => ({ studentId: String(nour._id), subject: 'quran', achievementEn: "memorising Juz' 'Amma", achievementAr: 'حفظ جزء عمّ', studentNameAr: 'نور حسن', teacherNameAr: 'سارة أحمد', gender: 'female', ...extra });

  test('the teacher sees only her own students (assigned, study part, group)', async () => {
    const lina = await H.makeUser({ name: 'Lina Part', email: 'lina@test.local', role: 'student', studyParts: [{ part: 'tajweed', teacher: sara._id }] });
    const zaid = await H.makeUser({ name: 'Zaid Group', email: 'zaid@test.local', role: 'student' });
    await Group.create({ name: 'G', teacher: sara._id, weekday: 1, time: '10:00', members: [{ student: zaid._id, name: 'Zaid' }] });
    const r = await run(C.myStudents, { user: sara });
    assert.deepEqual(r.data.students.map((s) => s.name).sort(), ['Lina Part', 'Nour Hassan', 'Zaid Group']);
    assert.ok(!r.data.students.some((s) => String(s.id) === String(other._id)));
    assert.ok(lina);
  });

  test('issue: saved, names remembered, family gets both links, admin gets a heads-up', async () => {
    const r = await run(C.issue, { user: sara, body: body() });
    assert.equal(r.status, 201);
    assert.equal(r.data.familySent, true);
    const c = await Certificate.findOne({});
    assert.equal(c.gender, 'female');
    assert.equal(c.teacherName, 'Sara Ahmed');
    assert.equal(c.post.status, 'waiting');
    assert.match(c.post.caption, /Nour on memorising/);
    assert.ok(!/Hassan/.test(c.post.caption), 'the public words use the first name only');
    const fresh = await require('../models/User').findById(nour._id);
    assert.equal(fresh.nameAr, 'نور حسن');
    assert.equal(fresh.gender, 'female');
    assert.equal((await require('../models/User').findById(sara._id)).nameAr, 'سارة أحمد');
    const fam = sent.find((m) => m.to === FAMILY);
    assert.ok(fam && fam.text.includes(`/view/${c.token}`), 'the family gets the one certificate page link');
    assert.equal((fam.text.match(/https?:\/\//g) || []).length, 1, '24 Dec: only ONE link in the family message');
    const view = await run(C.page, { params: { token: c.token } });
    assert.equal(view.status, 200);
    assert.ok(String(view.data).includes(`/file/${c.token}/en.jpg`) && String(view.data).includes(`/file/${c.token}/ar.pdf`), 'the page has both pictures and the PDFs');
    assert.equal((await run(C.page, { params: { token: 'a'.repeat(36) } })).status, 404);
    assert.ok(sent.some((m) => m.to === ADMIN && /New certificate/.test(m.text)));
  });

  test('refused: not her student, missing Arabic, no gender', async () => {
    assert.equal((await run(C.issue, { user: sara, body: body({ studentId: String(other._id) }) })).status, 403);
    assert.equal((await run(C.issue, { user: sara, body: body({ achievementAr: 'memorising' }) })).status, 400);
    assert.equal((await run(C.issue, { user: sara, body: body({ studentNameAr: '' }) })).status, 400);
    assert.equal((await run(C.issue, { user: sara, body: body({ gender: '' }) })).status, 400);
    assert.equal((await run(C.issue, { user: sara, body: body({ subject: 'maths' }) })).status, 400);
    assert.equal(await Certificate.countDocuments(), 0);
    assert.equal(sent.length, 0);
  });

  test('the admin may give one to any student; no family group = said so', async () => {
    const r = await run(C.issue, { user: admin, body: body({ studentId: String(other._id), gender: 'male', studentNameAr: 'عمر' }) });
    assert.equal(r.status, 201);
    assert.equal(r.data.familyMissing, true);
    assert.ok(sent.some((m) => m.to === ADMIN && /did NOT get it/.test(m.text)));
  });

  test('the student sees their own; the pictures and the PDF are drawn', async () => {
    await run(C.issue, { user: sara, body: body() });
    const list = await run(C.mine, { user: nour });
    assert.equal(list.data.length, 1);
    assert.equal((await run(C.mine, { user: other })).data.length, 0);
    const token = (await Certificate.findOne({})).token;
    const jpg = await run(C.file, { params: { token, file: 'ar.jpg' } });
    assert.equal(jpg.headers['Content-Type'], 'image/jpeg');
    assert.equal(jpg.data[0], 0xff);
    const pdf = await run(C.file, { params: { token, file: 'en.pdf' } });
    assert.equal(pdf.data.subarray(0, 4).toString(), '%PDF');
    assert.equal((await run(C.file, { params: { token, file: 'post-en.pdf' } })).status, 404);
    assert.equal((await run(C.file, { params: { token: 'a'.repeat(36), file: 'en.jpg' } })).status, 404);
  });

  test('posting: refused until Meta is set up, then both pictures (first-name copies) go to Facebook + Instagram once', async () => {
    await run(C.issue, { user: sara, body: body() });
    const c = await Certificate.findOne({});
    const no = await run(C.postPublic, { user: admin, params: { id: String(c._id) } });
    assert.equal(no.status, 400);
    process.env.META_PAGE_ID = 'p'; process.env.META_PAGE_TOKEN = 't'; process.env.META_IG_USER_ID = 'i';
    try {
      const ok = await run(C.postPublic, { user: admin, params: { id: String(c._id) }, body: { caption: 'Mabrook Nour!' } });
      assert.equal(ok.status, 200);
      assert.equal(posted.length, 2);
      assert.ok(posted.every((p) => p.caption === 'Mabrook Nour!' && p.urls.every((u) => /\/post-(en|ar)\.jpg$/.test(u))));
      const again = await run(C.postPublic, { user: admin, params: { id: String(c._id) } });
      assert.equal(again.status, 409);
      assert.equal((await Certificate.findById(c._id)).post.status, 'posted');
    } finally {
      delete process.env.META_PAGE_ID; delete process.env.META_PAGE_TOKEN; delete process.env.META_IG_USER_ID;
    }
  });

  test('Connect: the answer from Facebook becomes an encrypted Page key (nobody pastes a key), then posting uses it', async () => {
    const axios = require('axios');
    const jwt = require('jsonwebtoken');
    const MetaConnection = require('../models/MetaConnection');
    const oldGet = axios.get;
    process.env.META_APP_SECRET = 'test-secret';
    try {
      assert.equal((await Meta.metaStatus()).connected, false);
      const url = Meta.connectUrl(admin._id);
      assert.match(url, /client_id=2285769125621567/);
      assert.match(url, /pages_manage_posts/);
      const state = new URL(url).searchParams.get('state');
      const calls = [];
      axios.get = async (u, { params }) => {
        calls.push(u);
        if (/oauth\/access_token/.test(u)) return { data: { access_token: params.fb_exchange_token ? 'LONG' : 'SHORT' } };
        if (/me\/accounts/.test(u)) return { data: { data: [{ id: '1', name: 'Other Page', access_token: 'X' }, { id: '2', name: 'Learn with Ayman', access_token: 'PAGEKEY', instagram_business_account: { id: '9', username: 'learnwithayman' } }] } };
        throw new Error('unexpected ' + u);
      };
      const r = await Meta.finishConnect('CODE', state);
      assert.equal(r.igUsername, 'learnwithayman');
      const row = await MetaConnection.findOne({});
      assert.equal(row.pageId, '2');
      assert.ok(!row.pageTokenEnc.includes('PAGEKEY'), 'the key is stored encrypted');
      assert.equal(Meta.decrypt(row.pageTokenEnc), 'PAGEKEY');
      assert.equal((await Meta.metaStatus()).connected, true);
      await assert.rejects(Meta.finishConnect('CODE', jwt.sign({ id: 'x', purpose: 'other' }, process.env.JWT_SECRET)));
      await assert.rejects(Meta.finishConnect('CODE', 'not-a-state'));
    } finally {
      axios.get = oldGet;
      delete process.env.META_APP_SECRET;
    }
  });

  test("Don't post, and undo", async () => {
    await run(C.issue, { user: sara, body: body() });
    const c = await Certificate.findOne({});
    assert.equal((await run(C.skip, { user: admin, params: { id: String(c._id) } })).data.certificate.post.status, 'skipped');
    assert.equal((await run(C.skip, { user: admin, params: { id: String(c._id) }, body: { undo: true } })).data.certificate.post.status, 'waiting');
  });
});
