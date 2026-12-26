// 🔗 ROW 51 (26 Dec 2026): a teacher's "free spots" link (view only)
// One link per teacher per length (30 or 60 minutes). It never expires; "New link" turns the old one off and makes a
// new one. The key itself is kept (not only a hash, as the sign-in links do) so the admin can copy the SAME link again
// from Teacher hours: the page behind it only shows free times, never a name of a student, and books nothing.
const mongoose = require('mongoose');

const freeTimesLinkSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  minutes: { type: Number, enum: [30, 60], required: true },
  active: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  lastOpenedAt: { type: Date, default: null }
}, { timestamps: true });

freeTimesLinkSchema.index({ teacher: 1, minutes: 1, active: 1 });

module.exports = mongoose.model('FreeTimesLink', freeTimesLinkSchema);
