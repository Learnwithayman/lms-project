// 🔎 Item 47 step 1 (24 Dec 2026): lesson reviewers: who gets in, the timer, the pay, the marks, corrections.
// (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const R = require('../controllers/reviewController');

const at = (seconds) => new Date(1700000000000 + seconds * 1000);
const run = (steps, from = { seconds: 0, waiting: 0, paused: false, lastSeenAt: at(0) }) => steps.reduce((s, [sec, touched]) => ({ ...R.tick(s, at(sec), touched), lastSeenAt: at(sec) }), from);

describe('⏱️ the timer (no database)', () => {
  test('touched pages count; untouched time counts only once the page is touched again', () => {
    assert.equal(run([[30, true], [60, true]]).seconds, 60);
    const quiet = run([[30, true], [60, false], [90, false]]);
    assert.deepEqual([quiet.seconds, quiet.waiting], [30, 60]);
    assert.equal(run([[30, true], [60, false], [90, true]]).seconds, 90);
  });
  test('no answer after 10 + 1 minutes: paused, and that time is not counted; coming back does not bring it back', () => {
    const steps = [[30, true]];
    for (let s = 60; s <= 30 + 660; s += 30) steps.push([s, false]);
    const p = run(steps);
    assert.deepEqual([p.seconds, p.waiting, p.paused], [30, 0, true]);
    const back = run([[1000, true]], p);
    assert.deepEqual([back.seconds, back.paused], [30, false]);
    assert.equal(run([[1000, true], [1030, true]], p).seconds, 60);
  });
  test('an answer in time keeps the 10 minutes', () => {
    const steps = [];
    for (let s = 30; s <= 600; s += 30) steps.push([s, false]);
    assert.equal(run([...steps, [630, true]]).seconds, 630);
  });
  test('a sleeping computer adds 90 seconds at the most', () => {
    assert.equal(run([[7200, true]]).seconds, 90);
  });
});

