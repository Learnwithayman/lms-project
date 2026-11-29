const mongoose = require('mongoose');

const leadSchema = mongoose.Schema(
  {
    fullName: { type: String, required: true },
    email: { type: String, required: true },
    whatsappNumber: { type: String, required: true },
    studentAge: { type: String, default: '' },
    preferredSubjects: { type: [String], default: [] },
    referral: { type: String, default: '' }, // 🎁 W5: "Who told you about us?" from the website form (optional)
    // 👥 W6-G: group classes. The website form asks these only when the family picks a group class.
    classKind: { type: String, enum: ['', 'one-to-one', 'group', 'not sure'], default: '' },
    studentLevel: { type: String, default: '' },   // how well the child reads today
    preferredTimes: { type: String, default: '' }, // the days and hours that suit the family
    // 🎁 W2 Phase B: the free trial the family booked themselves on the website
    trialStart: { type: Date },
    trialTeacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    trialTeacherName: { type: String, default: '' }, // kept as text too, so the admin list reads well
    trialEventId: { type: String, default: '' },     // the Google Calendar class; also means "already booked"
    timezone: { type: String, default: '' },         // the family's own time zone, from their browser
    status: { type: String, default: 'New Request' }, // Can be 'New Request', 'Trial Scheduled', 'Enrolled'
  },
  { timestamps: true }
);

module.exports = mongoose.model('Lead', leadSchema);