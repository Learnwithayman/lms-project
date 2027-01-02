const mongoose = require('mongoose');

// 🏠 Item 47 step 4 (25 Dec 2026): one homework of one student (one row per child in an account shared by brothers and
// sisters, and one per member in a group class). Given by the teacher at End Class with a quick form, or by a ready lesson.
// Saved as fields, not only text, so the monthly report can count it later.
const point = { surah: { type: Number }, ayah: { type: Number }, _id: false };
const homeworkSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  child: { type: mongoose.Schema.Types.ObjectId, default: null }, // User.children (null = the account has one student)
  session: { type: mongoose.Schema.Types.ObjectId, ref: 'ClassSession', required: true }, // the class it was given in
  item: { type: mongoose.Schema.Types.ObjectId, required: true }, // the same for every copy (children, group members)
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  teacherName: { type: String, default: '' },
  part: { type: String, default: '' }, // study part (utils/studyParts.js), '' = General
  source: { type: String, enum: ['form', 'lesson'], default: 'form' },
  sentLesson: { type: mongoose.Schema.Types.ObjectId, ref: 'SentLesson', default: null }, // source 'lesson'
  kind: { type: String, enum: ['memorize', 'revise', 'read', 'copy', 'write', 'answer', 'practice', 'other', 'lesson'], required: true },
  from: { type: point, default: undefined }, // Qur'an verses
  to: { type: point, default: undefined },
  book: { type: String, default: '' },
  page: { type: String, default: '' }, // page, lesson or topic
  library: { type: mongoose.Schema.Types.ObjectId, ref: 'LibraryItem', default: null }, // 📚 step 7: the book is a material of the library
  text: { type: String, default: '' }, // "Something else", or the lesson's name
  note: { type: String, default: '' },
  handIn: { type: String, enum: ['class', 'file', 'writing', 'lesson'], required: true },
  due: { type: String, default: '' }, // 'YYYY-MM-DD', '' = the next class
  status: { type: String, enum: ['todo', 'handedIn', 'done', 'closed'], default: 'todo' }, // done / closed: by the teacher (step 6)
  // 📥 Step 5 (26 Dec): what the student handed in. A photo is kept here the moment it is saved; it counts only after "Hand in"
  handedAt: { type: Date, default: null },
  practicedAt: { type: Date, default: null }, // "say it in class": "I practiced it" (not required)
  work: {
    text: { type: String, default: '' },
    note: { type: String, default: '' }, // a few words to the teacher
    files: [{ type: mongoose.Schema.Types.ObjectId, ref: 'StoredFile' }],
    links: [{ type: String }] // 📎 2 Jan 2027: with every kind of homework, like the files
  },
  // ✅ Step 6 (27 Dec): every time the teacher went over it in class. again = back to "to do"; before = to undo a wrong tap
  checks: [{
    result: { type: String, enum: ['done', 'again', 'closed'], required: true },
    comment: { type: String, default: '' },
    shown: { type: Boolean, default: false }, // 📚 step 7: done, but shown in class (nothing was sent)
    at: { type: Date, default: Date.now },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    teacherName: { type: String, default: '' },
    before: { status: String, handedAt: Date, practicedAt: Date, due: String },
    _id: false
  }]
}, { timestamps: true });

homeworkSchema.index({ session: 1, item: 1, student: 1, child: 1 }, { unique: true });
homeworkSchema.index({ student: 1, createdAt: -1 });

module.exports = mongoose.model('Homework', homeworkSchema);
