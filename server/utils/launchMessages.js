// 🚀 The launch message (28 Dec 2026, Ayman: "type LAUNCH once, and it goes to all the teachers and all the students"). The one
// word on "Fresh start" opens the new system AND sends these two messages: first every teacher, then every student, also
// paused, away and expired ones ("they might remember and come back"), each with their own login details. Only the made-up
// test student is left out. One message every 30 seconds; the first at 4 PM in Cairo (9 AM in New York, so no family gets it at
// night), or after one minute when it is later than that already. "Undo the launch" stops the ones that
// did not go out yet, and a second launch sends only to those who did not get it.
const User = require('../models/User');
const QueuedMessage = require('../models/QueuedMessage');
const W = require('./whatsappBot');
const { loginBlock } = require('./studentLogin');
const { readSafe } = require('./freshStart');

const ACTION = 'launch';
const START_HOUR = 16; // 4 PM in Cairo
// How long the first message waits: until 4 PM in Cairo today, never less than one minute (time for an "Undo")
const firstWait = (now = new Date()) => {
  const [h, m, s] = now.toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour12: false }).split(':').map(Number);
  return Math.max(60 * 1000, ((START_HOUR * 60 - h * 60 - m) * 60 - s) * 1000);
};
const cairoTime = (ms) => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });
const GAP_MS = W.SEND_GAP_MS;
const SIGN = '*Learn With Ayman Admin Team* 💚';
const TEACHERS = `*بدأ العمل بالنظام الجديد: LWA Classroom*
الواجبات والدروس والمواد أصبحت كلها في حسابك على نظام الأكاديمية، بدلًا من Google Classroom.

🎬 *شاهد الشرح أولًا (فيديوهان قصيران، نحو 6 دقائق):*
https://lms.learnwithayman.com/watch/teachers

✅ *المطلوب منك اليوم:*
1. ادخل إلى حسابك: https://lms.learnwithayman.com
2. اختر كلمة المرور الخاصة بك.
3. ادخل إلى حسابك قبل كل حصة: أسئلة الطلاب تظهر هناك فقط، ولا تصل على واتساب.

إذا واجهتك أي مشكلة، فاكتب لنا هنا. جزاكم الله خيرًا.`;
const FAMILIES = `*Your new LWA Classroom is ready!*
Homework, lessons and materials are now in one place: your Learn With Ayman account. We no longer use Google Classroom for new homework.

🎬 *Watch how it works (1.5 minutes):*
https://lms.learnwithayman.com/watch/students

✅ *Please do this today:*
1. Log in with the details at the end of this message.
2. The LMS then asks you to choose your own password. From then on, use your new password.
3. Log in before every class. Announcements and your teacher's answers are in your account.
Any problem? Write to us here.

*فصلكم الجديد LWA Classroom جاهز!*
الواجبات والدروس والمواد أصبحت في مكان واحد: حسابكم على نظام الأكاديمية. لن نضع واجبات جديدة على Google Classroom.
🎬 شاهدوا الشرح من الرابط أعلاه (دقيقة ونصف، بالإنجليزية).
✅ ادخلوا بالبيانات الموجودة في آخر الرسالة، ثم سيطلب منكم النظام اختيار كلمة مرور خاصة بكم، فاستخدموها بعد ذلك. ونرجو الدخول قبل كل حصة.`;

const groupOf = (v) => String(v || '').trim();
const plain = (t) => t.replace(/\s*&+\s*/g, ' and '); // the phone cuts a message at the first "&"
const hello = (s) => `السلام عليكم / Assalamu Alaikum *${plain(String(s.name || '').trim())}* 🌿`;
const teacherText = () => `السلام عليكم معلمينا ومعلماتنا الأفاضل\n\n${TEACHERS}\n\n${SIGN}`;
const studentText = (s) => plain(`${hello(s)}\n\n${FAMILIES}\n\n${loginBlock(s)}\n${SIGN}`);

// Who gets it: [{ to, text, start }] (start = how the text begins, to know who has it already), and who has no group link
const recipients = async () => {
  const { testStudents } = await readSafe();
  const teachers = await User.find({ role: 'teacher' }).sort({ name: 1 });
  const students = await User.find({ role: 'student', _id: { $nin: testStudents } }).sort({ name: 1 });
  const t = teachers.map((x) => ({ name: x.name, to: groupOf(x.teacherGroupId), text: teacherText(), start: 'السلام عليكم معلمينا' }));
  const s = students.map((x) => ({ name: x.name, to: groupOf(x.studentGroupId), text: studentText(x), start: hello(x) }));
  return { teachers: t.filter((x) => x.to), students: s.filter((x) => x.to), noGroup: [...t, ...s].filter((x) => !x.to).map((x) => x.name.trim()) };
};

// For the page: how many get it, and how many still wait
const summary = async () => {
  const r = await recipients();
  return { teachers: r.teachers.length, students: r.students.length, noGroup: r.noGroup, minutes: Math.ceil((r.teachers.length + r.students.length) * GAP_MS / 60000), starts: cairoTime(Date.now() + firstWait()), waiting: await QueuedMessage.countDocuments({ actionId: ACTION, status: 'held' }), teacherText: TEACHERS, familyText: FAMILIES };
};

const send = async () => {
  const r = await recipients();
  const had = await QueuedMessage.find({ actionId: ACTION, status: { $ne: 'cancelled' } }, 'recipient messageBody').lean();
  const missing = (x) => !had.some((h) => h.recipient === x.to && h.messageBody.startsWith(x.start));
  const teachers = r.teachers.filter(missing);
  const students = r.students.filter(missing);
  const first = Date.now() + firstWait();
  let n = 0;
  for (const x of [...teachers, ...students]) await W.sendMessageHeld(x.to, x.text, ACTION, first - Date.now() + n++ * GAP_MS);
  return { teachers: teachers.length, students: students.length, noGroup: r.noGroup, starts: cairoTime(first) };
};
const stop = () => W.cancelHeld(ACTION);

module.exports = { send, stop, summary, firstWait, ACTION };