describe('🔎 lesson reviewers', { skip: H.SKIP }, () => {
  let User; let Lesson; let ReviewSession; let ClassSession;
  let server; let base;
  let mariam; let other; let admin; let student;
  const call = async (user, method, path, body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${H.normalToken(user)}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  // as if the open session had already counted this time
  const worked = (user, seconds) => ReviewSession.updateOne({ user: user._id, status: 'open' }, { seconds, lastSeenAt: new Date() });
  const lines = async (user) => (await User.findById(user._id).lean()).adjustments;

  before(async () => {
    User = require('../models/User'); Lesson = require('../models/Lesson'); ReviewSession = require('../models/ReviewSession'); ClassSession = require('../models/ClassSession');
    await H.startDb();
    const app = express();
    app.use(express.json());
    app.use('/api/reviews', require('../routes/reviewRoutes'));
    app.use('/api/lessons', require('../routes/lessonRoutes'));
    app.use((err, req, res, next) => { res.status(res.statusCode >= 400 ? res.statusCode : 500).json({ message: err.message }); }); // eslint-disable-line no-unused-vars
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    mariam = await H.makeUser({ name: 'Test Reviewer', email: 'rev@test.local', role: 'teacher', hourlyRate: 5, isReviewer: true });
    other = await H.makeUser({ name: 'Other Teacher', email: 'other@test.local', role: 'teacher', hourlyRate: 4 });
    admin = await H.makeUser({ name: 'Test Admin', email: 'admin@test.local', role: 'admin' });
    student = await H.makeUser({ name: 'Test Student', email: 'st@test.local', role: 'student', isReviewer: true });
    await Lesson.create({ lessonId: 'T-1', part: 'quran_meanings', course: { key: 'c', title: 'C' }, order: 1, title: { en: 'One' }, status: 'draft', contentHash: 'v1', data: { versions: {} } });
  });

  test('only reviewers and the admin get in (a student never, even with the tick)', async () => {
    assert.equal((await call(other, 'GET', '/api/reviews/access')).data.reviewer, false);
    assert.equal((await call(mariam, 'GET', '/api/reviews/access')).data.reviewer, true);
    for (const u of [other, student]) {
      assert.equal((await call(u, 'GET', '/api/reviews')).status, 403);
      assert.equal((await call(u, 'POST', '/api/reviews/start', {})).status, 403);
      assert.equal((await call(u, 'GET', '/api/reviews/lessons/T-1')).status, 403);
    }
    assert.equal((await call(admin, 'GET', '/api/reviews')).status, 200);
    assert.equal((await fetch(`${base}/api/reviews`)).status, 401);
  });

  test('a lesson opens only while the timer runs; the old class-time lock is unchanged', async () => {
    assert.equal((await call(mariam, 'GET', '/api/reviews/lessons/T-1')).status, 409);
    await call(mariam, 'POST', '/api/reviews/start', {});
    assert.equal((await call(mariam, 'GET', '/api/reviews/lessons/T-1')).status, 200);
    await ReviewSession.updateOne({}, { paused: true });
    assert.equal((await call(mariam, 'GET', '/api/reviews/lessons/T-1')).status, 409);
    assert.equal((await call(mariam, 'GET', '/api/lessons/T-1')).status, 404); // a draft on the normal page
    await Lesson.updateOne({ lessonId: 'T-1' }, { status: 'checked' });
    for (const u of [mariam, other]) assert.equal((await call(u, 'GET', '/api/lessons/T-1')).status, 403); // locked outside class
  });

  test('30 minutes at $5 = $2.50, one pay line, paid once even with double clicks', async () => {
    const [a, b] = await Promise.all([call(mariam, 'POST', '/api/reviews/start', {}), call(mariam, 'POST', '/api/reviews/start', {})]);
    assert.equal(a.data.session.id, b.data.session.id);
    await worked(mariam, 1800);
    await Promise.all([1, 2, 3].map(() => call(mariam, 'POST', '/api/reviews/end', {})));
    const adj = await lines(mariam);
    assert.equal(adj.length, 1);
    assert.equal(adj[0].amount, 2.5);
    assert.equal(adj[0].reason, 'Lesson review: 30 min');
    const page = (await call(mariam, 'GET', '/api/reviews')).data;
    assert.deepEqual([page.session, page.month.minutes, page.month.amount, page.sessions], [null, 30, 2.5, undefined]);
  });

  test('under one minute = no pay line; the admin is never paid', async () => {
    await call(mariam, 'POST', '/api/reviews/start', {});
    await worked(mariam, 40);
    await call(mariam, 'POST', '/api/reviews/end', {});
    assert.equal((await lines(mariam)).length, 0);
    await call(admin, 'POST', '/api/reviews/start', {});
    await worked(admin, 3600);
    const r = await call(admin, 'POST', '/api/reviews/end', {});
    assert.deepEqual([r.data.session.minutes, r.data.session.amount], [60, 0]);
    assert.equal((await lines(admin)).length, 0);
  });

  test('a closed page: the session ends by itself at the last signal and is paid', async () => {
    await call(mariam, 'POST', '/api/reviews/start', {});
    await ReviewSession.updateOne({}, { seconds: 600, lastSeenAt: new Date(Date.now() - 6 * 60000) });
    await R.closeStale();
    const s = await ReviewSession.findOne({}).lean();
    assert.deepEqual([s.status, s.minutes, s.amount], ['ended', 10, 0.83]);
    assert.equal((await lines(mariam)).length, 1);
    assert.equal((await call(mariam, 'POST', '/api/reviews/ping', { touched: true })).data.session, null);
  });

  test('no review timer while a joined class is running; free again once the class is ended', async () => {
    await ClassSession.create({ teacher: mariam._id, subject: 'X', startTime: new Date(Date.now() - 600000), status: 'started' });
    assert.equal((await call(mariam, 'POST', '/api/reviews/start', {})).status, 409);
    await ClassSession.create({ teacher: mariam._id, subject: 'X', startTime: new Date(), status: 'completed' });
    assert.equal((await call(mariam, 'POST', '/api/reviews/start', {})).status, 200);
  });

  test('marks: a note is needed for a fix, nothing is opened, and a changed lesson goes back to waiting', async () => {
    await call(mariam, 'POST', '/api/reviews/start', {});
    assert.equal((await call(mariam, 'PUT', '/api/reviews/lessons/T-1', { result: 'ok', version: 'v1' })).status, 400); // not opened yet
    await call(mariam, 'GET', '/api/reviews/lessons/T-1');
    assert.equal((await call(mariam, 'PUT', '/api/reviews/lessons/T-1', { result: 'fix', note: ' ', version: 'v1' })).status, 400);
    assert.equal((await call(mariam, 'PUT', '/api/reviews/lessons/T-1', { result: 'fix', note: 'slide 6', version: 'v1' })).data.lesson.state, 'fix');
    assert.equal((await call(mariam, 'PUT', '/api/reviews/lessons/T-1', { result: 'ok', version: 'v1' })).data.lesson.state, 'ok');
    assert.equal((await Lesson.findOne({ lessonId: 'T-1' })).status, 'draft');
    assert.equal((await call(other, 'GET', '/api/lessons')).data.lessons.length, 0);
    await Lesson.updateOne({ lessonId: 'T-1' }, { contentHash: 'v2' });
    assert.equal((await call(mariam, 'PUT', '/api/reviews/lessons/T-1', { result: 'ok', version: 'v1' })).status, 409);
    const l = (await call(mariam, 'GET', '/api/reviews')).data.lessons[0];
    assert.deepEqual([l.state, l.marks[0].current], ['waiting', false]);
  });

  test('correcting: the same line this month, a new line for a month already paid, 0 removes the pay; admin only', async () => {
    await call(mariam, 'POST', '/api/reviews/start', {});
    await worked(mariam, 3600);
    const id = (await call(mariam, 'POST', '/api/reviews/end', {})).data.session.id;
    assert.equal((await call(mariam, 'PUT', `/api/reviews/sessions/${id}`, { minutes: 600 })).status, 403);
    assert.equal((await call(admin, 'PUT', `/api/reviews/sessions/${id}`, { minutes: 30 })).data.session.amount, 2.5);
    assert.deepEqual((await lines(mariam)).map((a) => a.amount), [2.5]);
    await call(admin, 'PUT', `/api/reviews/sessions/${id}`, { minutes: 0 });
    assert.equal((await lines(mariam)).length, 0);
    await call(admin, 'PUT', `/api/reviews/sessions/${id}`, { minutes: 60 });
    assert.deepEqual((await lines(mariam)).map((a) => a.amount), [5]);
    // now that line is from a month already paid
    const old = new Date(Date.now() - 40 * 86400000);
    await ReviewSession.updateOne({ _id: id }, { 'payLines.0.date': old });
    await User.updateOne({ _id: mariam._id }, { 'adjustments.0.date': old });
    await call(admin, 'PUT', `/api/reviews/sessions/${id}`, { minutes: 30 });
    assert.deepEqual((await lines(mariam)).map((a) => a.amount), [5, -2.5]);
    await call(admin, 'PUT', `/api/reviews/sessions/${id}`, { minutes: 36 });
    assert.deepEqual((await lines(mariam)).map((a) => a.amount), [5, -2]);
  });
});
