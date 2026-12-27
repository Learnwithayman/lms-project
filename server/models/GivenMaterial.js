const mongoose = require('mongoose');

// 📎 Item 47 step 7 (27 Dec 2026): a material one student has (one row per child in a shared account, one per member of a
// group class): from the library, or an extra of the teacher (a photo, a PDF or a link), given in class.
// Extras never count in the lesson path, the quiz marks or the monthly report.
const givenMaterialSchema = new mongoose.Schema({
  give: { type: mongoose.Schema.Types.ObjectId, required: true }, // the same for every copy (children, group members)
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  child: { type: mongoose.Schema.Types.ObjectId, default: null }, // User.children (null = the account has one student)
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
  teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  teacherName: { type: String, default: '' },
  classId: { type: String, default: '' }, // the Calendar class it was given in ('' = with a homework)
  part: { type: String, default: '' }, // study part, '' = General
  source: { type: String, enum: ['library', 'extra'], required: true },
  library: { type: mongoose.Schema.Types.ObjectId, ref: 'LibraryItem', default: null }, // its title and file are read there
  title: { type: String, default: '' }, // an extra
  file: { type: mongoose.Schema.Types.ObjectId, ref: 'StoredFile', default: null }, // an extra
  url: { type: String, default: '' }, // an extra
  at: { type: Date, default: Date.now },
  removedAt: { type: Date, default: null } // taken off by the teacher or the admin
}, { timestamps: true });

givenMaterialSchema.index({ student: 1, at: -1 });
givenMaterialSchema.index({ give: 1 });
// The same library material is never twice on one page
givenMaterialSchema.index({ student: 1, child: 1, library: 1 }, { unique: true, partialFilterExpression: { source: 'library' } });

module.exports = mongoose.model('GivenMaterial', givenMaterialSchema);
