const mongoose = require('mongoose');

// 📧 Item 38 (20 Dec 2026, Ayman): emails brought in from a file — old customers the LMS never
// knew about. The first batch is 141 addresses going back to 2019, found in the PayPal invoice
// emails in Ayman's own Gmail, because PayPal's own transaction search only reaches back 3 years.
// These people never saw the newsletter tick box and never will, so countsAsSubscribed records
// what Ayman decided for THAT file when he imported it, instead of the code assuming it forever.
const importedEmailSchema = mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, trim: true, default: '' },
    // where the file came from, e.g. 'PayPal invoice emails 2019-2026', shown on the page
    note: { type: String, trim: true, default: '' },
    // Ayman's answer to 'count these as subscribed?' for the file this row arrived on
    countsAsSubscribed: { type: Boolean, default: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model('ImportedEmail', importedEmailSchema);
