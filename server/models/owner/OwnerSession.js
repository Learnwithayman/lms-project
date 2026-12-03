const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): one owner login. Ends after 15 minutes of no use or 8 hours at most, or on Log out.
const ownerSessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lastSeenAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    endReason: { type: String, default: '' },           // logout / idle / max
    via: { type: String, default: 'whatsapp' },          // whatsapp / backup
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('OwnerSession', ownerSessionSchema, 'owner_sessions');
