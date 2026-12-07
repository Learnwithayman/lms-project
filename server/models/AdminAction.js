const mongoose = require('mongoose');

// ↩️ STEP 31 (28 Nov): one admin action that can be undone for a short time (postpone, move, cancel, add credit,
// book, remove classes on a pause). `undo` keeps exactly what is needed to put things back; its WhatsApp messages
// wait 1 minute (QueuedMessage 'held' with the same actionId), so an early Undo sends nothing.
const adminActionSchema = new mongoose.Schema({
  kind: { type: String, enum: ['postpone', 'move', 'cancel', 'credit', 'book', 'pause-remove', 'setup', 'away-bank'], required: true },
  label: { type: String, default: '' },            // e.g. "Postponed Layan Huniti's class (Sun, Nov 29, 4:00 PM Cairo)"
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  studentName: { type: String, default: '' },
  undo: { type: mongoose.Schema.Types.Mixed, default: {} },
  targets: [{ type: String }],                     // WhatsApp groups messaged by this action
  messages: { type: Number, default: 0 },
  undoUntil: { type: Date },
  undone: { type: Boolean, default: false },
  undoneAt: { type: Date },
  result: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('AdminAction', adminActionSchema);
