const express = require('express');
const router = express.Router();
const C = require('../controllers/owner/budgetLinkController');

// 💼 Item 10 Phase 4 (6 Dec 2026): the personal budget app asks the LMS to send its WhatsApp code (/api/budget-link).
// Mounted in server.js BEFORE express.json(): the signature is checked on the exact bytes the budget app sent.
// No LMS login here: the signature (BUDGET_CODE_SECRET) is the only key.
router.post('/code', express.raw({ type: () => true, limit: '2kb' }), C.sendBudgetCode);

// Anything that goes wrong: a short answer, never the details
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error('💼 Budget app code request failed:', err && err.message);
  res.status(status).json({ message: status === 500 ? 'Something went wrong.' : 'Bad request.' });
});

module.exports = router;
