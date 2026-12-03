// 💼 Item 10 (3 Dec 2026): the numbers of a month, the buffer from month to month, and the 12-month history.
// A closed month uses its frozen numbers (OwnerMonth); an open month is worked out live from the records.

const PaypalTxn = require('../../models/owner/PaypalTxn');
const CollectedFor = require('../../models/owner/CollectedFor');
const OtherIncome = require('../../models/owner/OtherIncome');
const BusinessExpense = require('../../models/owner/BusinessExpense');
const OwnerPayout = require('../../models/owner/OwnerPayout');
const OwnerMonth = require('../../models/owner/OwnerMonth');
const O = require('./ownerMath');
const { sum } = require('./money');
const { OwnerError } = require('./errors');
const { compareMonths, monthsFromTo, addMonths, currentMonth } = require('./time');
const { payrollForMonth } = require('./payroll');
const { ensureRecurring } = require('./recurring');

const MINE = ['auto_mine', 'mine'];

// USD amounts of a PayPal row (a row in another currency counts only once its USD amounts were typed in)
const usdOf = (t) => {
  if (t.currency === 'USD') return { grossCents: t.grossCents, feeCents: t.feeCents || 0 };
  if (t.usdGrossCents === null || t.usdGrossCents === undefined) return null;
  return { grossCents: t.usdGrossCents, feeCents: t.usdFeeCents || 0 };
};

// Live numbers of one open month (or the frozen ones of a closed month)
const figures = async (month, settings, memo = new Map()) => {
  if (memo.has(month)) return memo.get(month);
  const closed = await OwnerMonth.findOne({ month, closedAt: { $ne: null } }).lean();
  if (closed && closed.numbers) {
    const f = { ...closed.numbers, month, closed: true, closedAt: closed.closedAt };
    memo.set(month, f);
    return f;
  }
  await ensureRecurring(month);
  const [txns, collected, other, expenses, payouts, payroll] = await Promise.all([
    PaypalTxn.find({ month }).lean(),
    CollectedFor.find({ month, voidedAt: null }).lean(),
    OtherIncome.find({ month, voidedAt: null, sort: 'mine' }).lean(),
    BusinessExpense.find({ month, voidedAt: null }).lean(),
    OwnerPayout.find({ month, voidedAt: null }).lean(),
    payrollForMonth(month, settings)
  ]);
  const mine = txns.filter((t) => MINE.includes(t.sortStatus)).map(usdOf).filter(Boolean);
  const toSort = txns.filter((t) => t.sortStatus === 'to_sort');
  const byCategory = new Map();
  expenses.forEach((e) => byCategory.set(e.category || 'Other', (byCategory.get(e.category || 'Other') || 0) + e.usdCents));

  const numbers = O.monthNumbers({
    paypal: { grossCents: sum(mine, (t) => t.grossCents), feeCents: sum(mine, (t) => t.feeCents) },
    collectionFeesCents: sum(collected, (c) => c.myShareCents),
    otherIncomeCents: sum(other, (o) => o.usdCents),
    expensesCents: sum(expenses, (e) => e.usdCents),
    payrollOwedCents: payroll.owedCents
  });
  const f = {
    month,
    closed: false,
    ...numbers,
    expensesByCategory: [...byCategory].map(([category, cents]) => ({ category, cents })), // a list (category names are kept as text, not as keys)
    payrollPaidCents: payroll.paidCents,
    payrollOutstandingCents: payroll.outstandingCents,
    myTeachingHours: payroll.myTeaching ? payroll.myTeaching.hours : 0,
    ownerPaidCents: sum(payouts.filter((p) => p.kind === 'owner_pay'), (p) => p.amountCents),
    bonusPaidCents: sum(payouts.filter((p) => p.kind === 'bonus'), (p) => p.amountCents),
    overAvailable: payouts.some((p) => p.overAvailable),
    toSortCount: toSort.length,
    toSortGrossCents: sum(toSort, (t) => (t.currency === 'USD' ? t.grossCents : 0))
  };
  memo.set(month, f);
  return f;
};

