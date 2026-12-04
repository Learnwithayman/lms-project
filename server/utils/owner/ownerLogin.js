// 💼 Item 10 (3 Dec 2026): OWNER LOGIN (Q1, Q2, Q2b).
// 1. Email + password of the separate owner account → a 6-digit code goes to the private WhatsApp code group.
// 2. The code (or one of the 10 backup codes) → an owner session: ends after 15 minutes of no use, 8 hours at most.
// Codes last 5 minutes, work once, allow 5 tries; a new code once a minute. 5 wrong tries (password or code)
// within 15 minutes lock the owner login for 15 minutes. Every login and failed try is written in the owner log.
// 4 Dec (Ayman chose the easier start): scripts/ownerSetup.js makes the owner account with a random password nobody
// knows; "Set your password" on the owner page then works for 48 hours, and the new password is saved only after
// the 6-digit WhatsApp code is typed.

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../../models/User');
const OwnerLoginCode = require('../../models/owner/OwnerLoginCode');
const OwnerBackupCode = require('../../models/owner/OwnerBackupCode');
const OwnerSession = require('../../models/owner/OwnerSession');
const OwnerGuard = require('../../models/owner/OwnerGuard');
const K = require('./keys');
const N = require('./notify');
const { OwnerError, need, isId } = require('./errors');

const MIN = 60 * 1000;
const IDLE_MS = 15 * MIN;
const MAX_MS = 8 * 60 * MIN;
const CODE_MS = 5 * MIN;
const RESEND_MS = 1 * MIN;
const MAX_TRIES = 5;
const LOCK_FAILS = 5;
const LOCK_MS = 15 * MIN;
const SEEN_EVERY_MS = 30 * 1000; // lastSeenAt is saved at most every 30 seconds
const PASSWORD_MIN = 12; // 4 Dec: the shortest owner password (the same rule as scripts/createOwner.js)
const SETUP_MS = 48 * 60 * MIN; // 4 Dec: how long "Set your password" stays open after scripts/ownerSetup.js

// ---------- the lock after wrong tries ----------
const guard = async () => (await OwnerGuard.findOne({ key: 'login' })) || OwnerGuard.create({ key: 'login' }).catch(() => OwnerGuard.findOne({ key: 'login' }));

const assertNotLocked = async (now = new Date()) => {
  const g = await guard();
  if (g.lockedUntil && g.lockedUntil > now) {
    const mins = Math.ceil((g.lockedUntil - now) / MIN);
    throw new OwnerError(429, `Too many wrong tries. The owner login is locked for ${mins} more minute(s).`, { code: 'LOCKED' });
  }
};

const recordFail = async (req, reason, now = new Date()) => {
  const g = await guard();
  const recent = (g.fails || []).filter((t) => now - t < LOCK_MS);
  recent.push(now);
  if (recent.length >= LOCK_FAILS) {
    g.lockedUntil = new Date(now.getTime() + LOCK_MS);
    g.fails = [];
    await N.audit('login-locked', { req, detail: { reason } });
  } else {
    g.fails = recent;
  }
  await g.save();
  await N.audit('login-failed', { req, detail: { reason } });
};

const clearFails = async () => OwnerGuard.updateOne({ key: 'login' }, { fails: [], lockedUntil: null });

// ---------- step 1: password → WhatsApp code ----------
const codeMessage = (code, purposeText) => `🔐 *${purposeText}*\n\nYour code: *${code}*\nIt works once, for 5 minutes.\n\nIf this was not you, change the owner password.\n\n*Learn With Ayman*`;

// A code asked for again within a minute is NOT sent again: the same request is returned (its code still works)
const newChallenge = async ({ user, purpose, target, purposeText, logText, now = new Date() }) => {
  const last = await OwnerLoginCode.findOne({ user: user._id, purpose, target: target || '' }).sort({ createdAt: -1 });
  if (last && now - last.createdAt < RESEND_MS && !last.usedAt && last.expiresAt > now) return { ch: last, reused: true };
  const ch = await OwnerLoginCode.create({ user: user._id, purpose, target: target || '', expiresAt: new Date(now.getTime() + CODE_MS) });
  const code = K.newCode();
  ch.codeHash = K.codeHash(ch._id, code);
  const sendTo = purpose === 'code-group' ? target : await N.codeTarget();
  ch.sent = N.sendSecret(sendTo, codeMessage(code, purposeText), logText);
  await ch.save();
  return { ch, reused: false };
};

