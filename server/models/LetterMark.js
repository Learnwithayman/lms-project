const mongoose = require('mongoose');

// 🔤 Item 47 step 8 (27 Dec 2026): how one student says one letter or sound now (utils/letters.js), marked by the teacher in
// class: work = needs work, ok = correct while reading, '' = not marked. It stays from class to class; `changes` keeps every
// change with its date and teacher (one per class at most: a wrong tap that is put right leaves nothing).
const state = { type: String, enum: ['', 'work', 'ok'], default: '' };
const letterMarkSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  child: { type: mongoose.Schema.Types.ObjectId, default: null }, // User.children (null = the account has one student)
  sound: { type: String, required: true },
  state,
  changes: [{
    from: state, to: state,
    at: { type: Date, default: Date.now },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    teacherName: { type: String, default: '' },
    classId: { type: String, default: '' }, // the Calendar class
    _id: false
  }]
}, { timestamps: true, optimisticConcurrency: true });

letterMarkSchema.index({ student: 1, child: 1, sound: 1 }, { unique: true });

module.exports = mongoose.model('LetterMark', letterMarkSchema);
