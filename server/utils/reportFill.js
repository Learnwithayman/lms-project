// 🧾 Item 47 step 10 (27 Dec 2026): THE MONTHLY REPORT FILLS ITSELF IN: homework done, quizzes, recitation and letters of the
// month, as ready text for the "Subject Notes" of the report form. The teacher checks it, can change it, and sends it.
// Extras never count. Only for students the new system is on for.
const F = require('./freshStart');
const Homework = require('../models/Homework');
const SentLesson = require('../models/SentLesson');
const HW = require('./homework');
const L = require('./letters');

const TZ = 'America/New_York';
const SUBJECTS = ['quran', 'arabic', 'islamicStudies'];
const id = (v) => String(v || '');

// Gone over (done / closed), or it was still not done when the next class of its subject came. Homework that is waiting
// for its first check does not count yet, so the last homework of the month never looks "not done"
const counts = (h, sessions) => {
  if (['done', 'closed'].includes(h.status)) return true;
  if (h.status !== 'todo') return false;
  if ((h.checks || []).length) return true;
  return sessions.some((s) => s.startTime > h.createdAt && id(s._id) !== id(h.session) && (!h.part || (s.studyParts || []).includes(h.part)) && (!h.due || h.due <= new Date(s.startTime).toLocaleDateString('en-CA', { timeZone: TZ })));
};

// → { quran: 'text', arabic: '', islamicStudies: '' } for THIS teacher's subjects, or null
const fill = async ({ student, teacher, monthYear }) => {
  if (!(await F.isOnFor(student))) return null;
  const D = require('./reportDuties');
  const key = D.normMonth(monthYear);
  if (!key) return null;
  const inMonth = (d) => d && D.monthIn(d, TZ) === key;
  const from = new Date(`${key}-01T00:00:00Z`);
  const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 2));
  const between = { $gte: from, $lt: to };

  const parts = await require('./studyParts').listParts();
  const subjectOf = Object.fromEntries(parts.map((p) => [p.key, p.subject]));
  const me = id(teacher._id);
  const myPart = (part) => { const e = (student.studyParts || []).find((x) => x.part === part); return !!e && (!e.teacher || id(e.teacher) === me); };
  const mine = (row) => (row.teacher ? id(row.teacher) === me : false) || myPart(row.part);

  const homework = (await Homework.find({ student: student._id, createdAt: between }).lean()).filter((h) => inMonth(h.createdAt) && mine(h));
  const sessions = await require('../models/ClassSession').find({ $or: [{ student: student._id }, { attendance: { $elemMatch: { student: student._id, status: 'present' } } }], status: 'completed', startTime: { $gte: from }, notes: { $not: /^Student marked Absent/i } }, 'startTime studyParts').lean();
  const lessons = (await SentLesson.find({ student: student._id, $or: [{ 'tries.at': between }, { 'kids.tries.at': between }] }, 'part teacher tries kids quizTotal').lean()).filter(mine);
  const rounds = (await require('../models/QuranRecitation').find({ student: student._id, teacher: teacher._id, classDate: between }).sort({ classDate: 1, createdAt: 1 }).lean()).filter((r) => inMonth(r.classDate));
  // The letters as they were at the end of the month; "correct now" = became correct this month
  const letters = (await require('../models/LetterMark').find({ student: student._id, 'changes.teacher': teacher._id }).lean()).map((r) => {
    const last = [...r.changes].reverse().find((c) => c.at < to && D.monthIn(c.at, TZ) <= key);
    return last && (last.to === 'work' || inMonth(last.at)) ? { sound: r.sound, child: r.child, state: last.to } : null;
  }).filter(Boolean);
  const studied = (student.studyParts || []).map((e) => subjectOf[e.part]);
  const lettersIn = studied.includes('quran') || !studied.includes('arabic') ? 'quran' : 'arabic';

  const kids = HW.activeChildren(student);
  const out = {};
  for (const subject of SUBJECTS) {
    const lines = (kids.length ? kids : [{ id: '', name: '' }]).map((kid) => {
      const own = (x) => !x.child || !kid.id || id(x.child) === kid.id;
      const say = [];
      const work = homework.filter((h) => subjectOf[h.part] === subject && own(h) && counts(h, sessions));
      if (work.length) say.push(`Homework: ${work.filter((h) => h.status === 'done').length} of ${work.length} done.`);
      // each quiz once, with its best mark of the month
      const marks = lessons.filter((l) => subjectOf[l.part] === subject).map((l) => {
        const tries = ((kid.id ? (l.kids || []).find((k) => id(k.child) === kid.id)?.tries : l.tries) || []).filter((t) => inMonth(t.at) && t.total > 0);
        return tries.length ? Math.max(...tries.map((t) => t.score / t.total)) : null;
      }).filter((m) => m !== null);
      if (marks.length) say.push(`Quizzes: ${marks.length} taken, average ${Math.round((marks.reduce((a, b) => a + b, 0) / marks.length) * 100)}%.`);
      if (subject === lettersIn) {
        const now = L.summary(letters, kid.id || null);
        if (now.ok.length) say.push(`Letters and sounds, correct now: ${now.ok.join(', ')}.`);
        if (now.work.length) say.push(`Working on: ${now.work.join(', ')}.`);
      }
      return say.length ? `${kid.name ? `${kid.name}. ` : ''}${say.join(' ')}` : '';
    }).filter(Boolean);
    if (subject === 'quran' && rounds.length) {
      const { surahInfo } = require('./surahs');
      const last = [...rounds].reverse().find((r) => r.part === 'new') || rounds[rounds.length - 1];
      const average = Math.round((rounds.reduce((a, r) => a + r.finalMark, 0) / rounds.length) * 10) / 10;
      lines.push(`Recitation: ${rounds.length === 1 ? 'once' : `${rounds.length} times`}, average mark ${average}/10. Reached: ${surahInfo(last.to.surah).name} ${last.to.ayah}.`);
    }
    out[subject] = lines.join('\n');
  }
  return SUBJECTS.some((s) => out[s]) ? out : null;
};

// A problem here never stops the report form
const fillSafe = async (args) => {
  try { return await fill(args); } catch (err) { console.error('🧾 Report: could not fill it in:', err.message); return null; }
};

module.exports = { fill, fillSafe, counts };
