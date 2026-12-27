// 📚 Item 47 step 7 (27 Dec 2026): the library page of the admin (+ the list "Extras from teachers"), and the box "Materials"
// of the teacher: from the library, or an extra of their own, at class time only.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const LibraryItem = require('../models/LibraryItem');
const GivenMaterial = require('../models/GivenMaterial');
const StoredFile = require('../models/StoredFile');
const M = require('../utils/materials');
const HW = require('../utils/homework');
const SP = require('../utils/studyParts');
const Files = require('./fileController');

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const LEVELS = ['', 'young', 'junior', 'intermediate', 'advanced'];
const LANGS = ['', 'en', 'ar'];
// The folders in the Shared Drive "LMS files"
const LIBRARY = { _id: 'library', name: 'Library' };
const EXTRAS = { _id: 'extras', name: 'Extras from teachers' };

const titleOf = (res, v) => { const t = text(v, 120); if (!t) refuse(res, 400, 'Type a name for it.'); return t; };
const urlOf = (res, v) => { try { return M.cleanUrl(v); } catch (err) { return refuse(res, 400, err.message); } };

// 🗂️ THE ADMIN
const fields = async (res, x) => {
  const out = { title: titleOf(res, x.title), part: String(x.part || ''), level: String(x.level || ''), lang: String(x.lang || '') };
  if (!(await SP.listParts()).some((p) => p.key === out.part)) refuse(res, 400, 'Choose the subject.');
  if (!LEVELS.includes(out.level) || !LANGS.includes(out.lang)) refuse(res, 400, 'Choose the level and the language again.');
  return out;
};
const forAdmin = async (items) => {
  const files = await M.filesOf(items);
  const count = await GivenMaterial.aggregate([{ $match: { library: { $in: items.map((i) => i._id) }, removedAt: null } }, { $group: { _id: '$library', n: { $sum: 1 } } }]);
  return items.map((i) => ({ id: String(i._id), title: i.title, part: i.part, level: i.level, lang: i.lang, hidden: i.hidden, at: i.createdAt, students: count.find((c) => String(c._id) === String(i._id))?.n || 0, ...(M.opener(i, files) || { type: 'missing' }) }));
};
const one = async (res, item, code = 200) => res.status(code).json({ item: (await forAdmin([item]))[0] });
const itemOf = async (req, res) => (M.isId(req.params.id) && await LibraryItem.findById(req.params.id)) || refuse(res, 404, 'This material was not found. Please open the page again.');

// GET /api/library → everything, by subject and name
const list = asyncHandler(async (req, res) => {
  const items = await LibraryItem.find({}).sort({ part: 1, title: 1 }).lean();
  res.json({ parts: (await SP.listParts()).map((p) => ({ key: p.key, label: p.label })), items: await forAdmin(items) });
});

// POST /api/library?title=&part=&level=&lang= (the file is the body)
const checkNew = asyncHandler(async (req, res, next) => { req.fields = await fields(res, req.query); next(); }); // before the file itself is read
const addFile = asyncHandler(async (req, res) => {
  const file = await Files.saveUpload(req, res, { purpose: 'library', part: req.fields.part }, LIBRARY);
  await one(res, await LibraryItem.create({ ...req.fields, file: file._id }), 201);
});
// POST /api/library/link { title, part, level, lang, url }
const addLink = asyncHandler(async (req, res) => {
  const f = await fields(res, req.body || {});
  await one(res, await LibraryItem.create({ ...f, url: urlOf(res, req.body.url) }), 201);
});

// PUT /api/library/:id { title, part, level, lang, hidden, url? }
const change = asyncHandler(async (req, res) => {
  const item = await itemOf(req, res);
  Object.assign(item, await fields(res, req.body || {}), { hidden: req.body.hidden === true });
  if (item.url && req.body.url !== undefined) item.url = urlOf(res, req.body.url);
  await item.save();
  await GivenMaterial.updateMany({ library: item._id }, { part: item.part }); // moved to another subject: also on the students' pages
  await one(res, item);
});
// PUT /api/library/:id/file (the new file is the body) → everyone who has it opens the new one
const mayReplace = asyncHandler(async (req, res, next) => { req.item = await itemOf(req, res); if (req.item.url) refuse(res, 400, 'This is a link. Change its address instead.'); next(); });
const replaceFile = asyncHandler(async (req, res) => {
  const old = req.item.file;
  const file = await Files.saveUpload(req, res, { purpose: 'library', part: req.item.part }, LIBRARY);
  req.item.file = file._id;
  await req.item.save();
  await M.dropFile(old);
  await one(res, req.item);
});

