// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD maths (pure functions, no database). All amounts in cents.
//
//   Net income   = PayPal net (my payments) + collection fees (my part of money collected for others) + other income (mine)
//   Net profit   = Net income − business expenses − teacher payroll owed (without Ayman's own teacher account, Q3)
//   Buffer (end) = Buffer (start) + Net profit − owner's pay − bonus
//
// Never below zero (Q5): the owner's pay / bonus boxes suggest at most what the buffer plus this month's profit can
// still cover; a bigger amount needs an extra confirm and flags the month.

const { percentOf } = require('./money');

// 🤝 Money collected for someone else (4.3b). feeBp = my fee in basis points (1000 = 10%).
// paypalFeeBy 'me': the PayPal fee comes out of my fee; 'them': it comes out of their money.
const collectedShares = ({ grossCents, paypalFeeCents = 0, feeBp = 1000, paypalFeeBy = 'me' }) => {
  const feeCents = percentOf(grossCents, feeBp);
  if (paypalFeeBy === 'them') {
    return { feeCents, myShareCents: feeCents, theirShareCents: grossCents - feeCents - paypalFeeCents };
  }
  return { feeCents, myShareCents: feeCents - paypalFeeCents, theirShareCents: grossCents - feeCents };
};

const monthNumbers = ({ paypal = {}, collectionFeesCents = 0, otherIncomeCents = 0, expensesCents = 0, payrollOwedCents = 0 }) => {
  const paypalGrossCents = paypal.grossCents || 0;
  const paypalFeeCents = paypal.feeCents || 0;
  const paypalNetCents = paypal.netCents !== undefined ? paypal.netCents : paypalGrossCents - paypalFeeCents;
  const netIncomeCents = paypalNetCents + collectionFeesCents + otherIncomeCents;
  const profitCents = netIncomeCents - expensesCents - payrollOwedCents;
  return {
    paypalGrossCents, paypalFeeCents, paypalNetCents, collectionFeesCents, otherIncomeCents,
    netIncomeCents, expensesCents, payrollOwedCents, profitCents
  };
};

// What can still go to the owner this month without the buffer going below zero
const availableCents = ({ bufferStartCents = 0, profitCents = 0, ownerPaidCents = 0, bonusPaidCents = 0 }) =>
  bufferStartCents + profitCents - ownerPaidCents - bonusPaidCents;

const bufferEndCents = (args) => availableCents(args);

// The owner's pay box: the rest of the fixed pay, but never more than what is available
const suggestOwnerPay = ({ fixedPayCents = 0, ownerPaidCents = 0, available = 0 }) =>
  Math.max(0, Math.min(fixedPayCents - ownerPaidCents, available));

// Check a new owner's pay / bonus against "never below zero"
const checkPayout = ({ amountCents, available, confirmOver = false }) => {
  const over = amountCents > Math.max(0, available);
  return { over, allowed: !over || !!confirmOver, overByCents: over ? amountCents - Math.max(0, available) : 0 };
};

module.exports = { collectedShares, monthNumbers, availableCents, bufferEndCents, suggestOwnerPay, checkPayout };
