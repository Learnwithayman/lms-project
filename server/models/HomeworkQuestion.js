const mongoose = require('mongoose');

// ❓ LWA Classroom (28 Dec 2026, Ayman): "Ask about this homework". Not a chat: one question, one answer, then it is closed (a new
// question only after the answer). The teacher answers in the next class, or in writing if they want.
// ✏️ "Write to your teacher" (28 Dec) is kept here too: post = true, about a subject or a group class, not about one homework.
// Its own list, not inside the homework: a homework that is corrected or taken off never loses a question.
const homeworkQuestionSchema = new mongoose.Schema({
  homework: { type: mongoose.Schema.Types.ObjectId, ref: 'Homework', required: true }, // post: its own _id (the index below needs one)
  post: { type: Boolean, default: false },
  what: { type: String, default: '' }, // the homework in words, on the day of the question
  part: { type: String, default: '' },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  child: { type: mongoose.Schema.Types.ObjectId, default: null }, // User.children
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who gave the homework
  text: { type: String, default: '' }, // '' = only files or links
  // 📎 2 Jan 2027 (Ayman): students attach their work freely. work = sent with "Attach my work", no homework needed (homework = its own _id)
  work: { type: String, enum: ['', 'classwork', 'writing'], default: '' },
  files: [{ type: mongoose.Schema.Types.ObjectId, ref: 'StoredFile' }],
  links: [{ type: String }],
  at: { type: Date, default: Date.now },
  open: { type: Boolean, default: true },
  answer: { type: String, default: '' }, // '' = answered in class (or read)
  read: { type: Boolean, default: false }, // post: the teacher tapped "Read", no answer was needed
  answeredAt: { type: Date, default: null },
  answeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  answeredName: { type: String, default: '' }
}, { timestamps: true });

homeworkQuestionSchema.index({ student: 1, at: -1 });
homeworkQuestionSchema.index({ teacher: 1, open: 1 });
// One open question for each homework
homeworkQuestionSchema.index({ homework: 1 }, { unique: true, partialFilterExpression: { open: true } });
// One open message for each subject (or group class) of a child
homeworkQuestionSchema.index({ student: 1, child: 1, group: 1, part: 1 }, { unique: true, partialFilterExpression: { open: true, post: true } });

module.exports = mongoose.model('HomeworkQuestion', homeworkQuestionSchema);
