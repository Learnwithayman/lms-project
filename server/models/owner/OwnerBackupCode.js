const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): the 10 one-time backup codes (for days when the phone or MacroDroid is down).
// Only scrambled copies are saved; the codes themselves are shown once, by scripts/createOwner.js.
const ownerBackupCodeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    codeHash: { type: String, required: true },
    usedAt: { type: Date, default: null }
  },
  { timestamps: true }
);
ownerBackupCodeSchema.index({ user: 1, codeHash: 1 }, { unique: true });

module.exports = mongoose.model('OwnerBackupCode', ownerBackupCodeSchema, 'owner_backup_codes');