const startLogin = async ({ email, password, req }) => {
  await assertNotLocked();
  const cleanEmail = String(email || '').trim().toLowerCase(); // the owner email is saved in small letters (scripts/createOwner.js)
  need(cleanEmail && password, 'Please type the owner email and password.');
  const user = await User.findOne({ email: cleanEmail });
  const ok = !!user && user.role === 'owner' && await bcrypt.compare(String(password), user.password);
  if (!ok) {
    await recordFail(req, 'password');
    throw new OwnerError(401, 'Wrong email or password.');
  }
  const { ch, reused } = await newChallenge({ user, purpose: 'login', purposeText: 'Owner login code', logText: '🔐 Owner login code [code hidden]' });
  if (!reused) await N.audit('login-code-sent', { req, by: user._id, detail: { sent: ch.sent } });
  return {
    challengeId: String(ch._id),
    expiresAt: ch.expiresAt,
    sent: ch.sent,
    message: reused
      ? 'A code was sent less than a minute ago. Please use that code.'
      : ch.sent
        ? 'A 6-digit code was sent to your private WhatsApp code group.'
        : 'No code group is set, so no code was sent. Use one of your backup codes.'
  };
};

// ---------- step 2: code → owner session ----------
const signSession = (session) => jwt.sign({ sid: String(session._id), typ: 'owner' }, K.ownerKey(), { expiresIn: Math.floor(MAX_MS / 1000) });

const checkChallengeCode = async ({ challengeId, code, purpose, req }) => {
  need(isId(challengeId), 'This code request is not valid. Please start again.', 401);
  const now = new Date();
  const ch = await OwnerLoginCode.findById(challengeId);
  if (!ch || ch.purpose !== purpose || ch.usedAt || ch.expiresAt <= now || ch.attempts >= MAX_TRIES) {
    await recordFail(req, 'old-code');
    throw new OwnerError(401, 'This code has expired. Please ask for a new one.', { code: 'EXPIRED' });
  }
  const user = await User.findById(ch.user);
  need(user && user.role === 'owner', 'This code request is not valid.', 401);
  const input = String(code || '').trim();
  let ok = false;
  let via = 'whatsapp';
  if (/^\d{6}$/.test(input)) {
    ok = K.sameHex(K.codeHash(ch._id, input), ch.codeHash);
  } else if (purpose === 'login' && K.looksLikeBackup(input)) {
    via = 'backup';
    const used = await OwnerBackupCode.findOneAndUpdate({ user: user._id, codeHash: K.backupHash(input), usedAt: null }, { usedAt: now });
    ok = !!used;
  }
  if (!ok) {
    ch.attempts += 1;
    if (ch.attempts >= MAX_TRIES) ch.usedAt = now; // this code is finished
    await ch.save();
    await recordFail(req, via === 'backup' ? 'backup-code' : 'code');
    throw new OwnerError(401, ch.attempts >= MAX_TRIES ? 'Wrong code 5 times. Please ask for a new code.' : 'Wrong code. Please check and try again.', { code: 'WRONG_CODE' });
  }
  ch.usedAt = now;
  await ch.save();
  return { ch, user, via };
};

// A new owner session (after the WhatsApp code or a backup code). 4 Dec: shared by the login and "Set your password".
const openSession = async (user, via, req) => {
  const now = new Date();
  const session = await OwnerSession.create({
    user: user._id, lastSeenAt: now, expiresAt: new Date(now.getTime() + MAX_MS), via,
    ip: N.ipOf(req), userAgent: String((req && req.headers['user-agent']) || '').slice(0, 200)
  });
  return { token: signSession(session), expiresAt: session.expiresAt, idleMinutes: IDLE_MS / MIN };
};

const verifyLogin = async ({ challengeId, code, req }) => {
  await assertNotLocked();
  const { user, via } = await checkChallengeCode({ challengeId, code, purpose: 'login', req });
  await clearFails();
  const out = await openSession(user, via, req);
  const backupLeft = via === 'backup' ? await OwnerBackupCode.countDocuments({ user: user._id, usedAt: null }) : undefined;
  await N.audit('login', { req, by: user._id, detail: { via } });
  return { ...out, ...(backupLeft !== undefined ? { backupCodesLeft: backupLeft } : {}) };
};

