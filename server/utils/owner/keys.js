// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD keys and codes.
// Owner tokens are signed with their OWN key (made from JWT_SECRET, but different from it), so a normal LMS token
// never opens an owner route and an owner token never opens a normal LMS route.
// Login codes, backup codes and payers are kept only as scrambled (HMAC) copies.

const crypto = require('crypto');

const ownerKey = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is missing on the server.');
  return crypto.createHmac('sha256', secret).update('lwa-owner-dashboard-v1').digest();
};

const hmacHex = (label, value) => crypto.createHmac('sha256', ownerKey()).update(`${label}:${value}`).digest('hex');

const sameHex = (a, b) => {
  const A = Buffer.from(String(a || ''), 'hex');
  const B = Buffer.from(String(b || ''), 'hex');
  return A.length > 0 && A.length === B.length && crypto.timingSafeEqual(A, B);
};

// 6-digit WhatsApp code
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const codeHash = (challengeId, code) => hmacHex('code', `${challengeId}:${String(code).trim()}`);

// Backup codes look like "K7PQ-M2XD" (no 0/O/1/I to avoid mix-ups)
const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newBackupCode = () => {
  const pick = () => BACKUP_ALPHABET[crypto.randomInt(0, BACKUP_ALPHABET.length)];
  const part = () => Array.from({ length: 4 }, pick).join('');
  return `${part()}-${part()}`;
};
const normalizeBackup = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const backupHash = (value) => hmacHex('backup', normalizeBackup(value));
const looksLikeBackup = (value) => normalizeBackup(value).length === 8;

// A payer is remembered only as a scrambled code (for the "same as last time" suggestion); their email is not stored
// here (5 Dec: PaypalTxn now keeps each payment's payer name and email, for the owner page)
const payerKey = (accountIdOrEmail) => {
  const v = String(accountIdOrEmail || '').trim().toLowerCase();
  return v ? hmacHex('payer', v) : '';
};

module.exports = { ownerKey, hmacHex, sameHex, newCode, codeHash, newBackupCode, normalizeBackup, backupHash, looksLikeBackup, payerKey };
