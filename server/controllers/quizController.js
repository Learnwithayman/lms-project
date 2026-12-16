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
    email, name, quizId, quizTitle: marked.title, score: marked.score, total: marked.total, answers, timezone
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

module.exports = { listQuizzes, getQuiz, submitQuiz };
