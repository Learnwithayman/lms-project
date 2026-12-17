const mongoose = require('mongoose');

// 📧 Item 38 (17 Dec 2026): an email taken OFF the newsletter list ("Remove" on the Newsletter emails page),
// e.g. a family asked us to stop. The email itself stays where it came from (student, trial card, quiz, PayPal);
// this only keeps it out of Copy all and Download. "Put back" deletes the row.
const newsletterOptOutSchema = mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model('NewsletterOptOut', newsletterOptOutSchema);
