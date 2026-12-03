const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): money actually paid to a teacher for a month (the LMS only knew what was owed).
const payrollPaymentSchema = new mongoose.Schema(
  {
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true, index: true },   // the payroll month it pays
    amountCents: { type: Number, required: true },
    date: { type: Date, required: true },
    method: { type: String, default: '' },
    note: { type: String, default: '' },
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('PayrollPayment', payrollPaymentSchema, 'owner_payroll_payments');
