// ⚡ Item 46 (23 Dec 2026): the teacher schedule loads the student list ONCE for all its cards (it used to load every
// student account again for every card, about 30 seconds). Each card still gets its own student. (Needs the test database.)

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');

describe('⚡ teacher schedule: students loaded once', { skip: H.SKIP }, () => {
  before(async () => { await H.startDb(); await H.clearDb(); });
  after(async () => { await H.stopDb(); });

  test('3 cards, 3 different students: one student-list load, the right student on each card', async () => {
    const User = require('../models/User');
    const teacher = await User.create({ name: 'Test Teacher', email: 'teacher.cards@test.local', password: 'x-test-only', role: 'teacher', teacherGroupId: 'TESTteacherCards1' });
    const names = ['Kareem Test', 'Adam Test', 'Sara Test'];
    const students = [];
    for (let i = 0; i < names.length; i++) {
      students.push(await User.create({
        name: names[i], email: `student${i}.cards@test.local`, password: 'x-test-only', role: 'student',
        studentGroupId: `TESTstudentCards${i}x`, studyParts: [{ part: 'quran_recitation', teacher: teacher._id }]
      }));
    }
    const cards = students.map((s, i) => ({ title: `${s.name} Quran`, studentGroupId: `TESTstudentCards${i}x`, studentGroupName: s.name, teacherCodes: ['TESTteacherCards1'] }));

    const realFind = User.find;
    let studentLoads = 0;
    User.find = function (q, ...rest) { if (q && q.role === 'student') studentLoads++; return realFind.call(this, q, ...rest); };
    try {
      await require('../utils/studyParts').attachToCards(cards, teacher, true);
    } finally {
      User.find = realFind;
    }
    assert.equal(studentLoads, 1, 'the student list is loaded once, not once per card');
    cards.forEach((c, i) => assert.equal(c.studyParts?.studentName, names[i]));
  });
});
