// 💼 Item 10 (3 Dec 2026): teacher pay actually paid (owed comes from the LMS payroll), and the owner's pay and
// bonuses. Q5: never below zero: a pay or bonus above what is available needs "Record anyway" and flags the month.

const crypto = require('crypto');
const PayrollPayment = require('../../models/owner/PayrollPayment');
const OwnerPayout = require('../../models/owner/OwnerPayout');
const N = require('../../utils/owner/notify');
const B = require('../../utils/owner/budgetLink');
const V = require('../../utils/owner/monthView');
const O = require('../../utils/owner/ownerMath');
const { payrollForMonth, myTeacherId, isTeacher } = require('../../utils/owner/payroll');
const { formatUsd } = require('../../utils/owner/money');
const { currentMonth, compareMonths } = require('../../utils/owner/time');
const { OwnerError, need, isId, amountIn, monthIn, dayIn, textIn, reasonIn } = require('../../utils/owner/errors');
const { bodyOf, monthFrom, notFuture, payoutOut } = require('./common');

const paymentOut = (p) => ({
  id: String(p._id),
  teacherId: String((p.teacher && p.teacher._id) || p.teacher),
  teacherName: (p.teacher && p.teacher.name ? p.teacher.name : '').trim(),
  month: p.month,
  amountCents: p.amountCents,
  date: p.date,
  method: p.method,
  note: p.note,
  voided: !!p.voidedAt,
  voidReason: p.voidReason || ''
});

// ---------- teacher payroll ----------
// GET /api/owner/payroll?month=YYYY-MM: owed / paid / outstanding per teacher (without Ayman's own teacher account)
const listPayroll = async (req, res) => {
  const month = monthFrom(req);
  const settings = await N.getSettings();
  const [payroll, payments, closed] = await Promise.all([
    payrollForMonth(month, settings),
    PayrollPayment.find({ month }).sort({ date: -1, createdAt: -1 }).populate('teacher', 'name').lean(),
    V.isClosed(month)
  ]);
  res.json({ month, closed, ...payroll, payments: payments.map(paymentOut) });
};

// POST /api/owner/payroll/payments {teacherId, month, amount, date, method, note}: paid all or part
// (allowed in a closed month too: paying a teacher does not change that month's profit, which counts what is owed)
const addPayrollPayment = async (req, res) => {
  const b = bodyOf(req);
  need(isId(b.teacherId) && await isTeacher(b.teacherId), 'Please choose a teacher.');
  const settings = await N.getSettings();
  const mine = await myTeacherId(settings);
  need(String(b.teacherId) !== String(mine), "Your own teacher account is covered by the owner's pay, so it is not paid here.");
  const month = monthIn(String(b.month || ''), 'Payroll month');
  notFuture(month);
  const amountCents = amountIn(b.amount);
  const p = await PayrollPayment.create({ teacher: b.teacherId, month, amountCents, date: dayIn(b.date), method: textIn(b.method, 60), note: textIn(b.note, 200) });
  const payroll = await payrollForMonth(month, settings);
  const row = payroll.teachers.find((t) => t.teacherId === String(b.teacherId)) || null;
  await N.audit('payroll-paid', { req, detail: { id: String(p._id), teacher: String(b.teacherId), month, amountCents } });
  res.status(201).json({
    message: row && row.outstandingCents < 0 ? `Saved. This is ${formatUsd(-row.outstandingCents)} more than what is owed for ${month}.` : 'Saved.',
    payment: paymentOut(p.toObject()),
    row
  });
};

// POST /api/owner/payroll/payments/:id/void {reason}
const voidPayrollPayment = async (req, res) => {
  need(isId(req.params.id), 'Not found.', 404);
  const reason = reasonIn(bodyOf(req).reason);
  const p = await PayrollPayment.findById(req.params.id);
  need(!!p, 'Not found.', 404);
  need(!p.voidedAt, 'This payment is already voided.', 409);
  p.voidedAt = new Date();
  p.voidReason = reason;
  await p.save();
  await N.audit('payroll-payment-voided', { req, detail: { id: String(p._id), teacher: String(p.teacher), month: p.month, amountCents: p.amountCents, reason } });
  res.json({ message: 'Voided.' });
};

// ---------- owner's pay and bonuses ----------
// GET /api/owner/payouts?month=YYYY-MM (all months when no month is given; newest first)
const listPayouts = async (req, res) => {
  const q = req.query.month ? { month: monthIn(String(req.query.month)) } : {};
  const items = await OwnerPayout.find(q).sort({ paidAt: -1, createdAt: -1 }).limit(300).lean();
  res.json({ items: items.map(payoutOut), link: { on: B.isOn(), tries: B.TRIES } });
};

