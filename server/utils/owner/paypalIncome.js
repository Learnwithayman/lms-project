// 💼 Item 10 (3 Dec 2026): PayPal income for the Owner Dashboard, read with PayPal "Transaction search" (read-only,
// the same keys and helper as the rest of the LMS: utils/paypalApi.js). Gives gross, PayPal fee and net per payment.
// - Payments (T00.. with money in) and refunds / reversals / chargebacks (T11.., T12..) are copied; transfers to the
//   bank, currency conversions and money Ayman sent are not income and are skipped.
// - Sorting (4.3b): subscription payments and invoices from a recurring series are Ayman's automatically ("auto_mine");
//   a refund of one of his payments too. Everything else waits in "To sort" with a suggestion from the same payer's
//   last choice (default: 10%, PayPal fee paid by me).
// PayPal can take up to 3 hours to show a new payment.
// 5 Dec (Ayman chose A): each payment also keeps the payer's name and email from PayPal, so the owner page shows who
// paid. Payments copied before that get them on their month's next sync.
// 5 Dec (Ayman chose A, "Remember each payer"): a payer ticked "Every time" in the sort window has their new USD payments
// sorted the same way at the sync, and their other waiting ones at once. Never in a closed month: a late one still waits.

const PaypalTxn = require('../../models/owner/PaypalTxn');
const PayerHint = require('../../models/owner/PayerHint');
const CollectedFor = require('../../models/owner/CollectedFor');
const O = require('./ownerMath');
const K = require('./keys');
const N = require('./notify');
const { parseMoney } = require('./money');
const { monthOf, monthRange, currentMonth, addMonths, dayIn } = require('./time');
const { OwnerError, need, isId, percentIn, textIn } = require('./errors');
const { isClosed, assertOpen } = require('./monthView');

let api = require('../paypalApi');
// 🔔 Item 36 (16 Dec, Ayman: a new student paid by subscription and no alert came; PayPal sends the LMS no webhook
// notices at all). Every PayPal read (daily 9:40 Cairo and "Sync now") now checks each NEW subscription payment (I-...)
// and each NEW invoice from a recurring series (RI-...): when no student has that ID saved, the admin group is told,
// with the payer, the amount and the ID to paste in the student's 💳 billing box. Each payment is checked once.
let alertAdmin = (text) => require('../../controllers/paypalController').sendToAdmin(text);
const _setAlert = (fn) => { alertAdmin = fn; }; // tests only
const money = (cents, currency) => `${currency === 'USD' ? '$' : `${currency} `}${(cents / 100).toFixed(2)}`;
const unlinkedCheck = async (txn) => {
  if (txn.kind !== 'payment') return false;
  const sub = txn.refType === 'SUB' && /^I-/i.test(txn.refId || '') ? txn.refId : '';
  const series = txn.recurringId || '';
  if (!sub && !series) return false;
  const User = require('../../models/User');
  const linked = await User.findOne(sub ? { 'paypal.subscriptionId': sub } : { 'paypal.recurringSeriesId': series }).select('personalEmail').lean();
  if (linked) {
    // 📧 Item 38 (17 Dec): the payer's email becomes the student's Personal email when none is saved yet
    const payer = String(txn.payerEmail || '').trim().toLowerCase();
    if (!linked.personalEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payer)) {
      try { await User.updateOne({ _id: linked._id, personalEmail: { $in: ['', null] } }, { $set: { personalEmail: payer } }); } catch (e) { console.error('Personal email from PayPal not saved:', e.message); }
    }
    return false;
  }
  const who = [txn.payerName, txn.payerEmail ? `(${txn.payerEmail})` : ''].filter(Boolean).join(' ') || 'Unknown';
  const when = new Date(txn.date).toLocaleString('en-US', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  try {
    await alertAdmin(`⚠️ *PayPal payment not linked to a student*\n\n` +
      `💵 Amount: ${money(txn.grossCents, txn.currency)}\n👤 Payer: ${who}\n📅 Paid: ${when} Cairo\n` +
      `🧾 ${sub ? `Subscription ID: *${sub}*` : `Recurring series ID: *${series}*`}\n\n` +
      `Please paste this ID in the student's 💳 Payment and Billing Setup (Manage Users → Edit), Billing Type ${sub ? 'Auto-Subscription' : 'Recurring invoice'}. Their next payments then renew their cycle by themselves.`);
  } catch (e) { console.error('PayPal unlinked alert failed:', e.message); }
  return true;
};
const _setApi = (a) => { api = a; }; // tests only

