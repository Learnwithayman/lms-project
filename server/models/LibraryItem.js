const mongoose = require('mongoose');

// 📚 Item 47 step 7 (27 Dec 2026): one material of the shared library: our own file (photo or PDF, in Google Drive) or a link.
// Only the admin fills it; a teacher picks from it in class (models/GivenMaterial.js = who has it).
const libraryItemSchema = new mongoose.Schema({
  title: { type: String, required: true },
  part: { type: String, required: true }, // study part (utils/studyParts.js)
  level: { type: String, enum: ['', 'young', 'junior', 'intermediate', 'advanced'], default: '' }, // '' = all levels
  lang: { type: String, enum: ['', 'en', 'ar'], default: '' }, // '' = both
  file: { type: mongoose.Schema.Types.ObjectId, ref: 'StoredFile', default: null },
  url: { type: String, default: '' }, // a link instead of a file
  hidden: { type: Boolean, default: false } // no longer offered to teachers; the students who have it keep it
}, { timestamps: true });

libraryItemSchema.index({ part: 1, title: 1 });

module.exports = mongoose.model('LibraryItem', libraryItemSchema);
