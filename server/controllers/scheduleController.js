const asyncHandler = require('express-async-handler');
const ClassSession = require('../models/ClassSession');
const User = require('../models/User');
const MessageLog = require('../models/MessageLog'); 
const MakeupRequest = require('../models/MakeupRequest'); 
const whatsappClient = require('../utils/whatsappBot');
const { google } = require('googleapis');
const { userGroupCodes, codesMatch, eventTeacherCodes, eventStudentCodes, cleanCode } = require('../utils/classMatch'); // 🔗 old group IDs + invite links
const { realClassesOnly } = require('../utils/freshStart'); // 🌱 Item 47 step 2
const { findClassStudent } = require('../utils/classStudent'); // 👪 22 Nov: named child when siblings share a link
const { joinLinkFor } = require('../utils/zoomInfo'); // 🎥 7 Dec: the teacher's saved room when a class has no link
const groupCtl = () => require('./groupController'); // 👥 Step 13: group courses (loaded when used: availability.js loads this file)
const mongoose = require('mongoose');
const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd'; // 🎁 Item 22: free trial reports
const path = require('path');
const fs = require('fs');

let CREDENTIALS_PATH = path.join(__dirname, '..', 'credentials.json'); 
if (!fs.existsSync(CREDENTIALS_PATH)) {
  CREDENTIALS_PATH = path.join(__dirname, '..', '..', 'credentials.json'); 
}
const auth = new google.auth.GoogleAuth({
  keyFile: CREDENTIALS_PATH,
  scopes: ['https://www.googleapis.com/auth/calendar'], // Updated to allow writing
});
const calendar = google.calendar({ version: 'v3', auth });

const extractGroupCodes = async (classTitle) => {
  let codes = { teacher: null, student: null };
  if (!classTitle || classTitle === 'Google Calendar Lesson') return codes;
  
  try {
    const now = new Date();
    const past = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));
    const future = new Date(now.getTime() + (30 * 24 * 60 * 60 * 1000));
    
    const response = await calendar.events.list({
      calendarId: 'admin@learnwithayman.com',
      timeMin: past.toISOString(),
      timeMax: future.toISOString(),
      q: classTitle, 
      singleEvents: true
    });
    
    const events = response.data.items || [];
    for (const event of events) {
      const description = event.description || "";
      
      const explicitTeacher = description.match(/TeacherGroup[^\n]*?chat\.whatsapp\.com\/([a-zA-Z0-9_-]+)/i);
      if (explicitTeacher) codes.teacher = `https://chat.whatsapp.com/${explicitTeacher[1].trim()}`;

      const explicitStudent = description.match(/StudentGroup[^\n]*?chat\.whatsapp\.com\/([a-zA-Z0-9_-]+)/i);
      if (explicitStudent) codes.student = `https://chat.whatsapp.com/${explicitStudent[1].trim()}`;

      if (!codes.teacher || !codes.student) {
          const allLinks = [...description.matchAll(/chat\.whatsapp\.com\/([a-zA-Z0-9_-]+)/gi)];
          if (allLinks.length > 0 && !codes.teacher) {
              codes.teacher = `https://chat.whatsapp.com/${allLinks[0][1].trim()}`;
          }
          if (allLinks.length > 1 && !codes.student) {
              codes.student = `https://chat.whatsapp.com/${allLinks[1][1].trim()}`;
          }
      }

      if (codes.teacher || codes.student) break;
    }
  } catch (error) {
    console.error('⚠ Calendar Link Extraction Error:', error.message);
  }
  return codes;
};

const scheduleClass = asyncHandler(async (req, res) => {
  const { teacherId, studentId, subject, startTime, durationMinutes, meetingLink, meetingId, passcode, teacherGroupName, studentGroupName } = req.body;

  if (!teacherId || !studentId || !subject || !startTime || !durationMinutes) {
    res.status(400);
    throw new Error('Please add all fields');
  }

  const session = await ClassSession.create({
    teacher: teacherId,
    student: studentId,
    subject,
    meetingLink: meetingLink || '',
    meetingId: meetingId || '', 
    passcode: passcode || '',
    startTime,
    durationMinutes,
    teacherGroupName: teacherGroupName || '', 
    studentGroupName: studentGroupName || ''  
  });

  const teacher = await User.findById(teacherId);
  const student = await User.findById(studentId);
  
  if (teacher) {
    const message = `⚠️ *Schedule Update Alert*\n\nالسلام عليكم / Assalamu Alaikum *${teacher.name}*,\n\nThere has been a change to your schedule regarding your class with *${student.name}*.\n\n📌 *Update Type:* 🔔 New Class Added\n🕒 *Class Time:* ${new Date(startTime).toLocaleString()}\n\nPlease check your Teacher Dashboard for full details. \n*Learn With Ayman Admin Team*`;
    const codes = await extractGroupCodes(subject);
    let targetPhone = codes.teacher || teacher.teacherGroupId || teacher.whatsappGroupId || teacherGroupName || teacher.name;
    whatsappClient.sendMessage(targetPhone, message);
  }
  res.status(201).json(session);
});

const getMyClasses = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const classes = await ClassSession.find({
    $or: [{ teacher: userId }, { student: userId }]
  }).populate('teacher', 'name email').populate('student', 'name email').sort({ startTime: 1 });
  res.status(200).json(classes);
});

const deleteClass = asyncHandler(async (req, res) => {
  const session = await ClassSession.findById(req.params.id)
    .populate('teacher', 'name whatsappGroupId teacherGroupId')
    .populate('student', 'name');

  if (!session) {
    res.status(404);
    throw new Error('Class not found');
  }

  if (session.teacher) {
    const message = `⚠️ *Schedule Update Alert*\n\nالسلام عليكم / Assalamu Alaikum *${session.teacher.name}*,\n\nThere has been a change to your schedule regarding your class with *${session.student.name}*.\n\n📌 *Update Type:* ❌ Canceled\n\nThis class has been removed from your schedule.\n\nPlease check your Teacher Dashboard for full details. \n*Learn With Ayman Admin Team*`;
    const codes = await extractGroupCodes(session.subject);
    let targetPhone = codes.teacher || session.teacher.teacherGroupId || session.teacher.whatsappGroupId || session.teacherGroupName || session.teacher.name;
    whatsappClient.sendMessage(targetPhone, message);
  }
  await session.deleteOne();
  res.status(200).json({ id: req.params.id });
});

const getAllClasses = asyncHandler(async (req, res) => {
  const classes = await ClassSession.find({})
    .populate('teacher', 'name email')
    .populate('student', 'name email')
    .sort({ startTime: 1 }); 
  res.status(200).json(classes);
});

