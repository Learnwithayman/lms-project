const asyncHandler = require('express-async-handler');
const Lead = require('../models/Lead');

// ==========================================
// 📝 ENROLLMENTS (Admin) — 3 Dec 2026
// ==========================================
// Every family who filled in the free-trial form on the website is saved as a Lead, but until
// now nothing could read them: leadRoutes has only the three PUBLIC routes the website calls,
// so the email a family typed was saved and then invisible. These three routes are the door.
//
// Read-only, except two small things Ayman asked for (option B, 3 Dec): change the status, and
// delete one submission (the old test entries). Nothing here sends WhatsApp and nothing here
// touches Google Calendar — the booked trial is only READ, never changed.
// The public leadController.js is deliberately not touched by any of this.

// The only statuses the page offers. Anything else is refused, so a typo cannot invent a status.
const ALLOWED_STATUS = ['New Request', 'Trial Scheduled', 'Trial Done', 'Enrolled']; // 🎁 Item 22: Trial Done = the teacher ended the trial

// @route GET /api/admin/leads — every submission, newest first
const getLeads = asyncHandler(async (req, res) => {
  const leads = await Lead.find({})
    .sort({ createdAt: -1 })
    .populate('trialTeacher', 'name')
    .lean();

  // The counts for the four boxes at the top of the page.
  const counts = { total: leads.length, 'New Request': 0, 'Trial Scheduled': 0, 'Trial Done': 0, Enrolled: 0 };
  leads.forEach((l) => {
    if (counts[l.status] !== undefined) counts[l.status] += 1;
  });

  res.status(200).json({
    counts,
    statuses: ALLOWED_STATUS,
    leads: leads.map((l) => ({
      _id: l._id,
      createdAt: l.createdAt,
      fullName: l.fullName || '',
      email: l.email || '',
      whatsappNumber: l.whatsappNumber || '',
      studentAge: l.studentAge || '',
      preferredSubjects: l.preferredSubjects || [],
      referral: l.referral || '',          // '' means the family left "who told you about us" empty
      classKind: l.classKind || '',        // '', 'one-to-one', 'group' or 'not sure'
      studentLevel: l.studentLevel || '',  // group requests only
      preferredTimes: l.preferredTimes || '', // group requests only
      timezone: l.timezone || '',
      status: l.status || 'New Request',
      trialStart: l.trialStart || null,
      trialTeacherName: l.trialTeacherName || (l.trialTeacher && l.trialTeacher.name) || '',
      trialBooked: Boolean(l.trialEventId),
      trialMinutes: l.trialMinutes || 30, // ✏️ 26 Dec: Change the trial (30 or 60)
      timeAgreedInChat: Boolean(l.timeAgreedInChat), // 🗓️ 6 Dec (Item 11): "my time is already agreed in a chat"
      teacherGender: l.teacherGender || '',          // 🗓️ 6 Dec: 'female', 'male' or '' (asked before 6 Dec)
      trialTeacherId: l.trialTeacher ? String(l.trialTeacher._id || l.trialTeacher) : '', // 🎓 7 Dec (Item 17): chosen first in the Enroll box
      enrolledStudentId: l.enrolledStudent ? String(l.enrolledStudent) : '',            // 🎓 7 Dec: set by 🎓 Enroll
      enrolledAt: l.enrolledAt || null
    }))
  });
});

// @route PUT /api/admin/leads/:id/status — { status }
const setLeadStatus = asyncHandler(async (req, res) => {
  const status = String((req.body && req.body.status) || '').trim();
  if (!ALLOWED_STATUS.includes(status)) {
    res.status(400);
    throw new Error(`Unknown status. Choose one of: ${ALLOWED_STATUS.join(', ')}.`);
  }

  const lead = await Lead.findById(req.params.id);
  if (!lead) {
    res.status(404);
    throw new Error('That submission is not there any more.');
  }

  lead.status = status;
  await lead.save();
  console.log(`📝 Enrollments: ${lead.fullName} is now "${status}".`);
  res.status(200).json({ message: `Saved: ${lead.fullName} is now "${status}".`, status });
});

// @route DELETE /api/admin/leads/:id — removes the submission only. A trial already on the
// calendar is NOT cancelled by this (deleting a row must never quietly drop a real class).
const deleteLead = asyncHandler(async (req, res) => {
  const lead = await Lead.findById(req.params.id);
  if (!lead) {
    res.status(404);
    throw new Error('That submission is not there any more.');
  }

  const name = lead.fullName;
  const hadTrial = Boolean(lead.trialEventId);
  await lead.deleteOne();
  console.log(`📝 Enrollments: deleted the submission of ${name}.`);
  res.status(200).json({
    message: hadTrial
      ? `Deleted ${name}. Their trial class is still on the calendar — cancel it there if you need to.`
      : `Deleted ${name}.`
  });
});

module.exports = { getLeads, setLeadStatus, deleteLead, ALLOWED_STATUS };
