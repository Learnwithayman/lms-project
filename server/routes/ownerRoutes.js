const express = require('express');
const router = express.Router();
const { ownerOnly } = require('../middleware/ownerAuth');
const { ownerErrorHandler } = require('../utils/owner/errors');
const A = require('../controllers/owner/authController');
const V = require('../controllers/owner/overviewController');
const I = require('../controllers/owner/incomeController');
const E = require('../controllers/owner/expenseController');
const P = require('../controllers/owner/payController');

// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD routes (/api/owner).
// Only the two login steps are open (4 Dec: and the two "Set your password" steps, which work only while
// scripts/ownerSetup.js has opened them). Everything else needs an owner token (separate owner account + WhatsApp code):
// normal LMS tokens, even an admin's, are refused.

// Login: email + password → WhatsApp code → owner token
router.post('/login/start', A.loginStart);
router.post('/login/verify', A.loginVerify);

// 4 Dec: Set your password: email + new password → WhatsApp code → the password is saved → owner token
router.post('/set-password/start', A.setPasswordStart);
router.post('/set-password/verify', A.setPasswordVerify);

router.use(ownerOnly);

router.post('/logout', A.logout);
router.get('/session', A.session);

// Settings (owner's pay, buffer, start month, categories, my teacher account, code group)
router.get('/settings', V.getSettings);
router.put('/settings', V.updateSettings);
router.post('/settings/code-group/start', A.codeGroupStart);
router.post('/settings/code-group/confirm', A.codeGroupConfirm);

// Month view, charts, closing a month, owner log
router.get('/summary', V.summary);
router.get('/history', V.history);
router.post('/months/:month/close', V.closeMonth);
router.post('/months/:month/reopen', V.reopenMonth);
router.get('/audit', V.auditLog);

// Income (PayPal + other) and money held for others
router.get('/income', I.listIncome);
router.post('/income/sync', I.syncNow);
router.post('/income/paypal/:id/sort', I.sortPaypal);
router.post('/income/other', I.addOther);
router.post('/income/other/:id/void', I.voidOther);
router.get('/held', I.listHeld);
router.post('/held/:id/paid-out', I.addPaidOut);
router.post('/held/:id/paid-out/:payId/undo', I.undoPaidOut);

// Expenses and recurring expenses
router.get('/expenses', E.listExpenses);
router.post('/expenses', E.addExpense);
router.post('/expenses/:id/void', E.voidExpense);
router.get('/recurring', E.listRecurring);
router.post('/recurring', E.addRecurring);
router.put('/recurring/:id', E.updateRecurring);

// Teacher pay (paid) and owner's pay / bonuses
router.get('/payroll', P.listPayroll);
router.post('/payroll/payments', P.addPayrollPayment);
router.post('/payroll/payments/:id/void', P.voidPayrollPayment);
router.get('/payouts', P.listPayouts);
router.post('/payouts', P.addPayout);
router.post('/payouts/:id/void', P.voidPayout);
router.post('/payouts/:id/resend', P.resendPayout); // Phase 4: "Send again" to the personal budget app

router.use(ownerErrorHandler);

module.exports = router;