const updateClass = asyncHandler(async (req, res) => {
  const { newStartTime } = req.body;
  const session = await ClassSession.findById(req.params.id)
    .populate('teacher', 'name whatsappGroupId teacherGroupId')
    .populate('student', 'name');

  if (!session) {
    res.status(404);
    throw new Error('Class not found');
  }
  session.startTime = newStartTime;
  await session.save();

  if (session.teacher) {
    const message = `⚠️ *Schedule Update Alert*\n\nالسلام عليكم / Assalamu Alaikum *${session.teacher.name}*,\n\nThere has been a change to your schedule regarding your class with *${session.student.name}*.\n\n📌 *Update Type:* 🔄 Rescheduled\n🕒 *New Class Time:* ${new Date(newStartTime).toLocaleString()}\n\nPlease check your Teacher Dashboard for full details. \n*Learn With Ayman Admin Team*`;
    const codes = await extractGroupCodes(session.subject);
    let targetPhone = codes.teacher || session.teacher.teacherGroupId || session.teacher.whatsappGroupId || session.teacherGroupName || session.teacher.name;
    whatsappClient.sendMessage(targetPhone, message);
  }
  res.status(200).json(session);
});

const endClass = async (req, res) => {
  try {
    const { classId, studentName, notes, classroomLink, whatsappGroupId, studentGroupId, durationMinutes, teacherGroupName, studentGroupName, title } = req.body;

    const teacher = await User.findById(req.user._id);
    if (!teacher) return res.status(404).json({ message: 'Teacher not found' });

    let session;
    if (mongoose.Types.ObjectId.isValid(classId)) {
      session = await ClassSession.findById(classId).populate('student');
    } 

    const subjectToSearch = session ? session.subject : (title || studentName);

    // 🕒 Step 22 (23 Nov): the length comes from the Google Calendar event (end minus start), not from the browser
    // (🎁 Item 22, 10 Dec: read BEFORE any message, because the description also says whether this is a free trial)
    let calendarMinutes = null;
    let calendarDescription = '';
    if (classId && !mongoose.Types.ObjectId.isValid(classId)) {
      try {
        const ev = await calendar.events.get({ calendarId: 'admin@learnwithayman.com', eventId: classId });
        const evStart = new Date(ev.data.start.dateTime || ev.data.start.date).getTime();
        const evEnd = new Date(ev.data.end.dateTime || ev.data.end.date).getTime();
        if (evEnd > evStart) calendarMinutes = Math.round((evEnd - evStart) / 60000);
        calendarDescription = ev.data.description || '';
      } catch (err) {
        console.error('End class: could not read the calendar event, using the browser length:', err.message);
      }
    }

    // 🎁 Item 22 (10 Dec): a FREE TRIAL → the trial report goes to the ADMIN GROUP ONLY (Ayman edits it, then sends it
    // to the parent himself). Before this, a trial had no family group in its description, so the notes fell back to
    // the TEACHER group.
    const TR = require('../utils/trialReport');
    const isTrial = TR.isTrialClass(calendarDescription, subjectToSearch);
    let savedNotes = notes;
    let familyGroup = null; // 📚 Item 45: where Class Completed went (stays empty for a free trial)
    let fullMessage = false; // 💬 Item 47 step 12b
    if (isTrial) {
      const trialInfo = require('../utils/trialReminder').parseTrial(calendarDescription) || {};
      const answers = TR.cleanAnswers(req.body.trial);
      const hasAnswers = Object.values(answers).some((v) => v);
      const body = hasAnswers ? TR.reportBody(answers) : `📝 *Notes:*\n${notes || 'No notes provided.'}`;
      savedNotes = hasAnswers ? body : notes;
      const child = trialInfo.name || String(subjectToSearch || '').replace(/^\s*🎁\s*Free trial\s*:?\s*/i, '') || studentName;
      whatsappClient.sendMessage(ADMIN_GROUP_TARGET, TR.adminMessage({ child, teacherName: teacher.name, parentPhone: trialInfo.phone, body }));
      const leadId = TR.leadIdOf(calendarDescription);
      if (leadId) {
        try {
          const Lead = require('../models/Lead');
          const lead = await Lead.findById(leadId);
          if (lead && lead.status !== 'Enrolled') { lead.status = 'Trial Done'; await lead.save(); }
        } catch (err) {
          console.error('🎁 End class: could not mark the lead Trial Done:', err.message);
        }
      }
    } else {
      const codes = await extractGroupCodes(subjectToSearch);

      let messageText = `🎓 *Class Completed!*\n*Teacher:* ${teacher.name}\n*Student:* ${studentName || session?.student?.name || 'Student'}\n\n📝 *Class Notes:*\n${notes || 'No notes provided.'}\n\n📚 *Homework:*\nHomework has been assigned! Please check Google Classroom to view the requirements and upload the completed assignment:\n🔗 ${classroomLink || 'https://classroom.google.com'}`;

      let targetPhone = codes.student || session?.student?.studentGroupId || session?.student?.whatsappGroupId || studentGroupId || whatsappGroupId || studentGroupName || studentName;

      if (targetPhone) {
        // 💬 Item 47 step 12b: where the new system is on, one full message goes out at the end instead (after the homework is saved)
        fullMessage = await require('../utils/classMessage').isOn({ session, isGroup: /LMSGroupID/i.test(calendarDescription), find: () => findClassStudent({ studentGroupId: studentGroupId || whatsappGroupId, studentGroupName: studentGroupName || studentName || title || 'Student', title: subjectToSearch }) });
        if (!fullMessage) whatsappClient.sendMessage(targetPhone, messageText);
        familyGroup = targetPhone;
      }
    }
    const finalDuration = calendarMinutes || (durationMinutes ? Number(durationMinutes) : 60);
    const finalStudentGroup = studentGroupName || studentName || title || 'Student';
    // 👥 Step 13: a group class is never a personal class (no student, attendance per member)
    const groupIdMatch = calendarDescription.match(/LMSGroupID[\s*:-]*([a-f0-9]{24})/i);
    const groupId = groupIdMatch ? groupIdMatch[1] : null;

    if (session) {
      session.status = 'completed';
      session.notes = savedNotes;
      session.durationMinutes = finalDuration;
      if (!session.studentGroupName || session.studentGroupName.trim() === '') {
          session.studentGroupName = finalStudentGroup;
      }
      await session.save();
    } else {
      // 👪 22 Nov: the named child when brothers / sisters share the link (was: the first student found)
      const studentUser = groupId ? null : await findClassStudent({ studentGroupId: studentGroupId || whatsappGroupId, studentGroupName: finalStudentGroup, title: subjectToSearch });
      session = await ClassSession.create({
        teacher: req.user._id,
        student: studentUser ? studentUser._id : null, 
        subject: subjectToSearch || 'Google Calendar Lesson',
        startTime: new Date(),
        durationMinutes: finalDuration,
        status: 'completed',
        notes: savedNotes,
        teacherGroupName: teacherGroupName || '', 
        studentGroupName: finalStudentGroup  
      });
    }

    // 📘 Item 19 A0 (13 Dec): the study part(s) taught today (the next "Today" guess starts from these)
    if (session && Array.isArray(req.body.studyParts) && req.body.studyParts.length) {
      try {
        const SP = require('../utils/studyParts');
        session.studyParts = SP.cleanPartKeys(req.body.studyParts, await SP.listParts());
        await session.save();
      } catch (partsError) {
        console.error('📘 End class: could not save the study parts:', partsError.message);
      }
    }

    if (groupId && session) {
      await groupCtl().finishGroupClass({ session, groupId, teacher, attendance: req.body.groupAttendance, recordingLink: req.body.recordingLink, minutes: finalDuration });
    }

    // 📖 Item 19 B3 (15 Dec): Passed / Repeat per lesson → the student's (or group's) next lesson + catch-ups
    if (session && Array.isArray(req.body.lessons) && req.body.lessons.length) {
      try {
        await require('../utils/lessonPath').saveFromEndClass({ session, lessons: req.body.lessons });
      } catch (lessonError) {
        console.error('📖 End class: could not save the lesson result:', lessonError.message);
      }
      // 📤 Item 19 C (17 Dec): "Send this lesson to the student" (after the class is saved: a failure never stops End Class)
      try {
        const SL = require('../utils/sentLessons');
        const ready = await SL.sendFromEndClass({ session, lessons: req.body.lessons, teacher });
        // 📚 Item 45 (23 Dec): a lesson was really saved → one more message to the same group, after Class Completed
        if (ready.count && familyGroup && !fullMessage) {
          const who = ready.names.length === 1 ? ready.names[0] : (studentName || finalStudentGroup);
          whatsappClient.sendMessage(familyGroup, SL.readyMessage({ who, titles: ready.titles }));
        }
      } catch (sendError) {
        console.error('📤 End class: could not send the lesson:', sendError.message);
      }
    }

    // 🏠 Item 47 step 4 (25 Dec): the homework (null = the new system is not on for this student: nothing changes)
    const homework = await require('../utils/homework').saveFromEndClass({ session, teacher, body: req.body.homework, isTrial, classId });
    if (fullMessage) whatsappClient.sendMessage(familyGroup, await require('../utils/classMessage').text({ session, teacherName: teacher.name, studentName }));

    if (session && session.student) {
      const studentDoc = await User.findById(session.student._id || session.student);
      if (studentDoc && studentDoc.subscription && studentDoc.subscription.status === 'active') {
        studentDoc.subscription.classesUsed = (studentDoc.subscription.classesUsed || 0) + 1;
        // 🔄 Step 17: no more "expired" here; the cycle always renews on its PayPal date (classes are calculated)
        await studentDoc.save();
      }
    }

    res.status(200).json({ message: 'Class ended successfully!', updatedClass: session, ...homework });
  } catch (error) {
    console.error('🚨 Error ending class:', error);
    res.status(500).json({ message: 'Server error while ending class.' });
  }
};