// GET /api/library/extras → what the teachers added, newest first (one line for all children / members)
const extras = asyncHandler(async (req, res) => {
  const rows = await GivenMaterial.find({ source: 'extra', removedAt: null }).sort({ at: -1, _id: 1 }).limit(600).populate('student', 'name children').lean();
  const files = await M.filesOf(rows);
  const label = Object.fromEntries((await SP.listParts()).map((p) => [p.key, p.label]));
  const kept = new Set((await LibraryItem.find({ file: { $in: rows.map((r) => r.file).filter(Boolean) } }, 'file').lean()).map((i) => String(i.file)));
  const links = new Set((await LibraryItem.find({ url: { $in: rows.map((r) => r.url).filter(Boolean) } }, 'url').lean()).map((i) => i.url));
  const out = new Map();
  rows.forEach((r) => {
    const id = String(r.give);
    const child = r.child && (r.student?.children || []).find((c) => String(c._id) === String(r.child));
    const who = `${r.student?.name || 'A student who left'}${child ? ` (${child.name})` : ''}`;
    if (out.has(id)) out.get(id).who.push(who);
    else out.set(id, { id, title: r.title, part: r.part, partLabel: label[r.part] || 'General', teacherName: r.teacherName, at: r.at, who: [who], inLibrary: r.file ? kept.has(String(r.file)) : links.has(r.url), ...(M.opener(r, files) || { type: 'missing' }) });
  });
  res.json({ extras: [...out.values()] });
});
const extraOf = async (req, res, more = {}) => (M.isId(req.params.give) && await GivenMaterial.findOne({ give: req.params.give, source: 'extra', removedAt: null, ...more }).lean()) || refuse(res, 404, 'This extra was not found. It may be taken off already.');
const takeOffExtra = async (row) => { // off the students' pages first, then the file
  await GivenMaterial.updateMany({ give: row.give }, { removedAt: new Date() });
  await M.dropFile(row.file);
};
// DELETE /api/library/extras/:give
const removeExtra = asyncHandler(async (req, res) => {
  await takeOffExtra(await extraOf(req, res));
  res.json({ removed: true });
});
// POST /api/library/extras/:give/library { title, part, level, lang } → a good one, for every teacher
const extraToLibrary = asyncHandler(async (req, res) => {
  const row = await extraOf(req, res);
  const f = await fields(res, req.body || {});
  if (await LibraryItem.exists(row.file ? { file: row.file } : { url: row.url })) refuse(res, 400, 'This is already in the library.');
  if (row.file && !(await StoredFile.exists({ _id: row.file, deletedAt: null }))) refuse(res, 404, 'The file of this extra is gone.');
  await one(res, await LibraryItem.create({ ...f, file: row.file || null, url: row.url }), 201);
});

// 📎 THE TEACHER, IN CLASS (?class= or body.class = the Calendar class of the card; the server reads it again each time)
const inClass = asyncHandler(async (req, res, next) => {
  const id = req.query.class || req.body?.class;
  req.now = await HW.classNow(req.user, typeof id === 'string' ? id : '');
  if (!req.now.ok) refuse(res, 403, 'Materials open at class time, from your class card: from 10 minutes before the class until it ends.');
  req.classId = id;
  req.parts = await M.classParts(req.now, req.user);
  next();
});
const extrasToday = async (req) => (await GivenMaterial.distinct('give', { source: 'extra', teacher: req.user._id, classId: req.classId, removedAt: null })).length;
// Whose rows: only the students of this class (and the group class only its own extras)
const ofClass = (req) => ({ student: { $in: req.now.users.map((u) => u._id) }, removedAt: null });

