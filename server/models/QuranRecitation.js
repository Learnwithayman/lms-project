const mongoose = require('mongoose');

// 🎙️ Item 19 A (13 Dec): one recitation round counted live by the teacher (the recitation counter).
// Each round is its own record; nothing older is changed. The family sees only finalMark.
const pointSchema = new mongoose.Schema({
  surah: { type: Number, required: true, min: 1, max: 114 },
  ayah: { type: Number, required: true, min: 1 }
}, { _id: false });

const quranRecitationSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
  eventId: { type: String, default: '' },            // the Google Calendar class (if opened from a class card)
  classDate: { type: Date, default: Date.now },
  mode: { type: String, enum: ['heart', 'mushaf'], default: 'heart' },        // by heart (tasmi') / from the mushaf
  part: { type: String, enum: ['new', 'revision', 'reading'], default: 'new' },
  from: { type: pointSchema, required: true },
  to: { type: pointSchema, required: true },
  counts: {
    memorization: { type: Number, default: 0 },     // "Reading mistake" in mushaf mode
    harakah: { type: Number, default: 0 },
    tajweed: { type: Number, default: 0 },
    pronunciation: { type: Number, default: 0 },
    helped: { type: Number, default: 0 }
  },
  suggestedMark: { type: Number, default: 10 },      // from the counts (start from 10)
  finalMark: { type: Number, default: 10 },          // the teacher's mark (the family sees this one)
  note: { type: String, default: '', trim: true }
}, { timestamps: true });

quranRecitationSchema.index({ student: 1, classDate: -1 });

module.exports = mongoose.model('QuranRecitation', quranRecitationSchema);
