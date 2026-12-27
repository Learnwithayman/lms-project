const mongoose = require('mongoose');

const classSessionSchema = mongoose.Schema({
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  student: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: false, // 🔓 STRICT RULE REMOVED! Google classes will now save flawlessly.
  },
  subject: {
    type: String,
    required: true
  },
  meetingLink: {
    type: String,
    default: '',
  },
  startTime: {
    type: Date,
    required: true,
  },
  durationMinutes: {
    type: Number,
    required: false, // 🔓 Changed to false so "Join Class" doesn't crash!
    default: 60
  },
  status: {
    type: String,
    // 🔓 Added 'started' and 'in-progress' so the DB accepts the button click!
    enum: ['scheduled', 'started', 'in-progress', 'completed', 'cancelled'],
    default: 'scheduled',
  },
  studentGroupName: {
    type: String,
    default: '' // 🔓 Added so cron.js can actually find the student name!
  },
  teacherGroupName: {
    type: String,
    default: ''
  },
  notes: { 
    type: String, 
    default: '' 
  },
  homework: { 
    type: String, 
    default: '' 
  },
  // 👥 Step 13: group classes
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
  attendance: [{ student: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, name: String, status: { type: String, enum: ['present', 'absent'] } }],
  recordingLink: { type: String, default: '' },
  recordingFile: { type: mongoose.Schema.Types.ObjectId, ref: 'StoredFile', default: null }, // 🎥 Item 47 step 12e: the video in the academy's Google Drive
  recordingDeletedAt: { type: Date, default: null }, // 🎥 deleted after 30 days
  recordingKeep: { type: Boolean, default: false }, // 🕰 Item 47 step 9 (27 Dec): the admin pressed "Keep" (no 30-day limit)
  calendarId: { type: String, default: '' }, // 🕰 step 9: the Calendar class (the materials given in it are found with this)
  seatBonus: { type: Number, default: 0 }, // $ added to the teacher's pay for paying seats (also saved as a teacher adjustment)
  // 📘 Item 19 A0 (13 Dec): the study part(s) taught in this class (e.g. 'islamic_hadith'), saved by End Class.
  // The old `subject` field above is the calendar title and stays as it is.
  studyParts: [{ type: String }],
  // 📖 Item 19 B3 (15 Dec): the lesson taught per part + Passed / Repeat (+ the group students who got a catch-up)
  lessons: [{
    part: String,
    course: String,
    lesson: Number,
    lessonId: String,
    title: String,
    result: { type: String, enum: ['passed', 'repeat'] },
    next: Number,
    catchUp: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    _id: false
  }],
}, {
  timestamps: true,
});

module.exports = mongoose.model('ClassSession', classSessionSchema);