const box = async (req, res) => {
  const keys = req.parts.map((p) => p.key);
  const everyone = M.recipients(req.now, []);
  const kids = M.childrenOf(req.now);
  const has = await GivenMaterial.find({ ...ofClass(req), source: 'library', part: { $in: keys } }).lean();
  const items = await LibraryItem.find({ part: { $in: keys }, $or: [{ hidden: false }, { _id: { $in: has.map((h) => h.library) } }] }).sort({ title: 1 }).lean();
  const mine = await GivenMaterial.find({ ...ofClass(req), source: 'extra', teacher: req.user._id, group: req.now.group || null }).sort({ at: -1 }).limit(300).lean();
  const files = await M.filesOf([...items, ...mine]);
  const names = (rows) => kids.filter((c) => rows.some((r) => String(r.child) === c.id)).map((c) => c.name);
  const give = [...new Set(mine.map((r) => String(r.give)))].map((id) => mine.filter((r) => String(r.give) === id));
  res.json({
    parts: req.parts, children: kids, left: Math.max(0, M.MAX_EXTRAS - await extrasToday(req)),
    items: items.map((i) => {
      const rows = has.filter((h) => String(h.library) === String(i._id));
      const how = M.opener(i, files);
      return how && { id: String(i._id), title: i.title, part: i.part, level: i.level, lang: i.lang, has: !rows.length ? '' : everyone.every((w) => rows.some((r) => String(r.student) === String(w.student) && String(r.child) === String(w.child))) ? 'all' : 'some', who: names(rows), ...how };
    }).filter(Boolean),
    extras: give.map((rows) => { const how = M.opener(rows[0], files); return how && { id: String(rows[0].give), title: rows[0].title, part: rows[0].part, at: rows[0].at, today: rows[0].classId === req.classId, who: names(rows), ...how }; }).filter(Boolean)
  });
};
// GET /api/library/class?class=
const classBox = asyncHandler(box);
const whoOf = (req, res, children) => { try { return M.recipients(req.now, children); } catch (err) { return refuse(res, 400, err.message); } };

// POST /api/library/class/give { class, item, children }
const give = asyncHandler(async (req, res) => {
  const item = M.isId(req.body?.item) ? await LibraryItem.findOne({ _id: req.body.item, part: { $in: req.parts.map((p) => p.key) }, hidden: false }).lean() : null;
  if (!item) refuse(res, 404, 'This material is no longer in the library. Please open the box again.');
  await M.giveLibrary({ item, who: whoOf(req, res, req.body.children), teacher: req.user, group: req.now.group, classId: req.classId });
  await box(req, res);
});
// DELETE /api/library/class/library/:id?class= → off the page of this class's students
const takeOff = asyncHandler(async (req, res) => {
  if (!M.isId(req.params.id)) refuse(res, 404, 'Not found.');
  await GivenMaterial.updateMany({ ...ofClass(req), source: 'library', library: req.params.id, part: { $in: req.parts.map((p) => p.key) } }, { removedAt: new Date() });
  await box(req, res);
});

// An extra: its name, subject and children, checked before the file itself is read
const checkExtra = asyncHandler(async (req, res, next) => {
  const x = req.method === 'POST' && req.path.endsWith('/extra') ? req.query : req.body || {};
  if (await extrasToday(req) >= M.MAX_EXTRAS) refuse(res, 400, `Up to ${M.MAX_EXTRAS} extras in one class.`);
  const part = String(x.part || '');
  if (!req.parts.some((p) => p.key === part)) refuse(res, 400, 'Choose the subject.');
  req.extra = { title: titleOf(res, x.title), part };
  req.who = whoOf(req, res, x.children);
  next();
});
const saveExtra = async (req, more) => {
  const base = { give: new mongoose.Types.ObjectId(), group: req.now.group || null, teacher: req.user._id, teacherName: req.user.name || '', classId: req.classId, at: new Date(), source: 'extra', ...req.extra, ...more };
  await GivenMaterial.insertMany(req.who.map((w) => ({ ...base, ...w })));
};
// POST /api/library/class/extra?class=&title=&part=&children= (the file is the body)
const addExtraFile = asyncHandler(async (req, res) => {
  const file = await Files.saveUpload(req, res, { purpose: 'extra', part: req.extra.part }, EXTRAS);
  if (await extrasToday(req) >= M.MAX_EXTRAS) { // two sent at the same moment
    await M.dropFile(file._id);
    refuse(res, 400, `Up to ${M.MAX_EXTRAS} extras in one class.`);
  }
  await saveExtra(req, { file: file._id });
  await box(req, res);
});
// POST /api/library/class/extra-link { class, title, part, children, url }
const addExtraLink = asyncHandler(async (req, res) => {
  await saveExtra(req, { url: urlOf(res, req.body.url) });
  await box(req, res);
});
// DELETE /api/library/class/extra/:give?class= → my own extra
const takeOffMine = asyncHandler(async (req, res) => {
  await takeOffExtra(await extraOf(req, res, { teacher: req.user._id, student: { $in: req.now.users.map((u) => u._id) } }));
  await box(req, res);
});

module.exports = { list, checkNew, addFile, addLink, change, mayReplace, replaceFile, extras, removeExtra, extraToLibrary, inClass, classBox, give, takeOff, checkExtra, addExtraFile, addExtraLink, takeOffMine };
