// 💬 Item 47 step 12b (27 Dec 2026): ONE FULL MESSAGE after class (Ayman, 24 Dec), in place of "Class Completed" + "A new lesson is
// ready": notes, homework (for which day, how to hand it in), what is new, the LMS link. Only where the new system is on.
// A group class: the homework without any name, no result (Ayman, 27 Dec: other families read it too).
const Homework = require('../models/Homework');
const SentLesson = require('../models/SentLesson');
const GivenMaterial = require('../models/GivenMaterial');
const HW = require('./homework');
const F = require('./freshStart');

const HOW = { class: 'say it in class', file: 'send a photo or a file', writing: 'write the answer' };
const dayText = (due) => (due ? new Date(`${due}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }) : 'the next class');

// Is the full message on for this class? Any doubt = false: today's message goes out
const isOn = async ({ session, isGroup, find }) => {
  try {
    const s = await F.readSafe();
    if (s.launched) return true;
    if (isGroup || !s.testStudents.length) return false;
    const student = session?.student || (session ? null : await find());
    return !!student && s.testStudents.includes(String(student._id || student));
  } catch (err) {
    console.error('💬 Class message: could not check the new system (the old message is sent):', err.message);
    return false;
  }
};

// The same homework or material given to several children = one line; the names only when it is not for all of them
const oneLineEach = (rows, key, kids) => [...new Set(rows.map((r) => String(r[key])))].map((k) => {
  const same = rows.filter((r) => String(r[key]) === k);
  const who = kids.filter((c) => same.some((r) => String(r.child) === c.id));
  return { row: same[0], names: who.length && who.length < kids.length ? `${who.map((c) => c.name).join(', ')}: ` : '' };
});

const build = async ({ session, teacherName, studentName, resent = false }) => {
  const id = session._id;
  const student = session.student && (await require('../models/User').findById(session.student._id || session.student, 'name children').lean());
  const kids = session.group || !student ? [] : HW.activeChildren(student);
  const homework = oneLineEach(await Homework.find({ session: id }).sort({ createdAt: 1 }).lean(), 'item', kids).map(({ row: h, names }) => (h.kind === 'lesson'
    ? `• ${names}Lesson: ${h.text} (summary, quiz and questions)`
    : `• ${names}${HW.whatText(h)}, for ${dayText(h.due)} (${HOW[h.handIn] || 'see your dashboard'})${h.note ? `\n  _${h.note}_` : ''}`));

  const inHomework = new Set((await Homework.find({ session: id, kind: 'lesson' }, 'sentLesson').lean()).map((h) => String(h.sentLesson)));
  const lessons = [...new Set((await SentLesson.find({ session: id }, 'title').lean()).filter((l) => !inHomework.has(String(l._id))).map((l) => l.title?.en).filter(Boolean))].map((t) => `• Lesson: ${t}`);
  const given = session.calendarId ? await GivenMaterial.find({ classId: session.calendarId, removedAt: null, ...(session.group ? { group: session.group } : { student: session.student?._id || session.student }) }).sort({ at: 1 }).lean() : [];
  const titles = Object.fromEntries((await require('./materials').shown(given)).map((m) => [m.id, m]));
  const materials = oneLineEach(given.filter((g) => titles[String(g.give)]), 'give', kids).map(({ row: g, names }) => `• ${names}${titles[String(g.give)].title}${g.source === 'extra' ? ' (from your teacher)' : ''}`);

  const group = session.group ? await require('../models/Group').findById(session.group, 'name').lean() : null;
  const who = group ? `*Class:* ${group.name}` : `*Student:* ${studentName || student?.name || 'Student'}`;
  const none = session.homework ? 'No homework today.' : 'Please look in your dashboard.';
  const fresh = [...lessons, ...materials];
  return `🎓 *Class Completed!${resent ? ' (Resent)' : ''}*\n*Teacher:* ${teacherName || 'Teacher'}\n${who}\n\n📝 *Class Notes:*\n${session.notes || 'No notes provided.'}`
    + `\n\n🏠 *Homework:*\n${homework.length ? homework.join('\n') : none}`
    + (fresh.length ? `\n\n✨ *New for you:*\n${fresh.join('\n')}` : '')
    + '\n\n🔗 Everything is in your dashboard:\nhttps://lms.learnwithayman.com';
};

// Never throws: if something cannot be read, the family still gets the notes and the link
const text = async (args) => {
  try {
    return await build(args);
  } catch (err) {
    console.error('💬 Class message: the short one is sent:', err);
    const { session, teacherName, studentName } = args;
    return `🎓 *Class Completed!*\n*Teacher:* ${teacherName || 'Teacher'}\n*Student:* ${studentName || 'Student'}\n\n📝 *Class Notes:*\n${session.notes || 'No notes provided.'}\n\n🏠 Homework and lessons are in your dashboard:\nhttps://lms.learnwithayman.com`;
  }
};

module.exports = { isOn, text };
