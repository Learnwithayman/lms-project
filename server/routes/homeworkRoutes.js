// 🏠 Item 47 step 4 (25 Dec 2026): homework: "My materials" (student) and the teacher's correction
const express = require('express');
const router = express.Router();
const C = require('../controllers/homeworkController');
const { MAX_MB } = require('../controllers/fileController');
const { freshOnly } = require('../utils/freshStart');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/mine', protect, freshOnly, C.mine);
// 📥 Step 5 (26 Dec): the student hands in their own homework
const own = [protect, freshOnly, C.ownHomework, C.stillOpen];
router.post('/:id/files', own, C.mayAddFile, express.raw({ type: () => true, limit: `${MAX_MB}mb` }), C.addFile); // after the checks, so a stranger's file is never read
router.delete('/:id/files/:fileId', own, C.removeFile);
router.put('/:id/hand-in', own, C.handIn);
router.put('/:id/practiced', own, C.practiced);

// ✅ Step 6 (27 Dec): the teacher goes over it, at class time only
const teacher = [protect, allowRoles('teacher'), C.inClass];
router.get('/check', teacher, C.checkList);
// 🏫 LWA Classroom: the same page, for the teacher: from the class card (?class=), or any day (?student= / ?group=) from the list
router.get('/classrooms', protect, allowRoles('teacher', 'admin'), C.classrooms);
router.get('/classroom', protect, allowRoles('teacher', 'admin'), C.whichClassroom, C.classroom);
router.put('/check-all', teacher, C.checkAll);
router.get('/:id/work', teacher, C.classHomework, C.seeWork);
router.put('/:id/check', teacher, C.classHomework, C.check);
router.put('/:id/keep', teacher, C.classHomework, C.keepWork); // ⭐ step 11

router.get('/recent', protect, allowRoles('teacher'), C.recent);
router.put('/session/:id', protect, allowRoles('teacher'), C.fix);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.too.large') return res.status(413).json({ message: `This file is bigger than ${MAX_MB} MB.` });
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('🏠 Homework:', err);
  return res.status(code).json({ message: err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.' });
});

module.exports = router;
