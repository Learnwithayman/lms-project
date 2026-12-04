// 💼 Item 10 (3 Dec 2026): owner login (2 steps), log out, the open session, and changing the code group (Q2b).

const L = require('../../utils/owner/ownerLogin');
const OwnerBackupCode = require('../../models/owner/OwnerBackupCode');
const { bodyOf } = require('./common');

// POST /api/owner/login/start {email, password} → a 6-digit code goes to the private WhatsApp code group
const loginStart = async (req, res) => {
  const b = bodyOf(req);
  res.json(await L.startLogin({ email: b.email, password: b.password, req }));
};

// POST /api/owner/login/verify {challengeId, code} → owner token (ends after 15 minutes of no use, 8 hours at most)
// The code can also be one of the 10 backup codes.
const loginVerify = async (req, res) => {
  const b = bodyOf(req);
  res.json(await L.verifyLogin({ challengeId: b.challengeId, code: b.code, req }));
};

// 4 Dec: POST /api/owner/set-password/start {email, password} → a 6-digit code goes to WhatsApp
// (only while "Set your password" is open: scripts/ownerSetup.js opens it for 48 hours)
const setPasswordStart = async (req, res) => {
  const b = bodyOf(req);
  res.json(await L.startSetPassword({ email: b.email, password: b.password, req }));
};

// 4 Dec: POST /api/owner/set-password/verify {challengeId, code, password} → the password is saved and the owner is logged in
const setPasswordVerify = async (req, res) => {
  const b = bodyOf(req);
  res.json(await L.verifySetPassword({ challengeId: b.challengeId, code: b.code, password: b.password, req }));
};

// POST /api/owner/logout
const logout = async (req, res) => {
  await L.logout(req.ownerSession, req);
  res.json({ message: 'Logged out.' });
};

// GET /api/owner/session: who is logged in, and until when
const session = async (req, res) => {
  const backupCodesLeft = await OwnerBackupCode.countDocuments({ user: req.owner._id, usedAt: null });
  res.json({
    name: req.owner.name,
    email: req.owner.email,
    expiresAt: req.ownerSession.expiresAt,
    idleMinutes: L.IDLE_MS / 60000,
    via: req.ownerSession.via,
    backupCodesLeft
  });
};

// POST /api/owner/settings/code-group/start {link}: a test code goes to the NEW group
const codeGroupStart = async (req, res) => {
  res.json(await L.startCodeGroupChange({ user: req.owner, link: bodyOf(req).link, req }));
};

// POST /api/owner/settings/code-group/confirm {challengeId, code}: saved only when the test code is right
const codeGroupConfirm = async (req, res) => {
  const b = bodyOf(req);
  res.json(await L.confirmCodeGroupChange({ challengeId: b.challengeId, code: b.code, req }));
};

module.exports = { loginStart, loginVerify, setPasswordStart, setPasswordVerify, logout, session, codeGroupStart, codeGroupConfirm };
