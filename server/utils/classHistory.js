// 🕰 Item 47 step 9 (27 Dec 2026): CLASS HISTORY: one card per class: date, teacher, attendance, notes, lesson, homework and
// its result, extras, recording. All classes, newest first. By the STUDENT of the class (or the attendance list of a group
// class), never by the WhatsApp group: brothers and sisters with their own accounts see only their own classes.
const ClassSession = require('../models/ClassSession');
const Homework = require('../models/Homework');
const GivenMaterial = require('../models/GivenMaterial');
const SentLesson = require('../models/SentLesson');
const HW = require('./homework');
const M = require('./materials');

const RECORDING_DAYS = 30; // Ayman, 24 Dec. A pasted link: the video is on the teacher's side, here only the link goes
const PAGE = 20;
const id = (v) => (v ? String(v) : '');

// The family sees the link until `until`; the admin always sees it, and can press "Keep"
const recordingOf = (s, isAdmin) => {
  if (!s.recordingFile && !/^https?:\/\//i.test(s.recordingLink || '')) return null;
  if (s.recordingFile && s.recordingDeletedAt) return { url: '', until: null, gone: true, keep: false, deleted: true }; // 🎥 step 12e
  const url = s.recordingFile ? require('./recordings').watchLink(s._id) : s.recordingLink;
  const until = new Date(new Date(s.startTime).getTime() + RECORDING_DAYS * 86400000);
  const gone = !s.recordingKeep && until < new Date();
  return { url: gone && !isAdmin ? '' : url, until: s.recordingKeep ? null : until, gone, keep: s.recordingKeep === true };
};

const statusOf = (s, student) => {
  if (s.status === 'cancelled') return 'cancelled';
  if (/^Student marked Absent/i.test(s.notes || '')) return 'absent';
  return (student && (s.attendance || []).find((a) => id(a.student) === student)?.status === 'absent') ? 'absent' : 'attended';
};

// student = one student (their own page, or the teacher / admin looking at them) · group = a whole group class (its teacher)
// who = 'student' | 'teacher' | 'admin'
const history = async ({ student, group, who, part, before }) => {
  const me = student ? id(student._id) : '';
  const all = { status: { $in: ['completed', 'cancelled'] }, subject: { $not: /Free trial/i }, ...(group ? { group } : { $or: [{ student: student._id }, { 'attendance.student': student._id }] }) };
  const label = Object.fromEntries((await require('./studyParts').listParts()).map((p) => [p.key, p.label]));
  const parts = (await ClassSession.distinct('studyParts', all)).filter((k) => label[k]);
  const q = { ...all };
  if (typeof part === 'string' && parts.includes(part)) q.studyParts = part;
  const from = new Date(typeof before === 'string' ? before : NaN);
  if (!isNaN(from)) q.startTime = { $lt: from };
  const found = await ClassSession.find(q).sort({ startTime: -1 }).limit(PAGE + 1).populate('teacher', 'name').lean();
  const list = found.slice(0, PAGE);

  const mine = student ? { student: student._id } : {};
  const homework = await Homework.find({ session: { $in: list.map((s) => s._id) }, ...mine }).sort({ createdAt: 1 }).lean();
  const calendarIds = list.map((s) => s.calendarId).filter(Boolean);
  const given = calendarIds.length ? await GivenMaterial.find({ classId: { $in: calendarIds }, removedAt: null, ...(student ? mine : { group }) }).sort({ at: 1 }).lean() : [];
  const extras = await M.shown(given);
  const lessons = who === 'student' ? await SentLesson.find({ student: student._id, lessonId: { $in: list.flatMap((s) => (s.lessons || []).map((l) => l.lessonId)).filter(Boolean) } }, 'lessonId').lean() : [];
  const names = group ? Object.fromEntries((await require('../models/User').find({ _id: { $in: homework.map((h) => h.student) } }, 'name').lean()).map((u) => [id(u._id), u.name])) : {};

  const work = (s) => {
    const rows = homework.filter((h) => id(h.session) === id(s._id));
    const one = (h) => { const last = (h.checks || [])[(h.checks || []).length - 1]; return { child: id(h.child), part: label[h.part] || '', what: `${h.kind === 'lesson' ? 'Lesson: ' : ''}${HW.whatText(h)}`, state: h.status, again: last?.result === 'again', comment: last?.comment || '' }; };
    if (!group) return rows.map(one);
    // A group class: one line per homework, with who has not done it yet
    return [...new Set(rows.map((h) => id(h.item)))].map((item) => {
      const same = rows.filter((h) => id(h.item) === item);
      return { ...one(same[0]), state: '', again: false, comment: '', done: same.filter((h) => h.status === 'done').length, of: same.length, notYet: [...new Set(same.filter((h) => h.status !== 'done').map((h) => names[id(h.student)] || ''))].filter(Boolean) };
    });
  };
  const gives = (s) => {
    const keys = new Set(given.filter((g) => s.calendarId && g.classId === s.calendarId).map((g) => id(g.give)));
    const rows = extras.filter((x) => keys.has(x.id));
    return who === 'student' ? rows : rows.filter((x, i) => rows.findIndex((y) => y.id === x.id) === i); // once for all children
  };

  return {
    parts: parts.map((key) => ({ key, label: label[key] })).sort((a, b) => a.label.localeCompare(b.label)),
    more: found.length > PAGE,
    classes: list.map((s) => {
      const status = statusOf(s, me);
      const rows = work(s);
      return {
        id: id(s._id), at: s.startTime, minutes: s.durationMinutes || null, teacherName: s.teacher?.name || '', isGroup: !!s.group, status,
        parts: (s.studyParts || []).map((k) => label[k]).filter(Boolean),
        notes: /^Student marked Absent/i.test(s.notes || '') ? '' : s.notes || '',
        lessons: (s.lessons || []).map((l) => ({ title: l.title || (l.lesson ? `Lesson ${l.lesson}` : ''), result: who === 'student' ? '' : l.result || '', open: id(lessons.find((x) => x.lessonId === l.lessonId)?._id) })).filter((l) => l.title),
        homework: rows, homeworkText: rows.length ? '' : s.homework || '',
        materials: gives(s),
        attendance: group ? (s.attendance || []).map((a) => ({ name: a.name, status: a.status })) : [],
        recording: recordingOf(s, who === 'admin')
      };
    })
  };
};

module.exports = { RECORDING_DAYS, history, recordingOf, statusOf };
