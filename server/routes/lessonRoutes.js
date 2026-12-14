// 📚 Item 19 B (14 Dec): the lesson library
const express = require('express');
const router = express.Router();
const { listLessons, getLesson, setLessonStatus, getLessonImage } = require('../controllers/lessonController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/:lessonId/images/:name', getLessonImage); // open: lesson pictures only
router.get('/', protect, allowRoles('teacher', 'admin'), listLessons);
router.get('/:lessonId', protect, allowRoles('teacher', 'admin'), getLesson);
router.put('/:lessonId/status', protect, allowRoles('admin'), setLessonStatus);

module.exports = router;
