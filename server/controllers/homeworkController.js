// 🏠 Item 47 step 4 (25 Dec 2026): the student's page "My materials" and the teacher's correction of a homework (24 hours).
// 📥 Step 5 (26 Dec 2026): the student hands it in: photos / a PDF, writing, or "I finished" for a ready lesson.
// ✅ Step 6 (27 Dec 2026): the teacher goes over it in class: Done / Do again / Close it, an optional comment, Undo.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Homework = require('../models/Homework');
const ClassSession = require('../models/ClassSession');
const User = require('../models/User');
const HW = require('../utils/homework');
const F = require('../utils/freshStart');
const SP = require('../utils/studyParts');
const SL = require('../utils/sentLessons');
const SentLesson = require('../models/SentLesson');
const StoredFile = require('../models/StoredFile');
const Files = require('./fileController');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };
const day = () => new Date(Date.now() - HW.FIX_HOURS * 3600000);
const MAX_TEXT = 3000;
const MAX_NOTE = 500;
const lastCheck = (h) => (h.checks || [])[(h.checks || []).length - 1] || null;
// files = the saved files of these homeworks; quizDone = for a ready lesson
const forStudent = (h, files = [], quizDone = undefined) => ({
  id: String(h._id), child: h.child ? String(h.child) : '', part: h.part, what: HW.whatText(h), note: h.note, handIn: h.handIn, due: h.due,
  library: h.library ? String(h.library) : '', // 📚 step 7: opened from the materials of the page
  teacherName: h.teacherName, at: h.createdAt, lesson: h.sentLesson ? String(h.sentLesson) : '',
  checked: lastCheck(h) && h.status !== 'handedIn' ? { result: lastCheck(h).result, comment: lastCheck(h).comment, at: lastCheck(h).at } : null, // ✅ step 6
  handedAt: h.status === 'handedIn' ? h.handedAt : null, practicedAt: h.practicedAt || null, quizDone,
  text: h.work?.text || '', toTeacher: h.work?.note || '', links: h.work?.links || [],
  files: (h.work?.files || []).map((id) => files.find((f) => String(f._id) === String(id))).filter(Boolean).map((f) => { const p = Files.forPage(f); return { id: p.id, type: p.type, size: p.size, open: p.open }; })
});
const filesOf = (list) => StoredFile.find({ _id: { $in: list.flatMap((h) => h.work?.files || []) }, deletedAt: null }).lean();
// One homework, fresh from the database
const answer = async (res, id) => {
  const h = await Homework.findById(id).lean();
  const lesson = h.sentLesson ? await SentLesson.findById(h.sentLesson, 'quizTotal tries kids').lean() : null;
  res.json({ homework: forStudent(h, await filesOf([h]), lesson ? SL.quizDoneBy(lesson, h.child) : undefined) });
};

const lastMoved = (h) => (h.status === 'done' ? lastCheck(h).at : h.handedAt);

