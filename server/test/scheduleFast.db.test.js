// ⚡ Row 61 (2 Jan 2027): a teacher with 62 class cards waited about 38 s for the schedule, because every card did
// its own database trips, one card after another. Now the cards of the same student share one result and several
// cards are prepared at the same time. Each card still gets its own (right) student. (Needs the test database.)

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');

describe('⚡ teacher schedule: cards of the same student share the work', { skip: H.SKIP }, () => {
  before(async () => { await H.startDb(); await H.clearDb(); });
  after(async () => { await H.stopDb(); });

  test('30 cards, 3 students: one "last class" lookup per student, the right student on every card', async () => {
    const User = require('../models/User');
    const ClassSession = require('../models/ClassSession');
    const teacher = await User.create({ name: 'Test Teacher', email: 'teacher.fast@test.local', password: 'x-test-only', role: 'teacher', teacherGroupId: 'TESTteacherFast1' });
    const names = ['Kareem Fast', 'Adam Fast', 'Sara Fast'];
    const students = [];
    for (let i = 0; i < names.length; i++) {
      students.push(await User.create({
        name: names[i], email: `student${i}.fast@test.local`, password: 'x-test-only', role: 'student',
        studentGroupId: `TESTstudentFast${i}x`, studyParts: [{ part: 'quran_recitation', teacher: teacher._id }]
      }));
    }
    const cards = [];
    for (let n = 0; n < 10; n++) {
      students.forEach((s, i) => cards.push({ id: `ev${n}-${i}`, title: `${s.name} Quran`, studentGroupId: `TESTstudentFast${i}x`, studentGroupName: s.name, teacherCodes: ['TESTteacherFast1'] }));
    }

    const realFindOne = ClassSession.findOne;
    let lastLookups = 0;
    ClassSession.findOne = function (...args) { lastLookups++; return realFindOne.apply(this, args); };
    try {
      await require('../utils/studyParts').attachToCards(cards, teacher, true);
    } finally {
      ClassSession.findOne = realFindOne;
    }
    assert.equal(lastLookups, 3, 'one lookup per student, not one per card');
    cards.forEach((c, k) => {
      assert.equal(c.studyParts?.studentName, names[k % 3]);
      assert.equal(c.studyParts?.studentId, String(students[k % 3]._id));
      assert.deepEqual(c.studyParts.guess, ['quran_recitation']);
    });
    assert.notEqual(cards[0].studyParts, cards[3].studyParts, 'each card has its own copy');
  });
});
