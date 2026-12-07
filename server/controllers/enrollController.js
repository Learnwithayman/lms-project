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
//        { studentName, email, studentGroupLink, timeZone, teacherId, slots: [{ weekday, time, minutes }], startDate?, sendWelcome }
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
    if (!name) return refuse(400, 'Type the student\'s name.');
    if (!EMAIL.test(email)) return refuse(400, 'Type a valid email: it is the student\'s login.');
    if (!GROUP_LINK.test(group)) return refuse(400, 'Paste the family\'s WhatsApp group link (https://chat.whatsapp.com/...). Make the group in WhatsApp first.');
    // checked here too, so a wrong teacher or no classes never makes an account first
    const teacherId = String(req.body.teacherId || '');
    const teacher = mongoose.Types.ObjectId.isValid(teacherId) ? await User.findById(teacherId) : null;
    if (!teacher || teacher.role !== 'teacher' || !(teacher.teacherGroupId || '').trim()) return refuse(400, 'Choose a teacher who has a WhatsApp group link saved.');
    if (!Array.isArray(req.body.slots) || !req.body.slots.length || req.body.slots.length > 7) return refuse(400, 'Add 1 to 7 weekly classes.');

    // The account: the existing student with this email, or a new one
    let student = await User.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, 'i') });
    let madeNow = false;
    const notes = [];
    if (student && student.role !== 'student') return refuse(400, `${email} belongs to a ${student.role} account. Use another email for the student.`);
    if (student) {
      notes.push(`Used the existing student account ${student.name} (${email}).`);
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
        timezone: lead.timezone || 'Africa/Cairo'
      });
      madeNow = true;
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
        sendWelcome: req.body.sendWelcome !== false
      }
    });
    if (setup.status !== 200) {
      if (madeNow) await User.deleteOne({ _id: student._id }); // nothing half done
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