// The page LWA Classroom of one student. inClass = { now, teacher }: opened by the teacher in class. A group class shows only what
// was given in the group; what a student wrote or sent to another teacher stays between them
const pageOf = async (userId, inClass = null) => {
  const me = await User.findById(userId, 'name children studyParts lessonPath').populate('studyParts.teacher', 'name').lean();
  const parts = await SP.listParts();
  const group = inClass?.now.group ? await require('../models/Group').findById(inClass.now.group, 'studyParts lessonPath').lean() : null;
  const only = group ? { group: group._id } : {};
  const user = inClass?.now.users.find((u) => String(u._id) === String(me._id));
  const myPart = (part) => { const e = (user?.studyParts || []).find((x) => x.part === part); return !inClass || inClass.now.admin || !e?.teacher || String(e.teacher) === String(inClass.teacher._id); };
  const homework = (await Homework.find({ student: me._id, ...only }).sort({ createdAt: -1 }).limit(200).lean())
    .map((h) => (!inClass || HW.isForClass(h, inClass.now, inClass.teacher) ? h : { ...h, work: {} }));
  const Recitation = require('../models/QuranRecitation');
  const LP = require('../utils/lessonPath');
  const { surahInfo } = require('../utils/surahs');
  const lessons = await SentLesson.find({ student: me._id, ...only }, 'part lessonId title sentAt levelLabel quizTotal tries bestScore kids').sort({ sentAt: -1 }).limit(100).lean();
  const files = await filesOf(homework);
  const shown = (list) => list.map((h) => { const l = h.sentLesson && lessons.find((x) => String(x._id) === String(h.sentLesson)); return forStudent(h, files, l ? SL.quizDoneBy(l, h.child) : undefined); });
  const rounds = await Recitation.find({ student: me._id, ...only }).sort({ classDate: -1, createdAt: -1 }).limit(5).lean();
  const courses = await LP.coursesByPart();
  const verses = (r) => (r.from.surah === r.to.surah ? `${surahInfo(r.from.surah).name} ${r.from.ayah}-${r.to.ayah}` : `${surahInfo(r.from.surah).name} ${r.from.ayah} to ${surahInfo(r.to.surah).name} ${r.to.ayah}`);

  const children = HW.activeChildren(me);
  // The place reached by the last homework of one child
  const lastPlace = (key, child) => {
    const h = homework.find((x) => x.part === key && x.source === 'form' && x.kind !== 'other' && (!child || !x.child || String(x.child) === child));
    if (!h) return '';
    if (h.to?.surah) return `${surahInfo(h.to.surah).name} ${h.to.ayah}`;
    if (!h.page) return h.book;
    return `${/^\d/.test(h.page) ? 'page ' : ''}${h.page}${h.book ? ` (${h.book})` : ''}`;
  };

  // One box per study part; a homework of another part (or General) still gets its box
  const materials = await require('../utils/materials').ofStudent(me._id, only); // 📚 step 7
  // 🏫 The quiz of a lesson, by child: { tries, best, total }
  const quizOf = (l) => Object.fromEntries((children.length ? children.map((c) => c.id) : ['']).map((id) => { const s = SL.readSlot(l, id); return [id, { tries: (s.tries || []).length, best: s.bestScore ?? null, total: l.quizTotal || 0 }]; }));
  const keys = [...new Set([...(group ? group.studyParts || [] : (me.studyParts || []).map((e) => e.part)), ...homework.map((h) => h.part), ...materials.map((m) => m.part)])];
  const boxes = [];
  for (const p of [...parts.filter((x) => keys.includes(x.key)), ...(keys.includes('') ? [{ key: '', label: 'General', subject: '' }] : [])]) {
    let at = '';
    if (courses[p.key]) {
      const list = await LP.courseLessons(courses[p.key].key);
      const now = LP.lessonAt(list, LP.currentOf((group || me).lessonPath, p.key, courses[p.key].key));
      at = `Lesson ${now.order}${now.title ? `, ${now.title}` : ''}`;
    } else if (p.key === 'quran_recitation' && rounds.length) at = `${surahInfo(rounds[0].to.surah).name} ${rounds[0].to.ayah}`;
    boxes.push({
      key: p.key, label: p.label, subject: p.subject,
      at: Object.fromEntries((children.length ? children.map((c) => c.id) : ['']).map((id) => [id, at || lastPlace(p.key, id)])), // by child
      teacherName: (me.studyParts || []).find((e) => e.part === p.key)?.teacher?.name || '',
      lessons: lessons.filter((l) => l.part === p.key).slice(0, 5).map((l) => ({ id: String(l._id), title: l.title?.en || 'Lesson', level: l.levelLabel, at: l.sentAt, quiz: quizOf(l), ...(inClass ? { lessonId: l.lessonId } : {}) })),
      marks: p.key === 'quran_recitation' ? rounds.map((r) => ({ id: String(r._id), what: verses(r), mark: r.finalMark, at: r.classDate })) : []
    });
  }
  // 🔤 Step 8: "My letters", in the box of the recitation (or of the Arabic, for a student who has no recitation)
  const letterRows = await require('../models/LetterMark').find({ student: me._id, state: { $ne: '' } }, 'child sound state').lean();
  const lettersBox = boxes.find((b) => b.key === 'quran_recitation') || boxes.find((b) => b.subject === 'arabic') || boxes.find((b) => b.subject === 'quran') || boxes[0];
  if (lettersBox && letterRows.length) lettersBox.letters = Object.fromEntries((children.length ? children.map((c) => c.id) : ['']).map((id) => [id, require('../utils/letters').summary(letterRows, id)]));
  const samples = group ? [] : (await require('../utils/fileCleanup').samplesFor(me._id)).filter((s) => myPart(s.part)); // 🖼️ Step 11: "My work, then and now"
  boxes.forEach((b) => { b.samples = samples.filter((s) => s.part === b.key); });
  return { ...(await require('../utils/classroomPosts').ofPage(me, inClass)), children, materials, todo: shown(homework.filter((h) => h.status === 'todo')), done: shown(homework.filter((h) => ['handedIn', 'done'].includes(h.status)).sort((a, b) => lastMoved(b) - lastMoved(a)).slice(0, 20)), boxes };
};

