const mongoose = require('mongoose');

const leadSchema = mongoose.Schema(
  {
    fullName: { type: String, required: true },
    email: { type: String, default: '', required: function () { return !this.fromTrialLink; } }, // 🎁 Item 23: a card made by a trial link may have none
    fromTrialLink: { type: Boolean, default: false }, // 🎁 Item 23 (11 Dec): made by 🎁 Trial link in Enrollments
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
    trialMinutes: { type: Number, default: 30 },     // ✏️ 26 Dec: 30, or 60 when the admin made this one trial 1 hour (Change the trial)
    timezone: { type: String, default: '' },         // the family's own time zone, from their browser
    // 🗓️ 6 Dec (Item 11): the family ticked "my trial time is already agreed with Learn With Ayman (in a chat)",
    // so the website showed no time list. The admin books that time in Enrollments ("📅 Book the trial").
    timeAgreedInChat: { type: Boolean, default: false },
    teacherGender: { type: String, enum: ['', 'female', 'male'], default: '' }, // 🗓️ 6 Dec: the teacher they asked for on the form
    status: { type: String, default: 'New Request' }, // Can be 'New Request', 'Trial Scheduled', 'Enrolled'
    // 🎓 7 Dec (Item 17): enrolled from Enrollments (🎓 Enroll): the student account and when
    enrolledStudent: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    enrolledAt: { type: Date },
    // 📧 Item 39 (18 Dec, Ayman): the newsletter question on the website form.
    // null = never asked (this came in before the box existed), true = ticked yes, false = said no.
    // An explicit false is never overridden by anything, so a "no" always means no.
    wantsNewsletter: { type: Boolean, default: null },
    newsletterAskedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Lead', leadSchema);