// 📘 Item 19 A0 (13 Dec): study parts of students and groups
const express = require('express');
const router = express.Router();
const { saveClassPart, getStudyParts, addStudyPart, saveStudentParts, saveGroupParts, getMyParts } = require('../controllers/studyPartController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.get('/', protect, getStudyParts);
router.get('/mine', protect, getMyParts);
router.put('/class', protect, allowRoles('teacher'), saveClassPart); // the teacher, in the class
router.post('/', protect, allowRoles('admin'), addStudyPart);
router.put('/student/:id', protect, allowRoles('admin'), saveStudentParts);
router.put('/group/:id', protect, allowRoles('admin'), saveGroupParts);

module.exports = router;
