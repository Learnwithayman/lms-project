const mongoose = require('mongoose');

// 📢 LWA Classroom (28 Dec 2026, Ayman): an announcement of the teacher, to one student (the whole account) or to a group class.
// Official: nobody can reply. It may have one link or one file.
const announcementSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  teacherName: { type: String, default: '' },
  text: { type: String, required: true },
  url: { type: String, default: '' },
  file: { type: mongoose.Schema.Types.ObjectId, ref: 'StoredFile', default: null },
  at: { type: Date, default: Date.now },
  editedAt: { type: Date, default: null },
  removedAt: { type: Date, default: null }
}, { timestamps: true });

announcementSchema.index({ student: 1, at: -1 });
announcementSchema.index({ group: 1, at: -1 });

module.exports = mongoose.model('Announcement', announcementSchema);
