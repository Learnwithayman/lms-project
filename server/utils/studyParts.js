// 📘 Item 19 A0 (13 Dec): study PARTS of the 3 report subjects (Qur'an / Arabic / Islamic Studies).
// A student (or a group) studies one or several parts, each with its own teacher (e.g. Hadith with one
// teacher, Fiqh with another). The class card guesses "Today" from the last class, the teacher can change
// it, and End Class saves the part(s) taught on the class (ClassSession.studyParts).
// The list lives here (+ extra names the admin adds, kept in the Setting "studyPartsExtra").
const Setting = require('../models/Setting');

const SUBJECTS = { quran: "Qur'an", arabic: 'Arabic', islamicStudies: 'Islamic Studies' }; // same keys as the monthly report

const DEFAULT_PARTS = [
  { key: 'quran_recitation', subject: 'quran', label: 'Recitation & memorization' },
  { key: 'quran_tajweed', subject: 'quran', label: 'Tajweed' },
  { key: 'quran_meanings', subject: 'quran', label: 'Meanings / tafsir' },
  { key: 'arabic_nour_al_bayan', subject: 'arabic', label: 'Level 1: Letters & short vowels' },
  { key: 'arabic_language', subject: 'arabic', label: 'Level 2: Completing reading & writing' },
  { key: 'arabic_level3', subject: 'arabic', label: 'Level 3: Conversation & grammar' },
  { key: 'islamic_fiqh', subject: 'islamicStudies', label: 'Fiqh' },
  { key: 'islamic_hadith', subject: 'islamicStudies', label: 'Hadith' },
  { key: 'islamic_aqeedah', subject: 'islamicStudies', label: 'Aqeedah' },
  { key: 'islamic_seerah', subject: 'islamicStudies', label: 'Seerah & stories of the Prophets' },
  { key: 'islamic_manners', subject: 'islamicStudies', label: 'Manners' }
];

const EXTRA_KEY = 'studyPartsExtra';

// All parts, in a fixed order (by subject, then defaults first, then the admin's extra names)
const listParts = async () => {
  let extra = [];
  try {
    const row = await Setting.findOne({ key: EXTRA_KEY });
    extra = Array.isArray(row?.value) ? row.value : [];
  } catch (e) { /* defaults only */ }
  const all = [...DEFAULT_PARTS, ...extra.filter((p) => p && p.key && SUBJECTS[p.subject])];
  return Object.keys(SUBJECTS).flatMap((s) => all.filter((p) => p.subject === s));
};

const slug = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

// The admin adds a part name under a subject (returns the new part, or the existing one with that name)
const addPart = async (subject, label) => {
  const name = String(label || '').trim().slice(0, 60);
  if (!SUBJECTS[subject] || !name) throw new Error('Choose a subject and type a part name.');
  const parts = await listParts();
  const same = parts.find((p) => p.subject === subject && p.label.toLowerCase() === name.toLowerCase());
  if (same) return same;
  let key = `${subject === 'islamicStudies' ? 'islamic' : subject}_${slug(name) || 'part'}`;
  while (parts.some((p) => p.key === key)) key += '_2';
  const row = await Setting.findOne({ key: EXTRA_KEY });
  const extra = Array.isArray(row?.value) ? row.value : [];
  const part = { key, subject, label: name };
  await Setting.findOneAndUpdate({ key: EXTRA_KEY }, { value: [...extra, part] }, { upsert: true });
  return part;
};

// Keep only known part keys, no repeats
const cleanPartKeys = (keys, parts) => {
  const known = new Set(parts.map((p) => p.key));
  return [...new Set((Array.isArray(keys) ? keys : []).map(String))].filter((k) => known.has(k));
};

// Next guess: the part AFTER the last one taught (in list order), in turn; nothing taught yet → the first
const guessNext = (optionKeys, lastKeys) => {
  if (!optionKeys.length) return [];
  if (optionKeys.length === 1) return [optionKeys[0]];
  const lastIdx = Math.max(-1, ...(lastKeys || []).map((k) => optionKeys.indexOf(k)));
  return [optionKeys[(lastIdx + 1) % optionKeys.length]];
};