// ---------- every owner request ----------
// Returns { user, session } or throws a 401 OwnerError (code OWNER_LOGIN) with the reason.
const checkSession = async (token, now = new Date()) => {
  const fail = (message) => { throw new OwnerError(401, message, { code: 'OWNER_LOGIN' }); };
  if (!token) fail('Please log in to the owner page.');
  let payload;
  try {
    payload = jwt.verify(token, K.ownerKey());
  } catch (e) {
    fail('Your owner login has ended. Please log in again.');
  }
  if (!payload || payload.typ !== 'owner' || !isId(payload.sid)) fail('Please log in to the owner page.');
  const session = await OwnerSession.findById(payload.sid);
  if (!session || session.revokedAt) fail('You are logged out. Please log in again.');
  if (now >= session.expiresAt) {
    await OwnerSession.updateOne({ _id: session._id }, { revokedAt: now, endReason: 'max' });
    fail('Your owner login reached 8 hours. Please log in again.');
  }
  if (now - session.lastSeenAt > IDLE_MS) {
    await OwnerSession.updateOne({ _id: session._id }, { revokedAt: now, endReason: 'idle' });
    fail('You were logged out after 15 minutes of no use. Please log in again.');
  }
  const user = await User.findById(session.user).select('-password');
  if (!user || user.role !== 'owner') fail('Please log in to the owner page.');
  if (now - session.lastSeenAt > SEEN_EVERY_MS) {
    session.lastSeenAt = now;
    await OwnerSession.updateOne({ _id: session._id }, { lastSeenAt: now });
  }
  return { user, session };
};

const logout = async (session, req) => {
  await OwnerSession.updateOne({ _id: session._id, revokedAt: null }, { revokedAt: new Date(), endReason: 'logout' });
  await N.audit('logout', { req });
};

// ---------- change the code group (Settings): a test code to the NEW group must be typed in ----------
const startCodeGroupChange = async ({ user, link, req }) => {
  need(N.isGroupLink(link), 'Please paste a WhatsApp group invite link (https://chat.whatsapp.com/…).');
  const { ch } = await newChallenge({ user, purpose: 'code-group', target: String(link).trim(), purposeText: 'Code group test', logText: '🔐 Owner code group test [code hidden]' });
  await N.audit('code-group-test-sent', { req });
  return { challengeId: String(ch._id), expiresAt: ch.expiresAt, message: 'A test code was sent to the new group. Type it to save the change.' };
};

const confirmCodeGroupChange = async ({ challengeId, code, req }) => {
  const { ch } = await checkChallengeCode({ challengeId, code, purpose: 'code-group', req });
  const settings = await N.getSettings();
  const oldTarget = await N.codeTarget();
  settings.codeTarget = ch.target;
  await settings.save();
  if (oldTarget && oldTarget !== ch.target) {
    N.sendSecret(oldTarget, `ℹ️ *Owner code group changed*\n\nFrom now on, owner login codes go to another WhatsApp group.\nIf this was not you, change the owner password right away.\n\n*Learn With Ayman*`, 'ℹ️ Owner code group changed [hidden]');
  }
  await N.audit('code-group-changed', { req });
  return { message: 'Saved. Owner codes now go to the new group.' };
};

