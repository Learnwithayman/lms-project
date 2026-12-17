// 💼 Item 10 (3 Dec 2026): the month view, the 12-month charts, Settings, closing a month, and the owner log.

const User = require('../../models/User');
const OwnerMonth = require('../../models/owner/OwnerMonth');
const OwnerAudit = require('../../models/owner/OwnerAudit');
const OwnerPayout = require('../../models/owner/OwnerPayout');
const PaypalTxn = require('../../models/owner/PaypalTxn');
const N = require('../../utils/owner/notify');
const B = require('../../utils/owner/budgetLink');
const V = require('../../utils/owner/monthView');
const { payrollForMonth, myTeacherId, isTeacher } = require('../../utils/owner/payroll');
const { parseMoney, rateText, formatUsd } = require('../../utils/owner/money');
const { currentMonth, compareMonths, monthsFromTo, addMonths } = require('../../utils/owner/time');
const { need, monthIn, textIn, reasonIn } = require('../../utils/owner/errors');
const { bodyOf, monthFrom, payoutOut } = require('./common');

// ---------- month view ----------
// GET /api/owner/summary?month=YYYY-MM (default: this month, Cairo time)
const summary = async (req, res) => {
  const month = monthFrom(req);
  const settings = await N.getSettings();
  const view = await V.monthSummary(month, settings);
  const [payroll, payouts, held, lateCount] = await Promise.all([
    payrollForMonth(month, settings),
    OwnerPayout.find({ month }).sort({ paidAt: 1 }).lean(),
    V.heldForOthers(),
    PaypalTxn.countDocuments({ month, lateForClosedMonth: true, sortStatus: 'to_sort' })
  ]);
  const f = view.figures;
  const notes = [];
  if (f.toSortCount) notes.push(`${f.toSortCount} PayPal payment(s) still need sorting (${formatUsd(f.toSortGrossCents || 0)}).`);
  if (lateCount) notes.push(`${lateCount} PayPal payment(s) arrived after this month was closed. Reopen the month to count them.`);
  if (f.overAvailable) notes.push("Owner's pay or a bonus was recorded above what was available this month.");
  if (view.buffer.tracked && view.buffer.belowZero) notes.push('The buffer is below zero at the end of this month.');
  if (payroll.outstandingCents > 0) notes.push(`Teacher pay still to pay: ${formatUsd(payroll.outstandingCents)}.`);
  res.json({
    ...view,
    closed: !!f.closed,
    payroll,
    payouts: payouts.map(payoutOut),
    budgetLink: { on: B.isOn() }, // Phase 4: whether pay and bonuses are sent to the personal budget app
    heldForOthersCents: held.leftCents,
    income: { syncedAt: settings.incomeSyncedAt, note: settings.incomeSyncNote, lateCount },
    notes
  });
};

// GET /api/owner/history?months=12 (chart series, oldest first)
const history = async (req, res) => {
  const n = Math.min(36, Math.max(1, Number(req.query.months) || 12));
  const settings = await N.getSettings();
  res.json({ months: await V.history(settings, n) });
};

// ---------- Settings ----------
const maskLink = (link) => {
  const m = /chat\.whatsapp\.com\/([A-Za-z0-9]+)/.exec(link || '');
  return m ? `https://chat.whatsapp.com/${m[1].slice(0, 3)}…${m[1].slice(-3)}` : '';
};

const settingsOut = async (s) => {
  const teachers = await User.find({ role: { $regex: /teacher/i } }).select('name').sort({ name: 1 }).lean();
  const mine = await myTeacherId(s);
  const { target, from } = N.codeTargetOf(s); // 4 Dec: the group saved here, else Render, else the admin group
  return {
    ownerPayCents: s.ownerPayCents,
    bufferStartCents: s.bufferStartCents,
    startMonth: s.startMonth,
    myTeacherId: mine,
    myTeacherFound: !s.myTeacherId && !!mine, // found by the name "Ayman", not chosen yet
    teachers: teachers.map((t) => ({ id: String(t._id), name: (t.name || '').trim() })),
    categories: s.categories,
    lastRate: rateText(s.lastRateScaled),
    codeGroup: { set: !!target, from, link: maskLink(target) },
    incomeSyncedAt: s.incomeSyncedAt,
    incomeSyncNote: s.incomeSyncNote,
    budgetAppUrl: B.isOn() ? B.configOf().url : '' // 17 Dec: the "My Money" button in the top bar (empty: no button)
  };
};

// GET /api/owner/settings
const getSettings = async (req, res) => {
  res.json(await settingsOut(await N.getSettings()));
};

const snapshot = (s) => ({
  ownerPayCents: s.ownerPayCents,
  bufferStartCents: s.bufferStartCents,
  startMonth: s.startMonth,
  myTeacherId: s.myTeacherId ? String(s.myTeacherId) : null,
  categories: [...(s.categories || [])]
});

