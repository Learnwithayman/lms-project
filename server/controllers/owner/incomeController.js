// 💼 Item 10 (3 Dec 2026): income. PayPal payments (copied daily, sorted "Mine" / "For someone else"), income outside
// PayPal, and the money held for others until it is paid to them (4.3b).
// 5 Dec (Ayman chose A, "Remember each payer"): the "Every time" tick, and payments sorted by themselves.

const PaypalTxn = require('../../models/owner/PaypalTxn');
const CollectedFor = require('../../models/owner/CollectedFor');
const OtherIncome = require('../../models/owner/OtherIncome');
const N = require('../../utils/owner/notify');
const V = require('../../utils/owner/monthView');
const P = require('../../utils/owner/paypalIncome');
const O = require('../../utils/owner/ownerMath');
const { rateText, sum, formatUsd } = require('../../utils/owner/money');
const { monthOf, currentMonth, compareMonths, addMonths } = require('../../utils/owner/time');
const { need, isId, amountIn, monthIn, dayIn, percentIn, textIn, reasonIn } = require('../../utils/owner/errors');
const { bodyOf, monthFrom, notFuture, moneyIn } = require('./common');

const shareOut = (c) => (c ? {
  id: String(c._id),
  label: c.label,
  feePercent: c.feeBp / 100,
  paypalFeeBy: c.paypalFeeBy,
  myShareCents: c.myShareCents,
  theirShareCents: c.theirShareCents,
  paidCents: sum(c.paidOut || [], (p) => p.amountCents),
  voided: !!c.voidedAt
} : null);

const txnOut = (t, cf, suggestion) => ({
  id: String(t._id),
  txnId: t.txnId,
  date: t.date,
  month: t.month,
  kind: t.kind,
  eventCode: t.eventCode,
  status: t.status,
  currency: t.currency,
  grossCents: t.grossCents,
  feeCents: t.feeCents,
  netCents: t.netCents,
  usdGrossCents: t.usdGrossCents,
  usdFeeCents: t.usdFeeCents,
  invoiceRef: t.invoiceRef,
  invoiceId: t.invoiceId,
  recurringId: t.recurringId,
  payerName: t.payerName || '',   // 5 Dec: who paid (from PayPal)
  payerEmail: t.payerEmail || '',
  hasPayer: !!t.payerKey,         // 5 Dec: "Every time" can be ticked only for a known payer
  autoSorted: !!t.autoSorted,     // 5 Dec: sorted by itself ("every time" for this payer)
  sortStatus: t.sortStatus,
  sortNote: t.sortNote,
  sortedAt: t.sortedAt,
  lateForClosedMonth: !!t.lateForClosedMonth,
  collectedFor: shareOut(cf),
  suggestion: suggestion || null
});

const otherOut = (o, cf) => ({
  id: String(o._id),
  date: o.date,
  month: o.month,
  note: o.note,
  currency: o.currency,
  amountCents: o.amountCents,
  rate: rateText(o.rateScaled),
  usdCents: o.usdCents,
  sort: o.sort,
  collectedFor: shareOut(cf),
  voided: !!o.voidedAt,
  voidReason: o.voidReason || ''
});

// GET /api/owner/income?month=YYYY-MM
const listIncome = async (req, res) => {
  const month = monthFrom(req);
  const [txns, other, closed, settings] = await Promise.all([
    PaypalTxn.find({ month }).sort({ date: -1 }).lean(),
    OtherIncome.find({ month }).sort({ date: -1 }).lean(),
    V.isClosed(month),
    N.getSettings()
  ]);
  const cfIds = [...txns, ...other].map((x) => x.collectedFor).filter(Boolean);
  const cfs = cfIds.length ? await CollectedFor.find({ _id: { $in: cfIds } }).lean() : [];
  const cfBy = new Map(cfs.map((c) => [String(c._id), c]));
  const cfOf = (x) => (x.collectedFor ? cfBy.get(String(x.collectedFor)) : null);
  const suggestions = await P.suggestionsFor(txns.filter((t) => t.sortStatus === 'to_sort' || t.autoSorted)); // 5 Dec: + sorted by itself (for Change)
  const paypal = txns.map((t) => txnOut(t, cfOf(t), suggestions.get(String(t._id))));
  res.json({
    month,
    closed,
    paypal,
    other: other.map((o) => otherOut(o, cfOf(o))),
    toSortCount: paypal.filter((t) => t.sortStatus === 'to_sort').length,
    syncedAt: settings.incomeSyncedAt,
    syncNote: settings.incomeSyncNote,
    lastRate: rateText(settings.lastRateScaled)
  });
};

// POST /api/owner/income/sync {month?}: "Sync now" (read-only from PayPal; up to 3 hours behind)
const syncNow = async (req, res) => {
  const b = bodyOf(req);
  let months;
  if (b.month) {
    const m = monthIn(String(b.month));
    notFuture(m);
    need(compareMonths(m, addMonths(currentMonth(), -35)) >= 0, 'PayPal keeps only the last 3 years.');
    months = [m];
  }
  const out = await P.syncIncome({ months });
  await N.audit('income-synced', { req, detail: { months: out.results.map((r) => r.month), added: sum(out.results, (r) => r.added) } });
  res.json(out);
};