// ---------- 4 Dec: "Set your password" (the easier start Ayman chose on 4 Dec) ----------
// scripts/ownerSetup.js opens it for 48 hours: it makes the owner account (a random password nobody knows) or, for a
// forgotten password, reopens it for the existing owner. The owner types the email and a new password, a 6-digit code
// goes to WhatsApp, and the new password is saved only when that code is typed. Then it closes until opened again.
const NOT_OPEN = 'Setting a password is not open for this email right now.';
const setupOpen = (settings, now = new Date()) => !!(settings && settings.passwordSetupUntil && settings.passwordSetupUntil > now);
const passwordProblem = (password) => (String(password || '').length < PASSWORD_MIN ? `The password must have at least ${PASSWORD_MIN} characters.` : '');
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Used by scripts/ownerSetup.js → { created, until }
const openPasswordSetup = async ({ email, now = new Date() }) => {
  const cleanEmail = String(email || '').trim().toLowerCase();
  need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail), 'That does not look like an email. Nothing was changed.');
  let owner = await User.findOne({ role: 'owner' });
  const created = !owner;
  if (owner) {
    need(String(owner.email || '').toLowerCase() === cleanEmail, 'An owner account already exists with another email. Nothing was changed.', 409);
  } else {
    const taken = await User.exists({ email: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') });
    need(!taken, 'An LMS account already uses this email. Please use a different email. Nothing was created.', 409);
    // a random password that nobody knows (scrambled when saved): the owner sets the real one on the owner page
    owner = await User.create({ name: 'Owner', email: cleanEmail, password: crypto.randomBytes(32).toString('hex'), role: 'owner' });
    await N.audit('owner-created', { by: owner._id, detail: { from: 'setup-script' } });
  }
  const settings = await N.getSettings();
  settings.passwordSetupUntil = new Date(now.getTime() + SETUP_MS);
  await settings.save();
  await N.audit('set-password-opened', { by: owner._id, detail: { hours: SETUP_MS / (60 * MIN) } });
  return { created, until: settings.passwordSetupUntil };
};

// Step 1: the email and the new password → a 6-digit code goes to WhatsApp (nothing is saved yet)
const startSetPassword = async ({ email, password, req }) => {
  await assertNotLocked();
  const cleanEmail = String(email || '').trim().toLowerCase();
  need(cleanEmail && password, 'Please type the owner email and your new password.');
  const problem = passwordProblem(password);
  need(!problem, problem);
  const user = await User.findOne({ email: cleanEmail });
  if (!user || user.role !== 'owner' || !setupOpen(await N.getSettings())) {
    await recordFail(req, 'set-password');
    throw new OwnerError(401, NOT_OPEN);
  }
  const { ch, reused } = await newChallenge({ user, purpose: 'set-password', purposeText: 'Owner password code', logText: '🔐 Owner password code [code hidden]' });
  if (!reused) await N.audit('set-password-code-sent', { req, by: user._id, detail: { sent: ch.sent } });
  return {
    challengeId: String(ch._id),
    expiresAt: ch.expiresAt,
    sent: ch.sent,
    message: reused
      ? 'A code was sent less than a minute ago. Please use that code.'
      : ch.sent
        ? 'A 6-digit code was sent to WhatsApp. Type it to save your password.'
        : 'The WhatsApp code could not be sent. Please try again in a minute.'
  };
};

// Step 2: the code (with the same new password) → the password is saved, older owner logins end, "Set your password"
// closes, and the owner is logged in
const verifySetPassword = async ({ challengeId, code, password, req }) => {
  await assertNotLocked();
  const problem = passwordProblem(password);
  need(!problem, problem);
  const { user } = await checkChallengeCode({ challengeId, code, purpose: 'set-password', req });
  const settings = await N.getSettings();
  if (!setupOpen(settings)) throw new OwnerError(401, NOT_OPEN);
  user.password = String(password); // the User model scrambles it when it is saved
  await user.save();
  settings.passwordSetupUntil = null;
  await settings.save();
  await clearFails();
  await OwnerSession.updateMany({ user: user._id, revokedAt: null }, { revokedAt: new Date(), endReason: 'password' });
  await N.audit('password-set', { req, by: user._id });
  const out = await openSession(user, 'whatsapp', req);
  await N.audit('login', { req, by: user._id, detail: { via: 'whatsapp' } });
  return out;
};

// ---------- backup codes (used by scripts/createOwner.js) ----------
const makeBackupCodes = async (userId, count = 10) => {
  await OwnerBackupCode.deleteMany({ user: userId });
  const codes = [];
  while (codes.length < count) {
    const c = K.newBackupCode();
    if (!codes.includes(c)) codes.push(c);
  }
  await OwnerBackupCode.insertMany(codes.map((c) => ({ user: userId, codeHash: K.backupHash(c) })));
  return codes;
};

module.exports = {
  IDLE_MS, MAX_MS, CODE_MS, RESEND_MS, MAX_TRIES, LOCK_FAILS, LOCK_MS, PASSWORD_MIN, SETUP_MS,
  startLogin, verifyLogin, checkSession, logout, startCodeGroupChange, confirmCodeGroupChange, makeBackupCodes, signSession,
  openPasswordSetup, startSetPassword, verifySetPassword // 4 Dec: "Set your password"
};
