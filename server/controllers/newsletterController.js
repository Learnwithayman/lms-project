const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Lead = require('../models/Lead');
const QuizResult = require('../models/QuizResult');
const PaypalTxn = require('../models/owner/PaypalTxn');
const NewsletterOptOut = require('../models/NewsletterOptOut');
const ImportedEmail = require('../models/ImportedEmail');

// 📧 ITEM 38 (17 Dec 2026, Ayman): one list of every REAL email we have, for the newsletter.
// Not the LMS login emails (those are made for the students). The list is read fresh each time from:
//   - students' Personal email (Manage Users → Edit; filled by Enroll and by a linked PayPal payment)
//   - the free-trial form on the website (Enrollments cards)
//   - the quizzes under the sample videos on the website (Quiz leads)
//   - PayPal payers (email + name only; amounts are never sent here, Ayman chose A)
// One row per email (no duplicates), with where it came from. "Remove" keeps an email off the list.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SOURCES = { student: 'Student', trial: 'Free-trial form', quiz: 'Website quiz', paypal: 'PayPal', imported: 'Imported' };

// 📧 ITEM 39 (18 Dec 2026, Ayman): the website now asks "do you want our newsletter?" on the
// free-trial form and under the quizzes, and the answer is kept with the form it was given on.
// Three categories: Subscribed, Not subscribed, Not asked. Copy all and Download take the
// Subscribed ones only, so a newsletter can never reach somebody who did not ask for it.
const STATUS = { yes: 'Subscribed', no: 'Not subscribed', unasked: 'Not asked' };

// Everything collected BEFORE the question existed counts as subscribed — Ayman's decision on
// 18 Dec: "all the students and all the emails that are already there, we consider them as yes",
// with an unsubscribe line at the bottom of every newsletter. Nothing was written to those old
// rows, so this is reversible: move this one date and the list follows, with nothing lost.
const OPTIN_FROM = new Date('2026-12-19T00:00:00Z');

const buildList = async () => {
  const [students, leads, quizzes, payers, imported, removed] = await Promise.all([
    User.find({ role: 'student', personalEmail: { $nin: ['', null] } }, 'name personalEmail updatedAt').lean(),
    Lead.find({ email: { $nin: ['', null] } }, 'fullName email createdAt wantsNewsletter newsletterAskedAt').lean(),
    QuizResult.find({}, 'name email createdAt wantsNewsletter newsletterAskedAt').lean(),
    PaypalTxn.find({ kind: 'payment', payerEmail: { $nin: ['', null] } }, 'payerName payerEmail date').lean(),
    ImportedEmail.find({}, 'email name countsAsSubscribed createdAt').lean(),
    NewsletterOptOut.find({}, 'email createdAt').lean()
  ]);
  const map = new Map();
  // "consent" is what this one record says about the newsletter:
  //   answer: true / false when the person actually ticked, null when they were never asked
  //   at:     when they answered, so the most recent answer wins if they answered more than once
  //   impliedYes: no answer, but it counts as yes anyway (a student or a payer, who never sees a
  //               form, or a form filled in before the question existed)
  const add = (email, name, source, when, consent) => {
    const key = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(key)) return;
    const row = map.get(key) || { email: key, names: [], sources: [], lastAt: null, answers: [], impliedYes: false };
    const n = String(name || '').trim();
    if (n && !row.names.some((x) => x.toLowerCase() === n.toLowerCase())) row.names.push(n);
    if (!row.sources.includes(source)) row.sources.push(source);
    const t = when ? new Date(when) : null;
    if (t && !Number.isNaN(t.getTime()) && (!row.lastAt || t > row.lastAt)) row.lastAt = t;
    if (consent) {
      if (consent.answer === true || consent.answer === false) {
        const at = consent.at ? new Date(consent.at) : t;
        row.answers.push({ value: consent.answer, at: at && !Number.isNaN(at.getTime()) ? at : new Date(0) });
      } else if (consent.impliedYes) {
        row.impliedYes = true;
      }
    }
    map.set(key, row);
  };

  // A record with no answer, made before the question existed, counts as yes.
  const oldEnough = (when) => {
    const t = when ? new Date(when) : null;
    return !!(t && !Number.isNaN(t.getTime()) && t < OPTIN_FROM);
  };

  // Students and PayPal payers never see a form to tick, and they are customers: Ayman counts them in.
  students.forEach((s) => add(s.personalEmail, s.name, SOURCES.student, s.updatedAt, { answer: null, impliedYes: true }));
  leads.forEach((l) => add(l.email, l.fullName, SOURCES.trial, l.createdAt,
    { answer: typeof l.wantsNewsletter === 'boolean' ? l.wantsNewsletter : null, at: l.newsletterAskedAt || l.createdAt, impliedYes: oldEnough(l.createdAt) }));
  quizzes.forEach((q) => add(q.email, q.name, SOURCES.quiz, q.createdAt,
    { answer: typeof q.wantsNewsletter === 'boolean' ? q.wantsNewsletter : null, at: q.newsletterAskedAt || q.createdAt, impliedYes: oldEnough(q.createdAt) }));
  payers.forEach((p) => add(p.payerEmail, p.payerName, SOURCES.paypal, p.date, { answer: null, impliedYes: true }));
  // Brought in from a file. They never saw the tick box, so whether they count is what Ayman
  // answered for that file on the day — kept on the row, not assumed here.
  imported.forEach((i) => add(i.email, i.name, SOURCES.imported, i.createdAt, { answer: null, impliedYes: i.countsAsSubscribed !== false }));

  // What this email's status is. A real answer always beats an assumed one, and the most recent
  // real answer wins — somebody may say no on a quiz and then yes when booking a trial.
  const statusOf = (row) => {
    const said = row.answers.slice().sort((a, b) => b.at.getTime() - a.at.getTime());
    if (said.length) return said[0].value ? STATUS.yes : STATUS.no;
    return row.impliedYes ? STATUS.yes : STATUS.unasked;
  };

  const off = new Map(removed.map((r) => [r.email, r.createdAt]));
  const emails = [...map.values()]
    .map((r) => ({
      email: r.email,
      names: r.names,
      sources: r.sources,
      lastAt: r.lastAt,
      name: r.names.slice(0, 2).join(' / '),
      removed: off.has(r.email),
      removedAt: off.get(r.email) || null,
      status: statusOf(r),
      // true only when they ticked the box themselves, so Ayman can tell a real yes from an assumed one
      saidYesThemselves: r.answers.some((a) => a.value === true)
    }))
    .sort((a, b) => (b.lastAt ? b.lastAt.getTime() : 0) - (a.lastAt ? a.lastAt.getTime() : 0));
  return emails;
};

