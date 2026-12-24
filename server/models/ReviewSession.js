const mongoose = require('mongoose');

// 🔎 Item 47 step 1 (24 Dec): one review session of the lesson materials (Start reviewing → End review session).
// The time is counted by the server from the page's small signals (every 30 seconds), never by the reviewer's clock.
// A teacher is paid for the minutes at the rate on the account; the pay is a line in the teacher's adjustments.
const reviewSessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, default: '' },
  status: { type: String, enum: ['open', 'ended'], default: 'open' },
  startedAt: { type: Date, default: Date.now },
  lastSeenAt: { type: Date, default: Date.now }, // the last signal of the page
  endedAt: { type: Date, default: null },
  seconds: { type: Number, default: 0 },        // counted time
  waiting: { type: Number, default: 0 },        // time since the last touch: counted only when the reviewer touches the page again
  paused: { type: Boolean, default: false },    // no answer to "Still reviewing?"
  lessons: [{ type: String }],                  // lessonIds opened in this session
  minutes: { type: Number, default: 0 },        // set at the end (the admin can correct it)
  rate: { type: Number, default: 0 },           // $ an hour at the end of the session (0 = not paid: the admin)
  amount: { type: Number, default: 0 },
  payLines: [{ adjustment: { type: mongoose.Schema.Types.ObjectId }, amount: Number, date: Date, _id: false }], // lines in User.adjustments
  correctedAt: { type: Date, default: null },
  correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

reviewSessionSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { status: 'open' } }); // one open session for each reviewer
reviewSessionSchema.index({ startedAt: -1 });

module.exports = mongoose.model('ReviewSession', reviewSessionSchema);
