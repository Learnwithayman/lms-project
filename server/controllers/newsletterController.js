const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Lead = require('../models/Lead');
const QuizResult = require('../models/QuizResult');
const PaypalTxn = require('../models/owner/PaypalTxn');
const NewsletterOptOut = require('../models/NewsletterOptOut');

// 📧 ITEM 38 (17 Dec 2026, Ayman): one list of every REAL email we have, for the newsletter.
// Not the LMS login emails (those are made for the students). The list is read fresh each time from:
//   - students' Personal email (Manage Users → Edit; filled by Enroll and by a linked PayPal payment)
//   - the free-trial form on the website (Enrollments cards)
//   - the quizzes under the sample videos on the website (Quiz leads)
//   - PayPal payers (email + name only; amounts are never sent here, Ayman chose A)
// One row per email (no duplicates), with where it came from. "Remove" keeps an email off the list.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SOURCES = { student: 'Student', trial: 'Free-trial form', quiz: 'Website quiz', paypal: 'PayPal' };

const buildList = async () => {
  const [students, leads, quizzes, payers, removed] = await Promise.all([
    User.find({ role: 'student', personalEmail: { $nin: ['', null] } }, 'name personalEmail updatedAt').lean(),
    Lead.find({ email: { $nin: ['', null] } }, 'fullName email createdAt').lean(),
    QuizResult.find({}, 'name email createdAt').lean(),
    PaypalTxn.find({ kind: 'payment', payerEmail: { $nin: ['', null] } }, 'payerName payerEmail date').lean(),
    NewsletterOptOut.find({}, 'email createdAt').lean()
  ]);
  const map = new Map();
  const add = (email, name, source, when) => {
    const key = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(key)) return;
    const row = map.get(key) || { email: key, names: [], sources: [], lastAt: null };
    const n = String(name || '').trim();
    if (n && !row.names.some((x) => x.toLowerCase() === n.toLowerCase())) row.names.push(n);
    if (!row.sources.includes(source)) row.sources.push(source);
    const t = when ? new Date(when) : null;
    if (t && !Number.isNaN(t.getTime()) && (!row.lastAt || t > row.lastAt)) row.lastAt = t;
    map.set(key, row);
  };
  students.forEach((s) => add(s.personalEmail, s.name, SOURCES.student, s.updatedAt));
  leads.forEach((l) => add(l.email, l.fullName, SOURCES.trial, l.createdAt));
  quizzes.forEach((q) => add(q.email, q.name, SOURCES.quiz, q.createdAt));
  payers.forEach((p) => add(p.payerEmail, p.payerName, SOURCES.paypal, p.date));
  const off = new Map(removed.map((r) => [r.email, r.createdAt]));
  const emails = [...map.values()]
    .map((r) => ({ ...r, name: r.names.slice(0, 2).join(' / '), removed: off.has(r.email), removedAt: off.get(r.email) || null }))
    .sort((a, b) => (b.lastAt ? b.lastAt.getTime() : 0) - (a.lastAt ? a.lastAt.getTime() : 0));
  return emails;
};

// @route GET /api/admin/newsletter-emails  @access Admin
const listEmails = asyncHandler(async (req, res) => {
  const emails = await buildList();
  const bySource = {};
  Object.values(SOURCES).forEach((s) => { bySource[s] = emails.filter((e) => !e.removed && e.sources.includes(s)).length; });
  res.status(200).json({
    emails,
    total: emails.length,
    active: emails.filter((e) => !e.removed).length,
    removed: emails.filter((e) => e.removed).length,
    bySource,
    sources: Object.values(SOURCES)
  });
});

const readEmail = (req, res) => {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  if (!EMAIL.test(email)) {
    res.status(400);
    throw new Error('That is not a valid email.');
  }
  return email;
};

// @route POST /api/admin/newsletter-emails/remove { email }  @access Admin
const removeEmail = asyncHandler(async (req, res) => {
  const email = readEmail(req, res);
  await NewsletterOptOut.updateOne({ email }, { $setOnInsert: { email, by: req.user ? req.user._id : null } }, { upsert: true });
  res.status(200).json({ message: `${email} is off the newsletter list.` });
});

// @route POST /api/admin/newsletter-emails/restore { email }  @access Admin
const restoreEmail = asyncHandler(async (req, res) => {
  const email = readEmail(req, res);
  await NewsletterOptOut.deleteOne({ email });
  res.status(200).json({ message: `${email} is back on the newsletter list.` });
});

module.exports = { listEmails, removeEmail, restoreEmail, _buildList: buildList };
