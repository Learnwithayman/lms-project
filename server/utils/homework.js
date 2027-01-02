// 🏠 Item 47 step 4 (25 Dec 2026): the homework given at End Class: checked, saved as fields, one copy per child / group member.
// Only for students the new system is on for (utils/freshStart.js): for everyone else every function here does nothing.
// End Class never fails because of homework: the class is ended first, then the page says "NOT saved" and offers "Save again".
const mongoose = require('mongoose');
const Homework = require('../models/Homework');
const F = require('./freshStart');
const { surahInfo } = require('./surahs');

const FIX_HOURS = 24; // the teacher can correct their own homework for a day
const MAX_ITEMS = 3; // per subject (and child)
const MAX_FILES = 5; // photos / PDFs of one handed-in homework
const MAX_LINKS = 3;
const VERBS = { memorize: 'Memorize', revise: 'Revise', read: 'Read', copy: 'Copy', write: 'Write', answer: 'Answer', practice: 'Practice' };
const VERSE_KINDS = ['memorize', 'revise', 'read'];
const KINDS = { verses: VERSE_KINDS, arabic: ['read', 'copy', 'write'], topic: ['read', 'answer', 'practice'] };

// Which form a subject gets: verses (recitation), arabic, or page / topic (tajweed, meanings, Islamic Studies, General)
const formOf = (part) => {
  if (!part) return 'topic';
  if (part.subject === 'arabic') return 'arabic';
  return part.subject === 'quran' && !['quran_tajweed', 'quran_meanings'].includes(part.key) ? 'verses' : 'topic';
};

const say = (message) => Object.assign(new Error(message), { forPage: true });
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isId = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
const activeChildren = (u) => (u?.children || []).filter((c) => c.active !== false).map((c) => ({ id: String(c._id), name: c.name }));
const pointOf = (p) => {
  const s = surahInfo(Number(p?.surah));
  const ayah = Number(p?.ayah);
  return s && Number.isInteger(ayah) && ayah >= 1 && ayah <= s.ayahs ? { surah: s.number, ayah } : null;
};
// 📥 Step 5: the student has already sent something for this homework (✅ step 6: or the teacher went over it)
const hasWork = (h) => h.status !== 'todo' || !!h.work?.files?.length || !!h.work?.links?.length || !!h.work?.text || !!h.checks?.length;
const dayOf = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

// "Memorize Al-Mulk 11-15" · "Copy page 14 (My book)" · the typed text
const whatText = (h) => {
  if (h.kind === 'lesson' || h.kind === 'other') return h.text;
  if (h.from?.surah && h.to?.surah) {
    const a = surahInfo(h.from.surah).name;
    return `${VERBS[h.kind]} ${h.from.surah === h.to.surah ? `${a} ${h.from.ayah}-${h.to.ayah}` : `${a} ${h.from.ayah} to ${surahInfo(h.to.surah).name} ${h.to.ayah}`}`;
  }
  if (!h.page) return `${VERBS[h.kind]} ${h.book}`; // 📚 step 7: a whole material of the library
  const page = /^\d+(\s*-\s*\d+)?$/.test(h.page) ? `page ${h.page}` : h.page;
  return `${VERBS[h.kind]} ${page}${h.book ? ` (${h.book})` : ''}`;
};

// One homework from the page → the fields to save (a clear reason when something is missing or wrong)
const cleanItem = (raw, part, children) => {
  const form = formOf(part);
  const where = part ? part.label : 'General';
  const kind = String(raw?.kind || '');
  if (kind !== 'other' && !KINDS[form].includes(kind)) throw say(`Choose the homework for ${where}, or tap "No homework today".`);
  const out = { part: part ? part.key : '', kind, from: undefined, to: undefined, book: '', page: '', library: null, text: '', note: text(raw.note, 500) };
  if (kind === 'other') {
    out.text = text(raw.text, 300);
    if (!out.text) throw say(`Type the homework for ${where}.`);
  } else if (form === 'verses') {
    out.from = pointOf(raw.from);
    out.to = pointOf(raw.to);
    if (!out.from || !out.to || (out.from.surah === out.to.surah && out.to.ayah < out.from.ayah)) throw say(`Choose the surah and the verses for ${where} (from and to).`);
  } else {
    out.page = text(raw.page, 100);
    out.book = text(raw.book, 120);
    if (out.book && isId(raw.library)) out.library = raw.library;
    if (!out.page && !out.library) throw say(`Type the page or ${form === 'arabic' ? 'lesson' : 'topic'} for ${where}.`);
  }
  if (!['class', 'file', 'writing'].includes(raw.handIn)) throw say(`Choose how to hand in the homework for ${where}.`);
  out.handIn = raw.handIn;
  out.due = '';
  if (raw.due) {
    const due = String(raw.due);
    const at = new Date(`${due}T12:00:00Z`);
    const real = !isNaN(at) && at.toISOString().slice(0, 10) === due;
    if (!real || due < dayOf(Date.now() - 86400000) || due > dayOf(Date.now() + 366 * 86400000)) throw say(`Choose a coming date for the homework for ${where}.`);
    out.due = due;
  }
  const wanted = Array.isArray(raw.children) ? raw.children.map(String) : [];
  if (wanted.some((id) => !children.some((c) => c.id === id))) throw say('The names of the children have changed. Please open the page again.');
  return { item: isId(raw.item) ? raw.item : null, children: wanted, fields: out };
};

