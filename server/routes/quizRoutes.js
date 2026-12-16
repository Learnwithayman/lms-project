const express = require('express');
const router = express.Router();
const { listQuizzes, getQuiz, submitQuiz } = require('../controllers/quizController');
const { publicGuard, publicReadGuard } = require('../utils/publicGuard'); // 🛡️ same protection as the trial form

// 🎯 Item 37 (16 Dec): the free quizzes under the sample videos on the website.
// These are public so the website can call them without a login token, exactly like /api/leads.
// Submitting writes a row and sends a WhatsApp message, so it gets the stricter guard.
router.get('/', publicReadGuard, listQuizzes);
router.post('/submit', publicGuard, submitQuiz);
router.get('/:id', publicReadGuard, getQuiz); // last, or it would swallow /submit

module.exports = router;
