const asyncHandler = require('express-async-handler');
const QuizResult = require('../models/QuizResult');
const Q = require('../utils/quizzes');
const { queueMessages } = require('../utils/whatsappBot');

// 🎯 Item 37 (16 Dec, Ayman): the free quizzes under the sample videos on the website.
//   GET  /api/quizzes            → the four quizzes, questions and choices only (no answers)
//   GET  /api/quizzes/:id        → one of them
//   POST /api/quizzes/submit     → { quizId, email, name, answers:[0,2,1], timezone }
//                                  marks it, keeps the email, and tells the admin group on WhatsApp
//
// Both read routes are public on purpose: they are the same questions anybody can see on the page.
// The answers never leave the server (see utils/quizzes.js).

const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

// Good enough to catch a typo or an empty box. Deliberately NOT strict: a real address that looks
// unusual should still get through, because turning away a paying customer costs more than a bad row.
const looksLikeEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());

// @desc    All four quizzes, without the answers
// @route   GET /api/quizzes
// @access  Public
const listQuizzes = asyncHandler(async (req, res) => {
  res.status(200).json({ quizzes: Q.quizIds().map((id) => Q.publicQuiz(id)) });
});

// @desc    One quiz, without the answers
// @route   GET /api/quizzes/:id
// @access  Public
const getQuiz = asyncHandler(async (req, res) => {
  const quiz = Q.publicQuiz(String(req.params.id || '').trim());
  if (!quiz) {
    res.status(404);
    throw new Error('That quiz does not exist.');
  }
  res.status(200).json(quiz);
});

// @desc    Mark a quiz, keep the email, tell the admin
// @route   POST /api/quizzes/submit
// @access  Public (behind publicGuard: rate limit, honeypot, origin check)
const submitQuiz = asyncHandler(async (req, res) => {
  const quizId = String(req.body.quizId || '').trim();
  const email = String(req.body.email || '').trim();
  const name = String(req.body.name || '').trim();
  const timezone = String(req.body.timezone || '').trim();
  // 📧 Item 39 (18 Dec, Ayman): the newsletter question under the quiz. Unticked by default, so a
  // yes is always chosen. Nothing sent at all leaves it null — never asked — which is never a yes.
  const wantsRaw = req.body.wantsNewsletter;
  const wantsNewsletter = wantsRaw === undefined || wantsRaw === null || String(wantsRaw).trim() === ''
    ? null
    : (wantsRaw === true || ['true', 'yes', 'on', '1'].includes(String(wantsRaw).trim().toLowerCase()));

  const marked = Q.mark(quizId, req.body.answers);
  if (!marked) {
    res.status(400);
    throw new Error('That quiz does not exist.');
  }
  if (!looksLikeEmail(email)) {
    res.status(400);
    throw new Error('Please write your email address so we can show you your result.');
  }

  // Keep only the numbers, so nothing odd from the page reaches the database.
  const answers = (Array.isArray(req.body.answers) ? req.body.answers : [])
    .slice(0, marked.total)
    .map((a) => (Number.isFinite(Number(a)) ? Number(a) : -1));

  const saved = await QuizResult.create({
    email, name, quizId, quizTitle: marked.title, score: marked.score, total: marked.total, answers, timezone,
    wantsNewsletter,                                             // 📧 Item 39: true, false, or null
    newsletterAskedAt: wantsNewsletter === null ? undefined : new Date()
  });

  // 📲 Tell the admin group. This is the point of the whole feature: somebody watched a lesson and
  // left their email. The message goes into the same 20-second queue as everything else, and we do
  // NOT wait for the phone before answering the page (the visitor would sit staring at a spinner).
  const whoLine = name ? `*Name:* ${name}\n` : '';
  const scoreLine = `*Score:* ${marked.score} of ${marked.total}`;
  const adminText = `🎯 *New quiz lead!*\n\n${whoLine}*Email:* ${email}\n*Quiz:* ${marked.title}\n${scoreLine}${timezone ? `\n*Their time zone:* ${timezone}` : ''}\n\nThey watched a sample lesson on the website and left their email. Worth a message.`;

  queueMessages([{ to: ADMIN_GROUP_TARGET, text: adminText }])
    .catch((e) => console.error('🎯 Quiz admin alert could not be queued:', e.message));

  console.log(`🎯 Quiz done: ${marked.title} — ${marked.score}/${marked.total} — ${email}`);

  // What the visitor sees. The right answers are sent back ONLY now, after they have answered, so
  // they can learn from their mistakes without the answers ever being in the page beforehand.
  res.status(201).json({
    id: String(saved._id),
    score: marked.score,
    total: marked.total,
    title: marked.title,
    correct: Q.QUIZZES[quizId].questions.map((x) => x.answer)
  });
});

// ---------- the admin side (17 Dec) ----------
// Ayman asked where the quiz emails were recorded. They were being saved and nothing could read
// them back, so the WhatsApp message was the only way to see a lead. These three give him a real
// screen, in the same shape as Enrollments.

// @desc    Every quiz result, newest first
// @route   GET /api/admin/quiz-results?search=&quizId=
// @access  Admin
const listResults = asyncHandler(async (req, res) => {
  const find = {};
  const quizId = String(req.query.quizId || '').trim();
  if (quizId && Q.QUIZZES[quizId]) find.quizId = quizId;

  const search = String(req.query.search || '').trim();
  if (search) {
    const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // a typed "." must not match everything
    find.$or = [{ email: new RegExp(safe, 'i') }, { name: new RegExp(safe, 'i') }];
  }

  const rows = await QuizResult.find(find).sort({ createdAt: -1 }).limit(500).lean();

  // How many different people, not how many attempts: one person may take all four quizzes.
  const people = new Set(rows.map((r) => r.email));
  res.status(200).json({
    results: rows,
    total: rows.length,
    people: people.size,
    notContacted: rows.filter((r) => !r.contacted).length,
    quizzes: Q.quizIds().map((id) => ({ id, title: Q.QUIZZES[id].title }))
  });
});

// @desc    Tick or untick "I have messaged them"
// @route   PUT /api/admin/quiz-results/:id/contacted  { contacted: true }
// @access  Admin
const setContacted = asyncHandler(async (req, res) => {
  const row = await QuizResult.findById(req.params.id);
  if (!row) {
    res.status(404);
    throw new Error('That quiz result is not there.');
  }
  row.contacted = !!req.body.contacted;
  await row.save();
  res.status(200).json({ id: String(row._id), contacted: row.contacted });
});

// @desc    Remove one row (a test, or a family who asked us to delete their email)
// @route   DELETE /api/admin/quiz-results/:id
// @access  Admin
const deleteResult = asyncHandler(async (req, res) => {
  const row = await QuizResult.findById(req.params.id);
  if (!row) {
    res.status(404);
    throw new Error('That quiz result is not there.');
  }
  await row.deleteOne();
  console.log(`🎯 Quiz result deleted: ${row.email} (${row.quizTitle})`);
  res.status(200).json({ message: 'Deleted.', id: String(req.params.id) });
});

module.exports = { listQuizzes, getQuiz, submitQuiz, listResults, setContacted, deleteResult };
