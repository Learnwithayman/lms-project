const mongoose = require('mongoose');

// 📤 Row 48 (24 Dec 2026): the Facebook Page + Instagram account the certificates are posted to.
// Made by the admin's "Connect Facebook + Instagram" button (no key is ever typed or pasted by anyone).
// One row only. The Page key never expires (it comes from a 60-day login key); it is stored ENCRYPTED.
const metaConnectionSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  pageId: { type: String, default: '' },
  pageName: { type: String, default: '' },
  igUserId: { type: String, default: '' },
  igUsername: { type: String, default: '' },
  pageTokenEnc: { type: String, default: '' }, // AES-256-GCM (utils/metaPost.js)
  connectedAt: { type: Date, default: null },
  connectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

module.exports = mongoose.model('MetaConnection', metaConnectionSchema);
