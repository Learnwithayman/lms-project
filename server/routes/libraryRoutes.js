// 📚 Item 47 step 7 (27 Dec 2026): the library (admin) and the teacher's box "Materials" (class time only)
const express = require('express');
const router = express.Router();
const C = require('../controllers/libraryController');
const { MAX_MB } = require('../controllers/fileController');
const { protect } = require('../middleware/authMiddleware');
const { allowRoles } = require('../middleware/roleMiddleware');

const file = express.raw({ type: () => true, limit: `${MAX_MB}mb` }); // always after the checks, so a stranger's file is never read

const teacher = [protect, allowRoles('teacher'), C.inClass];
router.get('/class', teacher, C.classBox);
router.post('/class/give', teacher, C.give);
router.delete('/class/library/:id', teacher, C.takeOff);
router.post('/class/extra', teacher, C.checkExtra, file, C.addExtraFile);
router.post('/class/extra-link', teacher, C.checkExtra, C.addExtraLink);
router.delete('/class/extra/:give', teacher, C.takeOffMine);

const admin = [protect, allowRoles('admin')];
router.get('/', admin, C.list);
router.post('/', admin, C.checkNew, file, C.addFile);
router.post('/link', admin, C.addLink);
router.get('/extras', admin, C.extras);
router.delete('/extras/:give', admin, C.removeExtra);
router.post('/extras/:give/library', admin, C.extraToLibrary);
router.put('/:id', admin, C.change);
router.put('/:id/file', admin, C.mayReplace, file, C.replaceFile);

// The page shows the reason of a refusal (server.js has no error handler of its own)
router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.too.large') return res.status(413).json({ message: `This file is bigger than ${MAX_MB} MB.` });
  const code = res.statusCode >= 400 ? res.statusCode : 500;
  if (code === 500) console.error('📚 Library:', err);
  return res.status(code).json({ message: err.forPage || code === 401 ? err.message : 'Something went wrong. Please try again.' });
});

module.exports = router;