const iso = (d) => `${d.toISOString().slice(0, 19)}Z`;

// S = done; V = done and later refunded in full; F = partly refunded (the refunds come as their own records).
// P (pending) and D (denied) are skipped: a pending payment is copied once it is done.
const DONE = ['S', 'V', 'F'];
// T11.. codes that are bank, card or points reversals, not income
const NOT_INCOME = ['T1101', 'T1102', 'T1103', 'T1104', 'T1105'];

// 'payment' = money in (T00..); 'refund' = refunds, reversals, chargebacks and their cancellations (T11.., T12..),
// mostly money out, sometimes money back (a cancelled dispute hold). Anything else (bank transfers, currency
// conversions, money Ayman sent) is not income: null.
const kindOf = (t) => {
  const code = String(t.transaction_event_code || '');
  const amount = parseMoney(t.transaction_amount && t.transaction_amount.value);
  if (amount === null || amount === 0 || !DONE.includes(t.transaction_status)) return null;
  if (/^T00/.test(code)) return amount > 0 ? 'payment' : null;
  if (/^T1[12]/.test(code) && !NOT_INCOME.includes(code)) return 'refund';
  return null;
};

const readTransactions = async (start, end) => {
  const rows = [];
  let page = 1;
  let pages = 1;
  let retried = false;
  while (page <= pages && page <= 40) {
    let data;
    try {
      data = await api.listTransactions({ start: iso(start), end: iso(end), page });
    } catch (e) {
      const status = e && e.response && e.response.status;
      if (status === 403 && !retried && api.resetToken) { api.resetToken(); retried = true; continue; }
      if (status === 403) throw new OwnerError(503, 'PayPal refused "Transaction search". Please switch it on for the LMS app in the PayPal developer site (it can take a few hours), then try again.', { code: 'PAYPAL_NOT_ALLOWED' });
      throw new OwnerError(503, `PayPal could not be read: ${api.errorText ? api.errorText(e) : e.message}`);
    }
    rows.push(...((data && data.transaction_details) || []));
    pages = Number(data && data.total_pages) || 1;
    page += 1;
  }
  return rows;
};

// Invoices: which payment belongs to which invoice, and whether that invoice comes from a recurring series
const loadInvoices = async (oldest) => {
  const byKey = new Map();
  for (let page = 1; page <= 25; page += 1) {
    const data = await api.listInvoices(page);
    const items = (data && data.items) || [];
    for (const inv of items) {
      const entry = { id: inv.id || '', recurringId: inv.recurring_Id || inv.recurring_id || '' };
      if (inv.id) byKey.set(inv.id, entry);
      if (inv.detail && inv.detail.invoice_number) byKey.set(String(inv.detail.invoice_number), entry);
      (((inv.payments && inv.payments.transactions) || [])).forEach((p) => { if (p.payment_id) byKey.set(p.payment_id, entry); });
    }
    const dates = items.map((i) => i.detail && i.detail.invoice_date).filter(Boolean).sort();
    if (!items.length || page >= (Number(data.total_pages) || 1) || (dates[0] && new Date(dates[0]) < oldest)) break;
  }
  return (txnId, invoiceRef) => byKey.get(txnId) || (invoiceRef ? byKey.get(invoiceRef) : null) || null;
};

const classify = ({ t, kind, invoice, original, currency }) => {
  if (currency !== 'USD') return { sortStatus: 'to_sort', sortNote: `Paid in ${currency}: type the USD amount when you sort it` };
  if (kind === 'payment') {
    if (t.paypal_reference_id_type === 'SUB' || t.transaction_event_code === 'T0002') return { sortStatus: 'auto_mine', sortNote: 'Subscription payment' };
    if (invoice && invoice.recurringId) return { sortStatus: 'auto_mine', sortNote: 'Invoice from a recurring series' };
    return { sortStatus: 'to_sort', sortNote: invoice ? 'Manual invoice' : 'Money sent directly' };
  }
  if (original && ['auto_mine', 'mine'].includes(original.sortStatus)) return { sortStatus: 'auto_mine', sortNote: 'Refund or reversal of a business payment' };
  return { sortStatus: 'to_sort', sortNote: original && original.sortStatus === 'others' ? 'Refund or reversal of money collected for someone else' : 'Refund or reversal' };
};