// GET /api/homework/mine (a student the new system is on for) → the student's page LWA Classroom ("Open class")
const mine = asyncHandler(async (req, res) => res.json(await pageOf(req.user._id)));

// 🏫 GET /api/homework/classrooms (teacher; the admin: all of them) → { students, groups }: the ones they can open
const classrooms = asyncHandler(async (req, res) => res.json(await require('../utils/myClassrooms').listFor(req.user)));
// From the class card (?class=, at class time) or from the list, any day (?student= / ?group=)
const whichClassroom = asyncHandler(async (req, res, next) => {
  req.now = req.query.class && req.user.role !== 'admin' ? await HW.classNow(req.user, typeof req.query.class === 'string' ? req.query.class : '') : await require('../utils/myClassrooms').openFor(req.user, req.query);
  if (!req.now.ok) refuse(res, 403, req.now.message);
  next();
});
// 🏫 GET /api/homework/classroom → the same page of each student of this class, only to look
const classroom = asyncHandler(async (req, res) => {
  const students = [];
  for (const u of req.now.users) students.push({ id: String(u._id), name: u.name, page: await pageOf(u._id, { now: req.now, teacher: req.user }) });
  res.json({ group: !!req.now.group, admin: !!req.now.admin, students });
});

// One class for the correction form
const forFix = async (session, byKey) => {
  const student = session.student;
  const rows = await Homework.find({ session: session._id }).sort({ createdAt: 1 }).lean();
  const lessons = await SentLesson.find({ session: session._id }, 'part').lean();
  const items = [];
  const sameWork = (i, h) => i.item === String(h.item) && i.what === HW.whatText(h) && i.note === h.note && i.handIn === h.handIn && i.due === h.due;
  rows.filter((h) => h.source === 'form').forEach((h) => {
    const same = items.find((i) => sameWork(i, h));
    if (same) { if (h.child && !same.children.includes(String(h.child))) same.children.push(String(h.child)); return; }
    items.push({ item: String(h.item), what: HW.whatText(h), part: h.part, children: h.child ? [String(h.child)] : [], kind: h.kind, from: h.from, to: h.to, book: h.book, page: h.page, library: h.library ? String(h.library) : '', text: h.text, note: h.note, handIn: h.handIn, due: h.due });
  });
  return {
    sessionId: String(session._id), student: session.group || !student ? '' : String(student._id), group: session.group ? String(session.group) : '', title: student?.name || session.studentGroupName || session.subject, at: session.startTime, words: session.homework || '',
    parts: (session.studyParts || []).map((k) => byKey[k]).filter(Boolean), lessonParts: [...new Set(lessons.map((l) => l.part))],
    children: session.group ? [] : HW.activeChildren(student), last: student && !session.group ? await HW.lastOf(student._id) : {}, items
  };
};

// GET /api/homework/recent (teacher) → my classes of the last 24 hours whose homework is in the LMS
const recent = asyncHandler(async (req, res) => {
  const s = await F.readSafe();
  if (!s.launched && !s.testStudents.length) return res.json({ classes: [] });
  const who = s.launched ? {} : { student: { $in: s.testStudents }, group: null };
  const sessions = await ClassSession.find({ teacher: req.user._id, status: 'completed', startTime: { $gte: day() }, subject: { $not: /Free trial/i }, ...who }).sort({ startTime: -1 }).limit(20).populate('student', 'name children').lean();
  const byKey = Object.fromEntries((await SP.listParts()).map((p) => [p.key, p]));
  const classes = [];
  const before = (x) => s.launched && s.launchedAt && x.startTime < s.launchedAt && !s.testStudents.includes(String(x.student?._id)); // 🚀 step 12d: ended the old way, before the launch
  for (const x of sessions) if (!before(x) && await HW.isOnForSession(x, s)) classes.push(await forFix(x, byKey));
  return res.json({ classes });
});

