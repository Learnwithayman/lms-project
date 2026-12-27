// 🎥 Item 47 step 12e (27 Dec 2026): recordings of group classes
const express = require('express');
const router = express.Router();
const C = require('../controllers/recordingController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/:id/watch', C.watch); // before the login check: a video cannot send the login
router.use(protect, allowRoles('teacher', 'admin'));
router.get('/waiting', C.waiting);
router.post('/start', C.start);
router.post('/finish', C.finish);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (res.headersSent) return res.destroy();
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('🎥 Recording:', err);
  const say = err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.';
  return req.path.endsWith('/watch') ? res.status(code).type('text/plain').send(say) : res.status(code).json({ message: say });
});

module.exports = router;
