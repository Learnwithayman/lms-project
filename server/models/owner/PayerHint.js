const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): the last choice made for money from the same payer (scrambled payer code only).
const payerHintSchema = new mongoose.Schema(
  {
    payerKey: { type: String, required: true, unique: true },
    sort: { type: String, enum: ['mine', 'others'], required: true },
    feeBp: { type: Number, default: 1000 },
    paypalFeeBy: { type: String, enum: ['me', 'them'], default: 'me' },
    label: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('PayerHint', payerHintSchema, 'owner_payer_hints');
