// ✏️ Row 63 (2 Jan 2027): "Edit & Approve" on a monthly report. The admin can change each subject's mark (the total
// adds up by itself) and the general note. Before, the edited note was sent but never saved.
// The "approve and wait" path is used here, so no WhatsApp message and no Google Calendar call. (Needs the test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');
const W = require('../utils/whatsappBot');
W.sendMessage = async () => true; // fake: nothing real is sent

const run = async (fn, body) => {
  let status = 200;
  let data = null;
  const res = { status(s) { status = s; return this; }, json(d) { data = d; return this; } };
  let error = null;
  await fn({ body, user: { role: 'admin' } }, res, (err) => { error = err; });
  return { status, data, error };
};

describe('✏️ the admin edits the marks and the note of a report', { skip: H.SKIP }, () => {
  let User;
  let C;
  let student;
  const month = 'December 2026';

  before(async () => { await H.startDb(); User = require('../models/User'); C = require('../controllers/adminController'); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    student = await H.makeUser({ name: 'Jalal Test', email: 'jalal63@test.local', role: 'student' });
    await User.updateOne({ _id: student._id }, { $push: { monthlyReports: {
      monthYear: month, isFinalized: true, approvalStatus: 'pending', teacherNote: 'Teacher wrote this.', totalScore: 8,
      quran: { enrolled: true, score: 3, maxPossible: 4 }, arabic: { enrolled: true, score: 2.5, maxPossible: 3 }, islamicStudies: { enrolled: true, score: 2.5, maxPossible: 3 }
    } } });
  });
  const reportOf = async () => (await User.findById(student._id)).monthlyReports.find((r) => r.monthYear === month);

  test('new marks and note are saved, the total adds up', async () => {
    const r = await run(C.approveReport, { studentId: String(student._id), monthYear: month, mode: 'wait', waitingFor: [], editedNote: '  Admin wrote this.  ', scores: { quran: 4, arabic: '3', islamicStudies: 3 } });
    assert.equal(r.status, 200, r.error?.message || JSON.stringify(r.data));
    const rep = await reportOf();
    assert.equal(rep.quran.score, 4);
    assert.equal(rep.arabic.score, 3);
    assert.equal(rep.totalScore, 10);
    assert.equal(rep.teacherNote, 'Admin wrote this.');
    assert.equal(rep.approvalStatus, 'approved');
  });

  test('a mark above the maximum is refused and nothing changes', async () => {
    const r = await run(C.approveReport, { studentId: String(student._id), monthYear: month, mode: 'wait', editedNote: 'x', scores: { quran: 5 } });
    assert.equal(r.status, 400);
    assert.match(r.data.message, /Quran mark must be from 0 to 4/);
    const rep = await reportOf();
    assert.equal(rep.quran.score, 3);
    assert.equal(rep.teacherNote, 'Teacher wrote this.');
    assert.equal(rep.approvalStatus, 'pending');
  });

  test('plain Approve keeps the teacher marks and note', async () => {
    const r = await run(C.approveReport, { studentId: String(student._id), monthYear: month, mode: 'wait', editedNote: null });
    assert.equal(r.status, 200);
    const rep = await reportOf();
    assert.equal(rep.totalScore, 8);
    assert.equal(rep.teacherNote, 'Teacher wrote this.');
  });
});