const markAttendance = async (req, res) => {
  try {
    const { classId, attendanceStatus, studentGroupId, studentGroupName, title, startTime, zoomLink, durationMinutes, teacherGroupName } = req.body;
    let session;
    
    if (mongoose.Types.ObjectId.isValid(classId)) {
      session = await ClassSession.findById(classId).populate('student').populate('teacher', 'name');
      if (!session) return res.status(404).json({ message: 'Class not found' });
    } else {
      // 👥 Step 13: in a group class each member is marked in the End class box, never the whole class
      const isGroupClass = /^👥\s*Group:/i.test(String(studentGroupName || '')) || /^👥/.test(String(title || ''));
      if (isGroupClass && attendanceStatus === 'Absent') return res.status(400).json({ message: 'This is a group class: mark absent students in the End class box.' });
      const studentUser = isGroupClass ? null : await findClassStudent({ studentGroupId, studentGroupName, title }); // 👪 22 Nov: the named child when siblings share the link
      const teacherUser = await User.findById(req.user._id);
      session = {
        student: studentUser || { name: title || 'Student' },
        teacher: { name: teacherUser ? teacherUser.name : 'Teacher', _id: teacherUser?._id },
        meetingLink: zoomLink || '',
        subject: title || 'Google Calendar Lesson'
      };
    }

    const subjectToSearch = session.subject || title;
    const codes = await extractGroupCodes(subjectToSearch);

    let targetGroup = codes.student || session.student?.studentGroupId || session.student?.whatsappGroupId || studentGroupId || studentGroupName;

    if (targetGroup) {
      let message = '';
      if (attendanceStatus === 'Late') {
        if (session.meetingLink) session.meetingLink = session.meetingLink + await require('../utils/zoomInfo').zoomLines(session.meetingLink); // 🆔 Step 21 (text only, not saved)
        message = `السلام عليكم / Assalamu Alaikum *${session.student.name || 'Student'}*, ✨\n\nJust a gentle reminder that our class is scheduled to begin right now. Your teacher, *${session.teacher.name}*, has opened the room and is waiting for you!\n\n🔗 *Join the class here:*\n${session.meetingLink || 'No link provided'}\n\nWe hope you have a wonderful class! 📚\n\nWarm regards,\n*Learn With Ayman Support Team*`;
      } else if (attendanceStatus === 'Absent') {
        message = `السلام عليكم / Assalamu Alaikum *${session.student.name || 'Student'}*,\n\nWe hope everything is proceeding smoothly on your end and that you are safe and well. 🌿\n\nWe noticed that you haven't joined the meeting today. Since the 15-minute waiting period has passed, the teacher has now closed the meeting room. \n\n⚠️ *Please note: As per our attendance policy, this session is marked as absent and is not eligible for a makeup class.*\n\nWe look forward to seeing you at your next scheduled time, Insha'Allah! \n\nWarm regards,\n*Learn With Ayman Support Team*`;
      }
      whatsappClient.sendMessage(targetGroup, message);
    }

    if (attendanceStatus === 'Absent' && session.student && session.student._id) {
      const studentDoc = await User.findById(session.student._id);
      if (studentDoc && studentDoc.subscription && studentDoc.subscription.status === 'active') {
        studentDoc.subscription.classesUsed = (studentDoc.subscription.classesUsed || 0) + 1;
        // 🔄 Step 17: no more "expired" here; the cycle always renews on its PayPal date (classes are calculated)
        await studentDoc.save();
      }
    }

    if (attendanceStatus === 'Absent') {
      const finalDuration = durationMinutes ? Number(durationMinutes) : 60;
      if (mongoose.Types.ObjectId.isValid(classId) && session.save) {
        session.status = 'completed'; 
        session.notes = 'Student marked Absent. Class fully counted for teacher payroll.';
        if (!session.durationMinutes) session.durationMinutes = finalDuration;
        await session.save();
      } else {
        await ClassSession.create({
          teacher: req.user._id,
          student: session.student?._id || null,
          subject: session.subject,
          startTime: startTime || new Date(),
          durationMinutes: finalDuration,
          status: 'completed', 
          notes: 'Student marked Absent. Class fully counted for teacher payroll.',
          teacherGroupName: teacherGroupName || '',
          studentGroupName: studentGroupName || ''
        });
      }
    }
    res.status(200).json({ message: `Attendance marked as ${attendanceStatus} and message sent!` });
  } catch (error) {
    console.error('Error marking attendance:', error);
    res.status(500).json({ message: 'Server error while marking attendance.' });
  }
};

