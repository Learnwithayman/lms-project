// 💼 Item 10 (3 Dec 2026): OWNER PAGE money helpers.
// Copied from the server (server/utils/owner/money.js and ownerMath.js), so what the screen shows matches what the
// server saves. The server still does all the counting: amounts are SENT as the typed text and the server reads them.
// The screen uses these only to show amounts and for two previews: "You keep / They get" and EGP → USD.
// Every amount is in CENTS (whole numbers). A rate (EGP for 1 USD) is kept × 10,000 (50.2 → 502000).
// Rounding is "half away from zero", like the server.
/* global BigInt */

const RATE_SCALE = BigInt(10000);
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const HUNDRED = BigInt(100);

// BigInt division rounded half away from zero
const divRound = (a, b) => {
  if (b === ZERO) throw new Error('Division by zero');
  const negative = (a < ZERO) !== (b < ZERO);
  const A = a < ZERO ? -a : a;
  const B = b < ZERO ? -b : b;
  let q = A / B;
  if ((A % B) * TWO >= B) q += ONE;
  return negative ? -q : q;
};

const toSafe = (big) => {
  const n = Number(big);
  if (!Number.isSafeInteger(n)) return null;
  return n === 0 ? 0 : n; // never -0
};

// "12.34" / "-0.5" / "1,250" → cents (1234 / -50 / 125000). null if it is not a plain number.
export const parseMoney = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().replace(/,/g, '');
  const m = /^([+-]?)(\d+)(?:\.(\d*))?$/.exec(text);
  if (!m) return null;
  const frac = m[3] || '';
  let cents = BigInt(m[2]) * HUNDRED + BigInt((frac + '00').slice(0, 2));
  if (frac.length > 2 && Number(frac[2]) >= 5) cents += ONE;
  return toSafe(m[1] === '-' ? -cents : cents);
};

// "50.2" → 502000 (up to 4 decimals). null if not a positive rate.
export const parseRate = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{0,4}))?$/.exec(text);
  if (!m) return null;
  const scaled = BigInt(m[1]) * RATE_SCALE + BigInt(((m[2] || '') + '0000').slice(0, 4));
  if (scaled <= ZERO) return null;
  return toSafe(scaled);
};

// 502000 → "50.2"
export const rateText = (scaled) => {
  if (!scaled) return '';
  const whole = Math.floor(scaled / 10000);
  const frac = String(scaled % 10000).padStart(4, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
};

// EGP cents → USD cents at a rate (EGP for 1 USD, scaled × 10,000)
export const egpToUsdCents = (egpCents, rateScaled) => toSafe(divRound(BigInt(egpCents) * RATE_SCALE, BigInt(rateScaled)));

// A share of an amount in basis points (1000 = 10%, 250 = 2.5%)
export const percentOf = (cents, basisPoints) => toSafe(divRound(BigInt(cents) * BigInt(basisPoints), RATE_SCALE));

// "10" / "2.5" → basis points (1000 / 250). null if not between 0 and 100.
export const parsePercent = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const m = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(String(value).trim());
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number(((m[2] || '') + '00').slice(0, 2));
  return bp >= 0 && bp <= 10000 ? bp : null;
};

// 123456 → "$1,234.56", -500 → "−$5.00" (a real minus sign, so the columns line up)
export const formatUsd = (cents) => {
  const n = Number(cents) || 0;
  const abs = Math.abs(n);
  const text = `$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
  return n < 0 ? `−${text}` : text;
};

// 2500000 → "EGP 25,000.00"
export const formatEgp = (cents) => {
  const n = Number(cents) || 0;
  const abs = Math.abs(n);
  const text = `EGP ${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
  return n < 0 ? `−${text}` : text;
};

// Any currency PayPal sends: "$12.00", "EGP 12.00", "EUR 12.00"
export const formatMoney = (cents, currency = 'USD') => {
  if (!currency || currency === 'USD') return formatUsd(cents);
  if (currency === 'EGP') return formatEgp(cents);
  const n = Number(cents) || 0;
  const abs = Math.abs(n);
  const text = `${currency} ${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
  return n < 0 ? `−${text}` : text;
};

// Cents → the text to pre-fill an amount box with: 150000 → "1500.00"
export const centsToInput = (cents) => {
  const n = Number(cents) || 0;
  const abs = Math.abs(n);
  return `${n < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
};

// 🤝 Money collected for someone else (plan 4.3b), the same rule as the server.
// feeBp = my fee in basis points (1000 = 10%). paypalFeeBy 'me': the PayPal fee comes out of my fee;
// 'them': it comes out of their money.
export const collectedShares = ({ grossCents, paypalFeeCents = 0, feeBp = 1000, paypalFeeBy = 'me' }) => {
  const feeCents = percentOf(grossCents, feeBp);
  if (paypalFeeBy === 'them') {
    return { feeCents, myShareCents: feeCents, theirShareCents: grossCents - feeCents - paypalFeeCents };
  }
  return { feeCents, myShareCents: feeCents - paypalFeeCents, theirShareCents: grossCents - feeCents };
};

// EGP → USD preview for an amount box: { usdCents } or { error } (the same checks as the server)
export const usdPreview = (amountText, rateTextIn) => {
  const cents = parseMoney(amountText);
  if (cents === null || cents <= 0) return { error: 'Type the amount first.' };
  const rate = parseRate(rateTextIn);
  if (rate === null) return { error: 'Type the EGP you got for 1 USD, for example 50.2.' };
  const usdCents = egpToUsdCents(cents, rate);
  if (!(usdCents > 0)) return { error: 'That amount is too small at this rate.' };
  return { usdCents };
};
