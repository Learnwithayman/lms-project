const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): money collected for someone else (4.3b). Only myShareCents counts as business income
// ("Collection fees"); theirShareCents is held for them until it is paid out.
const collectedForSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ['paypal', 'other'], required: true },
    paypalTxn: { type: mongoose.Schema.Types.ObjectId, ref: 'PaypalTxn', default: null },
    otherIncome: { type: mongoose.Schema.Types.ObjectId, ref: 'OtherIncome', default: null },
    date: { type: Date, required: true },
    month: { type: String, required: true, index: true },
    label: { type: String, default: '' },                   // who it is for (short, optional)
    feeBp: { type: Number, required: true },                // my fee, basis points (1000 = 10%)
    paypalFeeBy: { type: String, enum: ['me', 'them'], required: true },
    grossCents: { type: Number, required: true },
    paypalFeeCents: { type: Number, default: 0 },
    myShareCents: { type: Number, required: true },
    theirShareCents: { type: Number, required: true },
    paidOut: [{
      amountCents: { type: Number, required: true },
      date: { type: Date, required: true },
      method: { type: String, default: '' },
      note: { type: String, default: '' },
      at: { type: Date, default: Date.now }
    }],
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('CollectedFor', collectedForSchema, 'owner_collected_for');
