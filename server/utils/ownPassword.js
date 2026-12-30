// 🔐 Item 47 step 12a (27 Dec 2026): "Choose your own password" (Ayman: a one-time pop-up after the launch, students AND teachers).
// User.passwordKind: '' = given by the academy (as always), 'own' = chosen by the person, 'temp' = a temporary one (the pop-up
// comes again). The password itself is only saved scrambled: nobody can read it, not the admin either.
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');
const F = require('./freshStart');
const { STUDENT_PASSWORD } = require('./studentLogin');

const MIN = 6;
const say = (message) => Object.assign(new Error(message), { forPage: true });
const roleOf = (u) => String(u?.role || '').toLowerCase().trim();

// Students and teachers after the launch, and the test student before it
const isFor = (user, s) => ['student', 'teacher'].includes(roleOf(user)) && (s.launched || (roleOf(user) === 'student' && s.testStudents.includes(String(user._id))));
const mustChoose = (user, s) => isFor(user, s) && user.passwordKind !== 'own';

// 🔗 Row 60: the same rules for a password chosen on a login link
const checkNew = (user, typed) => {
  const password = typeof typed === 'string' ? typed.trim() : '';
  if (password.length < MIN) throw say(`Use at least ${MIN} letters or numbers.`);
  if (password.length > 72) throw say('This password is too long.');
  if (password === STUDENT_PASSWORD) throw say('Many families know this password. Please choose a new one.');
  if (password.toLowerCase() === String(user.email || '').toLowerCase()) throw say('Do not use your email as your password.');
  return password;
};

const choose = async (user, typed) => {
  const password = checkNew(user, typed);
  const hash = await bcrypt.hash(password, await bcrypt.genSalt(10));
  const { modifiedCount } = await User.updateOne({ _id: user._id, passwordKind: { $ne: 'own' } }, { password: hash, passwordKind: 'own' });
  if (!modifiedCount) throw say('A password was already chosen for this account. If you do not know it, please ask the academy.');
};

// Easy to read and to type on a phone: no 0 O 1 l I
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const temporary = async (user) => {
  const password = Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
  await User.updateOne({ _id: user._id }, { password: await bcrypt.hash(password, await bcrypt.genSalt(10)), passwordKind: 'temp', loginLinkHash: '', loginLinkExpires: null }); // 🔗 Row 60: an older login link stops
  wrong.delete(keyOf(user.email)); // no waiting with the new one
  return password;
};

// 🚪 Five wrong passwords for one email → wait five minutes (kept while the server runs; only after the launch)
const TRIES = 5;
const WAIT = 5 * 60000;
const wrong = new Map(); // email → { n, at }
const keyOf = (email) => String(email || '').toLowerCase().trim().slice(0, 200);
const mustWait = (email, now = Date.now()) => { const w = wrong.get(keyOf(email)); return !!w && w.n >= TRIES && now - w.at < WAIT; };
const wasWrong = (email, now = Date.now()) => {
  if (wrong.size > 5000) wrong.forEach((v, k) => { if (now - v.at >= WAIT) wrong.delete(k); });
  const w = wrong.get(keyOf(email));
  wrong.set(keyOf(email), { n: w && now - w.at < WAIT ? w.n + 1 : 1, at: now });
};
const wasRight = (email) => wrong.delete(keyOf(email));

const settings = () => F.readSafe();
// 🔗 Row 60 (31 Dec): a one-click login link (forgot password). A random secret, only its hash is saved; once, 48 hours.
const LINK_HOURS = 48;
const hashOf = (secret) => crypto.createHash('sha256').update(String(secret || '')).digest('hex');
const makeLink = async (user, now = Date.now()) => {
  const secret = crypto.randomBytes(24).toString('base64url');
  await User.updateOne({ _id: user._id }, { loginLinkHash: hashOf(secret), loginLinkExpires: new Date(now + LINK_HOURS * 3600000) });
  return secret;
};
const linkUser = async (secret, now = Date.now()) => {
  if (typeof secret !== 'string' || secret.length < 20 || secret.length > 100) return null;
  return User.findOne({ loginLinkHash: hashOf(secret), loginLinkExpires: { $gt: new Date(now) }, role: { $in: ['student', 'teacher'] } });
};
// The new password is saved and the link is used up in one step (a second click finds nothing)
const useLink = async (secret, typed, now = Date.now()) => {
  const user = await linkUser(secret, now);
  if (!user) throw say('This link has expired or was already used. Please ask the academy for a new one.');
  const password = checkNew(user, typed);
  const hash = await bcrypt.hash(password, await bcrypt.genSalt(10));
  const { modifiedCount } = await User.updateOne({ _id: user._id, loginLinkHash: hashOf(secret), loginLinkExpires: { $gt: new Date(now) } }, { password: hash, passwordKind: 'own', loginLinkHash: '', loginLinkExpires: null });
  if (!modifiedCount) throw say('This link has expired or was already used. Please ask the academy for a new one.');
  wrong.delete(keyOf(user.email));
  return user;
};

module.exports = { MIN, isFor, mustChoose, choose, temporary, mustWait, wasWrong, wasRight, settings, LINK_HOURS, makeLink, linkUser, useLink };
