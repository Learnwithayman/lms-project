const mongoose = require('mongoose');
const ClassSession = require('../models/ClassSession');
const User = require('../models/User');
const LateProgress = require('../models/LateProgress');
const whatsappClient = require('../utils/whatsappBot');
const { extractGroupCodes } = require('./scheduleController');
const { findClassStudent } = require('../utils/classStudent'); // 👪 22 Nov

// ==========================================
// ⏰ LATE FLOW (Step 2)
// ==========================================
// The clock is fixed to the class start time:
//   Reminder 1 unlocks at minute 3, reminder 2 at minute 8, reminder 3 at minute 13.
//   The teacher presses each one. At minute 15 the dashboard asks the teacher to record Absent.
//   "Student has joined" sends "class has started" to the student group (so parents know).

const STEP_MINUTES = { 1: 3, 2: 8, 3: 13 };
const EARLY_TOLERANCE_MS = 30 * 1000; // allow a 30-second clock difference between phone/PC and server

// Finds who the class is for and where to send (same order as markAttendance)
const resolveClassTarget = async (req) => {
  const { classId, studentGroupId, studentGroupName, title, zoomLink } = req.body;
  let studentName = title || 'Student';
  let studentDoc = null;
  let meetingLink = zoomLink || '';
  let subject = title;

  if (mongoose.Types.ObjectId.isValid(classId)) {
    const session = await ClassSession.findById(classId).populate('student');
    if (session) {
      studentDoc = session.student;
      meetingLink = session.meetingLink || meetingLink;
      subject = session.subject || subject;
    }
  } else if (studentGroupId && !/^👥/.test(String(studentGroupName || '')) && !/^👥/.test(String(title || ''))) { // 👥 Step 13: a group class names the whole group
    studentDoc = await findClassStudent({ studentGroupId, studentGroupName, title }); // 👪 the named child when siblings share the link
  }
  if (studentDoc && studentDoc.name) studentName = studentDoc.name;

  const codes = await extractGroupCodes(subject);
  const targetGroup = codes.student || studentDoc?.studentGroupId || studentDoc?.whatsappGroupId || studentGroupId || studentGroupName;

  const teacher = await User.findById(req.user._id);
  return { studentName, teacherName: teacher ? teacher.name : 'Teacher', meetingLink, targetGroup };
};

// ---------- Messages (reminder 1 keeps today's text; 2, 3 and "joined" as approved) ----------

