// 🔗 ROW 51 (26 Dec 2026): a teacher's "free spots" link (view only)
const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/authMiddleware');
const { tooManyFrom, originOk, clientIp } = require('../utils/publicGuard');
const { listLinks, getLink, openLink } = require('../controllers/freeTimesController');

// The visitor has no login (the link's key is the pass), so the public side gets limits, like the trial links
const linkGuard = (bucket, max) => (req, res, next) => {
  if (!originOk(req)) return res.status(403).json({ message: 'This request did not come from our website.' });
  if (tooManyFrom(clientIp(req), max, bucket)) return res.status(429).json({ message: 'Too many requests. Please try again later, or message us on WhatsApp.' });
  return next();
};

router.get('/open', linkGuard('free-times-read', 60), openLink); // ?k=&tz=
router.get('/links', protect, admin, listLinks);
router.post('/links', protect, admin, getLink);                  // { teacherId, minutes: 30 | 60, renew }

module.exports = router;
