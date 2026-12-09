// 📅 ITEM 21 (9 Dec 2026): "Choose your weekly times" link
// The admin sends a family a personal link (7 days, one student, one teacher). Opening it signs the student in and
// shows the teacher's free weekly times; the family picks exactly `perWeek` times; the admin confirms, then the weekly
// classes are booked (a new student) or replace the student's weekly classes with that teacher (a change).
// Only a hash of the link's key is kept, never the key itself.
const mongoose = require('mongoose');

const scheduleLinkSchema = new mongoose.Schema({
  keyHash: { type: String, required: true, unique: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null }, // sent from Enrollments: the card turns Enrolled on Confirm
  perWeek: { type: Number, required: true },   // how many weekly classes the family must pick
  minutes: { type: Number, required: true },   // the length of each class
  timeZone: { type: String, required: true },  // the family's time zone (the picker and the classes use it)
  startDate: { type: String, default: '' },    // 'YYYY-MM-DD' (family time): the first week starts here (empty = from tomorrow)
  expiresAt: { type: Date, required: true },
  status: { type: String, enum: ['sent', 'chosen', 'confirmed', 'cancelled'], default: 'sent' },
  chosen: [{ weekday: Number, time: String, _id: false }], // family time, e.g. { weekday: 1, time: '17:00' }
  note: { type: String, default: '' },         // "none of these times suit us" etc.
  openedAt: Date,
  chosenAt: Date,
  confirmedAt: Date,
  cancelledAt: Date,
  sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  result: { type: String, default: '' }        // what Confirm did
}, { timestamps: true });

module.exports = mongoose.model('ScheduleLink', scheduleLinkSchema);
