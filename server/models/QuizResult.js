const mongoose = require('mongoose');

// 🎯 Item 37 (16 Dec, Ayman): someone on the website watched a sample lesson, answered the three
// questions under it, and gave their email to see the result. That is a potential customer who
// has already seen Ayman teach, which is why the email is kept.
//
// This is NOT a Lead: a Lead needs a full name and a WhatsApp number, and a quiz asks for neither.
// Forcing this through the Lead model would either break it or fill Enrollments with half-empty
// cards. When the admin wants to turn one of these into a real lead, that is a decision he makes.
const quizResultSchema = mongoose.Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, default: '', trim: true },        // optional: the page asks, but does not insist
    quizId: { type: String, required: true },               // quran | tajweed | arabic | islamic
    quizTitle: { type: String, default: '' },               // kept as text so old rows still read well
    score: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    answers: { type: [Number], default: [] },               // which choice they picked, for each question
    timezone: { type: String, default: '' },                // from their browser, tells us roughly where they are
    contacted: { type: Boolean, default: false },           // for the admin later; nothing sets it yet
    // 📧 Item 39 (18 Dec, Ayman): the newsletter question on the website form.
    // null = never asked (this came in before the box existed), true = ticked yes, false = said no.
    // An explicit false is never overridden by anything, so a "no" always means no.
    wantsNewsletter: { type: Boolean, default: null },
    newsletterAskedAt: { type: Date },
  },
  { timestamps: true }
);

// The same person may take more than one quiz, and may retake one. We keep every attempt: how many
// times someone comes back is itself a sign of interest.
quizResultSchema.index({ email: 1, createdAt: -1 });

module.exports = mongoose.model('QuizResult', quizResultSchema);
