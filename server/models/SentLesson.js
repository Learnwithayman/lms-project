const mongoose = require('mongoose');

// 📤 Item 19 C (17 Dec): a lesson SENT to one student at End Class (one row per student and lesson).
// The student opens it on the dashboard as the LESSON PAGE (a summary drawn from the lesson file, printable),
// takes the quiz (marked by the server, retakes allowed, the best mark counts) and writes the discussion answers.
// Ayman 17 Dec: no teacher work outside class time, so the answers are gone over IN THE NEXT CLASS
// (the class card shows them; the teacher taps "Discussed in class", a short comment is optional).
// (The name QuizResult is taken: it is the website's free quizzes, Item 37.)
const sentLessonSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  studentName: { type: String, default: '' },
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null }, // sent in a group class
  session: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSession', default: null },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // who sent it
  teacherName: { type: String, default: '' },
  part: { type: String, default: '' }, // study part, e.g. quran_meanings (the class card of that part's teacher shows it)
  lessonId: { type: String, required: true },
  title: { en: { type: String, default: '' }, ar: { type: String, default: '' } },
  level: { type: String, required: true }, // version key: young | junior | intermediate | advanced
  levelLabel: { type: String, default: '' },
  lang: { type: String, enum: ['en', 'ar'], default: 'en' },
  sentAt: { type: Date, default: Date.now }, // sent again (Repeat) → updated
  openedAt: { type: Date, default: null }, // first time the student opened it
  // quiz: every try is kept; answers[i] = the choice id ("A"…) or true / false, in quiz order
  tries: [{ answers: [mongoose.Schema.Types.Mixed], score: Number, total: Number, at: { type: Date, default: Date.now }, _id: false }],
  bestScore: { type: Number, default: null },
  quizTotal: { type: Number, default: 0 },
  // discussion answers, in the order of the page's questions
  answers: [{ type: String }],
  answeredAt: { type: Date, default: null },
  discussedAt: { type: Date, default: null },
  discussedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  comment: { type: String, default: '' },
  // 👪 Item 47 step 5 (26 Dec): in an account shared by brothers and sisters each child has their own quiz and answers here
  // (only when the new system is on for the account). The fields above stay the ones of a student with their own account.
  kids: [{
    child: { type: mongoose.Schema.Types.ObjectId, required: true }, // User.children
    tries: [{ answers: [mongoose.Schema.Types.Mixed], score: Number, total: Number, at: { type: Date, default: Date.now }, _id: false }],
    bestScore: { type: Number, default: null },
    answers: [{ type: String }],
    answeredAt: { type: Date, default: null },
    discussedAt: { type: Date, default: null },
    discussedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    comment: { type: String, default: '' },
    _id: false
  }]
}, { timestamps: true });

sentLessonSchema.index({ student: 1, lessonId: 1 }, { unique: true });
sentLessonSchema.index({ student: 1, sentAt: -1 });

module.exports = mongoose.model('SentLesson', sentLessonSchema);