const getCompletedClasses = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const userIdentifiers = [
      user.studentGroupId,
      user.teacherGroupId,
      user.whatsappGroupId,
      ...(user.legacyGroupIds || []), // 🔗 old group IDs kept after the link fix
      user.name
    ].filter(Boolean); 

    const completedClasses = await ClassSession.find({
      $or: [
        { teacher: req.user._id }, 
        { student: req.user._id },
        { teacherGroupName: { $in: userIdentifiers } },
        { studentGroupName: { $in: userIdentifiers } }
      ],
      status: { $in: ['completed', 'cancelled'] } 
    }).sort({ startTime: -1 }); 
    
    res.status(200).json(completedClasses);
  } catch (error) {
    console.error("Error in getCompletedClasses:", error);
    res.status(500).json({ message: 'Server error fetching progress.' });
  }
};

const getTeacherEarnings = async (req, res) => {
  try {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const completedClasses = await ClassSession.find({
      teacher: req.user._id,
      status: 'completed',
      startTime: { $gte: startOfMonth },
      ...(await realClassesOnly()) // 🌱 Item 47 step 2: the made-up test student is never paid
    });

    const totalMinutes = completedClasses.reduce((sum, cls) => sum + (cls.durationMinutes || 0), 0);
    const hourlyRate = req.user.hourlyRate || 4.0;
    const totalHours = totalMinutes / 60;
    const baseEarnings = totalHours * hourlyRate;

    // 🐛 FIX 22 Nov: bonuses / deductions the admin adds were saved but never shown to the teacher —
    // this endpoint didn't look at teacher.adjustments at all. Now it does, for the current month.
    const teacher = await User.findById(req.user._id);
    const thisMonthAdjustments = ((teacher && teacher.adjustments) || [])
      .filter((adj) => new Date(adj.date) >= startOfMonth)
      .sort((a, b) => new Date(b.date) - new Date(a.date));
    const adjustmentsTotal = thisMonthAdjustments.reduce((sum, adj) => sum + adj.amount, 0);
    const finalEarnings = baseEarnings + adjustmentsTotal;

    res.status(200).json({
      totalMinutes,
      totalHours: totalHours.toFixed(2),
      hourlyRate,
      currentEarnings: baseEarnings.toFixed(2), // base pay from hours only (kept for anything already reading this field)
      baseEarnings: baseEarnings.toFixed(2),
      adjustmentsTotal: adjustmentsTotal.toFixed(2),
      finalEarnings: finalEarnings.toFixed(2),
      adjustments: thisMonthAdjustments.map((adj) => ({ amount: adj.amount, reason: adj.reason || '', date: adj.date }))
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error calculating payroll.' });
  }
};

const getAdminPayrollReport = async (req, res) => {
  try {
    const queryMonth = req.query.month ? Number(req.query.month) : new Date().getMonth() + 1;
    const queryYear = req.query.year ? Number(req.query.year) : new Date().getFullYear();

    const startOfMonth = new Date(queryYear, queryMonth - 1, 1);
    const endOfMonth = new Date(queryYear, queryMonth, 0, 23, 59, 59, 999);

    const teachers = await User.find({ role: { $regex: /teacher/i } });
    const realOnly = await realClassesOnly(); // 🌱 Item 47 step 2: the made-up test student is never paid

    const payrollReport = await Promise.all(teachers.map(async (teacher) => {
      const completedClasses = await ClassSession.find({
        teacher: teacher._id,
        status: 'completed',
        startTime: { $gte: startOfMonth,$lte: endOfMonth },
        ...realOnly
      });

      const totalMinutes = completedClasses.reduce((sum, cls) => sum + (cls.durationMinutes || 0), 0);
      const hourlyRate = teacher.hourlyRate || 3.0; 
      const totalHours = totalMinutes / 60;
      const baseEarnings = totalHours * hourlyRate;

      let adjustmentsTotal = 0;
      if (teacher.adjustments && teacher.adjustments.length > 0) {
        const thisMonthAdjustments = teacher.adjustments.filter(adj => {
          const adjDate = new Date(adj.date);
          return adjDate >= startOfMonth && adjDate <= endOfMonth;
        });
        adjustmentsTotal = thisMonthAdjustments.reduce((sum, adj) => sum + adj.amount, 0);
      }

      return {
        teacherId: teacher._id,
        name: teacher.name,
        email: teacher.email,
        totalHours: totalHours.toFixed(2),
        hourlyRate,
        baseEarnings: baseEarnings.toFixed(2),
        adjustmentsTotal: adjustmentsTotal.toFixed(2),
        finalEarnings: (baseEarnings + adjustmentsTotal).toFixed(2)
      };
    }));
    
    res.status(200).json(payrollReport);
  } catch (error) {
    console.error('Server error generating payroll report:', error);
    res.status(500).json({ message: 'Server error generating payroll report.' });
  }
};

const addTeacherAdjustment = async (req, res) => {
  try {
    const { teacherId, amount, reason } = req.body;
    const teacher = await User.findById(teacherId);
    if (!teacher) return res.status(404).json({ message: 'Teacher not found' });

    const value = Number(amount);
    teacher.adjustments.push({ amount: value, reason: reason });
    await teacher.save();

    // 🐛✨ FIX 22 Nov: the teacher was never told a bonus/deduction was added — now a WhatsApp message goes out,
    // and the amount now shows in their own dashboard too (see getTeacherEarnings above).
    const targetGroup = (teacher.teacherGroupId || teacher.whatsappGroupId || '').trim();
    let notified = false;
    if (targetGroup) {
      const isBonus = value >= 0;
      const message = isBonus
        ? `السلام عليكم / Assalamu Alaikum *${teacher.name}*! ✨\n\n🎁 *A bonus has been added to your account:*\n💵 *Amount:* $${value.toFixed(2)}\n📝 *Reason:* ${reason || 'No reason given'}\n\nIt will show in your dashboard and count toward this month's payroll. Thank you for your hard work! 🌿\n\n*Learn With Ayman Admin Team*`
        : `السلام عليكم / Assalamu Alaikum *${teacher.name}*,\n\n📋 *A payroll adjustment has been made to your account:*\n💵 *Amount:* -$${Math.abs(value).toFixed(2)}\n📝 *Reason:* ${reason || 'No reason given'}\n\nIt will show in your dashboard. Please contact the admin if you have any questions.\n\n*Learn With Ayman Admin Team*`;
      try {
        await whatsappClient.sendMessage(targetGroup, message);
        notified = true;
      } catch (sendError) {
        console.error('Could not notify the teacher of their adjustment:', sendError.message);
      }
    }

    res.status(200).json({ message: `Adjustment added successfully!${notified ? ' The teacher was notified on WhatsApp.' : targetGroup ? ' (Could not reach WhatsApp — please tell them by hand.)' : ' (No group link saved — please tell them by hand.)'}`, teacher, notified });
  } catch (error) {
    res.status(500).json({ message: 'Server error adding adjustment.' });
  }
};

// 🔁 Step 7: a saved class record belongs to a calendar class only when its time is close
// (started / cancelled records use the class start; End Class saves the end time, up to 3 hours later)
const sameClassTime = (dbStart, gcalStart) => {
  const db = new Date(dbStart).getTime();
  const cal = new Date(gcalStart).getTime();
  return db >= cal - 15 * 60 * 1000 && db <= cal + 3 * 60 * 60 * 1000;
};

const getTeacherSchedule = async (req, res) => {
  try {
    const targetUserId = req.user?.id || req.user?._id;
    const databaseUser = await User.findById(targetUserId);
    
    if (!databaseUser) return res.status(404).json({ message: 'User profile not found' });

    const isTeacher = databaseUser.role === 'teacher';
    
    let searchId = isTeacher 
        ? (databaseUser.whatsappGroupId || databaseUser.teacherGroupId || databaseUser.groupId || databaseUser.whatsappGroup)
        : (databaseUser.studentGroupId || databaseUser.whatsappGroupId || databaseUser.groupId || databaseUser.whatsappGroup);

    if (searchId) searchId = searchId.trim();
    
    const cleanSearch = searchId ? searchId.replace('https://chat.whatsapp.com/', '').trim() : '';

    const myCalendarId = 'admin@learnwithayman.com'; 
    const now = new Date();
    const tenHoursAgo = new Date(now.getTime() - (10 * 60 * 60 * 1000));
    const nextWeek = new Date();
    nextWeek.setDate(now.getDate() + 7);

    const response = await calendar.events.list({
      calendarId: myCalendarId,
      timeMin: tenHoursAgo.toISOString(), 
      timeMax: nextWeek.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
    });

    const events = response.data.items || [];

    let processedClasses = events.map(event => {
      const start = event.start.dateTime || event.start.date;
      const end = event.end?.dateTime || event.end?.date; 
      const description = event.description || "";
      
      const teacherMatch = description.match(/TeacherGroupID[\s*:-]*([0-9]+@g\.us)/i) || description.match(/(?:teachergroup|teacher id|group id|id)[\s*:-]*([0-9]+@g\.us)/i) || description.match(/TeacherGroup[^\d]*([0-9]+@g\.us)/i);
      let extractedTeacherId = teacherMatch ? teacherMatch[1].trim() : null;

      const studentMatch = description.match(/StudentGroupID[\s*:-]*([0-9]+@g\.us)/i) || description.match(/(?:studentgroup|student id|id)[\s*:-]*([0-9]+@g\.us)/i) || description.match(/StudentGroup[^\d]*([0-9]+@g\.us)/i);
      let studentGroupId = studentMatch ? studentMatch[1].trim() : null;

      const cleanDesc = description.replace(/<[^>]*>?/gm, ' ').replace(/&nbsp;/g, ' ');
      
      if (!extractedTeacherId) {
          const tLink = cleanDesc.match(/Teacher\s*Group\s*Link[^a-zA-Z0-9]{0,30}?(?:https?:\/\/)?chat\.whatsapp\.com\/([a-zA-Z0-9_-]+)/i);
          const tAlpha = cleanDesc.match(/(?:TeacherGroupID|TeacherGroup|Teacher ID|Group ID)[\s*:-]*([a-zA-Z0-9_-]{10,})/i);
          if (tLink && tLink[1] !== 'null') extractedTeacherId = tLink[1].trim();
          else if (tAlpha && tAlpha[1] !== 'null') extractedTeacherId = tAlpha[1].trim();
      }

      if (!studentGroupId) {
          const sLink = cleanDesc.match(/Student\s*Group\s*Link[^a-zA-Z0-9]{0,30}?(?:https?:\/\/)?chat\.whatsapp\.com\/([a-zA-Z0-9_-]+)/i);
          const sAlpha = cleanDesc.match(/(?:StudentGroupID|StudentGroup|Student ID)[\s*:-]*([a-zA-Z0-9_-]{10,})/i);
          if (sLink && sLink[1] !== 'null') studentGroupId = sLink[1].trim();
          else if (sAlpha && sAlpha[1] !== 'null') studentGroupId = sAlpha[1].trim();
      }

      const studentNameMatch = description.match(/StudentGroupName[\s*:-]*([^\n<]+)/i);
      const studentGroupName = studentNameMatch ? studentNameMatch[1].trim() : null;

      const zoomMatch = description.match(/(https:\/\/[^\s<"]*zoom\.us[^\s<"]*)/i);
      const zoomLink = zoomMatch ? zoomMatch[1] : null;

      const classroomMatch = description.match(/(?:classroom|link|classwork)[\s*:-]*(https?:\/\/[^\s<"]+)/i) || description.match(/(https:\/\/classroom\.google\.com[^\s<"]*)/i);
      const classroomLink = classroomMatch ? (classroomMatch[1] || classroomMatch[2]) : null;

      return {
        teacherCodes: eventTeacherCodes(event), // 🔗 every teacher code in the class (old ID + invite link)
        studentCodes: eventStudentCodes(event), // 🔗 every student code in the class
        id: event.id,
        title: event.summary,
        startTime: new Date(start),
        endTime: new Date(end), 
        teacherGroupId: extractedTeacherId,
        studentGroupId: studentGroupId,
        studentGroupName: studentGroupName, 
        zoomLink: zoomLink,
        classroomLink: classroomLink,
        groupId: ((description.match(/LMSGroupID[\s*:-]*([a-f0-9]{24})/i) || [])[1]) || null // 👥 Step 13
      };
    });

    // 🔗 Group fix: match on ANY saved code of the user (invite link or old ID) against ANY code in the class
    const myCodes = [...userGroupCodes(databaseUser, isTeacher ? 'teacherGroupId' : 'studentGroupId'), ...[databaseUser.groupId, databaseUser.whatsappGroup].map(cleanCode)].filter((c) => c && c.length > 5);

    // 👥 Step 13: the groups this student belongs to (active members only)
    let myGroupIds = [];
    if (!isTeacher) {
      try {
        const Group = require('../models/Group');
        const groups = await Group.find({ active: true, 'members.student': databaseUser._id }, 'members');
        myGroupIds = groups.filter((g) => g.members.some((m) => String(m.student) === String(databaseUser._id) && !m.leftAt)).map((g) => String(g._id));
      } catch (groupError) {
        console.error('👥 Could not load the groups of this student:', groupError.message); // never break the class list
      }
    }

    const userSpecificClasses = processedClasses.filter((cls) => {
      const isValidId = myCodes.length > 0;

      if (isTeacher) {
        return isValidId ? codesMatch(cls.teacherCodes, myCodes) : false;
      } else {
        const sMatch = isValidId && codesMatch(cls.studentCodes, myCodes);
        
        const dbName = databaseUser.name ? databaseUser.name.toLowerCase().trim() : '';
        const clsName = cls.studentGroupName ? cls.studentGroupName.toLowerCase().trim() : '';
        const nMatch = clsName && dbName && (clsName === dbName || clsName.includes(dbName) || dbName.includes(clsName));
        
        if (cls.groupId) return myGroupIds.includes(cls.groupId); // 👥 Step 13: group classes only for their members
        return sMatch || nMatch;
      }
    });

    const userIdentifiers = [
      databaseUser.studentGroupId,
      databaseUser.teacherGroupId,
      databaseUser.whatsappGroupId,
      ...(databaseUser.legacyGroupIds || []), // 🔗 old group IDs kept after the link fix
      databaseUser.name
    ].filter(Boolean);

    const twelveHoursAgo = new Date(now.getTime() - (12 * 60 * 60 * 1000));
    
    const query = {
      status: { $in: ['completed', 'cancelled'] },
      startTime: { $gte: twelveHoursAgo },$or: [
        { teacher: databaseUser._id },
        { student: databaseUser._id },
        { teacherGroupName: { $in: userIdentifiers } },
        { studentGroupName: { $in: userIdentifiers } }
      ]
    };

    const recentlyCompletedDB = await ClassSession.find(query);

    const finalSchedule = userSpecificClasses.filter(gcalClass => {
      const alreadyDone = recentlyCompletedDB.some(dbClass => {
        return (
          (dbClass.studentGroupName && gcalClass.studentGroupName && dbClass.studentGroupName === gcalClass.studentGroupName) || 
          (dbClass.subject && dbClass.subject === gcalClass.title)
        ) && sameClassTime(dbClass.startTime, gcalClass.startTime); // 🔁 Step 7: hide only that one class
      });
      if (alreadyDone) return false; 
      return true; 
    });

    // 🎥 7 Dec: a class with no meeting link (every free trial) gets the teacher's saved room, the same link the
    // WhatsApp reminders use, so the card shows a Join button instead of "No meeting link attached".
    for (const cls of finalSchedule) {
      if (cls.zoomLink || !cls.teacherGroupId) continue;
      try { cls.zoomLink = (await joinLinkFor('', cls.teacherGroupId)) || null; } catch (e) { /* the card keeps "No meeting link" */ }
    }

    // 👥 Step 13: the teacher gets the member list of each group class (for the End class box)
    if (isTeacher) {
      const groupCache = {};
      for (const cls of finalSchedule) {
        if (!cls.groupId) continue;
        if (!(cls.groupId in groupCache)) groupCache[cls.groupId] = await groupCtl().membersForClass(cls.groupId);
        cls.group = groupCache[cls.groupId];
      }
    }

    // ⚡ Row 61 (2 Jan 2027): ?light=1 = the cards at once, without the extras below; the page then asks again for them
    if (req.query?.light === '1') return res.status(200).json(finalSchedule);

    // 📘 Item 19 A0 (13 Dec): each card's study parts + today's guess (a card without parts stays as before)
    try {
      await require('../utils/studyParts').attachToCards(finalSchedule, databaseUser, isTeacher);
    } catch (partsError) {
      console.error('📘 Could not add the study parts to the cards:', partsError.message);
    }

    res.status(200).json(finalSchedule);
  } catch (error) {
    console.error('❌ Error fetching Schedule:', error.message);
    res.status(500).json({ message: 'Server error while fetching schedule' });
  }
};

const getAdminLiveMonitor = async (req, res) => {
  try {
    const teachers = await User.find({ role: { $regex: /teacher/i } });
    const now = new Date();
    const yesterday = new Date(now.getTime() - (24 * 60 * 60 * 1000));
    const tomorrow = new Date(now.getTime() + (24 * 60 * 60 * 1000));

    const response = await calendar.events.list({
      calendarId: 'admin@learnwithayman.com',
      timeMin: yesterday.toISOString(),
      timeMax: tomorrow.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
    });
    
    const events = response.data.items || [];
    const processedClasses = events.map(event => {
      const description = event.description || "";
      
      const tOld = description.match(/TeacherGroupID[\s*:-]*([0-9]+@g\.us)/i) || description.match(/(?:teachergroup|teacher id|group id|id)[\s*:-]*([0-9]+@g\.us)/i) || description.match(/TeacherGroup[^\d]*([0-9]+@g\.us)/i);
      let extractedTeacherId = tOld ? tOld[1].trim() : null;

      if (!extractedTeacherId) {
        const cleanDesc = description.replace(/<[^>]*>?/gm, ' ').replace(/&nbsp;/g, ' ');
        const tLink = cleanDesc.match(/TeacherGroupLink[\s\S]*?chat\.whatsapp\.com\/([a-zA-Z0-9_-]+)/i);
        const tAlpha = cleanDesc.match(/(?:TeacherGroupID|TeacherGroup|Teacher ID|Group ID)[\s*:-]*([a-zA-Z0-9_-]{10,})/i);
        if (tLink && tLink[1] !== 'null') extractedTeacherId = tLink[1].trim();
        else if (tAlpha && tAlpha[1] !== 'null') extractedTeacherId = tAlpha[1].trim();
      }

      const studentNameMatch = description.match(/StudentGroupName[\s*:-]*([^\n<]+)/i);
      const zoomMatch = description.match(/(https:\/\/[^\s<"]*zoom\.us[^\s<"]*)/i);
      
      return {
        teacherCodes: eventTeacherCodes(event), // 🔗 every teacher code in the class (old ID + invite link)
        id: event.id,
        title: event.summary,
        startTime: new Date(event.start.dateTime || event.start.date),
        teacherGroupId: extractedTeacherId,
        studentGroupName: studentNameMatch ? studentNameMatch[1].trim() : null,
        zoomLink: zoomMatch ? zoomMatch[1] : null,
      };
    });

    const dbClasses = await ClassSession.find({
      status: { $in: ['completed', 'started', 'in-progress', 'cancelled'] }, 
      startTime: { $gte: yesterday }
    }).populate('teacher', 'name');

    const liveMonitorData = teachers.map(teacher => {
      // 🔗 Group fix: any saved code of the teacher (invite link or old ID) against any code in the class
      const teacherCodes = [...userGroupCodes(teacher, 'teacherGroupId'), cleanCode(teacher.groupId)].filter((c) => c && c.length > 5);

      const teacherGcal = processedClasses.filter(cls => {
        if (!teacherCodes.length) return false;
        return codesMatch(cls.teacherCodes, teacherCodes);
      });
      const teacherDbClasses = dbClasses.filter(dbCls => dbCls.teacher && dbCls.teacher._id.toString() === teacher._id.toString());

      const teacherCompleted = teacherDbClasses.filter(cls => cls.status === 'completed');
      const teacherLive = teacherDbClasses.filter(cls => cls.status === 'started' || cls.status === 'in-progress');

      const upcoming = teacherGcal.filter(gcalClass => {
        const isInDb = teacherDbClasses.some(dbClass => 
          ((dbClass.studentGroupName && gcalClass.studentGroupName && dbClass.studentGroupName === gcalClass.studentGroupName) || 
          (dbClass.subject === gcalClass.title)) && sameClassTime(dbClass.startTime, gcalClass.startTime) // 🔁 Step 7: hide only that one class
        );
        return !isInDb;
      });

      return {
        teacherName: teacher.name,
        upcoming: upcoming,
        live: teacherLive, 
        completed: teacherCompleted
      };
    }).filter(group => group.upcoming.length > 0 || group.completed.length > 0 || group.live.length > 0); 

    res.status(200).json(liveMonitorData);
  } catch (error) {
    console.error('Error fetching Live Monitor:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const resendReminder = async (req, res) => {
  try {
    const { classData } = req.body;
    const timeString = new Date(classData.startTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: "Africa/Cairo" });
    const codes = await extractGroupCodes(classData.title);
    
    let teacherSearchTerm = codes.teacher || classData.teacherGroupId;
    let studentSearchTerm = codes.student || classData.studentGroupId || classData.studentGroupName;

    if (teacherSearchTerm) {
      const teacherMessage = `🔔 *Manual Reminder*\n\nالسلام عليكم / Assalamu Alaikum,\n\nYour class *${classData.title}* is coming up!\n\n🕒 *Time:* ${timeString}\n\n🔗 *Teacher Dashboard:*\nhttps://lms.learnwithayman.com\n\n*Learn With Ayman Admin Team*`;
      whatsappClient.sendMessage(teacherSearchTerm, teacherMessage);
    }

    if (studentSearchTerm) {
      const studentMessage = `🔔 *Manual Reminder*\n\nالسلام عليكم / Assalamu Alaikum,\n\nGet ready! Your class *${classData.title}* is coming up!\n\n🔗 *Join Here:*\n${classData.zoomLink || 'No link provided'}\n\n*Learn With Ayman Admin Team*`;
      whatsappClient.sendMessage(studentSearchTerm, studentMessage);
    }
    res.status(200).json({ message: 'Reminders queued successfully!' });
  } catch (error) {
    console.error('Error resending reminder:', error);
    res.status(500).json({ message: 'Failed to resend reminder' });
  }
};

const resendNotes = async (req, res) => {
  try {
    const { classId } = req.body;
    const session = await ClassSession.findById(classId).populate('teacher', 'name').populate('student', 'name studentGroupId whatsappGroupId');
    
    if (!session) return res.status(404).json({ message: 'Class not found' });
    // 🎁 Item 22 (10 Dec): a free trial's report is resent to the ADMIN GROUP only, like when it was ended
    const TR = require('../utils/trialReport');
    if (TR.isTrialClass('', session.subject)) {
      const child = String(session.subject || '').replace(/^\s*🎁\s*Free trial\s*:?\s*/i, '') || session.studentGroupName;
      whatsappClient.sendMessage(ADMIN_GROUP_TARGET, TR.adminMessage({ child, teacherName: session.teacher?.name, body: session.notes || 'No notes provided.', resent: true }));
      return res.status(200).json({ message: 'Free trial report sent to the admin group.' });
    }
    const codes = await extractGroupCodes(session.subject);
    let targetPhone = codes.student || session.student?.studentGroupId || session.student?.whatsappGroupId || session.studentGroupName || 'Student';

    const displayStudentName = session.student?.name || session.studentGroupName || session.subject || 'Student';
    let messageText = `🎓 *Class Completed! (Resent)*\n*Teacher:* ${session.teacher?.name || 'Teacher'}\n*Student:* ${displayStudentName}\n\n📝 *Class Notes:*\n${session.notes || 'No notes provided.'}\n\n📚 *Homework:*\nHomework has been assigned! Please check Google Classroom to view the requirements and upload the completed assignment:\n🔗 https://classroom.google.com`;

    if (targetPhone && targetPhone !== 'Student') {
      const CM = require('../utils/classMessage'); // 💬 Item 47 step 12b
      if (await CM.isOn({ session, isGroup: !!session.group })) messageText = await CM.text({ session, teacherName: session.teacher?.name, studentName: displayStudentName, resent: true });
      whatsappClient.sendMessage(targetPhone, messageText);
    } 
    res.status(200).json({ message: 'Notes queued successfully!' });
  } catch (error) {
    console.error('Error resending notes:', error);
    res.status(500).json({ message: 'Failed to resend notes' });
  }
};

const joinClass = async (req, res) => {
  try {
    const { title, studentGroupName, startTime } = req.body;
    await ClassSession.create({
      teacher: req.user._id,
      subject: title,
      studentGroupName: studentGroupName,
      startTime: startTime || new Date(),
      status: 'started' 
    });
    res.status(200).json({ message: 'Class marked as started!' });
  } catch (error) {
    console.error('Error marking class as joined:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

const grantMakeupCredit = async (req, res) => {
  try {
    const { studentId, reason, originalDate } = req.body;
    const student = await User.findById(studentId);
    
    if (!student) return res.status(404).json({ message: 'Student not found' });
    
    const expDate = new Date();
    expDate.setDate(expDate.getDate() + 90);
    
    student.makeupBank.push({
      originalClassDate: originalDate || new Date(),
      expirationDate: expDate,
      reason: reason || 'Admin Granted Makeup Credit',
      isUsed: false
    });
    
    await student.save();
    res.status(200).json({ message: 'Makeup credit granted successfully! Valid for 90 days.', student });
  } catch (error) {
    console.error('Error granting makeup credit:', error);
    res.status(500).json({ message: 'Server error granting makeup credit' });
  }
};

// 🚫 Cancel moved to rescheduleController.adminCancel (Step 7)

const getMessageLogs = async (req, res) => {
  try {
    const yesterday = new Date(new Date().getTime() - (24 * 60 * 60 * 1000));
    const logs = await MessageLog.find({ createdAt: { $gte: yesterday } })
      .sort({ createdAt: -1 }); 
    res.status(200).json(logs);
  } catch (error) {
    console.error('Error fetching message logs:', error);
    res.status(500).json({ message: 'Server error while fetching logs.' });
  }
};

const adminForceEndClass = async (req, res) => {
  try {
    const { classId, title, teacherGroupId, studentGroupName, startTime } = req.body;
    let session;
    
    if (mongoose.Types.ObjectId.isValid(classId)) {
      session = await ClassSession.findById(classId);
    }

    if (!session) {
      session = await ClassSession.create({
        subject: title || 'Google Calendar Lesson',
        teacherGroupName: teacherGroupId || '',
        studentGroupName: studentGroupName || '',
        startTime: startTime || new Date(),
        status: 'completed',
        notes: 'System Note: Class forcefully ended/created by Admin.',
        durationMinutes: 60
      });
      return res.status(200).json({ message: 'Class auto-created and forcefully ended by Admin.', session });
    }

    session.status = 'completed';
    session.notes = 'System Note: Class forcefully ended by Admin to clear dashboard.';
    
    if (!session.durationMinutes) {
      session.durationMinutes = 60;
    }

    await session.save();
    res.status(200).json({ message: 'Class forcefully ended by Admin.' });
  } catch (error) {
    console.error('Error force ending class:', error);
    res.status(500).json({ message: 'Server error while force ending class.' });
  }
};

const getPendingMakeups = async (req, res) => {
  try {
    const requests = await MakeupRequest.find({ status: 'pending' })
      .populate('student', 'name whatsappGroupId')
      .sort({ createdAt: -1 });
    res.status(200).json(requests);
  } catch (error) {
    console.error('Error fetching makeups:', error);
    res.status(500).json({ message: 'Server error fetching makeup requests.' });
  }
};

const resolveMakeupRequest = async (req, res) => {
  try {
    const request = await MakeupRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: 'Request not found' });
    
    request.status = 'resolved';
    await request.save();
    
    res.status(200).json({ message: 'Request successfully marked as scheduled!' });
  } catch (error) {
    console.error('Error resolving makeup:', error);
    res.status(500).json({ message: 'Server error resolving makeup request.' });
  }
};

// ==========================================
// ✨ NEW: TIMEZONE & DST SYNC ENGINE
// ==========================================
const syncStudentTimezoneToGoogleCalendar = async (req, res) => {
  try {
    const { studentId } = req.body;
    const student = await User.findById(studentId);
    
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const targetTimezone = student.timezone || 'America/New_York';
    
    // Setup identifiers to search for this student's classes
    const studentFullName = (student.name || '').toLowerCase().trim();
    const studentFirstName = studentFullName.split(' ')[0];
    const myCalendarId = 'admin@learnwithayman.com';
    
    // We use singleEvents: false to target the ROOT RECURRING EVENT, not just one instance.
    // Searching by the student's name allows Google to filter the massive calendar instantly.
    const response = await calendar.events.list({
      calendarId: myCalendarId,
      q: student.name, 
      singleEvents: false 
    });

    const events = response.data.items || [];
    let updatedCount = 0;

    for (const event of events) {
      if (event.status === 'cancelled') continue;

      // ✨ THE ULTIMATE FIX: Skip ANY child instance/exception by checking for recurringEventId
      // We also block any ID containing an underscore just to be 100% safe against Google's weird formats
      if (event.recurringEventId || (event.id && event.id.includes('_'))) continue;

      const summary = (event.summary || '').toLowerCase();
      const description = (event.description || '').toLowerCase();

      // Double-check we didn't pull a false positive from Google's search
      if (summary.includes(studentFullName) || summary.includes(studentFirstName) || description.includes(studentFullName)) {
        
        if (!event.start || !event.end) continue;

        const currentStartTZ = event.start.timeZone;
        const currentEndTZ = event.end.timeZone;

        // If the timezone isn't perfectly matched, override it
        if (currentStartTZ !== targetTimezone || currentEndTZ !== targetTimezone) {
          
          // Using Google Calendar PATCH to safely inject the new timezone while preserving the raw time
          const requestBody = {
            start: { dateTime: event.start.dateTime, timeZone: targetTimezone },
            end: { dateTime: event.end.dateTime, timeZone: targetTimezone }
          };

          await calendar.events.patch({
            calendarId: myCalendarId,
            eventId: event.id,
            requestBody
          });
          
          updatedCount++;
        }
      }
    }

    res.status(200).json({ 
      message: `Successfully synced ${updatedCount} recurring calendar series to ${targetTimezone}. DST will now be fully automated by Google Calendar.` 
    });
  } catch (error) {
    console.error('Error syncing timezone to Google Calendar:', error);
    // ✨ THE FIX: Extract the exact error message from Google's API response
    const googleError = error.response?.data?.error?.message || error.message || 'Unknown server error';
    res.status(500).json({ message: `Google API Error: ${googleError}` });
  }
};

module.exports = {
  scheduleClass, getMyClasses, deleteClass, getAllClasses, updateClass,
  endClass, markAttendance, getCompletedClasses, getTeacherEarnings,
  getAdminPayrollReport, addTeacherAdjustment, getTeacherSchedule,
  getAdminLiveMonitor, resendReminder, resendNotes, joinClass,
  grantMakeupCredit, getMessageLogs, adminForceEndClass,
  getPendingMakeups, resolveMakeupRequest, syncStudentTimezoneToGoogleCalendar,
  extractGroupCodes, // ⏰ Shared with lateController (Step 2)
  calendar // ⏸️ Shared with pauseController (Step 3)
};