// 📘 Adds `studyParts: { options: [{ key, label, subject }], guess: [keys] }` to each class card.
// Never throws: a card without parts simply has none (the card works as before).
// ⚡ Row 61 (2 Jan 2027): a teacher with 62 cards waited about 38 s, because every card did its own database trips,
// one card after another. Now the cards of the same student (or group) with the same teacher share ONE result
// (the same student, parts and last class give the same answer), and several cards are prepared at the same time.
const POOL = 6; // cards prepared at the same time
const inPool = async (items, size, fn) => {
  let next = 0;
  const worker = async () => { while (next < items.length) { const item = items[next++]; await fn(item); } };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
};
const once = (cache, key, make) => { if (!(key in cache)) cache[key] = make(); return cache[key]; }; // a shared promise per key

const attachToCards = async (cards, viewer, isTeacher) => {
  const User = require('../models/User');
  const Group = require('../models/Group');
  const ClassSession = require('../models/ClassSession');
  const { findClassStudent } = require('./classStudent');
  const { codesMatch, userGroupCodes } = require('./classMatch');
  const parts = await listParts();
  const byKey = Object.fromEntries(parts.map((p) => [p.key, p]));
  const ordered = (keys) => parts.filter((p) => keys.includes(p.key));
  const studentCache = {};
  let allStudents = null; // ⚡ Item 46: the student list, loaded once for all cards (not once per card)
  const groupCache = {};
  const teacherCache = {};
  const lessonCaches = {}; // 📖 Item 19 B3
  const homeworkCache = {}; // 🏠 Item 47 step 4
  const extrasCache = {}; // ⚡ Row 61: one result per student (or group) + teacher

  // Everything a card gets, for one student (or group) with one teacher → { homework, studyParts, lessons, sentWork }
  const extrasFor = async ({ student, group, partEntries, teacherId }) => {
    const out = {};
    // 🏠 Item 47 step 4: the homework form (only for students the new system is on for; nothing is added for the others)
    if (isTeacher && (group || student)) {
      try {
        const homework = await require('./homework').cardInfo({ student, group }, homeworkCache);
        if (homework) out.homework = homework;
      } catch (homeworkErr) {
        console.error('🏠 Homework: could not prepare a card:', homeworkErr.message);
      }
    }
    if (!partEntries.length) return out;
    const mine = partEntries.filter((e) => byKey[e.part] && (!e.teacher || !teacherId || String(e.teacher) === teacherId));
    const own = (p) => isTeacher && (group || mine.some((e) => e.part === p.key && String(e.teacher || '') === teacherId)); // this teacher may take it away
    const options = ordered(mine.map((e) => e.part)).map((p) => (own(p) ? { ...p, own: true } : p));
    if (!options.length) return out;

    // The last class of this teacher with this student (or group) that saved its parts
    const q = { studyParts: { $exists: true, $ne: [] } };
    if (group) q.group = group._id; else if (student) q.student = student._id;
    if (teacherId) q.teacher = teacherId;
    const last = (group || student) ? await ClassSession.findOne(q, 'studyParts startTime').sort({ startTime: -1 }).lean() : null;
    out.studyParts = { options, guess: guessNext(options.map((p) => p.key), last?.studyParts) };
    if (student) { out.studyParts.studentId = String(student._id); out.studyParts.studentName = student.name; } // 🎙️ Item 19 A: for the recitation counter
    // 📖 Item 19 B3: the teacher's card gets today's lesson per part with a course (+ the group's catch-ups)
    if (isTeacher && (group || student)) {
      try {
        const lessons = await require('./lessonPath').cardInfo({ options, student, group }, lessonCaches);
        if (lessons.length) out.lessons = lessons;
      } catch (lessonErr) {
        console.error('📖 Lesson path: could not prepare a card:', lessonErr.message);
      }
      // 📤 Item 19 C (17 Dec): sent lessons that need the class: "Quiz not done" / "Answers to go over"
      try {
        const work = await require('./sentLessons').cardWork({ partKeys: options.map((p) => p.key), student, group });
        if (work.length && out.homework) await require('./homework').markListed(work); // ✅ Item 47 step 6
        if (work.length) out.sentWork = work;
      } catch (workErr) {
        console.error('📤 Sent lessons: could not prepare a card:', workErr.message);
      }
    }
    return out;
  };

  await inPool(cards, POOL, async (cls) => {
    try {
      let partEntries = [];   // [{ part, teacher }]
      let student = null;
      let group = null;
      if (cls.groupId) {
        group = await once(groupCache, cls.groupId, () => Group.findById(cls.groupId, 'studyParts teacher lessonPath catchUp members').lean()); // 📤 Item 19 C: + members
        partEntries = (group?.studyParts || []).map((k) => ({ part: k, teacher: null }));
      } else if (isTeacher) {
        const key = `${cls.studentGroupId}|${cls.studentGroupName}|${cls.title}`;
        student = await once(studentCache, key, async () => {
          if (!allStudents) allStudents = User.find({ role: 'student' }).exec(); // one shared load (a promise, awaited by every card)
          return findClassStudent({ studentGroupId: cls.studentGroupId, studentGroupName: cls.studentGroupName, title: cls.title, students: await allStudents });
        });
        partEntries = student?.studyParts || [];
      } else {
        student = viewer;
        partEntries = viewer.studyParts || [];
      }

      // Which teacher is on this card: the teacher viewing it, or (for a student) the assigned teacher whose codes match
      let teacherId = null;
      if (isTeacher) teacherId = String(viewer._id);
      else if (partEntries.length && (viewer.assignedTeachers || []).length) {
        for (const tId of viewer.assignedTeachers) {
          const id = String(tId);
          const t = await once(teacherCache, id, () => User.findById(id, 'teacherGroupId whatsappGroupId legacyGroupIds').lean());
          if (t && codesMatch(cls.teacherCodes || [], userGroupCodes(t, 'teacherGroupId'))) { teacherId = id; break; }
        }
      }

      const who = group ? `g:${group._id}` : student ? `s:${student._id}` : `c:${cls.id}`;
      const extras = await once(extrasCache, `${who}|${teacherId || ''}`, () => extrasFor({ student, group, partEntries, teacherId }));
      if (extras.homework) cls.homework = extras.homework;
      if (extras.studyParts) cls.studyParts = { ...extras.studyParts };
      if (extras.lessons) cls.lessons = extras.lessons;
      if (extras.sentWork) cls.sentWork = extras.sentWork;
    } catch (err) {
      console.error('📘 Study parts: could not prepare a card:', err.message); // never break the class list
    }
  });
};