// @route GET /api/admin/newsletter-emails  @access Admin
const listEmails = asyncHandler(async (req, res) => {
  const emails = await buildList();
  const bySource = {};
  const byStatus = {};
  Object.values(SOURCES).forEach((s) => { bySource[s] = emails.filter((e) => !e.removed && e.sources.includes(s)).length; });
  Object.values(STATUS).forEach((s) => { byStatus[s] = emails.filter((e) => !e.removed && e.status === s).length; });
  res.status(200).json({
    emails,
    total: emails.length,
    active: emails.filter((e) => !e.removed).length,
    removed: emails.filter((e) => e.removed).length,
    bySource,
    sources: Object.values(SOURCES),
    // 📧 Item 39: how many are in each category, for the counts along the top of the page
    byStatus,
    statuses: Object.values(STATUS)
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

// 📧 Item 38 (20 Dec 2026, Ayman): bring in old addresses from a file. The browser reads the CSV
// and sends plain rows, so there is no upload and no new library here. Anything already known from
// any other source is left exactly as it is — this never overwrites a real answer somebody gave.
// dryRun lets the page show 'x new, y already there' before Ayman commits to it.
// @route POST /api/admin/newsletter-emails/import { rows:[{email,name}], note, countsAsSubscribed, dryRun }  @access Admin
const importEmails = asyncHandler(async (req, res) => {
  const rows = Array.isArray(req.body && req.body.rows) ? req.body.rows : [];
  if (!rows.length) {
    res.status(400);
    throw new Error('No rows were sent.');
  }
  const note = String((req.body && req.body.note) || '').trim().slice(0, 200);
  const countsAsSubscribed = req.body.countsAsSubscribed !== false;
  const dryRun = req.body.dryRun === true;

  // one row per email; the first name we see wins, and a blank name loses to a real one
  const seen = new Map();
  let notAnEmail = 0;
  rows.forEach((r) => {
    const email = String((r && r.email) || '').trim().toLowerCase();
    if (!EMAIL.test(email)) { notAnEmail += 1; return; }
    const name = String((r && r.name) || '').trim().slice(0, 120);
    if (!seen.has(email) || (!seen.get(email) && name)) seen.set(email, name);
  });

  const already = new Set((await buildList()).map((e) => e.email));
  const fresh = [...seen.entries()].filter((pair) => !already.has(pair[0]));

  if (!dryRun && fresh.length) {
    await ImportedEmail.bulkWrite(fresh.map((pair) => ({
      updateOne: {
        filter: { email: pair[0] },
        update: { $setOnInsert: { email: pair[0], name: pair[1], note, countsAsSubscribed, by: req.user ? req.user._id : null } },
        upsert: true
      }
    })));
  }

  res.status(200).json({
    dryRun,
    rowsRead: rows.length,
    notAnEmail,
    alreadyThere: seen.size - fresh.length,
    added: fresh.length,
    message: dryRun
      ? `${fresh.length} new, ${seen.size - fresh.length} already on the list.`
      : `${fresh.length} added to the list.`
  });
});

module.exports = { listEmails, removeEmail, restoreEmail, importEmails, _buildList: buildList };
