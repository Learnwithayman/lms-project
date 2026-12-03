const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): a closed month. Its numbers are frozen here; open months are worked out live.
const ownerMonthSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, unique: true },
    closedAt: { type: Date, default: null },
    numbers: { type: mongoose.Schema.Types.Mixed, default: null },
    reopenedAt: { type: Date, default: null },
    reopenReason: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('OwnerMonth', ownerMonthSchema, 'owner_months');