// PUT /api/owner/settings {ownerPay, bufferStart, startMonth, myTeacherId, categories} (any of them)
const updateSettings = async (req, res) => {
  const b = bodyOf(req);
  const s = await N.getSettings();
  const before = snapshot(s);
  if (b.ownerPay !== undefined) {
    const cents = parseMoney(b.ownerPay);
    need(cents !== null && cents >= 0, "Owner's pay: please type a number, for example 1500.");
    s.ownerPayCents = cents;
  }
  if (b.bufferStart !== undefined) {
    const cents = parseMoney(b.bufferStart);
    need(cents !== null && cents >= 0, 'Starting buffer: please type a number (0 or more).');
    s.bufferStartCents = cents;
  }
  if (b.startMonth !== undefined) {
    const m = String(b.startMonth || '').trim();
    if (m) {
      monthIn(m, 'Start month');
      need(compareMonths(m, currentMonth()) <= 0, 'The start month cannot be in the future.');
    }
    s.startMonth = m;
  }
  if (b.myTeacherId !== undefined) {
    if (!b.myTeacherId) {
      s.myTeacherId = null;
    } else {
      need(await isTeacher(b.myTeacherId), 'Please choose one of the teacher accounts.');
      s.myTeacherId = b.myTeacherId;
    }
  }
  if (b.categories !== undefined) {
    need(Array.isArray(b.categories), 'Categories must be a list.');
    const seen = new Set();
    const list = [];
    b.categories.forEach((c) => {
      const name = textIn(c, 40);
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        list.push(name);
      }
    });
    need(list.length >= 1 && list.length <= 30, 'Please keep between 1 and 30 categories.');
    s.categories = list;
  }
  await s.save();
  const after = snapshot(s);
  const changed = Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (changed.length) {
    const pick = (o) => Object.fromEntries(changed.map((k) => [k, o[k]]));
    await N.audit('settings-changed', { req, detail: { before: pick(before), after: pick(after) } });
  }
  res.json(await settingsOut(s));
};

// ---------- closing a month ----------
// POST /api/owner/months/:month/close
// Only a finished month, with no PayPal payment left to sort, and in order (the buffer runs from month to month).
// Its numbers are frozen; later changes need a reopen with a reason.
const closeMonth = async (req, res) => {
  const month = monthIn(req.params.month);
  need(compareMonths(month, currentMonth()) < 0, 'Only a finished month can be closed.');
  need(!(await V.isClosed(month)), `${month} is already closed.`, 409);
  const settings = await N.getSettings();
  if (settings.startMonth && compareMonths(month, settings.startMonth) > 0) {
    const earlier = monthsFromTo(settings.startMonth, addMonths(month, -1));
    const done = await OwnerMonth.find({ month: { $in: earlier }, closedAt: { $ne: null } }).select('month').lean();
    const doneSet = new Set(done.map((m) => m.month));
    const open = earlier.filter((m) => !doneSet.has(m));
    need(!open.length, `Please close ${open[0]} first (months are closed in order).`, 409, { code: 'EARLIER_OPEN' });
  }
  const toSort = await PaypalTxn.countDocuments({ month, sortStatus: 'to_sort' });
  need(!toSort, `${toSort} PayPal payment(s) in ${month} still need sorting.`, 409, { code: 'TO_SORT' });

  const memo = new Map();
  const f = await V.figures(month, settings, memo);
  const chain = await V.bufferChain(settings, month, memo);
  const b = chain.get(month);
  const { closed, closedAt, month: m, ...rest } = f; // eslint-disable-line no-unused-vars
  const numbers = { ...rest, bufferStartCents: b ? b.bufferStartCents : null, bufferEndCents: b ? b.bufferEndCents : null };
  await OwnerMonth.updateOne({ month }, { $set: { closedAt: new Date(), numbers } }, { upsert: true });
  await N.audit('month-closed', { req, detail: { month, profitCents: numbers.profitCents, bufferEndCents: numbers.bufferEndCents } });
  res.json({ message: `${month} is closed.`, month, numbers });
};

// POST /api/owner/months/:month/reopen {reason}: only the latest closed month (so the buffer stays in step)
const reopenMonth = async (req, res) => {
  const month = monthIn(req.params.month);
  const reason = reasonIn(bodyOf(req).reason);
  const rec = await OwnerMonth.findOne({ month, closedAt: { $ne: null } });
  need(!!rec, `${month} is not closed.`, 409);
  const later = await OwnerMonth.findOne({ month: { $gt: month }, closedAt: { $ne: null } }).sort({ month: -1 }).lean();
  need(!later, `Please reopen ${later ? later.month : ''} first (the latest closed month is reopened first).`, 409, { code: 'LATER_CLOSED' });
  const frozen = rec.numbers;
  rec.closedAt = null;
  rec.numbers = null;
  rec.reopenedAt = new Date();
  rec.reopenReason = reason;
  await rec.save();
  await N.audit('month-reopened', { req, detail: { month, reason, frozen } });
  res.json({ message: `${month} is open again.` });
};

// ---------- owner log ----------
// GET /api/owner/audit?limit=100&before=ISO-date
const auditLog = async (req, res) => {
  const limit = Math.min(300, Math.max(1, Number(req.query.limit) || 100));
  const q = {};
  if (req.query.before) {
    const d = new Date(String(req.query.before));
    need(!Number.isNaN(d.getTime()), '"before" must be a date.');
    q.createdAt = { $lt: d };
  }
  const items = await OwnerAudit.find(q).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ items: items.map((a) => ({ id: String(a._id), action: a.action, detail: a.detail, ip: a.ip, at: a.createdAt })) });
};

module.exports = { summary, history, getSettings, updateSettings, closeMonth, reopenMonth, auditLog };
