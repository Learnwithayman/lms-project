// 📖 27 Dec 2026: a course of drafts only does not show on the teacher's class card.
// (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const H = require('./owner/helpers');

describe('📖 draft courses on the class card', { skip: H.SKIP }, () => {
  let Lesson, LP;
  before(async () => { await H.startDb(); Lesson = require('../models/Lesson'); LP = require('../utils/lessonPath'); });
  after(H.stopDb);
  beforeEach(H.clearDb);

  const add = (part, order, status) => Lesson.create({ lessonId: `T-${part}-${order}`, part, course: { key: `c_${part}`, title: part }, order, title: { en: `L${order}` }, status, data: {} });
  const options = [{ key: 'arabic_nour_al_bayan', label: 'Level 1' }, { key: 'quran_meanings', label: 'Meanings' }];
  const card = (student = {}) => LP.cardInfo({ options, student });

  test('only drafts: no row on the card; the admin still has the course', async () => {
    await add('arabic_nour_al_bayan', 1, 'draft');
    assert.deepEqual(await card(), []);
    assert.equal((await LP.coursesByPart()).arabic_nour_al_bayan.key, 'c_arabic_nour_al_bayan');
  });

  test('one checked lesson opens the course; the saved place of the student is kept', async () => {
    await add('arabic_nour_al_bayan', 1, 'checked');
    await add('arabic_nour_al_bayan', 2, 'draft');
    await add('quran_meanings', 1, 'draft');
    const out = await card({ lessonPath: [{ part: 'arabic_nour_al_bayan', course: 'c_arabic_nour_al_bayan', lesson: 2 }] });
    assert.deepEqual(out.map((x) => [x.part, x.current.order, x.current.ready]), [['arabic_nour_al_bayan', 2, false]]);
    assert.deepEqual(out[0].choices.map((c) => c.ready), [true, false, false]);
  });
});
