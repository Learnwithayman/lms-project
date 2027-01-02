// 📢❓ LWA Classroom (28 Dec 2026): announcements and questions about homework (before the launch: the test student only)
const express = require('express');
const router = express.Router();
const C = require('../controllers/classroomController');
const { MAX_MB } = require('../controllers/fileController');
const { freshOnly } = require('../utils/freshStart');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

const teacher = [protect, allowRoles('teacher'), C.mayTeach];
router.post('/announcements', teacher, C.announce);
router.put('/announcements/:id', teacher, C.ownAnnouncement, C.changeAnnouncement);
router.put('/announcements/:id/file', teacher, C.ownAnnouncement, express.raw({ type: () => true, limit: `${MAX_MB}mb` }), C.announcementFile); // after the checks
router.delete('/announcements/:id', teacher, C.ownAnnouncement, C.removeAnnouncement);
router.get('/questions', teacher, C.cardQuestions);
router.put('/questions/:id', teacher, C.answer);

router.post('/homework/:id/question', protect, freshOnly, C.ask);
router.post('/messages', protect, freshOnly, C.write); // ✏️ "Write to your teacher"
router.delete('/questions/:id', protect, freshOnly, C.takeBack);
router.post('/work', protect, freshOnly, C.sendWork); // 📎 "Attach my work"
router.post('/attach', protect, allowRoles('student'), freshOnly, C.mayAttach, express.raw({ type: () => true, limit: `${MAX_MB}mb` }), C.attach); // after the checks
router.delete('/attach/:id', protect, freshOnly, C.detach);

router.get('/all', protect, allowRoles('admin'), C.all);
router.delete('/all/:id', protect, allowRoles('admin'), C.adminRemove);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.too.large') return res.status(413).json({ message: `This file is bigger than ${MAX_MB} MB.` });
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('📢 LWA Classroom:', err);
  return res.status(code).json({ message: err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.' });
});

module.exports = router;
