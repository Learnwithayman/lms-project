// 📚 Item 47 step 7 (27 Dec 2026): the library (the admin fills it) and the teacher's extras: checked, given in class, shown to
// the student. A file opens only with the short link of controllers/fileController.js, never with a public link.
const mongoose = require('mongoose');
const LibraryItem = require('../models/LibraryItem');
const GivenMaterial = require('../models/GivenMaterial');
const StoredFile = require('../models/StoredFile');

const MAX_EXTRAS = 3; // per class
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));
const say = (message) => Object.assign(new Error(message), { forPage: true });

// 🔗 A link → the address to save. Only safe addresses (https), no address inside a private network
const cleanUrl = (raw) => {
  const typed = typeof raw === 'string' ? raw.trim() : '';
  if (!typed) throw say('Paste the link.');
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`); } catch (e) { throw say('This link is not complete. Please copy it again.'); }
  if (u.protocol !== 'https:') throw say('Only links that start with https:// are allowed.');
  if (u.username || u.password || !/\.[a-z][a-z0-9-]+$/i.test(u.hostname) || u.href.length > 600) throw say('This link is not complete. Please copy it again.');
  return u.href;
};
// 📎 The links a student adds to their work → clean addresses, each once
const cleanLinks = (list, max) => {
  const out = [...new Set((Array.isArray(list) ? list : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 20).map(cleanUrl))];
  if (out.length > max) throw say(`Up to ${max} links.`);
  return out;
};
// A YouTube video plays inside the LMS page → its id ('' = another site, or not one video)
const youtubeId = (url) => {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1).split('/')[0]
      : ['youtube.com', 'youtube-nocookie.com'].includes(host) ? (u.pathname === '/watch' ? u.searchParams.get('v') : (/^\/(shorts|embed|live)\/([^/]+)/.exec(u.pathname) || [])[2]) : '';
    return /^[\w-]{11}$/.test(id || '') ? id : '';
  } catch (e) { return ''; }
};

// How the pages open a material: { type, open } for a file, { type: 'link', url, site, youtube } for a link. null = its file is gone
const opener = (x, files) => {
  if (x.url) return { type: 'link', url: x.url, site: new URL(x.url).hostname.replace(/^www\./, ''), youtube: youtubeId(x.url) };
  const f = files.find((y) => String(y._id) === String(x.file));
  if (!f) return null;
  const p = require('../controllers/fileController').forPage(f);
  return { type: p.type, open: p.open, size: p.size };
};
const filesOf = (list) => StoredFile.find({ _id: { $in: list.map((x) => x.file).filter(Boolean) }, deletedAt: null }).lean();

// Rows of GivenMaterial → for a page, newest first (one whose file is gone is left out)
const shown = async (rows) => {
  const items = await LibraryItem.find({ _id: { $in: rows.map((r) => r.library).filter(Boolean) } }).lean();
  const real = rows.map((r) => ({ r, x: r.source === 'library' ? items.find((i) => String(i._id) === String(r.library)) : r })).filter((o) => o.x);
  const files = await filesOf(real.map((o) => o.x));
  return real.map(({ r, x }) => {
    const how = opener(x, files);
    return how && { id: String(r.give), child: r.child ? String(r.child) : '', part: r.part, source: r.source, library: r.library ? String(r.library) : '', title: x.title, teacherName: r.teacherName, at: r.at, ...how };
  }).filter(Boolean);
};
// The student's page
const ofStudent = async (studentId, more = {}) => shown(await GivenMaterial.find({ student: studentId, removedAt: null, ...more }).sort({ at: -1 }).limit(500).lean());

// 📘 IN CLASS. now = utils/homework.js classNow. The subjects this teacher teaches in this class ([''] = General)
const classParts = async (now, teacher) => {
  let keys;
  if (now.group) keys = (await require('../models/Group').findById(now.group, 'studyParts').lean())?.studyParts || [];
  else keys = (now.users[0].studyParts || []).filter((e) => !e.teacher || String(e.teacher) === String(teacher._id)).map((e) => e.part);
  const list = (await require('./studyParts').listParts()).filter((p) => keys.includes(p.key)).map((p) => ({ key: p.key, label: p.label, subject: p.subject }));
  return list.length ? list : [{ key: '', label: 'General', subject: '' }];
};
const childrenOf = (now) => (now.group ? [] : require('./homework').activeChildren(now.users[0]));
// Who gets it: [{ student, child }]. children = the ids the teacher chose ([] = all)
const recipients = (now, children) => {
  const wanted = (Array.isArray(children) ? children : String(children || '').split(',')).map(String).filter(Boolean);
  const kids = childrenOf(now);
  if (wanted.some((id) => !kids.some((c) => c.id === id))) throw say('The names of the children have changed. Please open the page again.');
  return now.users.flatMap((u) => {
    const mine = require('./homework').activeChildren(u).map((c) => c.id);
    return (mine.length ? mine : [null]).filter((c) => !wanted.length || wanted.includes(c)).map((child) => ({ student: u._id, child }));
  });
};

// Library → these students. Who already has it keeps it as it is (its first date and teacher)
const giveLibrary = async ({ item, who, teacher, group = null, classId = '' }) => {
  const give = new mongoose.Types.ObjectId();
  for (const w of who) {
    const key = { source: 'library', student: w.student, child: w.child, library: item._id };
    const fresh = { give, group, teacher: teacher._id, teacherName: teacher.name || '', classId, part: item.part, at: new Date(), removedAt: null };
    const again = await GivenMaterial.updateOne({ ...key, removedAt: { $ne: null } }, fresh); // taken off before
    if (!again.matchedCount) await GivenMaterial.updateOne(key, { $setOnInsert: fresh }, { upsert: true }).catch((err) => { if (err.code !== 11000) throw err; }); // two taps at the same moment
  }
};

// 🏠 A homework that points to a library material → the material, or null = not found (the homework is saved without it: End
// Class never stops for it). A hidden one is fine only for a student who has it
const forHomework = async (part, library, studentIds) => {
  if (!isId(library)) return null;
  const item = await LibraryItem.findOne({ _id: library, part }).lean();
  if (!item) return null;
  return !item.hidden || (await GivenMaterial.exists({ library: item._id, student: { $in: studentIds }, removedAt: null })) ? item : null;
};

// A file nobody uses any more goes to the Drive bin. Google does not answer = it stays marked for the clean-up of step 11
const dropFile = async (fileId) => {
  if (!fileId) return;
  if (await LibraryItem.exists({ file: fileId }) || await GivenMaterial.exists({ file: fileId, removedAt: null })) return;
  const file = await StoredFile.findOne({ _id: fileId, deletedAt: null });
  if (!file) return;
  try {
    await require('./fileStore').bin(file.driveId);
    file.deletedAt = new Date();
  } catch (err) {
    console.error('📚 Materials: a file is not in the bin yet:', err.message);
    file.deleteAfter = new Date();
  }
  await file.save();
};

module.exports = { MAX_EXTRAS, isId, cleanUrl, cleanLinks, youtubeId, opener, filesOf, shown, ofStudent, classParts, childrenOf, recipients, giveLibrary, forHomework, dropFile };
