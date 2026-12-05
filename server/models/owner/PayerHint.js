const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): the last choice made for money from the same payer (scrambled payer code only).
// 5 Dec (Ayman chose A, "Remember each payer"): auto = "every time": this payer's next payments are sorted the same way.
const payerHintSchema = new mongoose.Schema(
  {
    payerKey: { type: String, required: true, unique: true },
    sort: { type: String, enum: ['mine', 'others'], required: true },
    feeBp: { type: Number, default: 1000 },
    paypalFeeBy: { type: String, enum: ['me', 'them'], default: 'me' },
    label: { type: String, default: '' },
    auto: { type: Boolean, default: false }                  // 5 Dec: the "Every time" tick in the sort window
  },
  { timestamps: true }
);

module.exports = mongoose.model('PayerHint', payerHintSchema, 'owner_payer_hints');
