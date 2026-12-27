// 🔤 Item 47 step 8 (27 Dec 2026): the PRONUNCIATION TRACKER: 29 letters + 5 sounds (Ayman, 24 Dec). The hard letters come
// first; to move a letter, move it here. Tajweed rules are not here: the recitation counter counts those.
const LetterMark = require('../models/LetterMark');

const HARD = ['ح', 'خ', 'ع', 'غ', 'ق', 'ص', 'ض', 'ط', 'ظ'];
const OTHERS = ['ء', 'ا', 'ب', 'ت', 'ث', 'ج', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ف', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي'];
const SOUNDS = [
  { key: 'short', label: 'Short vowels', arabic: 'الحركات' }, { key: 'long', label: 'Long vowels', arabic: 'المدود' },
  { key: 'sukoon', label: 'Sukoon', arabic: 'السكون' }, { key: 'shaddah', label: 'Shaddah', arabic: 'الشدة' }, { key: 'tanween', label: 'Tanween', arabic: 'التنوين' }
];
const ALL = [...HARD, ...OTHERS, ...SOUNDS.map((s) => s.key)];
const LIST = { hard: HARD, others: OTHERS, sounds: SOUNDS };
const labelOf = (key) => SOUNDS.find((s) => s.key === key)?.label || key;
const SUBJECTS = ['quran', 'arabic']; // the classes that have it

const inOrder = (rows) => [...rows].sort((a, b) => ALL.indexOf(a.sound) - ALL.indexOf(b.sound));
const same = (a, b) => String(a || '') === String(b || '');

// → { work: ['ح'], ok: ['ق'] } of one child, in the order of the page
const summary = (rows, child) => {
  const mine = inOrder(rows.filter((r) => same(r.child, child)));
  return { work: mine.filter((r) => r.state === 'work').map((r) => labelOf(r.sound)), ok: mine.filter((r) => r.state === 'ok').map((r) => labelOf(r.sound)) };
};

// One tap of the teacher. The first change of a class is remembered with what it was before; more taps in the same class only
// change where it ends; back to what it was = nothing is kept
const mark = async ({ student, child, sound, state, teacher, classId }) => {
  const key = { student, child: child || null, sound };
  for (let again = 0; ; again += 1) {
    try {
      const row = await LetterMark.findOne(key) || new LetterMark(key);
      const last = row.changes[row.changes.length - 1];
      if (last && last.classId === classId && same(last.teacher, teacher._id)) {
        if (last.from === state) row.changes.pop();
        else { last.to = state; last.at = new Date(); }
      } else if (row.state !== state) row.changes.push({ from: row.state, to: state, teacher: teacher._id, teacherName: teacher.name || '', classId, at: new Date() });
      row.state = state;
      return await row.save();
    } catch (err) { // two taps at the same moment
      if (again >= 3 || !(err.code === 11000 || err.name === 'VersionError')) throw err;
    }
  }
};

module.exports = { ALL, LIST, SUBJECTS, labelOf, inOrder, summary, mark };
