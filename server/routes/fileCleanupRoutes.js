// 🧹 Item 47 step 11 (27 Dec 2026): the clean-up of files (admin only)
const express = require('express');
const router = express.Router();
const C = require('../controllers/fileCleanupController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.use(protect, allowRoles('admin'));
router.get('/', C.show);
router.put('/auto', C.auto);
router.post('/run', C.run);
router.put('/keep/:id', C.keep);
router.get('/student/:id', C.student);
router.delete('/student/:id', C.removeStudent);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('🧹 Clean-up:', err);
  return res.status(code).json({ message: err.forPage || code === 401 ? err.message : 'Something went wrong. Nothing more was deleted. Please open the page again.' });
});

module.exports = router;
