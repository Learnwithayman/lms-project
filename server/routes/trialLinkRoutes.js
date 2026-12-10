// 🎁 ITEM 23 (11 Dec 2026): free trial links (no website form)
const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/authMiddleware');
const { tooManyFrom, originOk, clientIp } = require('../utils/publicGuard');
const { makeLink, openLink, bookLink } = require('../controllers/trialLinkController');

// The parent has no login (the link's key is the pass), so this side gets limits, like the website's public doors
const linkGuard = (bucket, max) => (req, res, next) => {
  if (!originOk(req)) return res.status(403).json({ message: 'This request did not come from our website.' });
  if (tooManyFrom(clientIp(req), max, bucket)) return res.status(429).json({ message: 'Too many requests. Please try again later, or message us on WhatsApp.' });
  return next();
};

router.get('/open', linkGuard('trial-link-read', 60), openLink);   // ?k=&tz=
router.post('/book', linkGuard('trial-link-write', 20), bookLink); // { k, start, tz }
router.post('/', protect, admin, makeLink);                        // { leadId?, childName, whatsappNumber?, kind, teacherId? }

module.exports = router;
