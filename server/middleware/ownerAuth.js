// 💼 Item 10 (3 Dec 2026): OWNER-ONLY LOCK for every /api/owner route (except the two login steps).
// Accepts only an owner token (signed with the owner key, see utils/owner/keys.js) whose session is still open:
// a normal LMS token, even an admin's, is refused here, and an owner token is refused by the normal `protect`.
const { checkSession } = require('../utils/owner/ownerLogin');

const ownerOnly = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const { user, session } = await checkSession(token);
    req.owner = user;
    req.ownerSession = session;
    return next();
  } catch (err) {
    if (err && err.expose) return res.status(err.status || 401).json({ message: err.message, code: err.code || 'OWNER_LOGIN' });
    console.error('💼 Owner lock error:', err && err.message);
    return res.status(500).json({ message: 'Something went wrong on the server. Please try again.' });
  }
};

module.exports = { ownerOnly };
