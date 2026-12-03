const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): Owner Dashboard settings (one record, key 'main'). Amounts in cents (USD).
const ownerSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'main' },
    ownerPayCents: { type: Number, default: 0 },        // the fixed owner's pay a month
    bufferStartCents: { type: Number, default: 0 },     // buffer at the start of startMonth
    startMonth: { type: String, default: '' },          // 'YYYY-MM': first month the buffer is tracked
    myTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // Q3: Ayman's own teacher account (left out of payroll)
    codeTarget: { type: String, default: '' },          // Q2b: private WhatsApp group for owner codes ('' → OWNER_WHATSAPP_TARGET)
    lastRateScaled: { type: Number, default: 0 },       // last EGP rate used (rate × 10,000), pre-fills the rate box
    categories: { type: [String], default: ['Software and tools', 'Marketing', 'Phone and internet', 'Equipment', 'Bank and fees', 'Other'] },
    incomeSyncedAt: { type: Date, default: null },
    incomeSyncNote: { type: String, default: '' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('OwnerSettings', ownerSettingsSchema, 'owner_settings');
