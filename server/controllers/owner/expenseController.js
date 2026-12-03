// 💼 Item 10 (3 Dec 2026): business expenses and recurring expenses. Never deleted: a mistake is voided with a reason.
// An EGP expense keeps its EGP amount and the rate; the USD amount is what counts.

const BusinessExpense = require('../../models/owner/BusinessExpense');
const RecurringExpense = require('../../models/owner/RecurringExpense');
const N = require('../../utils/owner/notify');
const V = require('../../utils/owner/monthView');
const { ensureRecurring } = require('../../utils/owner/recurring');
const { rateText, sum } = require('../../utils/owner/money');
const { monthOf, currentMonth, compareMonths } = require('../../utils/owner/time');
const { need, isId, monthIn, dayIn, textIn, reasonIn } = require('../../utils/owner/errors');
const { bodyOf, monthFrom, notFuture, moneyIn } = require('./common');

const expenseOut = (e) => ({
  id: String(e._id),
  date: e.date,
  month: e.month,
  category: e.category,
  note: e.note,
  currency: e.currency,
  amountCents: e.amountCents,
  rate: rateText(e.rateScaled),
  usdCents: e.usdCents,
  recurringId: e.recurring ? String(e.recurring) : null,
  voided: !!e.voidedAt,
  voidReason: e.voidReason || ''
});

const ruleOut = (r) => ({
  id: String(r._id),
  category: r.category,
  note: r.note,
  currency: r.currency,
  amountCents: r.amountCents,
  rate: rateText(r.rateScaled),
  dayOfMonth: r.dayOfMonth,
  fromMonth: r.fromMonth,
  toMonth: r.toMonth,
  active: r.active
});

// A category from the Settings list ("Other" always works)
const categoryIn = (value, settings) => {
  const category = textIn(value, 40) || 'Other';
  need(category === 'Other' || (settings.categories || []).includes(category), 'Please choose a category from the list.');
  return category;
};

const dayOfMonthIn = (value) => {
  if (value === undefined || value === null || value === '') return 1;
  const n = Number(value);
  need(Number.isInteger(n) && n >= 1 && n <= 28, 'Day of the month must be between 1 and 28.');
  return n;
};

const keepRate = async (settings, rateScaled) => {
  if (!rateScaled) return;
  settings.lastRateScaled = rateScaled;
  await settings.save();
};

// GET /api/owner/expenses?month=YYYY-MM
const listExpenses = async (req, res) => {
  const month = monthFrom(req);
  await ensureRecurring(month);
  const [items, closed, settings] = await Promise.all([
    BusinessExpense.find({ month }).sort({ date: -1, createdAt: -1 }).lean(),
    V.isClosed(month),
    N.getSettings()
  ]);
  const live = items.filter((e) => !e.voidedAt);
  const byCategory = new Map();
  live.forEach((e) => byCategory.set(e.category, (byCategory.get(e.category) || 0) + e.usdCents));
  res.json({
    month,
    closed,
    items: items.map(expenseOut),
    totalCents: sum(live, (e) => e.usdCents),
    byCategory: [...byCategory].map(([category, cents]) => ({ category, cents })),
    categories: settings.categories,
    lastRate: rateText(settings.lastRateScaled)
  });
};

// POST /api/owner/expenses {date, category, note, amount, currency, rate}
const addExpense = async (req, res) => {
  const b = bodyOf(req);
  const date = dayIn(b.date);
  const month = monthOf(date);
  notFuture(month);
  await V.assertOpen(month);
  const settings = await N.getSettings();
  const category = categoryIn(b.category, settings);
  const money = moneyIn(b);
  const e = await BusinessExpense.create({ date, month, category, note: textIn(b.note, 200), ...money });
  await keepRate(settings, money.rateScaled);
  await N.audit('expense-added', { req, detail: { id: String(e._id), month, category, currency: money.currency, amountCents: money.amountCents, usdCents: money.usdCents } });
  res.status(201).json({ message: 'Saved.', expense: expenseOut(e.toObject()) });
};

