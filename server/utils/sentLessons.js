// 📤 Item 19 C (17 Dec): lessons sent to students.
// - sendFromEndClass: End Class "Send this lesson to the student" (level + language) → one SentLesson per student.
// - buildPage: the LESSON PAGE drawn from the lesson file (Ayman 16 Dec: a summary of one or two papers, not the
//   slides): the surah, key words, main points, lessons, action plan, summary, discussion questions, quiz, homework.
//   Left out: cover, roadmap, story, pictures, diagrams, teacher notes, the teacher guide; the quiz's right answers and
//   the model answers never go to the page before their time (the server marks the quiz).
// - cardWork: what the teacher's class card shows IN CLASS (Ayman 17 Dec: no teacher work outside class time):
//   "Quiz not done" and "Answers to go over".
const Lesson = require('../models/Lesson');
const SentLesson = require('../models/SentLesson');

const PAGE_LAYOUTS = ['verse', 'words', 'explain', 'cards', 'roots', 'recitation', 'diamonds', 'action', 'recap'];
const QUIZ_TYPES = ['multiple_choice', 'true_false'];

// 👪 Item 47 step 5 (26 Dec): the children of a shared account, only when the new system is on for it ([] = one student, as before)
const kidsOf = async (user) => ((await require('./freshStart').isOnFor(user)) ? require('./homework').activeChildren(user) : []);
// Whose quiz and answers: the row itself, or the child's own part of it (made when first needed)
const slotOf = (row, child) => {
  if (!child) return row;
  let k = (row.kids || []).find((x) => String(x.child) === String(child));
  if (!k) { row.kids.push({ child }); k = row.kids[row.kids.length - 1]; }
  return k;
};
// The same, only to read
const readSlot = (row, child) => (!child ? row : (row.kids || []).find((x) => String(x.child) === String(child)) || { tries: [], bestScore: null, answers: [], answeredAt: null, discussedAt: null, comment: '' });
const quizDoneBy = (row, child) => !row.quizTotal || (readSlot(row, child).tries || []).length > 0;

// The Arabic copy of a version laid over the English, in the same order (as on the slides), model answers included
const toArabic = (V) => {
  if (!V || !V.ar) return V;
  const A = V.ar;
  return {
    ...V,
    label: A.label || V.label,
    slides: (V.slides || []).map((s, i) => {
      const a = (A.slides || [])[i] || {};
      return { ...s, titleEn: a.title || s.titleEn, body: a.body || s.body, answers: a.answers || s.answers, cite: A.slides?.[i] ? a.cite : s.cite,
        items: s.items && s.items.map((it, j) => ({ ...it, ...((a.items || [])[j] || {}) })) };
    }),
    quiz: (V.quiz || []).map((q, i) => {
      const a = (A.quiz || [])[i] || {};
      return { ...q, prompt: a.prompt || q.prompt, explanation: a.explanation || q.explanation,
        options: q.options && q.options.map((o, j) => ({ ...o, text: (a.options || [])[j] || o.text })) };
    }),
    homework: V.homework && { ...V.homework, ...(A.homework || {}) }
  };
};

// The version for a level + language (null when the level does not exist)
const versionOf = (data, level, lang) => {
  const V = data?.versions?.[level];
  if (!V) return null;
  return lang === 'ar' && V.ar ? toArabic(V) : V;
};

const cleanQ = (q) => String(q || '').replace(/^\s*[0-9٠-٩]+\.\s*/, '');
const quizOf = (V) => (V.quiz || []).filter((q) => QUIZ_TYPES.includes(q.type));
// The discussion questions of a version: [{ q, a }] (a = the model answer, or '')
const discussOf = (V) => (V.slides || []).filter((s) => s.layout === 'discuss')
  .flatMap((s) => (s.body || []).map((q, i) => ({ q: cleanQ(q), a: (s.answers || [])[i] || '' })));

// 📄 The lesson page (no right answers, no model answers)
const buildPage = (data, level, lang) => {
  const V = versionOf(data, level, lang);
  if (!V) return null;
  const ar = lang === 'ar';
  const sections = (V.slides || []).filter((s) => PAGE_LAYOUTS.includes(s.layout)).map((s) => ({
    layout: s.layout,
    title: s.titleEn || '',
    icon: s.icon || '',
    quran: s.quran || '',
    showAyahs: !!s.showAyahs,
    body: s.layout === 'verse' ? [] : (s.body || []),
    items: (s.items || []).map((it) => ({ icon: it.icon || '', qr: it.qr || '', ar: it.ar || '', en: it.en || '', text: it.text || '' })),
    cite: s.cite || [] // 📚 17 Dec: the sources of this part ({1} in the text), shown under it
  }));
  return {
    lessonId: data.lessonId,
    title: data.title || {},
    surah: data.surah ? { nameEn: data.surah.nameEn || '', nameAr: data.surah.nameAr || '',
      ayahs: (data.surah.ayahs || []).map((a) => ({ n: a.n, qr: a.qr, en: ar ? '' : (a.en || '') })) } : null,
    level,
    levelLabel: V.label || level,
    lang: ar ? 'ar' : 'en',
    sections,
    discuss: discussOf(V).map((x) => x.q),
    quiz: quizOf(V).map((q) => ({ id: q.id, type: q.type, prompt: q.prompt,
      options: q.type === 'true_false' ? [] : (q.options || []).map((o) => ({ id: o.id, text: o.text })) })),
    homework: V.homework ? { title: V.homework.title || '', estimatedMinutes: V.homework.estimatedMinutes || 0,
      steps: V.homework.steps || [], parentNote: V.homework.parentNote || '' } : null
  };
};

