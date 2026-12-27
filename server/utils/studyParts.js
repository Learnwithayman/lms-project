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

  for (const cls of cards) {
    try {
      let partEntries = [];   // [{ part, teacher }]
      let student = null;
      let group = null;
      if (cls.groupId) {
        if (!(cls.groupId in groupCache)) groupCache[cls.groupId] = await Group.findById(cls.groupId, 'studyParts teacher lessonPath catchUp members').lean(); // 📤 Item 19 C: + members
        group = groupCache[cls.groupId];
        partEntries = (group?.studyParts || []).map((k) => ({ part: k, teacher: null }));
      } else if (isTeacher) {
        const key = `${cls.studentGroupId}|${cls.studentGroupName}|${cls.title}`;
        if (!(key in studentCache)) {
          if (!allStudents) allStudents = await User.find({ role: 'student' });
          studentCache[key] = await findClassStudent({ studentGroupId: cls.studentGroupId, studentGroupName: cls.studentGroupName, title: cls.title, students: allStudents });
        }
        student = studentCache[key];
        partEntries = student?.studyParts || [];
      } else {
        student = viewer;
        partEntries = viewer.studyParts || [];
      }
      // 🏠 Item 47 step 4: the homework form (only for students the new system is on for; nothing is added for the others)
      if (isTeacher && (group || student)) {
        try {
          const homework = await require('./homework').cardInfo({ student, group }, homeworkCache);
          if (homework) cls.homework = homework;
        } catch (homeworkErr) {
          console.error('🏠 Homework: could not prepare a card:', homeworkErr.message);
        }
      }
      if (!partEntries.length) continue;

      // Which teacher is on this card: the teacher viewing it, or (for a student) the assigned teacher whose codes match
      let teacherId = null;
      if (isTeacher) teacherId = String(viewer._id);
      else if ((viewer.assignedTeachers || []).length) {
        for (const tId of viewer.assignedTeachers) {
          const id = String(tId);
          if (!(id in teacherCache)) teacherCache[id] = await User.findById(id, 'teacherGroupId whatsappGroupId legacyGroupIds').lean();
          const t = teacherCache[id];
          if (t && codesMatch(cls.teacherCodes || [], userGroupCodes(t, 'teacherGroupId'))) { teacherId = id; break; }
        }
      }
      const mine = partEntries.filter((e) => byKey[e.part] && (!e.teacher || !teacherId || String(e.teacher) === teacherId));
      const options = ordered(mine.map((e) => e.part));
      if (!options.length) continue;

      // The last class of this teacher with this student (or group) that saved its parts
      const q = { studyParts: { $exists: true, $ne: [] } };
      if (group) q.group = group._id; else if (student) q.student = student._id;
      if (teacherId) q.teacher = teacherId;
      const last = (group || student) ? await ClassSession.findOne(q, 'studyParts startTime').sort({ startTime: -1 }).lean() : null;
      cls.studyParts = { options, guess: guessNext(options.map((p) => p.key), last?.studyParts) };
      if (student) { cls.studyParts.studentId = String(student._id); cls.studyParts.studentName = student.name; } // 🎙️ Item 19 A: for the recitation counter
      // 📖 Item 19 B3: the teacher's card gets today's lesson per part with a course (+ the group's catch-ups)
      if (isTeacher && (group || student)) {
        try {
          const lessons = await require('./lessonPath').cardInfo({ options, student, group }, lessonCaches);
          if (lessons.length) cls.lessons = lessons;
        } catch (lessonErr) {
          console.error('📖 Lesson path: could not prepare a card:', lessonErr.message);
        }
        // 📤 Item 19 C (17 Dec): sent lessons that need the class: "Quiz not done" / "Answers to go over"
        try {
          const work = await require('./sentLessons').cardWork({ partKeys: options.map((p) => p.key), student, group });
          if (work.length && cls.homework) await require('./homework').markListed(work); // ✅ Item 47 step 6
          if (work.length) cls.sentWork = work;
        } catch (workErr) {
          console.error('📤 Sent lessons: could not prepare a card:', workErr.message);
        }
      }
    } catch (err) {
      console.error('📘 Study parts: could not prepare a card:', err.message); // never break the class list
    }
  }
};

module.exports = { SUBJECTS, DEFAULT_PARTS, listParts, addPart, cleanPartKeys, guessNext, attachToCards };
