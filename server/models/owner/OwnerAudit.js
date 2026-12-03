const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): the owner log. Every owner login, failed try and change is written here.
const ownerAuditSchema = new mongoose.Schema(
  {
    action: { type: String, required: true },           // e.g. login, login-failed, expense-added, month-closed
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    detail: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: { type: String, default: '' }
  },
  { timestamps: true }
);
ownerAuditSchema.index({ createdAt: -1 });

module.exports = mongoose.model('OwnerAudit', ownerAuditSchema, 'owner_audit');
