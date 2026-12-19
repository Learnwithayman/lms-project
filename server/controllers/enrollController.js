// ==========================================
// 🎓 ITEM 17 (7 Dec 2026): ENROLL A FAMILY FROM ENROLLMENTS
// ==========================================
// After the trial, "🎓 Enroll" on the family's card does it all in one go (Ayman chose A):
//   1. the student account (the shared student password, like "Add student" in Manage Users), or the existing
//      student with that email;
//   2. the weekly classes, with the SAME code as "📅 Set up weekly classes" (adminSetupWeekly): recurring classes on
//      Google Calendar, the teacher assigned, the welcome message + the teacher's message, 10-minute undo;
//   3. the card turns "Enrolled".
// Nothing is half done: if the classes cannot be created, a NEW account made here is removed again.
// The subscription / PayPal part is not touched (set the way it is today).
// 7 Dec (Item 18): the admin CHOOSES the account in the box (Ayman chose A): "Make a new student" (an email that is
// already taken is refused, with a hint), or an existing student picked from the list (studentId). The box also takes
// the student's Google Classroom link (saved on the student; the welcome and the teacher's note show it).
const mongoose = require('mongoose');
const Lead = require('../models/Lead');
const User = require('../models/User');

const GROUP_LINK = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const escapeRegex = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Runs a controller with a stand-in response and returns { status, data }
const runController = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = {
    headersSent: false,
    status(s) { status = s; return this; },
    json(d) { data = d; this.headersSent = true; return this; }
  };
  await fn(req, res);
  return { status, data };
};

