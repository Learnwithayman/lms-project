// 🔁 STEP 7 messages (approved 16 Nov). Every student message ends with the login details.
const { loginBlock } = require('./studentLogin');

const SIGN = '*Learn With Ayman Admin Team* 💚';
const hi = (student) => `السلام عليكم / Assalamu Alaikum *${student.name}* 🌿`;

// 1. Postponed → choose a new time
// 🕒 Row 58 (30 Dec): "postponed" became "the time is being changed" (a class can also move earlier).
const studentPostponed = (student, oldTime) =>
  `${hi(student)}\n\n🔁 The time of your class on *${oldTime}* is being changed.\n📅 Please log in and choose the new time that suits you:\n${loginBlock(student)}\n${SIGN}`;

// 2. Teacher schedule updated → choose a time
const studentScheduleUpdated = (student) =>
  `${hi(student)}\n\nYour teacher's schedule is now updated ✅\n📅 Please log in to your dashboard and choose the best time for your class:\n${loginBlock(student)}\n${SIGN}`;

// 3. Makeup booked
const studentMakeupBooked = (student, newTime, teacherName) =>
  `${hi(student)}\n\n✅ Your makeup class is booked!\n🗓️ *${newTime}* with *${teacherName}*\n\nSee you then, Insha'Allah! 📚\n\n${loginBlock(student)}\n${SIGN}`;

// 4. Class moved by the admin (new time and / or new teacher)
// 🕒 Row 58: "The time of your class has changed: from X to Y" (reads right for earlier and later)
const studentMoved = (student, oldTime, newTime, newTeacherName) =>
  `${hi(student)}\n\n${oldTime === newTime && newTeacherName ? `🔁 Your class on *${oldTime}* will now be with *${newTeacherName}*.` : `🔁 The time of your class has changed:\nfrom *${oldTime}*\nto *${newTime}*${newTeacherName ? ` with *${newTeacherName}*` : ''}.`}\n\n${loginBlock(student)}\n${SIGN}`;

// 4b. 🎁 13 Dec: a FREE TRIAL moved by the admin (the family has no account: no login lines; the 1-hour reminder brings the link)
const trialMoved = (name, oldTime, newTime, newTeacherName) =>
  `السلام عليكم / Assalamu Alaikum *${name}* 🌿\n\n${oldTime === newTime && newTeacherName ? `🔁 Your free trial class on *${oldTime}* will now be with *Teacher ${newTeacherName}*.` : `🔁 The time of your free trial class has changed:\nfrom *${oldTime}*\nto *${newTime}*${newTeacherName ? ` with *Teacher ${newTeacherName}*` : ''}.`}\n\nWe will send you the class link 1 hour before the class, Insha'Allah.\n\n${SIGN}`;

// 5. Class cancelled (with or without a makeup credit)
const studentCancelled = (student, time, withCredit) =>
  `${hi(student)}\n\n⚠️ Your class on *${time}* has been cancelled.\n${withCredit
    ? '🎒 A makeup credit has been added. You can book your makeup class from your dashboard.'
    : 'As per our policy, this class is counted from your package.'}\n\n${loginBlock(student)}\n${SIGN}`;

// 6. Credit expires in 7 days
const studentCreditExpiring = (student, date) =>
  `${hi(student)}\n\n⏳ Your makeup credit expires on *${date}*.\nPlease book your makeup class from your dashboard before then:\n${loginBlock(student)}\n${SIGN}`;

// 7. Teacher: please update your schedule now
const teacherUpdateNow = (teacher, studentName, oldTime) =>
  `السلام عليكم ${teacher.name},\n\n🔁 *${studentName}* changed the time of the class on *${oldTime}* (the new time will be chosen later).\nPlease update your free hours now in *🗓️ My Schedule* and press *✅ Schedule updated*, so the student can book a new time.`;

// 8. Teacher: a new class was booked (or assigned by the admin)
const teacherBooked = (teacher, studentName, newTime, { makeup = false, oldTime = null, byAdmin = false } = {}) =>
  `السلام عليكم ${teacher.name},\n\n✅ *${studentName}* ${byAdmin ? 'has a class assigned to you by the admin' : `booked a${makeup ? ' makeup' : ''} class`}:\n🗓️ *${newTime} Cairo*${oldTime ? `\n(Postponed from *${oldTime} Cairo*)` : ''}`;

// 9. Teacher: class moved / moved to another teacher / cancelled / postponed by the admin
const teacherChanged = (teacher, studentName, oldTime, change) =>
  `السلام عليكم ${teacher.name},\n\n🔁 Your class with *${studentName}* on *${oldTime} Cairo* has been ${change}.`;

// 10. Monday schedule check
// 📅 4 Dec: rewritten in Arabic and it now says what a teacher loses by not pressing (free trials, makeups).
// 📅 16 Dec (Ayman): hours now carry forward on their own, so the old warning ("the system will skip
// you") became untrue and was removed. The message still goes out every Monday, but it only asks for
// a change: silence now means "same as last week", not "switch me off".
const teacherMondayCheck = (teacher) =>
  `السلام عليكم ${teacher.name},\n\n🗓️ *تذكير الاثنين: مواعيد هذا الأسبوع*\n\nإذا كانت أوقاتكم هذا الأسبوع مثل الأسبوع الماضي، فلا حاجة إلى أي إجراء، وسيستمر النظام على مواعيدكم السابقة تلقائيًا.\n\n✏️ *يرجى التحديث فقط إذا كان هناك تغيير:* افتحوا *🗓️ My Schedule*، وعدّلوا ساعاتكم، ثم اضغطوا الزر الأخضر ✅ *Schedule updated*.\n\nجزاكم الله خيرًا 🌿`;

// 11. Admin: no free times in the next 14 days
const adminNoFreeTimes = (studentName, teacherName) =>
  `السلام عليكم\n\n⚠️ *No free times for a makeup*\n👤 *${studentName}* needs a new time with *${teacherName}*, but there are no free times in the next 14 days.`;

// ---------- 🛠️ Step 11 (23 Nov): admin "Manage" window ----------
// 12. Student: the admin added a makeup credit
const studentCreditGranted = (student, expiresOn, reason) =>
  `${hi(student)}\n\n🎒 A makeup credit has been added to your account${reason ? ` (${reason})` : ''}.\n📅 You can book your makeup class from your dashboard before *${expiresOn}*.\n\n${loginBlock(student)}\n${SIGN}`;

// 13. Teacher: their student got a makeup credit from the admin
const teacherCreditGranted = (teacher, studentName) =>
  `السلام عليكم ${teacher.name},\n\n🎒 *${studentName}* has a new makeup credit from the admin. They can book a makeup class from your free hours in *🗓️ My Schedule*.`;

// 14. Student: the admin booked an extra class (no credit used)
const studentClassBooked = (student, newTime, teacherName) =>
  `${hi(student)}\n\n✅ A new class has been booked for you!\n🗓️ *${newTime}* with *${teacherName}*\n\nSee you then, Insha'Allah! 📚\n\n${loginBlock(student)}\n${SIGN}`;

module.exports = {
  studentPostponed, studentScheduleUpdated, studentMakeupBooked, studentMoved, trialMoved, studentCancelled, studentCreditExpiring,
  teacherUpdateNow, teacherBooked, teacherChanged, teacherMondayCheck, adminNoFreeTimes,
  studentCreditGranted, teacherCreditGranted, studentClassBooked
};