// POST /api/owner/income/paypal/:id/sort {sort: 'mine'|'others', feePercent, paypalFeeBy: 'me'|'them', label, usdGross, usdFee, auto}
// 5 Dec: auto = the "Every time" tick for this payer
const sortPaypal = async (req, res) => {
  const { txn, alsoSorted } = await P.sortTxn({ id: req.params.id, body: bodyOf(req), req });
  const cf = txn.collectedFor ? await CollectedFor.findById(txn.collectedFor).lean() : null;
  const more = alsoSorted ? ` ${alsoSorted} more payment${alsoSorted === 1 ? '' : 's'} from this payer sorted the same way.` : '';
  res.json({
    message: (txn.sortStatus === 'mine' ? 'Saved as mine.' : 'Saved as money for someone else.') + more,
    payment: txnOut(txn.toObject(), cf),
    alsoSorted
  });
};

// POST /api/owner/income/other {date, amount, currency, rate, note, sort: 'mine'|'others', feePercent, label}
// Money outside PayPal (bank, cash…). "For someone else": my fee is kept, the rest is held for them (no PayPal fee).
const addOther = async (req, res) => {
  const b = bodyOf(req);
  const date = dayIn(b.date);
  const month = monthOf(date);
  notFuture(month);
  await V.assertOpen(month);
  const money = moneyIn(b);
  const sort = b.sort === 'others' ? 'others' : 'mine';
  const income = new OtherIncome({ date, month, note: textIn(b.note, 200), currency: money.currency, amountCents: money.amountCents, rateScaled: money.rateScaled, usdCents: money.usdCents, sort });
  let cf = null;
  if (sort === 'others') {
    const feeBp = percentIn(b.feePercent === undefined || b.feePercent === '' ? 10 : b.feePercent, 'My fee');
    const shares = O.collectedShares({ grossCents: money.usdCents, paypalFeeCents: 0, feeBp, paypalFeeBy: 'me' });
    cf = await CollectedFor.create({
      source: 'other', otherIncome: income._id, date, month, label: textIn(b.label, 80), feeBp, paypalFeeBy: 'me',
      grossCents: money.usdCents, paypalFeeCents: 0, myShareCents: shares.myShareCents, theirShareCents: shares.theirShareCents
    });
    income.collectedFor = cf._id;
  }
  await income.save();
  if (money.rateScaled) {
    const settings = await N.getSettings();
    settings.lastRateScaled = money.rateScaled;
    await settings.save();
  }
  await N.audit('other-income-added', { req, detail: { id: String(income._id), month, currency: money.currency, amountCents: money.amountCents, usdCents: money.usdCents, sort } });
  res.status(201).json({ message: 'Saved.', income: otherOut(income.toObject(), cf && cf.toObject()) });
};

// POST /api/owner/income/other/:id/void {reason}
const voidOther = async (req, res) => {
  need(isId(req.params.id), 'Not found.', 404);
  const reason = reasonIn(bodyOf(req).reason);
  const income = await OtherIncome.findById(req.params.id);
  need(!!income, 'Not found.', 404);
  need(!income.voidedAt, 'This one is already voided.', 409);
  await V.assertOpen(income.month);
  if (income.collectedFor) {
    const cf = await CollectedFor.findById(income.collectedFor);
    if (cf && !cf.voidedAt) {
      need(!(cf.paidOut || []).length, 'Money was already paid out from this one, so it cannot be voided.', 409);
      cf.voidedAt = new Date();
      cf.voidReason = reason;
      await cf.save();
    }
  }
  income.voidedAt = new Date();
  income.voidReason = reason;
  await income.save();
  await N.audit('other-income-voided', { req, detail: { id: String(income._id), month: income.month, usdCents: income.usdCents, reason } });
  res.json({ message: 'Voided.' });
};

// ---------- held for others ----------
// GET /api/owner/held
const listHeld = async (req, res) => {
  res.json(await V.heldForOthers());
};

// POST /api/owner/held/:id/paid-out {amount, date, method, note}: "Paid to them" (all or part)
const addPaidOut = async (req, res) => {
  need(isId(req.params.id), 'Not found.', 404);
  const b = bodyOf(req);
  const cf = await CollectedFor.findById(req.params.id);
  need(!!cf && !cf.voidedAt, 'Not found.', 404);
  const amountCents = amountIn(b.amount);
  const left = cf.theirShareCents - sum(cf.paidOut || [], (p) => p.amountCents);
  need(left > 0, 'Nothing is left to pay out for this one.', 409);
  need(amountCents <= left, `That is more than what is left for them (${formatUsd(left)}).`);
  cf.paidOut.push({ amountCents, date: dayIn(b.date), method: textIn(b.method, 60), note: textIn(b.note, 200) });
  await cf.save();
  await N.audit('held-paid-out', { req, detail: { id: String(cf._id), amountCents } });
  res.json({ message: 'Saved.', leftCents: left - amountCents });
};

// POST /api/owner/held/:id/paid-out/:payId/undo {reason}: a "Paid to them" typed by mistake (kept in the owner log)
const undoPaidOut = async (req, res) => {
  need(isId(req.params.id) && isId(req.params.payId), 'Not found.', 404);
  const reason = reasonIn(bodyOf(req).reason);
  const cf = await CollectedFor.findById(req.params.id);
  need(!!cf, 'Not found.', 404);
  const entry = (cf.paidOut || []).find((p) => String(p._id) === String(req.params.payId));
  need(!!entry, 'Not found.', 404);
  const removed = entry.toObject();
  cf.paidOut.pull(entry._id);
  await cf.save();
  await N.audit('held-paid-out-undone', { req, detail: { id: String(cf._id), removed, reason } });
  res.json({ message: 'Removed.', leftCents: cf.theirShareCents - sum(cf.paidOut || [], (p) => p.amountCents) });
};

module.exports = { listIncome, syncNow, sortPaypal, addOther, voidOther, listHeld, addPaidOut, undoPaidOut };
