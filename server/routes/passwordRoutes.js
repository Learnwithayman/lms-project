// 🔐 Item 47 step 12a (27 Dec 2026): own passwords
const express = require('express');
const router = express.Router();
const C = require('../controllers/passwordController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

// 🔗 Row 60: the login link page works before logging in
router.get('/link/check', C.linkCheck);
router.post('/link/use', C.linkUse);

router.use(protect);
router.put('/mine', C.mine);
router.post('/:id/temporary', allowRoles('admin'), C.temporary);
router.post('/:id/link', allowRoles('admin'), C.link); // 🔗 Row 60

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('🔐 Password:', err);
  return res.status(code).json({ message: err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.' });
});

module.exports = router;
