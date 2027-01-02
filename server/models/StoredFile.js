const mongoose = require('mongoose');

// 📎 Item 47 step 3 (25 Dec 2026): the list of the files the LMS keeps in the Shared Drive "LMS files" (homework photos and
// PDFs). The file itself is only in Google Drive; a row is written here only after Google said it is saved.
const storedFileSchema = new mongoose.Schema({
  account: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // whose file
  child: { type: mongoose.Schema.Types.ObjectId, default: null }, // which child, in an account shared by brothers and sisters
  part: { type: String, default: '' }, // which subject (utils/studyParts.js)
  purpose: { type: String, enum: ['test', 'homework', 'library', 'extra', 'recording', 'message'], default: 'test' }, // 📚 step 7: library, extra (account = who added it) · message: 📎 with a message, a question, or free work (HomeworkQuestion.files)
  homework: { type: mongoose.Schema.Types.ObjectId, ref: 'Homework', default: null }, // step 5: handed in for this homework
  driveId: { type: String, required: true, unique: true },
  name: { type: String, required: true }, // made by the LMS, never the name on the phone
  type: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4', 'video/webm', 'video/quicktime'], required: true },
  size: { type: Number, required: true },
  deleteAfter: { type: Date, default: null }, // step 11: the 90 days (null = not decided yet)
  keep: { type: Boolean, default: false }, // step 11: "Keep" for a special piece of work
  deletedAt: { type: Date, default: null } // moved to the Drive bin (Google empties it after 30 days)
}, { timestamps: true });

storedFileSchema.index({ account: 1, createdAt: -1 });

module.exports = mongoose.model('StoredFile', storedFileSchema);