// Who gets a copy: [{ student, child }]
const recipientsOf = async (session) => {
  const User = require('../models/User');
  let ids = [];
  if (session.group) {
    const Group = require('../models/Group');
    ids = require('./sentLessons').groupMembers(await Group.findById(session.group, 'members').lean()).map((m) => m.id);
  } else if (session.student) ids = [session.student._id || session.student];
  const users = await User.find({ _id: { $in: ids }, role: 'student' }, 'name children').lean();
  return users.flatMap((u) => {
    const kids = activeChildren(u);
    return (kids.length ? kids.map((c) => c.id) : [null]).map((child) => ({ student: u._id, child }));
  });
};

// Is the new system on for this class? (a group class: only after the launch)
const isOnForSession = async (session, settings) => {
  const s = settings || await F.readSafe();
  if (session.group) return s.launched;
  const id = session.student && String(session.student._id || session.student);
  return !!id && (s.launched || s.testStudents.includes(id));
};

// Saves the whole homework of one class. Sent again (corrected, or "Save again") it REPLACES what was there, so nothing
// is ever doubled. body = { items: [{ item?, part, children?, kind, ... }], none: [{ part, child? }] }
const saveForSession = async ({ session, teacher, body }) => {
  const SP = require('./studyParts');
  const SentLesson = require('../models/SentLesson');
  const byKey = Object.fromEntries((await SP.listParts()).map((p) => [p.key, p]));
  const recipients = await recipientsOf(session);
  if (!recipients.length) throw say('The student of this class was not found.');
  const children = session.group ? [] : recipients.filter((r) => r.child).map((r) => ({ id: String(r.child) }));

  const raw = Array.isArray(body?.items) ? body.items.slice(0, 200) : [];
  const items = raw.map((x) => {
    const key = String(x?.part || '');
    if (key && !byKey[key]) throw say('This subject is no longer in the list. Please open the page again.');
    return cleanItem(x, key ? byKey[key] : null, children);
  });
  const none = (Array.isArray(body?.none) ? body.none : []).map((n) => ({ part: String(n?.part || ''), child: n?.child ? String(n.child) : '' }));
  const lessons = await SentLesson.find({ session: session._id }, 'student part title').lean();

  // Every subject taught (and every child) needs a homework, a lesson, or "No homework today"
  const taught = (session.studyParts || []).filter((k) => byKey[k]);
  for (const key of taught.length ? taught : ['']) {
    for (const child of children.length ? children.map((c) => c.id) : ['']) {
      const mine = items.filter((i) => i.fields.part === key && (!i.children.length || i.children.includes(child)));
      const label = key ? byKey[key].label : 'General';
      if (mine.length > MAX_ITEMS) throw say(`Up to ${MAX_ITEMS} homeworks for ${label}.`);
      const free = none.some((n) => n.part === key && (!n.child || n.child === child)) || lessons.some((l) => l.part === key);
      if (!mine.length && !free) throw say(`Choose the homework for ${label}, or tap "No homework today".`);
    }
  }

  const saved = await Homework.find({ session: session._id }).lean();
  // 📚 Step 7: a material of the library: its own name; no longer there = only the typed name stays
  for (const i of items.filter((x) => x.fields.library)) {
    const item = await require('./materials').forHomework(i.fields.part, i.fields.library, recipients.map((r) => r.student));
    i.material = item;
    if (item) i.fields.book = item.title;
    else i.fields.library = null;
  }

  const known = new Set(saved.map((h) => String(h.item)));
  // 📥 Step 5: work that is handed in is never lost by a correction: its words can change, but it cannot be taken off
  const worked = saved.filter(hasWork);
  const lost = worked.find((h) => h.source === 'form' && !items.some((i) => i.item === String(h.item) && (!i.children.length || i.children.includes(String(h.child)))));
  if (lost) throw say(`${lost.checks?.length ? 'You have already gone over' : 'The student has already handed in'} "${whatText(lost)}", so it cannot be taken off. You can still correct it.`);
  const base = { group: session.group || null, teacher: teacher._id, teacherName: teacher.name || '' };
  const kept = [];
  const put = async (item, who, fields) => {
    const { from, to, ...rest } = fields;
    const key = { session: session._id, item, student: who.student, child: who.child };
    if (worked.some((h) => String(h.item) === String(item) && String(h.student) === String(who.student) && String(h.child) === String(who.child))) delete rest.handIn; // it stays the way it was handed in
    const verses = from ? { $set: { ...base, ...rest, from, to } } : { $set: { ...base, ...rest }, $unset: { from: 1, to: 1 } };
    const doc = await Homework.findOneAndUpdate(key, verses, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
    kept.push(doc._id);
  };
  for (const i of items) {
    const item = i.item && known.has(i.item) ? i.item : new mongoose.Types.ObjectId();
    for (const who of recipients) {
      if (!i.children.length || i.children.includes(String(who.child))) await put(item, who, { ...i.fields, source: 'form' });
    }
    if (i.material) await require('./materials').giveLibrary({ item: i.material, who: recipients.filter((r) => !i.children.length || i.children.includes(String(r.child))), teacher, group: session.group || null });
  }
  for (const l of lessons) {
    for (const who of recipients.filter((r) => String(r.student) === String(l.student))) {
      await put(l._id, who, { source: 'lesson', sentLesson: l._id, part: l.part, kind: 'lesson', text: l.title?.en || 'Lesson', handIn: 'lesson', book: '', page: '', note: '', due: '' });
    }
    // the same lesson, given again: the older one goes, unless it is handed in or gone over. What was already on it
    // (photos not handed in yet, "Do again" and its comment) moves to the new one, so the student never sees it twice
    const older = await Homework.find({ sentLesson: l._id, session: { $ne: session._id }, status: 'todo' }).sort({ createdAt: -1 }).lean();
    const gone = older.filter((h) => !hasWork(h)).map((h) => h._id);
    for (const h of older.filter(hasWork)) {
      const now = await Homework.findOne({ sentLesson: l._id, session: session._id, student: h.student, child: h.child, status: 'todo', 'work.files.0': { $exists: false }, 'checks.0': { $exists: false } });
      if (now) {
        await Homework.updateOne({ _id: now._id }, { work: h.work, checks: h.checks });
        await require('../models/StoredFile').updateMany({ homework: h._id }, { homework: now._id });
        gone.push(h._id);
      }
    }
    await Homework.deleteMany({ _id: { $in: gone } });
  }
  await Homework.deleteMany({ session: session._id, _id: { $nin: [...kept, ...worked.map((h) => h._id)] } });

  // In words on the class too (for the class history)
  session.homework = [...new Set([...items.map((i) => whatText(i.fields)), ...lessons.map((l) => `Lesson: ${l.title?.en || ''}`)])].join('; ') || 'No homework today';
  await session.save();
};

// 🛑 End Class → null (not on: nothing changes), { homeworkSaved: true } or { homeworkSaved: false, homeworkMessage }
const saveFromEndClass = async ({ session, teacher, body, isTrial, classId }) => {
  if (isTrial || !session) return null;
  let on = false;
  try {
    on = await isOnForSession(session);
    if (!on) return null;
    if (typeof classId === 'string' && classId.length < 200 && !mongoose.Types.ObjectId.isValid(classId)) { session.calendarId = classId; await session.save(); } // 🕰 step 9
    await saveForSession({ session, teacher, body });
    return { homeworkSaved: true };
  } catch (err) {
    if (!err.forPage) console.error('🏠 End class: could not save the homework:', err);
    return on ? { homeworkSaved: false, homeworkMessage: err.forPage ? err.message : 'Please try again.' } : null;
  }
};

// The last homework of each kind, per subject: the form starts from it
const lastOf = async (studentId) => {
  const rows = await Homework.find({ student: studentId, source: 'form', kind: { $ne: 'other' } }, 'part kind from to book page library handIn').sort({ createdAt: -1 }).limit(60).lean();
  const out = {};
  rows.forEach((h) => {
    const p = out[h.part] || (out[h.part] = { kind: h.kind, kinds: {} });
    if (!p.kinds[h.kind]) p.kinds[h.kind] = { from: h.from, to: h.to, book: h.book, page: h.page, library: h.library ? String(h.library) : '', handIn: h.handIn };
  });
  return out;
};

// 📘 The teacher's class card: null = the old homework box stays
const cardInfo = async ({ student, group }, cache = {}) => {
  if (!student && !group) return null;
  cache.settings = cache.settings || await F.readSafe();
  if (group) return cache.settings.launched ? { children: [], last: {} } : null;
  if (!(await isOnForSession({ student }, cache.settings))) return null;
  return { children: activeChildren(student), last: await lastOf(student._id) };
};

// ✅ STEP 6 (27 Dec): THE TEACHER GOES OVER IT IN CLASS
const LATE_MINUTES = 30; // after the end of the class: End Class is often pressed a little late

// The class the teacher is in now, read from the Calendar → { ok, from, group, student, users: [{ _id, name, children, studyParts }] }
const classNow = async (teacher, eventId) => {
  const LA = require('./lessonAccess');
  const { eventStudentCodes, parseEventStudent } = require('./classMatch');
  const no = { ok: false, message: 'Homework opens at class time, from your class card: from 10 minutes before the class until it ends.' };
  const c = await LA.teacherClassNow(teacher, eventId, new Date(), LATE_MINUTES);
  if (!c.ok) return no;
  const from = new Date(c.start.getTime() - LA.BEFORE_MINUTES * 60000);
  const User = require('../models/User');
  const groupId = (String(c.event.description || '').match(/LMSGroupID[\s*:-]*([a-f0-9]{24})/i) || [])[1];
  if (groupId) {
    const group = await require('../models/Group').findById(groupId, 'members').lean();
    if (!group || !(await isOnForSession({ group: groupId }))) return no;
    const ids = require('./sentLessons').groupMembers(group).map((m) => m.id);
    return { ok: true, from, group: groupId, users: await User.find({ _id: { $in: ids } }, 'name children studyParts').lean() };
  }
  const students = await User.find({ role: 'student' }, 'name children studyParts studentGroupId whatsappGroupId legacyGroupIds').lean();
  const student = await require('./classStudent').findClassStudent({ students, studentGroupId: eventStudentCodes(c.event)[0], studentGroupName: parseEventStudent(c.event).name, title: c.event.summary });
  if (!student || !(await isOnForSession({ student }))) return no;
  return { ok: true, from, group: null, users: [student] };
};

// May this teacher go over it in this class? Their own homework, or a subject that is not another teacher's
const isForClass = (h, now, teacher) => {
  const user = now.users.find((u) => String(u._id) === String(h.student));
  if (now.admin) return !!user && (!now.group || String(h.group || '') === String(now.group)); // 🛡️ the admin looks at the whole classroom
  if (!user || String(h.group || '') !== String(now.group || '')) return false;
  if (now.group || String(h.teacher) === String(teacher._id)) return true;
  const entry = (user.studyParts || []).find((e) => e.part === h.part);
  return !entry?.teacher || String(entry.teacher) === String(teacher._id);
};
// Gone over by this teacher in this class (can still be undone)
const checkedNow = (h, now, teacher) => {
  const last = (h.checks || [])[(h.checks || []).length - 1];
  return last && last.at >= now.from && String(last.teacher) === String(teacher._id) ? last : null;
};
// What this class should show: not gone over yet (homework for a later day only when it is handed in) + gone over just now
const toCheck = async (now, teacher) => {
  const rows = await Homework.find({ student: { $in: now.users.map((u) => u._id) }, $or: [{ status: { $in: ['todo', 'handedIn'] } }, { 'checks.at': { $gte: now.from } }] }).sort({ createdAt: 1 }).limit(300).lean();
  return rows.filter((h) => isForClass(h, now, teacher) && (checkedNow(h, now, teacher) || h.status === 'handedIn' || (h.status === 'todo' && (!h.due || h.due <= dayOf(Date.now())))));
};

// 📤 The class card: a sent lesson whose homework is still to do is in "Homework to check" (its quiz too), not twice
const markListed = async (work) => {
  const rows = await Homework.find({ sentLesson: { $in: work.map((w) => w.id) }, status: 'todo' }, 'sentLesson child').lean();
  work.forEach((w) => { if (rows.some((h) => String(h.sentLesson) === w.id && String(h.child || '') === (w.child || ''))) w.inHomework = true; });
};

module.exports = { classNow, isForClass, checkedNow, toCheck, markListed, FIX_HOURS, MAX_FILES, MAX_LINKS, formOf, whatText, activeChildren, isOnForSession, saveForSession, saveFromEndClass, lastOf, cardInfo };
