const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): wrong owner logins. 5 wrong tries (password or code) within 15 minutes lock the
// owner login for 15 minutes.
const ownerGuardSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'login' },
    fails: { type: [Date], default: [] },
    lockedUntil: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model('OwnerGuard', ownerGuardSchema, 'owner_guard');