// POST /api/owner/expenses/:id/void {reason}
// (A recurring copy that is voided is not made again for that month.)
const voidExpense = async (req, res) => {
  need(isId(req.params.id), 'Not found.', 404);
  const reason = reasonIn(bodyOf(req).reason);
  const e = await BusinessExpense.findById(req.params.id);
  need(!!e, 'Not found.', 404);
  need(!e.voidedAt, 'This expense is already voided.', 409);
  await V.assertOpen(e.month);
  e.voidedAt = new Date();
  e.voidReason = reason;
  await e.save();
  await N.audit('expense-voided', { req, detail: { id: String(e._id), month: e.month, usdCents: e.usdCents, reason } });
  res.json({ message: 'Voided.' });
};

// GET /api/owner/recurring
const listRecurring = async (req, res) => {
  const rules = await RecurringExpense.find({}).sort({ active: -1, category: 1, createdAt: 1 }).lean();
  res.json({ items: rules.map(ruleOut) });
};

// POST /api/owner/recurring {category, note, amount, currency, rate, dayOfMonth, fromMonth, toMonth}
// This month's copy is made right away (when the rule already applies this month).
const addRecurring = async (req, res) => {
  const b = bodyOf(req);
  const settings = await N.getSettings();
  const category = categoryIn(b.category, settings);
  const money = moneyIn(b);
  const fromMonth = b.fromMonth ? monthIn(String(b.fromMonth), 'From month') : currentMonth();
  const toMonth = b.toMonth ? monthIn(String(b.toMonth), 'Until month') : '';
  need(!toMonth || compareMonths(toMonth, fromMonth) >= 0, 'The last month must be the same as or after the first month.');
  const rule = await RecurringExpense.create({
    category, note: textIn(b.note, 200), currency: money.currency, amountCents: money.amountCents, rateScaled: money.rateScaled,
    dayOfMonth: dayOfMonthIn(b.dayOfMonth), fromMonth, toMonth, active: true
  });
  await keepRate(settings, money.rateScaled);
  const made = await ensureRecurring(currentMonth());
  await N.audit('recurring-added', { req, detail: { id: String(rule._id), category, currency: money.currency, amountCents: money.amountCents, fromMonth, toMonth } });
  res.status(201).json({ message: made ? "Saved. This month's copy was added." : 'Saved.', rule: ruleOut(rule.toObject()) });
};

// PUT /api/owner/recurring/:id {category, note, amount, currency, rate, dayOfMonth, fromMonth, toMonth, active}
// A change applies to the copies not made yet; a copy already made can be voided and added again on its own.
const updateRecurring = async (req, res) => {
  need(isId(req.params.id), 'Not found.', 404);
  const b = bodyOf(req);
  const rule = await RecurringExpense.findById(req.params.id);
  need(!!rule, 'Not found.', 404);
  const before = ruleOut(rule.toObject());
  const settings = await N.getSettings();
  if (b.category !== undefined) rule.category = categoryIn(b.category, settings);
  if (b.note !== undefined) rule.note = textIn(b.note, 200);
  if (b.amount !== undefined || b.currency !== undefined || b.rate !== undefined) {
    const money = moneyIn({
      currency: b.currency || rule.currency,
      amount: b.amount !== undefined ? b.amount : (rule.amountCents / 100).toFixed(2),
      rate: b.rate !== undefined ? b.rate : rateText(rule.rateScaled)
    });
    rule.currency = money.currency;
    rule.amountCents = money.amountCents;
    rule.rateScaled = money.rateScaled;
    await keepRate(settings, money.rateScaled);
  }
  if (b.dayOfMonth !== undefined) rule.dayOfMonth = dayOfMonthIn(b.dayOfMonth);
  if (b.fromMonth !== undefined) rule.fromMonth = monthIn(String(b.fromMonth), 'From month');
  if (b.toMonth !== undefined) rule.toMonth = b.toMonth ? monthIn(String(b.toMonth), 'Until month') : '';
  need(!rule.toMonth || compareMonths(rule.toMonth, rule.fromMonth) >= 0, 'The last month must be the same as or after the first month.');
  if (b.active !== undefined) rule.active = !!b.active;
  await rule.save();
  const after = ruleOut(rule.toObject());
  await N.audit('recurring-changed', { req, detail: { id: String(rule._id), before, after } });
  res.json({ message: 'Saved. The change applies from the next copy.', rule: after });
};

module.exports = { listExpenses, addExpense, voidExpense, listRecurring, addRecurring, updateRecurring };