const modelAnswers = (data, level, lang) => {
  const V = versionOf(data, level, lang);
  return V ? discussOf(V).map((x) => x.a) : [];
};

// 📝 Marks one try: answers[i] = choice id or true / false → { score, total, results: [{ picked, right, ok, explanation }] }
const markQuiz = (data, level, lang, answers) => {
  const V = versionOf(data, level, lang);
  const Q = V ? quizOf(V) : [];
  const list = Array.isArray(answers) ? answers : [];
  const results = Q.map((q, i) => {
    let picked = list[i];
    if (q.type === 'true_false') picked = picked === true || picked === 'true' ? true : picked === false || picked === 'false' ? false : null;
    else picked = typeof picked === 'string' && (q.options || []).some((o) => o.id === picked) ? picked : null;
    return { picked, right: q.correct, ok: picked !== null && picked === q.correct, explanation: q.explanation || '' };
  });
  return { score: results.filter((r) => r.ok).length, total: Q.length, results };
};

// The levels of a lesson: [{ key, label, hasArabic }]
const levelsOf = (data) => Object.keys(data?.versions || {}).map((k) => ({ key: k, label: data.versions[k].label || k, hasArabic: !!data.versions[k].ar }));

// The active members of a group: [{ id, name }]
const groupMembers = (group) => (group?.members || []).filter((m) => !m.leftAt && m.student).map((m) => ({ id: String(m.student), name: m.name || '' }));

// The last level + language sent to this student (or this group): filled in next time
const lastChoice = async ({ studentId, groupId }) => {
  const q = groupId ? { group: groupId } : studentId ? { student: studentId, group: null } : null;
  if (!q) return null;
  const row = await SentLesson.findOne(q, 'level lang').sort({ sentAt: -1 }).lean();
  return row ? { level: row.level, lang: row.lang } : null;
};

// 🛑 End Class: lessons = the request's [{ part, result, send: { on, level, lang } }]; session.lessons = what
// lessonPath.saveFromEndClass saved (the lesson taught). Only CHECKED lessons are sent. Never throws.
// 📚 Item 45 (23 Dec): → { count, titles, names } = what was REALLY saved (for the "new lesson is ready" message).
const sendFromEndClass = async ({ session, lessons, teacher }) => {
  const wanted = (Array.isArray(lessons) ? lessons : []).filter((e) => e && e.send && e.send.on !== false && ['passed', 'repeat'].includes(e.result));
  if (!session || !wanted.length) return { count: 0, titles: [], names: [] };
  let count = 0;
  const titles = [];
  const names = [];
  let recipients = null;
  for (const e of wanted) {
    try {
      const taught = (session.lessons || []).find((x) => x.part === String(e.part || ''));
      if (!taught || !taught.lessonId) continue;
      const lesson = await Lesson.findOne({ lessonId: taught.lessonId, status: 'checked' }).lean();
      if (!lesson) continue;
      const level = String(e.send.level || '');
      const V = lesson.data?.versions?.[level];
      if (!V) continue;
      const lang = e.send.lang === 'ar' && V.ar ? 'ar' : 'en';
      if (!recipients) {
        if (session.group) {
          const Group = require('../models/Group');
          recipients = groupMembers(await Group.findById(session.group, 'members').lean());
        } else if (session.student) {
          const User = require('../models/User');
          const s = await User.findById(session.student._id || session.student, 'name').lean();
          recipients = s ? [{ id: String(s._id), name: s.name || '' }] : [];
        } else recipients = [];
      }
      const quizTotal = quizOf(V).length;
      for (const r of recipients) {
        const old = await SentLesson.findOne({ student: r.id, lessonId: lesson.lessonId });
        const doc = old || new SentLesson({ student: r.id, lessonId: lesson.lessonId });
        if (old && old.level !== level) {
          // another level = other questions: the old tries and answers do not fit it
          doc.tries = []; doc.bestScore = null; doc.answers = []; doc.answeredAt = null; doc.discussedAt = null; doc.discussedBy = null; doc.comment = ''; doc.kids = [];
        }
        Object.assign(doc, {
          studentName: r.name, group: session.group || null, session: session._id, teacher: teacher?._id || null, teacherName: teacher?.name || '',
          part: taught.part, title: { en: lesson.title?.en || '', ar: lesson.title?.ar || '' }, level, levelLabel: V.label || level, lang,
          sentAt: new Date(), quizTotal
        });
        await doc.save();
        count += 1;
        const shown = lesson.title?.en || lesson.lessonId; // the message is in English
        if (!titles.includes(shown)) titles.push(shown);
        if (r.name && !names.includes(r.name)) names.push(r.name);
      }
    } catch (err) {
      console.error('📤 End class: could not send a lesson:', err.message);
    }
  }
  return { count, titles, names };
};