// 5 Dec: who paid, as PayPal gives it (empty when PayPal gives nothing)
const payerOf = (r) => {
  const p = (r && r.payer_info) || {};
  const n = p.payer_name || {};
  const name = n.alternate_full_name || [n.given_name, n.surname].filter(Boolean).join(' ');
  return {
    payerName: String(name || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    payerEmail: String(p.email_address || '').trim().slice(0, 120)
  };
};

// 5 Dec (Ayman chose A, "Remember each payer"): sort one USD payment like the payer's "every time" choice
const sortLikeHint = async (txn, hint, req = null) => {
  if (hint.sort === 'others') {
    const shares = O.collectedShares({ grossCents: txn.grossCents, paypalFeeCents: txn.feeCents, feeBp: hint.feeBp, paypalFeeBy: hint.paypalFeeBy });
    const cf = await CollectedFor.create({
      source: 'paypal', paypalTxn: txn._id, date: txn.date, month: txn.month, label: hint.label || '', feeBp: hint.feeBp, paypalFeeBy: hint.paypalFeeBy,
      grossCents: txn.grossCents, paypalFeeCents: txn.feeCents, myShareCents: shares.myShareCents, theirShareCents: shares.theirShareCents
    });
    txn.collectedFor = cf._id;
  }
  txn.sortStatus = hint.sort;
  txn.sortedAt = new Date();
  txn.autoSorted = true;
  await txn.save();
  await N.audit('paypal-auto-sorted', { req, detail: { txn: String(txn._id), sort: hint.sort, feeBp: hint.feeBp, paypalFeeBy: hint.paypalFeeBy } });
};

// Read one Cairo month from PayPal and copy what is new
const syncMonth = async (month, now = new Date()) => {
  const { start, end } = monthRange(month);
  if (start > now) return { month, read: 0, added: 0, autoMine: 0, toSort: 0, byPayer: 0 };
  const rows = await readTransactions(start, end < now ? end : now);
  const relevant = rows.map((r) => ({ r, t: r.transaction_info || {}, kind: kindOf(r.transaction_info || {}) })).filter((x) => x.kind && x.t.transaction_id);
  let findInvoice = null;
  if (relevant.some((x) => x.kind === 'payment' && x.t.invoice_id)) {
    try { findInvoice = await loadInvoices(new Date(start.getTime() - 120 * 24 * 3600 * 1000)); } catch (e) { findInvoice = null; }
  }
  const closedBy = new Map();
  const closedFor = async (m) => {
    if (!closedBy.has(m)) closedBy.set(m, await isClosed(m));
    return closedBy.get(m);
  };
  let added = 0; let autoMine = 0; let toSort = 0; let byPayer = 0; let unlinked = 0; // byPayer: 5 Dec, sorted by "every time"
  for (const { r, t, kind } of relevant) {
    const currency = (t.transaction_amount && t.transaction_amount.currency_code) || 'USD';
    const grossCents = parseMoney(t.transaction_amount.value);
    const feeCents = -(parseMoney(t.fee_amount && t.fee_amount.value) || 0);
    const date = new Date(t.transaction_initiation_date || t.transaction_updated_date || now);
    const existing = await PaypalTxn.findOne({ txnId: t.transaction_id });
    if (existing) {
      if (existing.grossCents !== grossCents || existing.feeCents !== feeCents || existing.status !== t.transaction_status) {
        await PaypalTxn.updateOne({ _id: existing._id }, { grossCents, feeCents, netCents: grossCents - feeCents, status: t.transaction_status });
      }
      // 5 Dec: a payment copied before payer names were kept gets them now
      const who = payerOf(r);
      if ((!existing.payerName && who.payerName) || (!existing.payerEmail && who.payerEmail)) {
        await PaypalTxn.updateOne({ _id: existing._id }, { payerName: existing.payerName || who.payerName, payerEmail: existing.payerEmail || who.payerEmail });
      }
      continue;
    }
    const invoice = findInvoice ? findInvoice(t.transaction_id, t.invoice_id) : null;
    const original = kind === 'refund' && t.paypal_reference_id ? await PaypalTxn.findOne({ txnId: t.paypal_reference_id }).lean() : null;
    const payer = r.payer_info || {};
    const c = classify({ t, kind, invoice, original, currency });
    const txnMonth = monthOf(date);
    const late = await closedFor(txnMonth); // its month was already closed: it waits in "To sort" (reopen the month to count it)
    const created = await PaypalTxn.create({
      txnId: t.transaction_id, date, month: txnMonth, eventCode: t.transaction_event_code || '', status: t.transaction_status,
      kind, currency, grossCents, feeCents, netCents: grossCents - feeCents,
      invoiceRef: t.invoice_id || '', invoiceId: (invoice && invoice.id) || '', recurringId: (invoice && invoice.recurringId) || '',
      refType: t.paypal_reference_id_type || '', refId: t.paypal_reference_id || '',
      payerKey: K.payerKey(payer.account_id || payer.email_address || ''),
      ...payerOf(r), // 5 Dec: payerName, payerEmail
      sortStatus: late ? 'to_sort' : c.sortStatus,
      sortNote: late ? `${c.sortNote} (arrived after the month was closed)` : c.sortNote,
      lateForClosedMonth: late
    });
    added += 1;
    if (await unlinkedCheck(created)) unlinked += 1; // 🔔 Item 36
    // 5 Dec: a payer ticked "Every time" is sorted the same way by itself (USD payments in open months only)
    const hint = !late && kind === 'payment' && c.sortStatus === 'to_sort' && currency === 'USD' && created.payerKey
      ? await PayerHint.findOne({ payerKey: created.payerKey, auto: true }).lean()
      : null;
    if (hint) {
      await sortLikeHint(created, hint);
      byPayer += 1;
      continue;
    }
    if (!late && c.sortStatus === 'auto_mine') autoMine += 1; else toSort += 1;
  }
  return { month, read: rows.length, added, autoMine, toSort, byPayer, unlinked };
};

// The daily run and the "Sync now" button: this month, plus last month during the first 5 days
const syncIncome = async ({ months, now = new Date() } = {}) => {
  const settings = await N.getSettings();
  if (!api.hasKeys()) {
    settings.incomeSyncNote = 'PayPal keys are missing on the server.';
    await settings.save();
    throw new OwnerError(503, settings.incomeSyncNote);
  }
  const cur = currentMonth(now);
  const cairoDay = Number(dayIn(now).slice(8, 10));
  const list = months && months.length ? months : (cairoDay <= 5 ? [addMonths(cur, -1), cur] : [cur]);
  const results = [];
  try {
    for (const m of list) results.push(await syncMonth(m, now));
    settings.incomeSyncedAt = now;
    settings.incomeSyncNote = `Read ${results.reduce((a, r) => a + r.read, 0)} PayPal record(s); ${results.reduce((a, r) => a + r.added, 0)} new.`;
  } catch (e) {
    settings.incomeSyncNote = e.message;
    await settings.save();
    throw e;
  }
  await settings.save();
  return { results, syncedAt: now, note: settings.incomeSyncNote };
};

// ---------- sorting one payment (4.3b) ----------
// The pre-filled choice: the same payer's last choice, else 10% with the PayPal fee paid by me
const hintToSuggestion = (hint) => ({
  sort: hint ? hint.sort : null,
  feePercent: hint ? hint.feeBp / 100 : 10,
  paypalFeeBy: hint ? hint.paypalFeeBy : 'me',
  label: hint ? hint.label : '',
  fromLastTime: !!hint,
  auto: !!(hint && hint.auto) // 5 Dec: "Every time" is on for this payer
});

const suggestionFor = async (txn) => hintToSuggestion(txn.payerKey ? await PayerHint.findOne({ payerKey: txn.payerKey }).lean() : null);

// Many at once (the income list): Map txn id → suggestion
const suggestionsFor = async (txns) => {
  const keys = [...new Set(txns.map((t) => t.payerKey).filter(Boolean))];
  const hints = keys.length ? await PayerHint.find({ payerKey: { $in: keys } }).lean() : [];
  const byKey = new Map(hints.map((h) => [h.payerKey, h]));
  return new Map(txns.map((t) => [String(t._id), hintToSuggestion(byKey.get(t.payerKey) || null)]));
};

const sortTxn = async ({ id, body = {}, req }) => {
  need(isId(id), 'Payment not found.', 404);
  const txn = await PaypalTxn.findById(id);
  need(!!txn, 'Payment not found.', 404);
  await assertOpen(txn.month);
  const sort = body.sort;
  need(sort === 'mine' || sort === 'others', 'Please choose Mine or For someone else.');

  let grossCents = txn.grossCents;
  let feeCents = txn.feeCents;
  if (txn.currency !== 'USD') {
    const g = parseMoney(body.usdGross);
    need(g !== null && g !== 0, `This payment was in ${txn.currency}: please type its USD amount.`);
    grossCents = txn.grossCents < 0 ? -Math.abs(g) : Math.abs(g); // same sign as the PayPal amount
    feeCents = parseMoney(body.usdFee) || 0;
    txn.usdGrossCents = grossCents;
    txn.usdFeeCents = feeCents;
  }

  // sorted before as "for someone else": that entry is replaced (only if nothing was paid out from it yet)
  if (txn.collectedFor) {
    const old = await CollectedFor.findById(txn.collectedFor);
    if (old && !old.voidedAt) {
      need(!(old.paidOut || []).length, 'Money was already paid out from this one, so it cannot be sorted again.', 409);
      old.voidedAt = new Date();
      old.voidReason = 'Sorted again';
      await old.save();
    }
    txn.collectedFor = null;
  }

  let feeBp = 1000;
  let paypalFeeBy = 'me';
  const label = textIn(body.label, 80);
  if (sort === 'others') {
    // a refund for someone else comes out of what is held for them (no fee for me)
    feeBp = txn.kind === 'refund' ? 0 : percentIn(body.feePercent === undefined ? 10 : body.feePercent, 'My fee');
    paypalFeeBy = txn.kind === 'refund' ? 'them' : (body.paypalFeeBy === 'them' ? 'them' : 'me');
    const shares = O.collectedShares({ grossCents, paypalFeeCents: feeCents, feeBp, paypalFeeBy });
    const cf = await CollectedFor.create({
      source: 'paypal', paypalTxn: txn._id, date: txn.date, month: txn.month, label, feeBp, paypalFeeBy,
      grossCents, paypalFeeCents: feeCents, myShareCents: shares.myShareCents, theirShareCents: shares.theirShareCents
    });
    txn.collectedFor = cf._id;
  }
  txn.sortStatus = sort;
  txn.sortedAt = new Date();
  txn.autoSorted = false; // 5 Dec: sorted by hand
  await txn.save();
  let everyTime = {}; // 5 Dec: for the owner log
  let alsoSorted = 0;
  if (txn.payerKey && txn.kind === 'payment') {
    // 5 Dec: the "Every time" tick (sent only for a USD payment from a known payer); not sent = left as it was
    const before = await PayerHint.findOne({ payerKey: txn.payerKey }).lean();
    const update = { sort, feeBp, paypalFeeBy, label };
    if (body.auto !== undefined) update.auto = body.auto === true || body.auto === 'true';
    await PayerHint.updateOne({ payerKey: txn.payerKey }, update, { upsert: true });
    if (update.auto === true) everyTime = { auto: true };
    else if (update.auto === false && before && before.auto) everyTime = { autoOff: true };
    if (update.auto === true) alsoSorted = await sortWaitingLike(txn, req);
  }
  await N.audit('paypal-sorted', { req, detail: { txn: String(txn._id), sort, feeBp, paypalFeeBy, ...everyTime, ...(alsoSorted ? { alsoSorted } : {}) } });
  return { txn, alsoSorted }; // 5 Dec: alsoSorted = this payer's waiting payments sorted the same way (was: the payment only)
};

// 5 Dec: "Every time" just ticked: this payer's other USD payments still waiting in "To sort" (open months, not late)
// are sorted the same way at once
const sortWaitingLike = async (txn, req) => {
  const hint = await PayerHint.findOne({ payerKey: txn.payerKey }).lean();
  const waiting = await PaypalTxn.find({
    payerKey: txn.payerKey, sortStatus: 'to_sort', kind: 'payment', currency: 'USD', lateForClosedMonth: { $ne: true }, _id: { $ne: txn._id }
  });
  let n = 0;
  for (const w of waiting) {
    if (await isClosed(w.month)) continue;
    await sortLikeHint(w, hint, req);
    n += 1;
  }
  return n;
};

module.exports = { kindOf, classify, syncMonth, syncIncome, suggestionFor, suggestionsFor, sortTxn, _setApi, _setAlert };
