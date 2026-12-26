// 🏠 Item 47 step 4 (25 Dec 2026): homework: "My materials" (student) and the teacher's correction
const express = require('express');
const router = express.Router();
const C = require('../controllers/homeworkController');
const { freshOnly } = require('../utils/freshStart');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/mine', protect, freshOnly, C.mine);
router.get('/recent', protect, allowRoles('teacher'), C.recent);
router.put('/session/:id', protect, allowRoles('teacher'), C.fix);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('🏠 Homework:', err);
  res.status(code).json({ message: err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.' });
});

module.exports = router;
