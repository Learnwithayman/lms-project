// 🔎 Item 47 step 1 (24 Dec): the lesson reviewers (paid timer, Reviewed / Needs a fix)
const express = require('express');
const router = express.Router();
const R = require('../controllers/reviewController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/access', protect, allowRoles('teacher', 'admin'), R.getAccess);
router.use(protect, R.reviewersOnly);
router.get('/', R.getPage);
router.post('/start', R.start);
router.post('/ping', R.ping);
router.post('/end', R.end);
router.get('/lessons/:lessonId', R.getLesson);
router.put('/lessons/:lessonId', R.markLesson);
router.put('/sessions/:id', allowRoles('admin'), R.correctSession);

module.exports = router;
