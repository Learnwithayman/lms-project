const mongoose = require('mongoose');

// 📚 Item 19 B (14 Dec): one ready lesson (slides + teacher guide + quiz + homework) in the lesson-file format
// (lwa-2.0-pilot). Loaded by Claude with scripts/loadLesson.js after the Qur'an text check. Teachers only see
// lessons the admin marked "checked"; drafts are for the admin to look at first.
const lessonSchema = new mongoose.Schema({
  lessonId: { type: String, required: true, unique: true, trim: true }, // e.g. QURM-103
  part: { type: String, required: true }, // study part key (utils/studyParts.js), e.g. quran_meanings
  course: {
    key: { type: String, required: true }, // e.g. quran_meanings_juz_amma
    title: { type: String, required: true } // e.g. Juz 'Amma (surah meanings)
  },
  order: { type: Number, default: 0 }, // place in the course (1 = first lesson)
  title: { en: { type: String, default: '' }, ar: { type: String, default: '' } },
  status: { type: String, enum: ['draft', 'checked'], default: 'draft' },
  checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  checkedAt: { type: Date, default: null },
  contentHash: { type: String, default: '' }, // a reload with new content goes back to draft
  // 🔎 Item 47 step 1: the reviewers' marks. They open nothing (status above does); a mark counts only for its own version.
  reviews: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, default: '' },
    result: { type: String, enum: ['ok', 'fix'] },
    note: { type: String, default: '' },
    contentHash: { type: String, default: '' },
    at: { type: Date, default: Date.now },
    _id: false
  }],
  data: { type: mongoose.Schema.Types.Mixed, required: true } // the lesson file (SVG diagrams inside, pictures by name)
}, { timestamps: true, minimize: false });

lessonSchema.index({ part: 1, 'course.key': 1, order: 1 });

module.exports = mongoose.model('Lesson', lessonSchema);
