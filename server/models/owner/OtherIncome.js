const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): income outside PayPal (bank, cash…). Never deleted: a mistake is voided with a reason.
const otherIncomeSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    month: { type: String, required: true, index: true },
    note: { type: String, default: '' },
    currency: { type: String, enum: ['USD', 'EGP'], default: 'USD' },
    amountCents: { type: Number, required: true },          // in its own currency
    rateScaled: { type: Number, default: 0 },               // EGP for 1 USD × 10,000 (EGP only)
    usdCents: { type: Number, required: true },
    sort: { type: String, enum: ['mine', 'others'], default: 'mine' },
    collectedFor: { type: mongoose.Schema.Types.ObjectId, ref: 'CollectedFor', default: null },
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('OtherIncome', otherIncomeSchema, 'owner_other_income');