// POST /api/owner/payouts {kind: 'owner_pay'|'bonus', month, amount, date, note, confirmOver}
// Phase 4 (6 Dec): saved first, then sent to the personal budget app (utils/owner/budgetLink.js). Without the link on
// Render its delivery status stays "not sent", and it is sent once the link is set up.
const addPayout = async (req, res) => {
  const b = bodyOf(req);
  const kind = ['owner_pay', 'bonus'].includes(b.kind) ? b.kind : null;
  need(!!kind, "Please choose owner's pay or bonus.");
  const settings = await N.getSettings();
  need(!!settings.startMonth, 'Please set the start month and the starting buffer in Settings first.', 409, { code: 'NO_BUFFER' });
  const month = b.month ? monthIn(String(b.month)) : currentMonth();
  need(compareMonths(month, settings.startMonth) >= 0, `The buffer starts in ${settings.startMonth}: please choose that month or a later one.`);
  notFuture(month);
  await V.assertOpen(month);
  const amountCents = amountIn(b.amount);

  const chain = await V.bufferChain(settings, month);
  const available = chain.get(month).availableCents;
  const check = O.checkPayout({ amountCents, available, confirmOver: b.confirmOver === true });
  if (!check.allowed) {
    throw new OwnerError(409, `Only ${formatUsd(Math.max(0, available))} is available in ${month} without the buffer going below zero. To record ${formatUsd(amountCents)} anyway, tick "Record anyway" (the month will be flagged).`, {
      code: 'OVER_AVAILABLE',
      data: { availableCents: Math.max(0, available), overByCents: check.overByCents }
    });
  }
  const linked = B.isOn();
  const payout = await OwnerPayout.create({
    kind, month, amountCents, currency: 'USD', paidAt: dayIn(b.date), note: textIn(b.note, 200),
    eventId: crypto.randomUUID(), overAvailable: check.over,
    delivery: linked ? { status: 'waiting', nextAttemptAt: new Date() } : { status: 'not_sent' }
  });
  await N.audit(kind === 'bonus' ? 'bonus-recorded' : 'owner-pay-recorded', { req, detail: { id: String(payout._id), month, amountCents, overAvailable: check.over } });
  if (linked) B.deliverSoon();
  res.status(201).json({
    message: check.over ? 'Saved above what was available. The month is flagged.' : 'Saved.',
    payout: payoutOut(payout.toObject())
  });
};

// POST /api/owner/payouts/:id/void {reason}
const voidPayout = async (req, res) => {
  need(isId(req.params.id), 'Not found.', 404);
  const reason = reasonIn(bodyOf(req).reason);
  const p = await OwnerPayout.findById(req.params.id);
  need(!!p, 'Not found.', 404);
  need(!p.voidedAt, 'This one is already voided.', 409);
  await V.assertOpen(p.month);
  need(!p.delivery || p.delivery.status !== 'delivered', 'This was already sent to your personal app, so it cannot be voided here.', 409);
  // Phase 4: never while it is being sent (it could arrive anyway), checked again in the same step as the void
  const busyText = 'This is being sent to your personal app right now. Please try again in a minute.';
  need(!B.isSending(p), busyText, 409);
  const done = await OwnerPayout.updateOne(
    { _id: p._id, voidedAt: null, 'delivery.status': { $ne: 'delivered' }, ...B.notSending() },
    { $set: { voidedAt: new Date(), voidReason: reason } }
  );
  if (done.modifiedCount !== 1) {
    const now = await OwnerPayout.findById(p._id).lean();
    need(!(now && now.delivery && now.delivery.status === 'delivered'), 'This was already sent to your personal app, so it cannot be voided here.', 409);
    need(false, busyText, 409);
  }
  await N.audit('payout-voided', { req, detail: { id: String(p._id), kind: p.kind, month: p.month, amountCents: p.amountCents, reason } });
  res.json({ message: 'Voided.' });
};

// POST /api/owner/payouts/:id/resend (Phase 4, "Send again"): only one that failed to arrive after all its tries.
// It starts over: sent at once, then the same tries again. Allowed in a closed month (sending changes no numbers).
const resendPayout = async (req, res) => {
  need(isId(req.params.id), 'Not found.', 404);
  need(B.isOn(), 'The link to your budget app is not set up on Render yet, so nothing can be sent.', 409);
  const p = await OwnerPayout.findOneAndUpdate(
    { _id: req.params.id, voidedAt: null, 'delivery.status': 'failed' },
    { $set: { 'delivery.status': 'waiting', 'delivery.attempts': 0, 'delivery.nextAttemptAt': new Date(), 'delivery.lastError': '' } },
    { new: true }
  ).lean();
  need(!!p, 'Only one that failed to arrive can be sent again.', 409);
  await N.audit('payout-send-again', { req, detail: { id: String(p._id), kind: p.kind, month: p.month, amountCents: p.amountCents } });
  B.deliverSoon();
  res.json({ message: 'Sending it again.', payout: payoutOut(p) });
};

module.exports = { listPayroll, addPayrollPayment, voidPayrollPayment, listPayouts, addPayout, voidPayout, resendPayout };
