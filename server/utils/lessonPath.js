// 📖 Item 19 B3 (15 Dec): the student's (or group's) lesson PATH + Passed / Repeat.
// A study part has a path only when the library has a course for it (e.g. Meanings / tafsir → Juz 'Amma).
// - The card shows the current lesson ("Lesson 12 · Al-Asr"), "Choose another", and the group's catch-ups.
// - End Class saves Passed / Repeat: the path moves to the next lesson the teacher left (by default the one after
//   the lesson taught). In a group, a student unticked or absent gets a catch-up (cleared with Done on the card).
// - Saved on the class too (ClassSession.lessons), for the self-filling report later.
const Lesson = require('../models/Lesson');

// part → { key, title } of its course (from the lessons in the library).
// checkedOnly (the teacher's card): a course shows only after the admin marked at least one of its lessons checked
const coursesByPart = async ({ checkedOnly = false } = {}) => {
  const rows = await Lesson.find(checkedOnly ? { status: 'checked' } : {}, 'part course').sort({ 'course.key': 1, order: 1 }).lean();
  const out = {};
  rows.forEach((r) => { if (r.part && r.course?.key && !out[r.part]) out[r.part] = { key: r.course.key, title: r.course.title || r.course.key }; });
  return out;
};

// The lessons of a course: order → { lessonId, title, ready (checked) }
const courseLessons = async (courseKey, cache = {}) => {
  if (!cache[courseKey]) {
    const rows = await Lesson.find({ 'course.key': courseKey }, 'lessonId order title status').sort({ order: 1 }).lean();
    cache[courseKey] = Object.fromEntries(rows.map((r) => [r.order, { lessonId: r.lessonId, title: r.title?.en || r.lessonId, ready: r.status === 'checked' }]));
  }
  return cache[courseKey];
};

const lessonNo = (n, fallback = 1) => { const v = Math.round(Number(n)); return v >= 1 && v <= 999 ? v : fallback; };
const currentOf = (pathList, part, courseKey) => {
  const e = (pathList || []).find((p) => p.part === part && p.course === courseKey);
  return lessonNo(e?.lesson, 1);
};

// One lesson line: { order, lessonId, title, ready } (no lessonId = not in the library yet)
const lessonAt = (lessons, order) => ({ order, ...(lessons[order] || { lessonId: null, title: '', ready: false }) });

// Choices for a list: lessons 1 .. the last one made (or the current one + 1)
const choicesFor = (lessons, current) => {
  const last = Math.max(current, ...Object.keys(lessons).map(Number), 0) + 1;
  const out = [];
  for (let i = 1; i <= last; i += 1) out.push(lessonAt(lessons, i));
  return out;
};

// 📖 The card: [{ part, partLabel, course, current, choices, catchUps }] for each part with a course
const cardInfo = async ({ options, student, group }, caches = {}) => {
  caches.courses = caches.courses || await coursesByPart({ checkedOnly: true });
  caches.lessons = caches.lessons || {};
  const pathList = (group || student)?.lessonPath || [];
  const out = [];
  for (const p of options) {
    const course = caches.courses[p.key];
    if (!course) continue;
    const lessons = await courseLessons(course.key, caches.lessons);
    const current = currentOf(pathList, p.key, course.key);
    const catchUps = group ? (group.catchUp || []).filter((c) => c.part === p.key && !c.doneAt)
      .map((c) => ({ id: String(c._id), studentId: String(c.student), name: c.name, order: c.lesson, title: c.title || '', lessonId: lessons[c.lesson]?.ready ? lessons[c.lesson].lessonId : null })) : [];
    out.push({ part: p.key, partLabel: p.label, course, current: lessonAt(lessons, current), choices: choicesFor(lessons, current), catchUps });
  }
  return out;
};

const setPath = (doc, part, courseKey, lesson) => {
  doc.lessonPath = (doc.lessonPath || []).filter((e) => !(e.part === part && e.course === courseKey));
  doc.lessonPath.push({ part, course: courseKey, lesson });
};

// 🛑 End Class: lessons = [{ part, taught, result: 'passed' | 'repeat', next, catchUp: [studentIds] }]
// session = the saved ClassSession (session.group set for a group class, else session.student)
const saveFromEndClass = async ({ session, lessons }) => {
  const list = (Array.isArray(lessons) ? lessons : []).filter((e) => e && ['passed', 'repeat'].includes(e.result));
  if (!session || !list.length) return;
  const User = require('../models/User');
  const Group = require('../models/Group');
  const courses = await coursesByPart();
  const cache = {};
  const group = session.group ? await Group.findById(session.group) : null;
  const student = !group && session.student ? await User.findById(session.student._id || session.student) : null;
  const target = group || student;
  const presentNames = Object.fromEntries((session.attendance || []).map((a) => [String(a.student), a.name || '']));
  const saved = [];
  for (const e of list) {
    const part = String(e.part || '');
    const course = courses[part];
    if (!course) continue;
    const lessonsOf = await courseLessons(course.key, cache);
    const taught = lessonNo(e.taught, target ? currentOf(target.lessonPath, part, course.key) : 1);
    const next = lessonNo(e.next, e.result === 'passed' ? taught + 1 : taught);
    // Catch-up: group + Passed only, members of this class
    const catchUp = group && e.result === 'passed'
      ? [...new Set((Array.isArray(e.catchUp) ? e.catchUp : []).map(String))].filter((id) => id in presentNames)
      : [];
    if (target) setPath(target, part, course.key, next);
    if (group) {
      group.catchUp = group.catchUp || [];
      catchUp.forEach((id) => {
        const already = group.catchUp.some((c) => String(c.student) === id && c.part === part && c.lesson === taught && !c.doneAt);
        if (!already) group.catchUp.push({ student: id, name: presentNames[id], part, course: course.key, lesson: taught, title: lessonsOf[taught]?.title || '', date: new Date() });
      });
    }
    saved.push({ part, course: course.key, lesson: taught, lessonId: lessonsOf[taught]?.lessonId || '', title: lessonsOf[taught]?.title || '', result: e.result, next, catchUp });
  }
  if (!saved.length) return;
  if (target) await target.save();
  session.lessons = saved;
  await session.save();
};

module.exports = { coursesByPart, courseLessons, cardInfo, choicesFor, lessonAt, currentOf, setPath, saveFromEndClass, lessonNo };