// 📚 Item 45 (23 Dec, Ayman: "there is no message sent"): tells the student group that the lesson is in the account.
// One message per class, with every lesson of that class. No "&" in it (the phone cuts a message there).
const readyMessage = ({ who, titles }) => {
  const many = titles.length > 1;
  return `📚 *${many ? 'New lessons are ready!' : 'A new lesson is ready!'}*\n*Student:* ${who || 'Student'}\n`
    + (many ? `*Lessons:*\n${titles.map((t) => `• ${t}`).join('\n')}` : `*Lesson:* ${titles[0]}`)
    + `\n\n${many ? 'They are' : 'It is'} in the student's account now:\n📄 Lesson summary (can be printed)\n📝 Quiz\n✍️ Questions to think about\n🏠 Homework\n\n🔗 https://lms.learnwithayman.com`;
};

// 👪 Step 5: the same for accounts shared by brothers and sisters (new system on): one line per CHILD, with the child's name
const sharedWork = async (ids, partKeys) => {
  const s = await require('./freshStart').readSafe();
  const on = ids.filter((id) => s.launched || s.testStudents.includes(id));
  if (!on.length) return { ids: [], list: [] };
  const users = (await require('../models/User').find({ _id: { $in: on } }, 'name children').lean())
    .map((u) => ({ id: String(u._id), kids: require('./homework').activeChildren(u) })).filter((u) => u.kids.length);
  const rows = await SentLesson.find({ student: { $in: users.map((u) => u.id) }, part: { $in: partKeys } }, 'student studentName lessonId title tries quizTotal answeredAt discussedAt sentAt kids').sort({ sentAt: -1 }).limit(20).lean();
  const list = rows.flatMap((r) => {
    const base = { id: String(r._id), lessonId: r.lessonId, title: r.title?.en || r.lessonId };
    const together = (r.tries || []).some((t) => t.at >= r.sentAt); // done by the account before each child had their own
    const each = users.find((u) => u.id === String(r.student)).kids.map((c) => {
      const k = readSlot(r, c.id);
      return { ...base, child: c.id, studentName: c.name, quizDone: together || quizDoneBy(r, c.id), answersWaiting: !!k.answeredAt && !k.discussedAt };
    });
    const old = { ...base, studentName: r.studentName, quizDone: true, answersWaiting: !!r.answeredAt && !r.discussedAt };
    return [...each, old].filter((w) => !w.quizDone || w.answersWaiting);
  });
  return { ids: users.map((u) => u.id), list };
};

// 📌 The teacher's class card (in class): sent lessons of this student / group in the card's parts that still need
// something: the quiz not done, or answers waiting to be gone over. → [{ id, studentName, lessonId, title, quizDone, answersWaiting }]
const cardWork = async ({ partKeys, student, group }) => {
  const ids = group ? groupMembers(group).map((m) => m.id) : student ? [String(student._id)] : [];
  if (!ids.length || !(partKeys || []).length) return [];
  const shared = await sharedWork(ids, partKeys);
  const rows = await SentLesson.find({
    student: { $in: ids.filter((id) => !shared.ids.includes(id)) }, part: { $in: partKeys },
    $or: [{ 'tries.0': { $exists: false }, quizTotal: { $gt: 0 } }, { answeredAt: { $ne: null }, discussedAt: null }]
  }, 'studentName lessonId title tries quizTotal answeredAt discussedAt sentAt').sort({ sentAt: -1 }).limit(20).lean();
  return [...rows.map((r) => ({
    id: String(r._id), studentName: r.studentName, lessonId: r.lessonId, title: r.title?.en || r.lessonId,
    quizDone: (r.tries || []).length > 0 || !r.quizTotal, answersWaiting: !!r.answeredAt && !r.discussedAt
  })), ...shared.list];
};

module.exports = { toArabic, versionOf, buildPage, modelAnswers, markQuiz, levelsOf, lastChoice, groupMembers, sendFromEndClass, readyMessage, cardWork, discussOf, kidsOf, slotOf, readSlot, quizDoneBy };
