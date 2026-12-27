// 📚 Item 19 B (14 Dec 2026): load ONE lesson file (format lwa-2.0-pilot) into the LMS lesson library.
//
// Claude runs it from the server folder (it reads server/.env):
//     node scripts/loadLesson.js <path to lesson .json> [--dry-run] [--order N] [--db <database name>]
//
// 1. Qur'an text check: every Qur'an piece in the lesson (fields "qr" / "quran", anything between ﴿ ﴾, and
//    class="qr" text inside SVG diagrams) must be copied exactly from the official KFGQPC Hafs text
//    (quran.com, field text_qpc_hafs). If one piece differs, NOTHING is loaded.
//    The official text is read from quran_text/<surah>_qpc_hafs.json beside the lesson (fetched and saved once).
// 2. SVG diagrams are put inside the lesson; pictures (jpg / png / webp) are saved in the database.
//    An Arabic copy (versions.<v>.ar) must have the same slides, items, questions and homework steps as the English.
// 3. The lesson is saved as a DRAFT. Reloading the same content keeps its status; new content goes back to
//    draft, so the admin checks it again before teachers see it.
// --dry-run = only the checks, nothing is saved.

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const Lesson = require('../models/Lesson');
const LessonImage = require('../models/LessonImage');
const { DEFAULT_PARTS } = require('../utils/studyParts');

// Which course a lesson belongs to, by its study part, and its place in that course
const COURSES = {
  quran_meanings: { key: 'quran_meanings_juz_amma', title: "Juz 'Amma (surah meanings)", order: (l) => (l.surah ? 115 - l.surah.number : 0) }, // from An-Nas upward
  arabic_nour_al_bayan: { key: 'arabic_level1', title: 'Arabic Level 1: Letters & short vowels', order: (l) => Number(l.lessonNumber) || 0 },
  arabic_language: { key: 'arabic_level2', title: 'Arabic Level 2: Completing reading & writing', order: (l) => Number(l.lessonNumber) || 0 },
  arabic_level3: { key: 'arabic_level3', title: 'Arabic Level 3: Conversation & grammar', order: (l) => Number(l.lessonNumber) || 0 }
};
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith('--') && !['--order', '--db'].includes(args[i - 1]));
const dryRun = args.includes('--dry-run');

const stop = (msg) => { console.error('STOPPED: ' + msg); process.exit(1); };

// The official text of one surah (verse numbers removed)
const officialSurah = async (dir, n) => {
  const local = path.join(dir, 'quran_text', `${n}_qpc_hafs.json`);
  if (!fs.existsSync(local)) {
    const r = await fetch(`https://api.quran.com/api/v4/quran/verses/qpc_hafs?chapter_number=${n}`);
    if (!r.ok) stop(`could not fetch the official text of surah ${n} (${r.status}).`);
    fs.mkdirSync(path.dirname(local), { recursive: true });
    fs.writeFileSync(local, JSON.stringify(await r.json()));
    console.log(`Saved the official text of surah ${n} to ${local}`);
  }
  return JSON.parse(fs.readFileSync(local, 'utf8')).verses.map((v) => v.text_qpc_hafs.replace(/[  ][٠-٩]+$/, ''));
};