// PUT /api/homework/session/:id { items, none } (the teacher of that class) → correct it, or "Save again"
const fix = asyncHandler(async (req, res) => {
  const session = mongoose.Types.ObjectId.isValid(req.params.id) ? await ClassSession.findOne({ _id: req.params.id, teacher: req.user._id, status: 'completed' }) : null;
  if (!session || !(await HW.isOnForSession(session))) refuse(res, 404, 'Class not found.');
  if (session.startTime < day()) refuse(res, 403, `Homework can be corrected for ${HW.FIX_HOURS} hours after the class.`);
  try {
    await HW.saveForSession({ session, teacher: req.user, body: req.body });
  } catch (err) {
    if (err.forPage) refuse(res, 400, err.message);
    throw err;
  }
  res.json({ homeworkSaved: true, words: session.homework });
});

// 📥 STEP 5: HAND IN. Only the student's own homework (a wrong or strange id = "not found")
const ownHomework = async (req, res, next) => {
  req.homework = mongoose.Types.ObjectId.isValid(req.params.id) ? await Homework.findOne({ _id: req.params.id, student: req.user._id }) : null;
  if (!req.homework) refuse(res, 404, 'Homework not found.');
  next();
};
// ✅ Step 6: after "Done" (or closed) the work stays as it is
const OPEN = ['todo', 'handedIn'];
const stillOpen = async (req, res, next) => {
  if (!OPEN.includes(req.homework.status)) refuse(res, 400, 'Your teacher has already gone over this homework.');
  next();
};

// Before the file itself is read: may this homework get one more? (📎 2 Jan 2027, Ayman: every kind of homework takes files and links)
const mayAddFile = async (req, res, next) => {
  if (req.homework.work.files.length >= HW.MAX_FILES) refuse(res, 400, `Up to ${HW.MAX_FILES} photos or files for one homework.`);
  next();
};

// POST /api/homework/:id/files (the file is the body) → saved at once; it counts only after "Hand in"
const addFile = asyncHandler(async (req, res) => {
  const h = req.homework;
  const P = require('../utils/ownPassword'); // 🔐 step 12a: photos of children only behind the family's own password
  if (P.mustChoose(req.user, await P.settings())) refuse(res, 403, 'Please choose your own password first. Then you can send photos and files. Open the page again to choose it.');
  const file = await Files.saveUpload(req, res, { purpose: 'homework', homework: h._id, child: h.child, part: h.part });
  const put = await Homework.updateOne({ _id: h._id, status: { $in: OPEN }, [`work.files.${HW.MAX_FILES - 1}`]: { $exists: false } }, { $push: { 'work.files': file._id } });
  if (!put.modifiedCount) { // two sent at the same moment, or the homework was taken off meanwhile
    await Files.binFile(res, await StoredFile.findById(file._id));
    refuse(res, 400, `This file is not added: up to ${HW.MAX_FILES} for one homework, before your teacher goes over it.`);
  }
  await answer(res, h._id);
});

// DELETE /api/homework/:id/files/:fileId → the Drive bin. Nothing left of a photo homework = it is "to do" again
const removeFile = asyncHandler(async (req, res) => {
  const h = req.homework;
  const file = h.work.files.some((id) => String(id) === req.params.fileId) ? await StoredFile.findOne({ _id: req.params.fileId, account: req.user._id, deletedAt: null }) : null;
  if (!file) refuse(res, 404, 'File not found.');
  await Files.binFile(res, file);
  h.work.files.pull(file._id);
  if (h.handIn !== 'lesson' && !h.work.files.length && !h.work.links.length && !h.work.text) { h.status = 'todo'; h.handedAt = null; }
  await h.save();
  await answer(res, h._id);
});

