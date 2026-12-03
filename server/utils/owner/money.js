// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD money helpers.
// Every amount is kept in CENTS (whole numbers), never as floating point.
// An exchange rate (EGP for 1 USD) is kept as a whole number too: rate × 10,000 (50.2 → 502000).
// Rounding is always "half away from zero" (1.005 → 1.01, -1.005 → -1.01).

const RATE_SCALE = 10000n;

// BigInt division rounded half away from zero
const divRound = (a, b) => {
  if (b === 0n) throw new Error('Division by zero');
  const negative = (a < 0n) !== (b < 0n);
  const A = a < 0n ? -a : a;
  const B = b < 0n ? -b : b;
  let q = A / B;
  if ((A % B) * 2n >= B) q += 1n;
  return negative ? -q : q;
};

const toSafe = (big) => {
  const n = Number(big);
  if (!Number.isSafeInteger(n)) return null;
  return n === 0 ? 0 : n; // never -0
};

// "12.34" / "-0.5" / "1,250" / 12.34 → cents (1234 / -50 / 125000 / 1234). null if it is not a plain number.
// Text is read digit by digit, so "0.1" is exactly 10 cents.
const parseMoney = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().replace(/,/g, '');
  const m = /^([+-]?)(\d+)(?:\.(\d*))?$/.exec(text);
  if (!m) return null;
  const frac = m[3] || '';
  let cents = BigInt(m[2]) * 100n + BigInt((frac + '00').slice(0, 2));
  if (frac.length > 2 && Number(frac[2]) >= 5) cents += 1n;
  return toSafe(m[1] === '-' ? -cents : cents);
};

// A number saved by older LMS code as a decimal (e.g. payroll 548.75) → cents.
// toFixed(6) first, so 71.005 (stored in binary as 71.00499…) still rounds to 7101.
const centsFromNumber = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return parseMoney(n.toFixed(6)) || 0;
};

// "50.2" → 502000 (up to 4 decimals). null if not a positive rate.
const parseRate = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{0,4}))?$/.exec(text);
  if (!m) return null;
  const scaled = BigInt(m[1]) * RATE_SCALE + BigInt(((m[2] || '') + '0000').slice(0, 4));
  if (scaled <= 0n) return null;
  return toSafe(scaled);
};

const rateText = (scaled) => {
  if (!scaled) return '';
  const whole = Math.floor(scaled / 10000);
  const frac = String(scaled % 10000).padStart(4, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
};

// EGP cents → USD cents at a rate (EGP for 1 USD, scaled ×10,000)
const egpToUsdCents = (egpCents, rateScaled) => toSafe(divRound(BigInt(egpCents) * RATE_SCALE, BigInt(rateScaled)));
// USD cents → EGP cents
const usdToEgpCents = (usdCents, rateScaled) => toSafe(divRound(BigInt(usdCents) * BigInt(rateScaled), RATE_SCALE));

// A share of an amount in basis points (1000 = 10%, 250 = 2.5%)
const percentOf = (cents, basisPoints) => toSafe(divRound(BigInt(cents) * BigInt(basisPoints), 10000n));

// "10" / "2.5" / 10 → basis points (1000 / 250). null if not between 0 and 100.
const parsePercent = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const m = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(String(value).trim());
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number(((m[2] || '') + '00').slice(0, 2));
  return bp >= 0 && bp <= 10000 ? bp : null;
};

const sum = (list, pick = (x) => x) => list.reduce((total, item) => total + (Number(pick(item)) || 0), 0);

// 123456 → "$1,234.56", -500 → "-$5.00"
const formatUsd = (cents) => {
  const n = Number(cents) || 0;
  const abs = Math.abs(n);
  const text = `$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
  return n < 0 ? `-${text}` : text;
};

module.exports = {
  RATE_SCALE, divRound, parseMoney, centsFromNumber, parseRate, rateText,
  egpToUsdCents, usdToEgpCents, percentOf, parsePercent, sum, formatUsd
};
