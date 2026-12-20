const mongoose = require('mongoose');

// ⏰ Late flow progress for one class (Step 2)
// Saved on the server so the reminders & "joined" state survive a refresh or another device.
const lateProgressSchema = mongoose.Schema(
  {
    classId: { type: String, required: true },                  // Google Calendar event id (or ClassSession id)
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    startTime: { type: Date, required: true },                  // Class start: the late clock is fixed to this
    studentName: { type: String },
    reminders: [
      {
        step: { type: Number },                                 // 1 = minute 3, 2 = minute 8, 3 = minute 13
        sentAt: { type: Date, default: Date.now },
        names: [{ type: String }],                              // 👥 Item 42: group class: who was late (ticked by the teacher)
        none: { type: Boolean, default: false }                 // 👥 Item 42: "No one has joined yet"
      }
    ],
    joinedAt: { type: Date },                                   // When the teacher pressed "Student has joined"
    // ☕ Item 40 (19 Dec): "Late after break" messages (from the middle of a 1-hour+ class; again after 3 minutes)
    breakReminders: [{ sentAt: { type: Date, default: Date.now }, names: [{ type: String }], none: { type: Boolean, default: false }, _id: false }] // 👥 Item 42: names / none in group classes
  },
  { timestamps: true }
);

lateProgressSchema.index({ classId: 1, teacher: 1 }, { unique: true });

module.exports = mongoose.model('LateProgress', lateProgressSchema);
