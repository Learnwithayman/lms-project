const mongoose = require('mongoose');

// 📚 Item 19 B (14 Dec): a picture of a lesson (story scenes, about 250 KB each). Kept in the database because
// the Render disk is wiped on every restart.
const lessonImageSchema = new mongoose.Schema({
  lessonId: { type: String, required: true },
  name: { type: String, required: true }, // file name inside the lesson, e.g. young-story-1.jpg
  contentType: { type: String, required: true },
  data: { type: Buffer, required: true }
}, { timestamps: true });

lessonImageSchema.index({ lessonId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('LessonImage', lessonImageSchema);
