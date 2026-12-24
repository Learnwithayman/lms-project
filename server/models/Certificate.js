const mongoose = require('mongoose');

// 🏅 Row 48 (24 Dec 2026): a CERTIFICATE OF APPRECIATION a teacher issues to one of their students.
// Both languages are always made (English + Arabic). The picture is drawn on demand from these fields
// (utils/certificateImage.js), so nothing is stored on the server's disk. The family gets a link (token) in
// their WhatsApp group; the admin checks each one and posts it to Facebook + Instagram (first name only).
const certificateSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  studentName: { type: String, required: true }, // full name, English letters (the family's copy)
  studentNameAr: { type: String, required: true }, // full name, Arabic letters
  gender: { type: String, enum: ['male', 'female'], required: true }, // his/her wording
  subject: { type: String, enum: ['quran', 'arabic', 'islamic'], required: true },
  achievementEn: { type: String, required: true },
  achievementAr: { type: String, required: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  teacherName: { type: String, default: '' },
  teacherNameAr: { type: String, default: '' },
  teacherGender: { type: String, default: '' },
  issuedAt: { type: Date, default: Date.now },
  token: { type: String, required: true, unique: true }, // the picture links (not guessable)
  familySentAt: { type: Date, default: null },
  // 📤 the public post (Facebook + Instagram), done by the admin
  post: {
    status: { type: String, enum: ['waiting', 'posted', 'skipped', 'failed'], default: 'waiting' },
    caption: { type: String, default: '' },
    at: { type: Date, default: null },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    facebookId: { type: String, default: '' },
    instagramId: { type: String, default: '' },
    error: { type: String, default: '' }
  }
}, { timestamps: true });

certificateSchema.index({ student: 1, issuedAt: -1 });
certificateSchema.index({ 'post.status': 1, issuedAt: -1 });

module.exports = mongoose.model('Certificate', certificateSchema);
