// 📚 Item 19 B (14 Dec): the lesson library
const express = require('express');
const router = express.Router();
const { listLessons, getLesson, setLessonStatus, getLessonImage, getPath, setPath, catchUpDone, listOpens } = require('../controllers/lessonController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

// 📖 Item 19 B3 (15 Dec): the lesson path (before the picture route: same number of parts in the address)
router.get('/path/:kind/:id', protect, allowRoles('admin'), getPath);
router.put('/path/:kind/:id', protect, allowRoles('admin'), setPath);
router.put('/catchup/:groupId/:catchUpId/done', protect, allowRoles('teacher', 'admin'), catchUpDone);

router.get('/:lessonId/images/:name', getLessonImage); // open: lesson pictures only
router.get('/', protect, allowRoles('teacher', 'admin'), listLessons);
router.get('/opens', protect, allowRoles('admin'), listOpens); // 🔒 Item 19 B4: who opened which lesson (before /:lessonId)
router.get('/:lessonId', protect, allowRoles('teacher', 'admin'), getLesson);
router.put('/:lessonId/status', protect, allowRoles('admin'), setLessonStatus);

module.exports = router;
