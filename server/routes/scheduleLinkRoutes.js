// 📅 ITEM 21 (9 Dec 2026): "Choose your weekly times" links
const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/authMiddleware');
const { tooManyFrom, originOk, clientIp } = require('../utils/publicGuard');
const { adminSendLink, openLink, linkTimes, chooseTimes, listLinks, confirmLink, cancelLink } = require('../controllers/scheduleLinkController');

// The family side has no login (the link's key is the pass), so it gets the same limits as the website's public doors
// (but not the website form's shared password: these calls come from the LMS page).
const linkGuard = (bucket, max) => (req, res, next) => {
  if (!originOk(req)) return res.status(403).json({ message: 'This request did not come from our website.' });
  if (tooManyFrom(clientIp(req), max, bucket)) return res.status(429).json({ message: 'Too many requests. Please try again later, or message us on WhatsApp.' });
  return next();
};

router.get('/open', linkGuard('link-read', 60), openLink);     // ?k=  signs the student in
router.get('/times', linkGuard('link-read', 60), linkTimes);   // ?k=  the free weekly times
router.post('/choose', linkGuard('link-write', 20), chooseTimes); // { k, slots, note }

router.get('/', protect, admin, listLinks);                    // ?studentId=
router.post('/', protect, admin, adminSendLink);               // { studentId, teacherId, perWeek, minutes, startDate?, timeZone? }
router.post('/:id/confirm', protect, admin, confirmLink);
router.post('/:id/cancel', protect, admin, cancelLink);

module.exports = router;
