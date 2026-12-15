const mongoose = require('mongoose');

// 🔒 Item 19 B4 (15 Dec): every time a teacher opens (or tries to open) a lesson. The admin sees the list.
const lessonOpenSchema = new mongoose.Schema({
  lessonId: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  userName: { type: String, default: '' },
  classId: { type: String, default: '' },
  classTitle: { type: String, default: '' },
  allowed: { type: Boolean, default: false },
  reason: { type: String, default: '' }
}, { timestamps: true });

lessonOpenSchema.index({ createdAt: -1 });

module.exports = mongoose.model('LessonOpen', lessonOpenSchema);