// @route POST /api/admin/leads/:id/enroll
//        { studentId?, studentName, email, studentGroupLink, classroomLink?, timeZone, teacherId, slots: [{ weekday, time, minutes }], startDate?, sendWelcome }
// @access Admin
const enrollLead = async (req, res) => {
  const refuse = (status, message) => res.status(status).json({ message });
  try {
    const lead = await Lead.findById(req.params.id);
    if (!lead) return refuse(404, 'That submission is not there any more.');
    if (lead.enrolledStudent) return refuse(409, `${lead.fullName} is already enrolled.`);

    const name = String(req.body.studentName || lead.fullName || '').trim();
    const email = String(req.body.email || lead.email || '').trim().toLowerCase();
    const group = String(req.body.studentGroupLink || '').trim().replace(/\?.*$/, '');
    const classroom = String(req.body.classroomLink || '').trim();
    const pickedId = String(req.body.studentId || '').trim();
    if (!pickedId && !name) return refuse(400, 'Type the student\'s name.');
    if (!pickedId && !EMAIL.test(email)) return refuse(400, 'Type a valid email: it is the student\'s login.');
    if (classroom && !/^https:\/\/\S+$/.test(classroom)) return refuse(400, 'The Google Classroom link must start with https:// (or leave it empty).');
    if (!GROUP_LINK.test(group)) return refuse(400, 'Paste the family\'s WhatsApp group link (https://chat.whatsapp.com/...). Make the group in WhatsApp first.');
    // checked here too, so a wrong teacher or no classes never makes an account first
    const teacherId = String(req.body.teacherId || '');
    const teacher = mongoose.Types.ObjectId.isValid(teacherId) ? await User.findById(teacherId) : null;
    if (!teacher || teacher.role !== 'teacher' || !(teacher.teacherGroupId || '').trim()) return refuse(400, 'Choose a teacher who has a WhatsApp group link saved.');
    // 📅 Item 21 (9 Dec): mode 'link' = the family chooses the times themselves (a sign-in link); no slots here
    const L = require('./scheduleLinkController');
    const byLink = req.body.mode === 'link';
    const linkSettings = byLink ? L.readLinkSettings(req.body, lead.timezone) : null;
    if (byLink && linkSettings.error) return refuse(400, linkSettings.error);
    if (!byLink && (!Array.isArray(req.body.slots) || !req.body.slots.length || req.body.slots.length > 7)) return refuse(400, 'Add 1 to 7 weekly classes.');

    // The account: the existing student picked in the box, or a new one (Item 18)
    let student = null;
    let madeNow = false;
    const notes = [];
    if (pickedId) {
      student = mongoose.Types.ObjectId.isValid(pickedId) ? await User.findById(pickedId) : null;
      if (!student || student.role !== 'student') return refuse(400, 'That student account is not there any more. Choose again.');
    } else {
      const taken = await User.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, 'i') });
      if (taken && taken.role !== 'student') return refuse(400, `${email} belongs to a ${taken.role} account. Use another email for the student.`);
      if (taken) return refuse(409, `${email} is already the login of the student ${taken.name}. Pick ${taken.name} under "Student account", or type another email.`);
    }
    const oldClassroom = student ? student.classroomLink || '' : '';
    if (student) {
      notes.push(`Used the existing student account ${student.name} (${student.email}).`);
      if (classroom) student.classroomLink = classroom;
      if (!student.personalEmail && EMAIL.test(String(lead.email || '').trim())) student.personalEmail = String(lead.email).trim().toLowerCase(); // 📧 Item 38
      if (!(student.studentGroupId || '').trim()) student.studentGroupId = group;
      else if (student.studentGroupId.trim() !== group) notes.push('Their saved WhatsApp group was kept (it differs from the one pasted).');
      await student.save();
    } else {
      student = await User.create({
        name,
        email,
        password: require('../utils/studentLogin').STUDENT_PASSWORD, // the shared student password (Step 33)
        role: 'student',
        whatsappNumber: lead.whatsappNumber || '',
        studentGroupId: group,
        classroomLink: classroom,
        personalEmail: EMAIL.test(String(lead.email || '').trim()) ? String(lead.email).trim().toLowerCase() : '', // 📧 Item 38: the family's email from the free-trial form
        timezone: lead.timezone || 'Africa/Cairo'
      });
      madeNow = true;
    }

    if (byLink) { // 📅 Item 21: send the "choose your weekly times" link; the card turns Enrolled on Confirm
      const out = await L.createAndSendLink({ student, teacher, ...linkSettings, lead, by: req.user ? req.user._id : null });
      if (req.body.timeZone && student.timezone !== linkSettings.timeZone) { student.timezone = linkSettings.timeZone; await student.save(); }
      console.log(`🎓 Enrollments: schedule link sent to ${lead.fullName} (${student.name}).`);
      return res.status(201).json({
        message: `📅 ${madeNow ? 'Student account made (shared student password). ' : ''}${notes.join(' ')} The "choose your weekly times" link ${out.sent ? 'was sent to the family group' : 'was made, but the WhatsApp message could NOT be sent: copy the link and send it yourself'}: ${linkSettings.perWeek} weekly class(es) of ${linkSettings.minutes} min with ${teacher.name}, for ${L.LINK_DAYS} days. You get a WhatsApp alert when they choose; then press Confirm (Enrollments → 📅 Schedule links) and the card turns Enrolled.`.replace(/\s+/g, ' ').trim(),
        studentId: String(student._id),
        url: out.url
      });
    }

    // The weekly classes: exactly "Set up weekly classes"
    const { adminSetupWeekly } = require('./rescheduleController');
    const setup = await runController(adminSetupWeekly, {
      params: { id: String(student._id) },
      user: req.user,
      body: {
        teacherId: req.body.teacherId,
        timeZone: req.body.timeZone || lead.timezone || undefined,
        slots: req.body.slots,
        startDate: req.body.startDate,
        sendWelcome: req.body.sendWelcome !== false,
        allowClash: req.body.allowClash === true // 📅 Item 34: "Book anyway" after the clash warning
      }
    });
    if (setup.status !== 200) {
      if (madeNow) await User.deleteOne({ _id: student._id }); // nothing half done
      else if (classroom && classroom !== oldClassroom) await User.updateOne({ _id: student._id }, { $set: { classroomLink: oldClassroom } });
      if (setup.status === 409 && setup.data && setup.data.clashes) return res.status(409).json({ message: setup.data.message, clashes: setup.data.clashes }); // 📅 Item 34: warn, the admin may Book anyway
      return refuse(setup.status, `${(setup.data && setup.data.message) || 'The classes could not be set up.'}${madeNow ? ' The student account was not kept.' : ''}`);
    }

    lead.status = 'Enrolled';
    lead.enrolledStudent = student._id;
    lead.enrolledAt = new Date();
    await lead.save();
    console.log(`🎓 Enrollments: ${lead.fullName} enrolled as ${student.name}.`);
    res.status(201).json({
      message: `🎓 ${student.name} is enrolled.${madeNow ? ' Student account made (shared student password).' : ''} ${notes.join(' ')} ${setup.data.message}`.replace(/\s+/g, ' ').trim(),
      studentId: String(student._id),
      actionId: setup.data.actionId || null
    });
  } catch (error) {
    console.error('🎓 Enroll error:', error);
    res.status(500).json({ message: 'Server error while enrolling. Check Manage Users and Google Calendar before trying again.' });
  }
};

module.exports = { enrollLead };
