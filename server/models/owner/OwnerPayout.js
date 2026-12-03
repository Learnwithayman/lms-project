const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): the owner's pay or a bonus, recorded as paid. eventId is the unique ID the budget app
// uses so a retry never creates a second income (the link itself comes in Phase 4).
const ownerPayoutSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['owner_pay', 'bonus'], required: true },
    month: { type: String, required: true, index: true },
    amountCents: { type: Number, required: true },
    currency: { type: String, default: 'USD' },
    paidAt: { type: Date, required: true },
    note: { type: String, default: '' },
    eventId: { type: String, required: true, unique: true },
    overAvailable: { type: Boolean, default: false },       // Q5: recorded above what was available (confirmed)
    delivery: {
      status: { type: String, enum: ['not_sent', 'waiting', 'delivered', 'failed'], default: 'not_sent' },
      attempts: { type: Number, default: 0 },
      lastAttemptAt: { type: Date, default: null },
      nextAttemptAt: { type: Date, default: null },
      lastError: { type: String, default: '' },
      deliveredAt: { type: Date, default: null }
    },
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('OwnerPayout', ownerPayoutSchema, 'owner_payouts');
