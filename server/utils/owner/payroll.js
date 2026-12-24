// 💼 Item 10 (3 Dec 2026): teacher payroll for the Owner Dashboard: owed, paid, outstanding.
// Owed = the monthly slip (PayrollHistory, made on the 1st) when there is one; otherwise a live estimate with the
// same rules as utils/payrollCron.js (completed classes × hourly rate + adjustments, server month = UTC).
// Q3: Ayman's own teacher account is left out of payroll (his owner's pay covers his teaching); its hours are shown
// for information only. Nothing here changes the LMS payroll page or the WhatsApp slips.

const mongoose = require('mongoose');
const User = require('../../models/User');
const ClassSession = require('../../models/ClassSession');
const PayrollHistory = require('../../models/PayrollHistory');
const PayrollPayment = require('../../models/owner/PayrollPayment');
const { centsFromNumber, divRound, sum } = require('./money');
const { monthLabel, utcMonthRange } = require('./time');
const { realClassesOnly } = require('../freshStart'); // 🌱 Item 47 step 2

// Q3: the teacher account saved in Settings, else the teacher named "Ayman"
const myTeacherId = async (settings) => {
  if (settings && settings.myTeacherId) return String(settings.myTeacherId);
  const t = await User.findOne({ role: { $regex: /teacher/i }, name: { $regex: /^\s*ayman\s*$/i } }).select('_id').lean();
  return t ? String(t._id) : null;
};

const liveOwed = async (month, teachers) => {
  const { start, end } = utcMonthRange(month);
  const rows = await ClassSession.aggregate([
    { $match: { status: 'completed', startTime: { $gte: start, $lt: end }, ...(await realClassesOnly()) } }, // 🌱 without the made-up test student
    { $group: { _id: '$teacher', minutes: { $sum: { $ifNull: ['$durationMinutes', 0] } } } }
  ]);
  const minutesBy = new Map(rows.map((r) => [String(r._id), r.minutes || 0]));
  const out = new Map();
  for (const t of teachers) {
    const id = String(t._id);
    const minutes = minutesBy.get(id) || 0;
    const rateCents = centsFromNumber(t.hourlyRate || 3.0);
    const baseCents = Number(divRound(BigInt(Math.round(minutes)) * BigInt(rateCents), 60n));
    const adjCents = sum((t.adjustments || []).filter((a) => {
      const d = new Date(a.date);
      return d >= start && d < end;
    }), (a) => centsFromNumber(a.amount));
    out.set(id, { minutes, owedCents: baseCents + adjCents });
  }
  return out;
};

const payrollForMonth = async (month, settings) => {
  const teachers = await User.find({ role: { $regex: /teacher/i } }).select('name hourlyRate adjustments').lean();
  const mine = await myTeacherId(settings);
  const slips = await PayrollHistory.find({ month: monthLabel(month) }).lean();
  const slipBy = new Map(slips.map((h) => [String(h.teacherId), h]));
  const live = await liveOwed(month, teachers);
  const payments = await PayrollPayment.find({ month, voidedAt: null }).lean();
  const paidBy = new Map();
  payments.forEach((p) => paidBy.set(String(p.teacher), (paidBy.get(String(p.teacher)) || 0) + p.amountCents));

  const ids = new Set([...teachers.map((t) => String(t._id)), ...slipBy.keys(), ...paidBy.keys()]);
  const nameBy = new Map(teachers.map((t) => [String(t._id), (t.name || '').trim()]));
  const rows = [];
  for (const id of ids) {
    const slip = slipBy.get(id);
    const est = live.get(id) || { minutes: 0, owedCents: 0 };
    const owedCents = slip ? centsFromNumber(slip.finalEarnings) : est.owedCents;
    const hours = slip ? Number(slip.totalHours) || 0 : Math.round((est.minutes / 60) * 100) / 100;
    const paidCents = paidBy.get(id) || 0;
    if (!owedCents && !paidCents && !hours) continue;
    rows.push({
      teacherId: id,
      name: nameBy.get(id) || (slip && (slip.name || '').trim()) || 'Teacher (deleted)',
      hours,
      owedCents,
      paidCents,
      outstandingCents: owedCents - paidCents,
      source: slip ? 'slip' : 'estimate',
      isMine: !!mine && id === mine
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  const counted = rows.filter((r) => !r.isMine);
  return {
    teachers: counted,
    myTeaching: rows.find((r) => r.isMine) || null,
    owedCents: sum(counted, (r) => r.owedCents),
    paidCents: sum(counted, (r) => r.paidCents),
    outstandingCents: sum(counted, (r) => r.outstandingCents)
  };
};

const isTeacher = async (id) => mongoose.Types.ObjectId.isValid(String(id)) && !!(await User.exists({ _id: id, role: { $regex: /teacher/i } }));

module.exports = { myTeacherId, payrollForMonth, isTeacher };
