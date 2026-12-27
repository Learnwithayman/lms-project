// 🌱 Item 47 step 2 (24 Dec): the hidden part of the new materials + homework system
const express = require('express');
const router = express.Router();
const C = require('../controllers/freshStartController');
const { freshOnly } = require('../utils/freshStart');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/me', protect, C.me);
router.get('/mine', protect, freshOnly, C.getMine);
router.use(protect, allowRoles('admin'));
router.get('/', C.getPage);
router.post('/launch', C.launch);
router.post('/test-student', C.makeTestStudent);
router.put('/children/:studentId', C.saveChildren);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const refused = res.statusCode >= 400 && res.statusCode < 500;
  if (!refused) console.error('🌱 Fresh start:', err);
  res.status(refused ? res.statusCode : 500).json({ message: refused ? err.message : 'Something went wrong. Please try again.' });
});

module.exports = router;