// PUT /api/homework/:id/hand-in { text, note, links } → handed in (again = changed). No links in the body = they stay as they are
const handIn = asyncHandler(async (req, res) => {
  const h = req.homework;
  const words = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  let links = [...h.work.links];
  if (req.body?.links !== undefined) { try { links = require('../utils/materials').cleanLinks(req.body.links, HW.MAX_LINKS); } catch (err) { refuse(res, 400, err.message); } }
  const text = ['file', 'class'].includes(h.handIn) ? '' : words(req.body?.text, MAX_TEXT);
  const nothing = !h.work.files.length && !links.length && !text;
  if (nothing && h.handIn === 'class') refuse(res, 400, 'This homework is said in class. To send something too, add a photo, a file or a link first.');
  if (nothing && h.handIn === 'file') refuse(res, 400, 'Please add a photo, a file or a link first.');
  if (nothing && h.handIn === 'writing') refuse(res, 400, 'Please write your homework first, or add a photo of it.');
  if (h.handIn === 'lesson') {
    const lesson = await SentLesson.findById(h.sentLesson, 'quizTotal tries kids').lean();
    if (lesson && !SL.quizDoneBy(lesson, h.child)) refuse(res, 400, 'Please do the quiz of this lesson first.');
  }
  const put = await Homework.updateOne({ _id: h._id, status: { $in: OPEN } }, { 'work.text': text, 'work.links': links, 'work.note': words(req.body?.note, MAX_NOTE), status: 'handedIn', handedAt: new Date() });
  if (!put.matchedCount) refuse(res, 400, 'Your teacher has already gone over this homework.'); // in this very moment
  await answer(res, h._id);
});

// PUT /api/homework/:id/practiced { on } → "I practiced it" (say it in class; not required)
const practiced = asyncHandler(async (req, res) => {
  const h = req.homework;
  if (h.handIn !== 'class') refuse(res, 400, 'This homework is handed in another way.');
  h.practicedAt = req.body?.on === false ? null : new Date();
  await h.save();
  await answer(res, h._id);
});

// The homework of a ready lesson, for the lesson page (null = the new system is not on, or the lesson is older than it)
const ofLesson = async (user, lesson, child) => {
  if (!(await F.isOnFor(user))) return null;
  const all = await Homework.find({ student: user._id, sentLesson: lesson._id, child: child || null }).sort({ createdAt: -1 }).lean();
  const h = all.find((x) => x.status === 'todo') || all[0]; // given in two classes: the one still to do
  return h && forStudent(h, await filesOf([h]), SL.quizDoneBy(lesson, child));
};

// ✅ STEP 6: THE TEACHER, IN CLASS. ?class= / body.class = the Calendar class of the card; the server reads it again each time
const inClass = asyncHandler(async (req, res, next) => {
  const id = req.method === 'GET' ? req.query.class : req.body?.class;
  req.now = await HW.classNow(req.user, typeof id === 'string' ? id : '');
  if (!req.now.ok) refuse(res, 403, req.now.message);
  next();
});
const childName = (h, now) => {
  const u = now.users.find((x) => String(x._id) === String(h.student));
  const c = h.child && (u.children || []).find((x) => String(x._id) === String(h.child));
  return c ? `${c.name}${now.group ? ` (${u.name})` : ''}` : now.group ? u.name : '';
};
const cardRows = async (rows, now, teacher) => {
  const label = Object.fromEntries((await SP.listParts()).map((p) => [p.key, p.label]));
  const lessons = await SentLesson.find({ _id: { $in: rows.map((h) => h.sentLesson).filter(Boolean) } }, 'quizTotal tries kids').lean();
  return rows.map((h) => {
    const l = h.sentLesson && lessons.find((x) => String(x._id) === String(h.sentLesson));
    const mineNow = HW.checkedNow(h, now, teacher);
    return {
      id: String(h._id), item: String(h.item), who: childName(h, now), what: HW.whatText(h), partLabel: label[h.part] || '', handIn: h.handIn, given: h.createdAt,
      handedAt: h.status === 'handedIn' ? h.handedAt : null, practicedAt: h.practicedAt || null, quizDone: l ? SL.quizDoneBy(l, h.child) : undefined,
      hasWork: !!(h.work?.files?.length || h.work?.links?.length || h.work?.text || h.work?.note), checked: mineNow ? { result: mineNow.result, comment: mineNow.comment, shown: mineNow.shown === true } : null
    };
  });
};

// GET /api/homework/check?class= → { rows } (no photos or writing here: those open one by one)
const checkList = asyncHandler(async (req, res) => {
  res.json({ rows: await cardRows(await HW.toCheck(req.now, req.user), req.now, req.user) });
});

const classHomework = asyncHandler(async (req, res, next) => {
  const h = mongoose.Types.ObjectId.isValid(req.params.id) ? await Homework.findById(req.params.id) : null;
  if (!h || !HW.isForClass(h, req.now, req.user)) refuse(res, 404, 'Homework not found.');
  req.homework = h;
  next();
});

