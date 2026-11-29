const express = require('express');
const router = express.Router();
const { captureTrialLead } = require('../controllers/leadController');
const { getTrialTimes, bookTrial } = require('../controllers/trialController'); // 🎁 W2 Phase B
const { publicGuard, publicReadGuard } = require('../utils/publicGuard'); // 🛡️ W2 Phase A: spam protection

// These routes are public so WordPress can send data to them without needing a login token
router.post('/trial', publicGuard, captureTrialLead);

// 🎁 W2 Phase B: the free-trial booking the family does themselves on the website
router.get('/trial-times', publicReadGuard, getTrialTimes); // ?gender=female&tz=America/New_York
router.post('/trial-book', publicGuard, bookTrial);         // { leadId, gender, start, tz }

module.exports = router;