// The buffer month by month from the start month (Settings) up to `upTo`.
// Returns a Map month → { bufferStartCents, bufferEndCents, availableCents }. Empty when the buffer is not set up.
const bufferChain = async (settings, upTo, memo = new Map()) => {
  const chain = new Map();
  if (!settings.startMonth || compareMonths(upTo, settings.startMonth) < 0) return chain;
  let start = settings.bufferStartCents || 0;
  for (const m of monthsFromTo(settings.startMonth, upTo)) {
    const f = await figures(m, settings, memo);
    const bufferStartCents = f.closed && typeof f.bufferStartCents === 'number' ? f.bufferStartCents : start;
    const args = { bufferStartCents, profitCents: f.profitCents, ownerPaidCents: f.ownerPaidCents, bonusPaidCents: f.bonusPaidCents };
    const bufferEndCents = f.closed && typeof f.bufferEndCents === 'number' ? f.bufferEndCents : O.bufferEndCents(args);
    chain.set(m, { bufferStartCents, bufferEndCents, availableCents: O.availableCents(args) });
    start = bufferEndCents;
  }
  return chain;
};

// Everything the month view needs (except the long lists)
const monthSummary = async (month, settings) => {
  const memo = new Map();
  const f = await figures(month, settings, memo);
  const chain = await bufferChain(settings, month, memo);
  const b = chain.get(month) || null;
  const suggestedPayCents = b ? O.suggestOwnerPay({ fixedPayCents: settings.ownerPayCents || 0, ownerPaidCents: f.ownerPaidCents, available: b.availableCents }) : null;
  return {
    month,
    figures: f,
    buffer: b
      ? { tracked: true, startCents: b.bufferStartCents, endCents: b.bufferEndCents, availableCents: Math.max(0, b.availableCents), suggestedPayCents, belowZero: b.bufferEndCents < 0 }
      : { tracked: false, message: 'Set your start month, starting buffer and fixed pay in Settings to see the buffer.' },
    fixedPayCents: settings.ownerPayCents || 0
  };
};

// Chart data: the last n months (income vs expenses vs payroll, and the buffer)
const history = async (settings, n = 12, now = new Date()) => {
  const last = currentMonth(now);
  const first = addMonths(last, -(Math.min(36, Math.max(1, n)) - 1));
  const memo = new Map();
  const chain = await bufferChain(settings, last, memo);
  const out = [];
  for (const m of monthsFromTo(first, last)) {
    const f = await figures(m, settings, memo);
    const b = chain.get(m);
    out.push({
      month: m, closed: !!f.closed,
      netIncomeCents: f.netIncomeCents, expensesCents: f.expensesCents, payrollOwedCents: f.payrollOwedCents,
      profitCents: f.profitCents, ownerPaidCents: f.ownerPaidCents, bonusPaidCents: f.bonusPaidCents,
      bufferEndCents: b ? b.bufferEndCents : null
    });
  }
  return out;
};

// Money held for others (4.3b): what is still to be paid out
const heldForOthers = async () => {
  const list = await CollectedFor.find({ voidedAt: null }).sort({ date: 1 }).lean();
  const items = list.map((c) => {
    const paidCents = sum(c.paidOut || [], (p) => p.amountCents);
    return {
      id: String(c._id), source: c.source, date: c.date, month: c.month, label: c.label,
      feeBp: c.feeBp, paypalFeeBy: c.paypalFeeBy, grossCents: c.grossCents, paypalFeeCents: c.paypalFeeCents,
      myShareCents: c.myShareCents, theirShareCents: c.theirShareCents, paidCents, leftCents: c.theirShareCents - paidCents,
      paidOut: c.paidOut || []
    };
  });
  return { leftCents: sum(items, (i) => i.leftCents), items };
};

const isClosed = async (month) => !!(await OwnerMonth.exists({ month, closedAt: { $ne: null } }));

// Changes to a closed month are refused (expenses, other income, owner's pay, sorting). Payroll payments are allowed.
const assertOpen = async (month) => {
  if (await isClosed(month)) throw new OwnerError(409, `${month} is closed. Reopen it first to change it.`, { code: 'MONTH_CLOSED' });
};

module.exports = { figures, bufferChain, monthSummary, history, heldForOthers, isClosed, assertOpen, usdOf, MINE };
