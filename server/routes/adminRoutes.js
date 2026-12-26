const express = require('express');
const router = express.Router();
const {
  updateTeacherRate,
  createSubscription,
  getPendingReports,
  approveReport,
  rejectReport,
  addLegacyReport,
  getHonorList,
  getMonthlyReportTracking // ✨ NEW: Tracker Import
} = require('../controllers/adminController');
const { getReminderPreview } = require('../controllers/reportDutyController'); // 📋 Step 5: preview reminders
const { previewGroupIds, applyGroupIds, checkGroupIds } = require('../controllers/groupIdController'); // 🔄 Step 8: switch to new IDs
const { getRecipients, setTeacherActive, sendTeachers, sendStudents } = require('../controllers/broadcastController'); // 📣 Step 9: send updates
const { getSyncStatus, previewSync, applySync, setDailySync } = require('../controllers/paypalSyncController'); // 💳 Step 17: PayPal cycles
const { getLeads, setLeadStatus, deleteLead } = require('../controllers/leadAdminController'); // 📝 Enrollments: the website form submissions
const { listTrialTeachers, bookAgreedTrial, changeTrial } = require('../controllers/trialController'); // 🗓️ 6 Dec (Item 11): book a time agreed in a chat
const { protect, admin } = require('../middleware/authMiddleware');

// All routes here are protected (Must be Logged In + Must be Admin)
router.put('/teacher-rate/:id', protect, admin, updateTeacherRate);
router.post('/subscription', protect, admin, createSubscription);

// ==========================================
// ✨ APPROVAL GATE ROUTES
// ==========================================
router.get('/pending-reports', protect, admin, getPendingReports);
router.put('/approve-report', protect, admin, approveReport);
router.put('/reject-report', protect, admin, rejectReport);

// ==========================================
// ✨ LEGACY PDF VAULT ROUTE
// ==========================================
router.post('/legacy-report', protect, admin, addLegacyReport);

// ==========================================
// ✨ HONOR LIST ROUTE
// ==========================================
router.get('/honor-list/:monthYear', protect, admin, getHonorList);

// ==========================================
// ✨ SCHOOL-WIDE REPORT TRACKER ROUTE
// ==========================================
router.get('/report-tracking/:monthYear', protect, admin, getMonthlyReportTracking); // ✨ NEW: Tracker Route

// 📋 Step 5: preview today's plan / report reminders (sends nothing)
router.get('/reminder-preview', protect, admin, getReminderPreview);

// 🔄 Step 8: switch to new group IDs (preview → apply) + old-ID checker
router.get('/group-ids/preview', protect, admin, previewGroupIds);
router.post('/group-ids/apply', protect, admin, applyGroupIds);
router.get('/group-ids/check', protect, admin, checkGroupIds);

// 📣 Step 9: send updates (teachers marked Active, or chosen students)
router.get('/broadcast/recipients', protect, admin, getRecipients);
router.put('/broadcast/teacher/:id', protect, admin, setTeacherActive);
router.post('/broadcast/teachers', protect, admin, sendTeachers);
router.post('/broadcast/students', protect, admin, sendStudents);

// 💳 Step 17: PayPal cycles (preview reads PayPal only; apply saves on the students with a backup)
router.get('/paypal-sync/status', protect, admin, getSyncStatus);
router.get('/paypal-sync/preview', protect, admin, previewSync);
router.post('/paypal-sync/apply', protect, admin, applySync);
router.put('/paypal-sync/daily', protect, admin, setDailySync);

// 📝 Enrollments (3 Dec): read every website form submission, set its status, delete one.
router.get('/leads', protect, admin, getLeads);
router.put('/leads/:id/status', protect, admin, setLeadStatus);
router.delete('/leads/:id', protect, admin, deleteLead);
// 🗓️ 6 Dec (Item 11): book the trial at a time agreed with the family in a chat (calendar + the usual WhatsApp messages)
router.get('/leads/trial-teachers', protect, admin, listTrialTeachers);
router.post('/leads/:id/book-trial', protect, admin, bookAgreedTrial);
// ✏️ 26 Dec: change a booked trial: make it 1 hour (or back to 30 minutes) and / or give it to another teacher
router.post('/leads/:id/change-trial', protect, admin, changeTrial);
// 🎓 7 Dec (Item 17): after the trial, enroll the family: student account + weekly classes, then Enrolled
router.post('/leads/:id/enroll', protect, admin, require('../controllers/enrollController').enrollLead);
router.get('/teacher-hours', protect, admin, require('../controllers/teacherHoursController').getTeacherHours); // 🗓️ Item 16: week view (read only)
// 🎯 Item 37 (17 Dec): the quiz leads screen. Until now the results were written and never read
// back, so a WhatsApp message was the only way to see one.
router.get('/quiz-results', protect, admin, require('../controllers/quizController').listResults);
router.put('/quiz-results/:id/contacted', protect, admin, require('../controllers/quizController').setContacted);
router.delete('/quiz-results/:id', protect, admin, require('../controllers/quizController').deleteResult);
// 📧 Item 38 (17 Dec): every real email we have (students' personal emails, free-trial form, website quizzes, PayPal payers)
const N38 = require('../controllers/newsletterController');
router.get('/newsletter-emails', protect, admin, N38.listEmails);
router.post('/newsletter-emails/remove', protect, admin, N38.removeEmail);
router.post('/newsletter-emails/restore', protect, admin, N38.restoreEmail);
router.post('/newsletter-emails/import', protect, admin, N38.importEmails);

module.exports = router;