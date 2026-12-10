const mongoose = require('mongoose');

// 🎁 ITEM 23 (11 Dec 2026): a personal "book your free trial" link (one child, one booking, 7 days), so a family we
// already know does not fill in the website form again. Only a hash of the link's key is kept.
const trialLinkSchema = mongoose.Schema(
  {
    keyHash: { type: String, required: true, unique: true },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true }, // the child's card in Enrollments
    kind: { type: String, enum: ['female', 'male', 'teacher'], required: true }, // any female / any male / one teacher
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },              // only for kind 'teacher'
    status: { type: String, enum: ['sent', 'booked', 'cancelled'], default: 'sent' },
    expiresAt: { type: Date, required: true },
    busyAt: { type: Date, default: null }, // a booking is being made right now (a double tap must not book twice)
    bookedAt: { type: Date },
    madeBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('TrialLink', trialLinkSchema);
