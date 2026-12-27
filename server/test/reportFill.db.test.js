// 🧾 Item 47 step 10 (27 Dec 2026): the monthly report fills itself in: homework done, quizzes, recitation, letters of the
// month, per subject and per child, only from this teacher's subjects; a real student's report form stays as before.
// (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const H = require('./owner/helpers');
const F = require('../utils/freshStart');

const MONTH = 'November 2026';
const at = (day, hour = 17) => new Date(Date.UTC(2026, 10, day, hour));
const oid = () => new (require('mongoose').Types.ObjectId)();

describe('🧾 The monthly report fills itself in', { skip: H.SKIP }, () => {
  let Homework; let CS; let server; let base; let sara; let omar; let zed;
  const get = async (who, name, month = MONTH) => (await fetch(`${base}/api/student/reports/${encodeURIComponent(name)}/${encodeURIComponent(month)}`, { headers: { Authorization: `Bearer ${H.normalToken(who)}` } })).json();
  const held = (day, x = {}) => CS.create({ teacher: sara._id, student: zed._id, subject: 'Zed Tester', startTime: at(day), status: 'completed', studyParts: ['quran_recitation'], ...x });
  // given = the day; the time of creation is set by hand
  const homework = async (day, status, x = {}) => {
    const h = await Homework.create({ student: zed._id, session: oid(), item: oid(), teacher: sara._id, part: 'quran_recitation', kind: 'other', text: 'x', handIn: 'class', status, ...x });
    await Homework.collection.updateOne({ _id: h._id }, { $set: { createdAt: at(day) } });
  };

  before(async () => {
    Homework = require('../models/Homework'); CS = require('../models/ClassSession');
    await H.startDb();
    const app = express();
    app.use(express.json());
    app.use('/api/student', require('../routes/studentRoutes'));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => { await new Promise((r) => server.close(r)); await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    sara = await H.makeUser({ name: 'Teacher Sara', email: 'sara@test.local', role: 'teacher' });
    omar = await H.makeUser({ name: 'Teacher Omar', email: 'omar@test.local', role: 'teacher' });
    zed = await H.makeUser({ name: 'Zed Tester', email: 'zed@test.local', role: 'student', studyParts: [{ part: 'quran_recitation', teacher: sara._id }, { part: 'islamic_fiqh', teacher: omar._id }] });
    await F.addTestStudent(zed._id);
  });

  test('homework: done of all that was gone over or missed; the last one waits', async () => {
    await held(3); await held(10); await held(17);
    await homework(3, 'done'); await homework(3, 'closed'); await homework(10, 'done'); await homework(10, 'todo'); // not done when the next class came
    await homework(17, 'todo'); await homework(17, 'handedIn'); // still waiting
    await homework(10, 'todo', { due: '2026-11-30' }); // for a later day
    await homework(28, 'done', { teacher: omar._id, part: 'islamic_fiqh' });
    assert.equal((await get(sara, 'Zed Tester')).auto.quran, 'Homework: 2 of 4 done.');
    assert.equal((await get(sara, 'Zed Tester')).auto.islamicStudies, ''); // the other teacher's subject
    assert.equal((await get(omar, 'Zed Tester')).auto.islamicStudies, 'Homework: 1 of 1 done.');
    assert.equal((await get(sara, 'Zed Tester', 'October 2026')).auto, undefined); // nothing that month
  });

  test('quizzes, recitation and letters of this month only', async () => {
    const SL = require('../models/SentLesson'); const QR = require('../models/QuranRecitation'); const LM = require('../models/LetterMark');
    const quiz = (n, tries) => SL.create({ student: zed._id, teacher: sara._id, part: 'quran_recitation', lessonId: `l${n}`, level: 'junior', quizTotal: 10, tries });
    await quiz(1, [{ score: 5, total: 10, at: at(4) }, { score: 9, total: 10, at: at(5) }]); await quiz(2, [{ score: 8, total: 10, at: at(6) }]); await quiz(3, [{ score: 1, total: 10, at: new Date(Date.UTC(2026, 9, 5)) }]);
    const round = (day, surah, ayah, finalMark, part = 'new', teacher = sara) => QR.create({ student: zed._id, teacher: teacher._id, classDate: at(day), part, from: { surah, ayah: 1 }, to: { surah, ayah }, finalMark });
    await round(3, 67, 10, 9); await round(10, 67, 15, 8.5); await round(17, 78, 5, 10, 'revision'); await round(17, 78, 9, 1, 'new', omar);
    const letter = (sound, state, changes) => LM.create({ student: zed._id, sound, state, changes: changes.map(([from, to, when]) => ({ from, to, at: when, teacher: sara._id })) });
    const oct = new Date(Date.UTC(2026, 9, 5)); const dec = new Date(Date.UTC(2026, 11, 5));
    await letter('ح', 'ok', [['', 'work', oct], ['work', 'ok', at(9)]]); await letter('ع', 'work', [['', 'work', oct]]); await letter('ق', 'ok', [['', 'ok', oct]]);
    await letter('ض', 'ok', [['', 'work', at(9)], ['work', 'ok', dec]]); await letter('tanween', 'work', [['', 'work', dec]]);
    assert.equal((await get(sara, 'Zed Tester')).auto.quran, 'Quizzes: 2 taken, average 85%. Letters and sounds, correct now: ح. Working on: ع, ض.\nRecitation: 3 times, average mark 9.2/10. Reached: Al-Mulk 15.');
  });

  test('two children: a line for each; a class with the late evening of the last day still counts in its month', async () => {
    zed.children = [{ name: 'Ali' }, { name: 'Mona' }]; await zed.save();
    const [ali, mona] = zed.children.map((c) => c._id);
    await homework(3, 'done', { child: ali }); await homework(3, 'closed', { child: mona });
    const h = await Homework.create({ student: zed._id, child: ali, session: oid(), item: oid(), teacher: sara._id, part: 'quran_recitation', kind: 'other', text: 'x', handIn: 'class', status: 'done' });
    await Homework.collection.updateOne({ _id: h._id }, { $set: { createdAt: new Date('2026-12-01T03:00:00Z') } }); // 30 Nov, 22:00 in New York
    assert.equal((await get(sara, 'Zed Tester')).auto.quran, 'Ali. Homework: 2 of 2 done.\nMona. Homework: 0 of 1 done.');
  });

  test('a real student, or a problem while counting: the form opens as before', async () => {
    const real = await H.makeUser({ name: 'Real Student', email: 'real@test.local', role: 'student', studyParts: [{ part: 'quran_recitation', teacher: sara._id }] });
    await homework(3, 'done', { student: real._id });
    assert.deepEqual(await get(sara, 'Real Student'), { empty: true, previousSubjects: [] });
    const find = Homework.find; Homework.find = () => { throw new Error('test'); };
    try { assert.deepEqual(await get(sara, 'Zed Tester'), { empty: true, previousSubjects: [] }); } finally { Homework.find = find; }
  });
});
