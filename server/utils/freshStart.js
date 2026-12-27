// 🌱 Item 47 step 2 (24 Dec): the hidden part. Everything new (materials + homework in the LMS) stays invisible until the
// launch. ONE place decides "is the new system on for this STUDENT?":
//   yes when the launch is ON, or when it is the made-up test student. Always asked about the student, never the teacher:
//   when Ayman teaches a real student before the launch, End Class, the messages and the class card stay as they are.
// Saved in Settings: { launched: false, testStudents: [ids] } (a deleted test student stays in the list, so the
// made-up classes never come back into the pay).
const mongoose = require('mongoose');
const Setting = require('../models/Setting');

const KEY = 'freshStart';
const clean = (v) => ({ launched: v?.launched === true, launchedAt: v?.launchedAt || null, testStudents: Array.isArray(v?.testStudents) ? v.testStudents.map(String) : [] });

const read = async () => clean((await Setting.findOne({ key: KEY }).lean())?.value);
// The same, but a setting that cannot be read = everything OFF
const readSafe = async () => {
  try {
    return await read();
  } catch (err) {
    console.error('🌱 Fresh start: could not read the setting (stays off):', err.message);
    return clean(null);
  }
};

const isOnFor = async (student) => {
  if (!student || String(student.role || '').toLowerCase().trim() !== 'student') return false;
  const s = await readSafe();
  return s.launched || s.testStudents.includes(String(student._id));
};

// For the student addresses of the new system: "not found" for everyone it is not on for
const freshOnly = async (req, res, next) => ((await isOnFor(req.user)) ? next() : res.status(404).json({ message: 'Not found.' }));

// 💵 Pay: the classes of the test student are left out. Not the safe read: if the setting cannot be read, the pay is not
// counted wrongly in silence (the caller reports its own error, as for any other database problem).
const realClassesOnly = async () => {
  const ids = (await read()).testStudents;
  return ids.length ? { student: { $nin: ids.map((id) => new mongoose.Types.ObjectId(id)) } } : {};
};

const addTestStudent = (id) => Setting.findOneAndUpdate({ key: KEY }, { $addToSet: { 'value.testStudents': String(id) } }, { upsert: true });

// 🚀 Step 12d: the launch and "undo" are only this one mark: no work is lost either way
const setLaunched = (on) => Setting.findOneAndUpdate({ key: KEY }, on ? { 'value.launched': true, 'value.launchedAt': new Date() } : { 'value.launched': false }, { upsert: true });

module.exports = { setLaunched, KEY, readSafe, isOnFor, freshOnly, realClassesOnly, addTestStudent };