// 👥 Item 42 (20 Dec): in a GROUP class the teacher ticks who is late. The message names them ("Kareem and Adam"),
// or says no one has joined yet (greeting the group). Nothing ticked / a one-to-one class: as before.
const lateWho = (body, fallback, noneText) => {
  const names = [...new Set((Array.isArray(body.lateNames) ? body.lateNames : []).map((n) => String(n || '').trim()).filter(Boolean))].slice(0, 30);
  if (body.noneJoined === true) return { name: fallback, note: `👥 *${noneText}*\n\n`, names: [], none: true };
  if (names.length) return { name: names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`, note: '', names, none: false };
  return { name: fallback, note: '', names: [], none: false };
};

const reminderMessage = (step, student, teacher, link, note = '') => {
  const joinLink = link || 'No link provided';
  if (step === 1) {
    return `السلام عليكم / Assalamu Alaikum *${student}*, ✨\n\n${note}Just a gentle reminder that our class is scheduled to begin right now. Your teacher, *${teacher}*, has opened the room and is waiting for you!\n\n🔗 *Join the class here:*\n${joinLink}\n\nWe hope you have a wonderful class! 📚\n\nWarm regards,\n*Learn With Ayman Support Team*`;
  }
  if (step === 2) {
    return `السلام عليكم / Assalamu Alaikum *${student}*, 🌿\n\n${note}⏰ A kind second reminder: your teacher, *${teacher}*, is still waiting for you in the class.\n\n🔗 *Join the class here:*\n${joinLink}\n\nWarm regards,\n*Learn With Ayman Support Team*`;
  }
  return `السلام عليكم / Assalamu Alaikum *${student}*,\n\n${note}⚠️ *Final reminder:* the waiting period ends in a few minutes. Please join now so the class is not recorded as absent.\n\n🔗 *Join the class here:*\n${joinLink}\n\nWarm regards,\n*Learn With Ayman Support Team*`;
};

const joinedMessage = (student, teacher) =>
  `السلام عليكم / Assalamu Alaikum, ✨\n\n✅ *${student}* has joined and the class with *${teacher}* has started. We wish you a wonderful class! 📚\n\nWarm regards,\n*Learn With Ayman Support Team*`;

// ☕ Item 40 (19 Dec): 1-hour classes have a short break at the middle (the teacher closes Zoom for its time limit and
// opens it again). "Late after break" tells the student group the break is over, with the Zoom link + Meeting ID + passcode.
const breakMessage = (student, teacher, link, note = '') =>
  `السلام عليكم / Assalamu Alaikum *${student}*, ☕\n\n${note}The break is over and your teacher, *${teacher}*, is back in the class and waiting for you. Please join now.\n\n🔗 *Join the class here:*\n${link || 'No link provided'}\n\nWarm regards,\n*Learn With Ayman Support Team*`;
const BREAK_MIN_CLASS = 55;   // classes of about 1 hour or more
const BREAK_AGAIN_MS = 3 * 60 * 1000;

// @desc    Send "Late after break" (from the middle of the class until it ends; again 3 minutes after the last one)
// @route   POST /api/schedule/late-after-break
// @access  Teacher
const sendLateAfterBreak = async (req, res) => {
  try {
    const { classId, startTime, endTime } = req.body;
    if (!classId || !startTime || !endTime) return res.status(400).json({ message: 'classId, startTime and endTime are required.' });
    const start = new Date(startTime).getTime();
    const end = new Date(endTime).getTime();
    if (!(end > start) || end - start < BREAK_MIN_CLASS * 60 * 1000) return res.status(400).json({ message: 'Late after break is for classes of 1 hour or more.' });
    const middle = start + (end - start) / 2;
    if (Date.now() + EARLY_TOLERANCE_MS < middle) return res.status(400).json({ message: 'Late after break opens at the middle of the class.' });
    if (Date.now() > end + 5 * 60 * 1000) return res.status(400).json({ message: 'This class has already ended.' });

    let progress = await LateProgress.findOne({ classId, teacher: req.user._id });
    const sent = progress && progress.breakReminders ? progress.breakReminders : [];
    const last = sent.length ? new Date(sent[sent.length - 1].sentAt).getTime() : 0;
    if (last && Date.now() + EARLY_TOLERANCE_MS < last + BREAK_AGAIN_MS) {
      return res.status(400).json({ message: 'You can send it again 3 minutes after the last one.', progress });
    }

    const { studentName, teacherName, meetingLink, targetGroup } = await resolveClassTarget(req);
    if (!targetGroup) return res.status(400).json({ message: 'No student group link found for this class, so no message was sent.' });

    if (!progress) progress = new LateProgress({ classId, teacher: req.user._id, startTime: new Date(start), studentName, reminders: [] });
    const who = lateWho(req.body, studentName, 'No one is back from the break yet.'); // 👥 Item 42
    progress.breakReminders.push({ sentAt: new Date(), names: who.names, none: who.none });
    await progress.save();

    const zoomExtra = meetingLink ? await require('../utils/zoomInfo').zoomLines(meetingLink) : ''; // 🆔 Meeting ID + passcode
    whatsappClient.sendMessage(targetGroup, breakMessage(who.name, teacherName, meetingLink ? meetingLink + zoomExtra : meetingLink, who.note));
    res.status(200).json({ message: 'Late after break message sent!', progress });
  } catch (error) {
    console.error('Error sending late after break:', error);
    res.status(500).json({ message: 'Server error while sending the late after break message.' });
  }
};

// @desc    Send late reminder 1, 2 or 3
// @route   POST /api/schedule/late-reminder
// @access  Teacher
const sendLateReminder = async (req, res) => {
  try {
    const { classId, startTime } = req.body;
    const step = Number(req.body.step);
    if (!classId || !startTime || !STEP_MINUTES[step]) {
      return res.status(400).json({ message: 'classId, startTime and step (1, 2 or 3) are required.' });
    }

    const start = new Date(startTime);
    const unlockAt = start.getTime() + STEP_MINUTES[step] * 60 * 1000;
    if (Date.now() + EARLY_TOLERANCE_MS < unlockAt) {
      return res.status(400).json({ message: `Reminder ${step} unlocks at minute ${STEP_MINUTES[step]} of the class.` });
    }

    let progress = await LateProgress.findOne({ classId, teacher: req.user._id });
    const sentSteps = progress ? progress.reminders.map((r) => r.step) : [];
    if (sentSteps.includes(step)) {
      return res.status(200).json({ message: `Reminder ${step} was already sent.`, progress });
    }
    if (step > 1 && !sentSteps.includes(step - 1)) {
      return res.status(400).json({ message: `Please send reminder ${step - 1} first.` });
    }

    const { studentName, teacherName, meetingLink, targetGroup } = await resolveClassTarget(req);
    if (!targetGroup) {
      return res.status(400).json({ message: 'No student group link found for this class, so no reminder was sent.' });
    }

    if (!progress) {
      progress = new LateProgress({ classId, teacher: req.user._id, startTime: start, studentName, reminders: [] });
    }
    const who = lateWho(req.body, studentName, 'No one has joined the class yet.'); // 👥 Item 42
    progress.reminders.push({ step, sentAt: new Date(), names: who.names, none: who.none });
    await progress.save();

    const zoomExtra = meetingLink ? await require('../utils/zoomInfo').zoomLines(meetingLink) : ''; // 🆔 Step 21: Meeting ID + passcode
    whatsappClient.sendMessage(targetGroup, reminderMessage(step, who.name, teacherName, meetingLink ? meetingLink + zoomExtra : meetingLink, who.note));
    res.status(200).json({ message: `Late reminder ${step} sent!`, progress });
  } catch (error) {
    console.error('Error sending late reminder:', error);
    res.status(500).json({ message: 'Server error while sending the late reminder.' });
  }
};

// @desc    Teacher confirms the student joined → "class has started" to the student group
// @route   POST /api/schedule/student-joined
// @access  Teacher
const markStudentJoined = async (req, res) => {
  try {
    const { classId, startTime } = req.body;
    if (!classId || !startTime) return res.status(400).json({ message: 'classId and startTime are required.' });

    let progress = await LateProgress.findOne({ classId, teacher: req.user._id });
    if (progress && progress.joinedAt) {
      return res.status(200).json({ message: 'Already marked as joined.', progress });
    }

    const { studentName, teacherName, targetGroup } = await resolveClassTarget(req);
    if (!targetGroup) {
      return res.status(400).json({ message: 'No student group link found for this class, so no message was sent.' });
    }

    if (!progress) {
      progress = new LateProgress({ classId, teacher: req.user._id, startTime: new Date(startTime), studentName, reminders: [] });
    }
    progress.joinedAt = new Date();
    await progress.save();

    whatsappClient.sendMessage(targetGroup, joinedMessage(studentName, teacherName));
    res.status(200).json({ message: 'Student marked as joined. Message sent!', progress });
  } catch (error) {
    console.error('Error marking student joined:', error);
    res.status(500).json({ message: 'Server error while marking the student as joined.' });
  }
};

// @desc    The teacher's late progress for recent classes (last 24 hours)
// @route   GET /api/schedule/late-progress
// @access  Teacher
const getLateProgress = async (req, res) => {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const list = await LateProgress.find({ teacher: req.user._id, startTime: { $gte: since } });
    res.status(200).json(list);
  } catch (error) {
    console.error('Error loading late progress:', error);
    res.status(500).json({ message: 'Server error while loading late progress.' });
  }
};

module.exports = { sendLateReminder, markStudentJoined, getLateProgress, sendLateAfterBreak, breakMessage }; // ☕ Item 40