(async () => {
  if (!file) stop('give the lesson file: node scripts/loadLesson.js <lesson.json>');
  const lessonPath = path.resolve(file);
  const dir = path.dirname(lessonPath);
  const lesson = JSON.parse(fs.readFileSync(lessonPath, 'utf8'));
  if (!lesson.lessonId || !lesson.versions) stop('this is not a lesson file (no lessonId / versions).');
  const part = DEFAULT_PARTS.find((p) => p.key === lesson.subject);
  if (!part) stop(`unknown study part "${lesson.subject}".`);
  const course = COURSES[part.key];
  if (!course) stop(`no course is set for the part "${part.key}" yet (add it to COURSES in this script).`);

  // 0. The Arabic copy matches the English (nothing missing)
  const gaps = [];
  for (const [k, v] of Object.entries(lesson.versions)) {
    const a = v.ar;
    if (!a) continue;
    const same = (what, x, y) => { if ((x || []).length !== (y || []).length) gaps.push(`${k} ${what}: English ${(x || []).length}, Arabic ${(y || []).length}`); };
    same('slides', v.slides, a.slides);
    (v.slides || []).forEach((s, i) => {
      const as = (a.slides || [])[i] || {};
      if (!as.title) gaps.push(`${k} slide ${i + 1}: no Arabic title`);
      same(`slide ${i + 1} lines`, s.body, as.body);
      same(`slide ${i + 1} items`, s.items, as.items);
      (s.items || []).forEach((it, j) => { const ai = (as.items || [])[j] || {}; if (!ai.en || (it.text && !ai.text)) gaps.push(`${k} slide ${i + 1} item ${j + 1}: Arabic text missing`); });
      if (as.figures) same(`slide ${i + 1} figures`, s.figures, as.figures);
    });
    same('quiz', v.quiz, a.quiz);
    (v.quiz || []).forEach((q, i) => {
      const aq = (a.quiz || [])[i] || {};
      if (!aq.prompt) gaps.push(`${k} question ${i + 1}: no Arabic question`);
      if (q.options) same(`question ${i + 1} choices`, q.options, aq.options);
      if (q.modelAnswer && !aq.modelAnswer) gaps.push(`${k} question ${i + 1}: no Arabic model answer`);
    });
    if (v.homework) same('homework steps', v.homework.steps, (a.homework || {}).steps);
  }
  if (gaps.length) stop('the Arabic copy does not match the English:\n  ' + gaps.join('\n  '));

  // 1. Pictures and diagrams
  const images = [];
  for (const v of Object.values(lesson.versions)) {
    for (const s of [...(v.slides || []), ...((v.ar && v.ar.slides) || [])]) {
      for (const f of s.figures || []) {
        if (!f.file) continue;
        const full = path.join(dir, f.file);
        if (!fs.existsSync(full)) stop(`missing figure file ${f.file}`);
        const ext = path.extname(full).toLowerCase();
        if (ext === '.svg') f.svg = fs.readFileSync(full, 'utf8');
        else if (MIME[ext]) {
          f.image = path.basename(full);
          if (!images.some((i) => i.name === f.image)) images.push({ name: f.image, contentType: MIME[ext], data: fs.readFileSync(full) });
        } else stop(`unknown picture type ${f.file}`);
        delete f.file;
      }
    }
  }

  // 2. Qur'an text check
  const pieces = [];
  (function walk(o, k) {
    if (typeof o === 'string') {
      if (k === 'qr' || k === 'quran') o.split(' · ').forEach((s) => pieces.push(s));
      (o.match(/﴿([^﴾]+)﴾/g) || []).forEach((m) => pieces.push(m.slice(1, -1)));
      if (k === 'svg') for (const m of o.matchAll(/class="qr"[^>]*>([^<]+)</g)) pieces.push(m[1]);
      return;
    }
    if (o && typeof o === 'object') for (const x in o) walk(o[x], x);
  })(lesson);
  const surahs = [...new Set([lesson.surah?.number, ...(lesson.quranSurahs || [])].filter(Boolean))];
  if (pieces.length && !surahs.length) stop('the lesson has Qur\'an text but no surah to check it against (add "quranSurahs": [numbers]).');
  const texts = [];
  for (const n of surahs) texts.push(await officialSurah(dir, n));
  const all = texts.map((t) => t.join(' ')).join(' | ');
  const bad = pieces.filter((s) => !all.includes(s));
  if (lesson.surah) {
    const official = texts[0];
    (lesson.surah.ayahs || []).forEach((a, i) => { if (a.qr !== official[a.n ? a.n - 1 : i]) bad.push('verse ' + a.n); });
  }
  if (bad.length) stop('these Qur\'an pieces do not match the official text:\n  ' + bad.join('\n  '));
  console.log(`Qur'an text check passed (${pieces.length} pieces, surah ${surahs.join(', ') || '-'}).`);

  const order = flag('--order') !== undefined ? Number(flag('--order')) : course.order(lesson);
  const hash = crypto.createHash('sha1').update(JSON.stringify(lesson)).update(images.map((i) => i.name + crypto.createHash('sha1').update(i.data).digest('hex')).join()).digest('hex');
  console.log(`${lesson.lessonId}: ${lesson.title?.en} · part ${part.label} · course "${course.title}" · lesson ${order} · ${images.length} pictures`);
  if (dryRun) { console.log('Dry run: nothing saved.'); return; }

  // 3. Save
  await mongoose.connect(process.env.MONGO_URI, flag('--db') ? { dbName: flag('--db') } : {});
  const old = await Lesson.findOne({ lessonId: lesson.lessonId });
  const same = old && old.contentHash === hash;
  for (const img of images) {
    await LessonImage.findOneAndUpdate({ lessonId: lesson.lessonId, name: img.name }, img, { upsert: true });
  }
  await LessonImage.deleteMany({ lessonId: lesson.lessonId, name: { $nin: images.map((i) => i.name) } });
  const update = {
    part: part.key, course: { key: course.key, title: course.title }, order,
    title: { en: lesson.title?.en || '', ar: lesson.title?.ar || '' }, contentHash: hash, data: lesson
  };
  if (!same) Object.assign(update, { status: 'draft', checkedBy: null, checkedAt: null });
  await Lesson.findOneAndUpdate({ lessonId: lesson.lessonId }, update, { upsert: true, setDefaultsOnInsert: true });
  console.log(!old ? 'Saved as a NEW lesson (draft).'
    : same ? `Same content as before: kept its status (${old.status}).`
      : `Updated${old.status === 'checked' ? ': the content changed, so it is back to DRAFT (check it again)' : ' (draft)'}.`);
  await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