// GET /api/homework/:id/work?class= → { work: { who, what, text, toTeacher, files } }
const seeWork = asyncHandler(async (req, res) => {
  const h = req.homework.toObject();
  const s = forStudent(h, await filesOf([h]));
  res.json({ work: { id: s.id, who: childName(h, req.now), what: s.what, note: s.note, handedAt: s.handedAt, text: s.text, toTeacher: s.toTeacher, files: s.files, links: s.links, keep: req.homework.work.files.length > 0 && !(await StoredFile.exists({ _id: { $in: req.homework.work.files }, deletedAt: null, keep: false })) } });
});

// ⭐ PUT /api/homework/:id/keep { class, on } (step 11) → a special piece of work: its photos are not deleted after 90 days
const keepWork = asyncHandler(async (req, res) => {
  await StoredFile.updateMany({ _id: { $in: req.homework.work.files }, deletedAt: null }, { keep: req.body.on === true });
  res.json({ keep: req.body.on === true });
});

// PUT /api/homework/:id/check { class, result: done | shown | again | closed | undo | comment, comment }
// 📚 Step 7: shown = "Done, shown in class": the student did it but did not send it (e.g. the notebook on camera)
const check = asyncHandler(async (req, res) => {
  const h = req.homework;
  const shown = req.body.result === 'shown';
  const result = shown ? 'done' : req.body.result;
  const comment = typeof req.body.comment === 'string' ? req.body.comment.trim().slice(0, MAX_NOTE) : '';
  const now = HW.checkedNow(h, req.now, req.user);
  if (result === 'undo' || result === 'comment') {
    if (!now) refuse(res, 400, 'This can be changed only in the class where you tapped it.');
    if (result === 'comment') now.comment = comment;
    else {
      // handed in again since "Do again": the new work stays handed in
      if (!(now.result === 'again' && h.status === 'handedIn')) Object.assign(h, { status: now.before.status, handedAt: now.before.handedAt || null, practicedAt: now.before.practicedAt || null, due: now.before.due || '' });
      h.checks.pop();
    }
  } else {
    if (!OPEN.includes(h.status)) refuse(res, 400, 'This homework is already gone over. Please refresh the list.');
    const ready = h.status === 'handedIn' || h.handIn === 'class';
    if (shown && ready) refuse(res, 400, 'Please choose Done or Do again.');
    if (['done', 'again'].includes(result) && !ready && !shown) refuse(res, 400, 'This homework is not handed in yet.');
    if (result === 'closed' && h.status === 'handedIn') refuse(res, 400, 'The student has handed it in. Please choose Done or Do again.');
    if (!['done', 'again', 'closed'].includes(result)) refuse(res, 400, 'Please choose Done or Do again.');
    h.checks.push({ result, comment, shown, teacher: req.user._id, teacherName: req.user.name || '', before: { status: h.status, handedAt: h.handedAt, practicedAt: h.practicedAt, due: h.due } });
    if (result === 'again') Object.assign(h, { status: 'todo', handedAt: null, practicedAt: null, due: '' }); // for the next class; the work stays, to change it
    else h.status = result;
  }
  await h.save();
  res.json({ row: (await cardRows([h.toObject()], req.now, req.user))[0] });
});

// PUT /api/homework/check-all { class, item } → a group class: Done for everyone who handed this homework in
const checkAll = asyncHandler(async (req, res) => {
  const rows = (await HW.toCheck(req.now, req.user)).filter((h) => String(h.item) === String(req.body.item) && h.status === 'handedIn');
  if (!req.now.group || !rows.length) refuse(res, 400, 'Nobody has handed in this homework yet.');
  for (const h of rows) {
    await Homework.updateOne({ _id: h._id, status: 'handedIn' }, { status: 'done', $push: { checks: { result: 'done', comment: '', at: new Date(), teacher: req.user._id, teacherName: req.user.name || '', before: { status: 'handedIn', handedAt: h.handedAt, practicedAt: h.practicedAt, due: h.due } } } });
  }
  res.json({ rows: await cardRows(await HW.toCheck(req.now, req.user), req.now, req.user) });
});

module.exports = { mine, classrooms, whichClassroom, classroom, recent, fix, ownHomework, stillOpen, mayAddFile, addFile, removeFile, handIn, practiced, ofLesson, inClass, checkList, classHomework, seeWork, keepWork, check, checkAll };