// 📘 2 Jan 2027 (Ayman): THE TEACHER CHOOSES THE SUBJECTS of the student (or group) of the class they are in now.
// A subject of another teacher is never touched; a general "Fiqh" (no lessons) gives way to a school of Fiqh.
const FIQH = 'islamic_fiqh';
const teacherAdds = async ({ teacher, student, group, part }) => {
  const User = require('../models/User');
  const me = teacher._id;
  if (group) {
    const Group = require('../models/Group');
    const put = await Group.updateOne({ _id: group, studyParts: { $ne: part } }, { $push: { studyParts: part } });
    if (part.startsWith(`${FIQH}_`)) await Group.updateOne({ _id: group }, { $pull: { studyParts: FIQH } });
    return { changed: put.modifiedCount > 0 };
  }
  let put = await User.updateOne({ _id: student, studyParts: { $elemMatch: { part, teacher: null } } }, { $set: { 'studyParts.$.teacher': me } }); // nobody's yet
  if (!put.modifiedCount) put = await User.updateOne({ _id: student, 'studyParts.part': { $ne: part } }, { $push: { studyParts: { part, teacher: me } } });
  if (!put.modifiedCount) {
    const now = ((await User.findById(student, 'studyParts').populate('studyParts.teacher', 'name').lean())?.studyParts || []).find((e) => e.part === part);
    if (String(now?.teacher?._id || '') !== String(me)) return { changed: false, other: now?.teacher?.name || 'another teacher' };
  }
  if (part.startsWith(`${FIQH}_`)) await User.updateOne({ _id: student }, { $pull: { studyParts: { part: FIQH, teacher: { $in: [null, me] } } } });
  return { changed: put.modifiedCount > 0 };
};
const teacherTakesAway = async ({ teacher, student, group, part }) => {
  const put = group
    ? await require('../models/Group').updateOne({ _id: group, studyParts: part }, { $pull: { studyParts: part } })
    : await require('../models/User').updateOne({ _id: student, studyParts: { $elemMatch: { part, teacher: teacher._id } } }, { $pull: { studyParts: { part, teacher: teacher._id } } });
  return { changed: put.modifiedCount > 0 };
};

module.exports = { FIQH, teacherAdds, teacherTakesAway, SUBJECTS, DEFAULT_PARTS, listParts, addPart, cleanPartKeys, guessNext, attachToCards };
