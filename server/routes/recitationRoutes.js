// 🎙️ Item 19 A (13 Dec): the Qur'an recitation counter
const express = require('express');
const router = express.Router();
const { saveRecitation, updateRecitation, deleteRecitation, listForStudent, lastRounds } = require('../controllers/recitationController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

router.post('/', protect, allowRoles('teacher', 'admin'), saveRecitation);
router.put('/:id', protect, allowRoles('teacher', 'admin'), updateRecitation);
router.delete('/:id', protect, allowRoles('teacher', 'admin'), deleteRecitation);
router.get('/student/:id', protect, listForStudent); // 'me' = the signed-in student
router.get('/last/:studentId', protect, allowRoles('teacher', 'admin'), lastRounds);

module.exports = router;
