// 🕰 Item 47 step 9 (27 Dec 2026): class history
const express = require('express');
const router = express.Router();
const C = require('../controllers/classHistoryController');
const { freshOnly } = require('../utils/freshStart');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/mine', protect, freshOnly, C.mine);
router.get('/class', protect, allowRoles('teacher'), C.inClass);
router.get('/taught', protect, allowRoles('teacher', 'admin'), C.taught); // 🏫 from LWA Classroom, any day
router.get('/student/:id', protect, allowRoles('admin'), C.ofStudent);
router.put('/:id/keep', protect, allowRoles('admin'), C.keep);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('🕰 Class history:', err);
  return res.status(code).json({ message: err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.' });
});

module.exports = router;
