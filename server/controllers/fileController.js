// 📎 Item 47 step 3 (25 Dec 2026): save, show and delete a file (homework photos and PDFs). For now only the admin and the test
// student (utils/freshStart.js decides); step 5 builds the homework hand-in on it.
const asyncHandler = require('express-async-handler');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const StoredFile = require('../models/StoredFile');
const Store = require('../utils/fileStore');
const { isOnFor } = require('../utils/freshStart');

const MAX_MB = 10;
const LINK_MINUTES = 60;
const ENDINGS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

const refuse = (res, code, message) => { res.status(code); throw Object.assign(new Error(message), { forPage: true }); };
const isAdmin = (user) => String(user?.role || '').toLowerCase().trim() === 'admin';

// The admin, and the students the new system is on for. "Not found" for everyone else
const filesOnly = async (req, res, next) => ((isAdmin(req.user) || (await isOnFor(req.user))) ? next() : res.status(404).json({ message: 'Not found.' }));

// A link that opens this one file for a short time (a picture or a PDF in a new tab cannot send the login)
const openLink = (id) => `/api/files/${id}/open?t=${jwt.sign({ openFile: String(id) }, process.env.JWT_SECRET, { expiresIn: `${LINK_MINUTES}m` })}`;
const linkOk = (token, id) => {
  try { return jwt.verify(String(token || ''), process.env.JWT_SECRET).openFile === String(id); } catch (e) { return false; }
};

const forPage = (f) => ({ id: String(f._id), name: f.name, type: f.type, size: f.size, at: f.createdAt, whose: f.account?.name || '', open: openLink(f._id) });

const googleFailed = (res, err, message) => {
  console.error('📎 Files:', err.message);
  refuse(res, 503, Store.isFull(err) ? 'The academy\'s Google Drive is full. Please tell the academy.' : message);
};

// GET /api/files → my try files (the admin: the last 50 of everyone). Homework files are on their homework, not here
const list = asyncHandler(async (req, res) => {
  const mine = isAdmin(req.user) ? { purpose: { $in: ['test', 'homework'] } } : { account: req.user._id, purpose: 'test' }; // (the library has its own page)
  const files = await StoredFile.find({ ...mine, deletedAt: null }).sort({ createdAt: -1 }).limit(50).populate('account', 'name').lean();
  res.json({ isAdmin: isAdmin(req.user), files: files.map(forPage) });
});

// The file in the body → Google Drive + our list. more = { purpose, homework, child, part } (step 5: the homework hand-in)
// folder = { _id, name } when it does not go in the folder of the account (📚 step 7: the library, the extras)
const saveUpload = async (req, res, more = { purpose: 'test' }, folder = null) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) refuse(res, 400, 'Choose a photo or a PDF.');
  const type = Store.realType(req.body);
  if (!type) refuse(res, 400, 'Only photos (JPG, PNG, WebP) and PDF files.');

  const _id = new mongoose.Types.ObjectId();
  const now = new Date();
  const at = now.toLocaleString('sv-SE', { timeZone: 'America/New_York' }).slice(0, 16).replace(':', '-');
  const name = `${at} ${type === 'application/pdf' ? 'file' : 'photo'}.${ENDINGS[type]}`;
  let driveId;
  try {
    driveId = await Store.save({ id: _id, account: folder || req.user, name, type, buffer: req.body, now });
  } catch (err) {
    googleFailed(res, err, 'Google Drive did not answer. Your file is NOT saved. Please try again.');
  }
  let file;
  try {
    file = await StoredFile.create({ ...more, _id, account: req.user._id, driveId, name, type, size: req.body.length });
  } catch (err) { // never a file in Drive that the LMS does not know
    await Store.bin(driveId).catch((e) => console.error(`📎 Files: ${driveId} is in Drive but not in the list:`, e.message));
    throw err;
  }
  return { ...file.toObject(), account: req.user };
};

const binFile = async (res, file) => {
  try {
    await Store.bin(file.driveId);
  } catch (err) {
    googleFailed(res, err, 'Google Drive did not answer. The file is NOT deleted. Please try again.');
  }
  file.deletedAt = new Date();
  await file.save();
};

// POST /api/files (the file itself is the body)
const upload = asyncHandler(async (req, res) => {
  res.status(201).json({ file: forPage(await saveUpload(req, res)) });
});

// GET /api/files/:id/open?t=... (no login: the link itself is the key, for a short time)
const open = asyncHandler(async (req, res) => {
  if (!linkOk(req.query.t, req.params.id)) refuse(res, 403, 'This link has expired. Please go back to the page and open the file again.');
  const file = await StoredFile.findOne({ _id: req.params.id, deletedAt: null }).lean();
  if (!file) refuse(res, 404, 'This file was deleted.');
  let data;
  try {
    data = await Store.read(file.driveId);
  } catch (err) {
    if (Store.codeOf(err) === 404) refuse(res, 404, 'This file is no longer in Google Drive.');
    googleFailed(res, err, 'Google Drive did not answer. Please try again.');
  }
  res.set({
    'Content-Type': file.type,
    'Content-Disposition': `inline; filename="${file.name}"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer'
  });
  res.send(data);
});

// DELETE /api/files/:id (its own account, or the admin) → the Drive bin
const remove = asyncHandler(async (req, res) => {
  const mine = isAdmin(req.user) ? { purpose: { $in: ['test', 'homework'] } } : { account: req.user._id, purpose: 'test' };
  const file = mongoose.Types.ObjectId.isValid(req.params.id) ? await StoredFile.findOne({ _id: req.params.id, ...mine, deletedAt: null }) : null;
  if (!file) refuse(res, 404, 'File not found.');
  await binFile(res, file);
  res.json({ deleted: true });
});

// GET /api/files/status (admin) → the box on the page "Fresh start"
const status = asyncHandler(async (req, res) => {
  const [total] = await StoredFile.aggregate([{ $match: { deletedAt: null } }, { $group: { _id: null, files: { $sum: 1 }, bytes: { $sum: '$size' } } }]);
  const connected = await Store.connected().catch((err) => { console.error('📎 Files:', err.message); return false; });
  res.json({ connected, files: total?.files || 0, bytes: total?.bytes || 0 });
});

module.exports = { MAX_MB, saveUpload, binFile, forPage, filesOnly, list, upload, open, remove, status };
