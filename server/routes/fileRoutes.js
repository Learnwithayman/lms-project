// 📎 Item 47 step 3 (25 Dec 2026): files in Google Drive (homework photos and PDFs)
const express = require('express');
const router = express.Router();
const C = require('../controllers/fileController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/:id/open', C.open); // before the login check: opened in a new tab with its own short link
router.use(protect, C.filesOnly);
router.get('/status', allowRoles('admin'), C.status);
router.get('/', C.list);
router.post('/', express.raw({ type: () => true, limit: `${C.MAX_MB}mb` }), C.upload); // after the checks, so a stranger's file is never read
router.delete('/:id', C.remove);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const tooBig = err.type === 'entity.too.large';
  const code = tooBig ? 413 : res.statusCode >= 400 ? res.statusCode : 500;
  const say = tooBig ? `This file is bigger than ${C.MAX_MB} MB.` : err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.';
  if (code === 500) console.error('📎 Files:', err);
  if (req.path.endsWith('/open')) return res.status(code).type('text/plain').send(say);
  return res.status(code).json({ message: say });
});

module.exports = router;
