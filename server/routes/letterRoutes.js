// 🔤 Item 47 step 8 (27 Dec 2026): the pronunciation tracker (the teacher, at class time only)
const express = require('express');
const router = express.Router();
const C = require('../controllers/letterController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

const teacher = [protect, allowRoles('teacher'), C.inClass];
router.get('/class', teacher, C.classLetters);
router.put('/class', teacher, C.tap);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('🔤 Letters:', err);
  return res.status(code).json({ message: err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.' });
});

module.exports = router;
