const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): one WhatsApp code request (owner login, a change of the code group, or 4 Dec: setting the password).
// Only a scrambled copy of the code is saved. A code lasts 5 minutes, works once and allows 5 tries.
const ownerLoginCodeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    purpose: { type: String, enum: ['login', 'code-group', 'set-password'], default: 'login' },
    target: { type: String, default: '' },              // for 'code-group': the new group link being tested
    codeHash: { type: String, default: '' },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    usedAt: { type: Date, default: null },
    sent: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = mongoose.model('OwnerLoginCode', ownerLoginCodeSchema, 'owner_login_codes');
