// 🏅 Row 48 (24 Dec 2026): certificates of appreciation
const express = require('express');
const router = express.Router();
const C = require('../controllers/certificateController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/file/:token/:file', C.file); // open: the WhatsApp links + Instagram (not guessable)
router.get('/view/:token', C.page); // open: 24 Dec, the ONE link in the family message (both certificates + PDFs)
router.get('/meta/callback', C.metaCallback); // open: Facebook sends the admin back here (signed state)
router.get('/meta/status', protect, allowRoles('admin'), C.metaStatus);
router.get('/meta/connect', protect, allowRoles('admin'), C.metaConnect);
router.get('/students', protect, allowRoles('teacher', 'admin'), C.myStudents);
router.get('/mine', protect, allowRoles('student'), C.mine);
router.get('/issued', protect, allowRoles('teacher', 'admin'), C.issued);
router.post('/', protect, allowRoles('teacher', 'admin'), C.issue);
router.post('/:id/post', protect, allowRoles('admin'), C.postPublic);
router.put('/:id/skip', protect, allowRoles('admin'), C.skip);

module.exports = router;
