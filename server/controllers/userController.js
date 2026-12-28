const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const { google } = require('googleapis');
const path = require('path');
const fs = require('fs');

// 1. Import WhatsApp Bot 
const whatsappClient = require('../utils/whatsappBot');

// --- GOOGLE CALENDAR AUTH ---
let CREDENTIALS_PATH = path.join(__dirname, '..', 'credentials.json'); 
if (!fs.existsSync(CREDENTIALS_PATH)) {
  CREDENTIALS_PATH = path.join(__dirname, '..', '..', 'credentials.json'); 
}
const auth = new google.auth.GoogleAuth({
  keyFile: CREDENTIALS_PATH,
  scopes: ['https://www.googleapis.com/auth/calendar.readonly'],
});
const calendar = google.calendar({ version: 'v3', auth });

// @desc    Register new user
const registerUser = asyncHandler(async (req, res) => {
  const { name, email, role, whatsappNumber, teacherGroupId, studentGroupId, hourlyRate, currency, assignedTeachers } = req.body;
  // 📅 Step 33: a student can be created with the shared student password (nothing to type)
  const password = req.body.useSharedPassword ? require('../utils/studentLogin').STUDENT_PASSWORD : req.body.password;

  if (!name || !email || !password) {
    res.status(400);
    throw new Error('Please add all fields');
  }

  // 💼 Item 10: an owner account is never created here (only by scripts/createOwner.js)
  if (String(role || '').trim().toLowerCase() === 'owner') {
    res.status(403);
    throw new Error('An owner account cannot be created here.');
  }

  const userExists = await User.findOne({ email });
  if (userExists) {
    res.status(400);
    throw new Error('User already exists');
  }

  const user = await User.create({
    name,
    email,
    password, 
    role: role || 'student',
    whatsappNumber, 
    teacherGroupId: teacherGroupId || '', 
    studentGroupId: studentGroupId || '',
    hourlyRate: hourlyRate || 3.0,
    currency: currency || 'USD',
    assignedTeachers: assignedTeachers || [],
    ...(req.body.timezone ? { timezone: req.body.timezone } : {}),                 // 📅 Step 33
    ...(req.body.classroomLink ? { classroomLink: String(req.body.classroomLink).trim() } : {})
  });

  if (user) {
    res.status(201).json({
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      teacherGroupId: user.teacherGroupId,
      currency: user.currency,
      token: generateToken(user._id),
    });
  } else {
    res.status(400);
    throw new Error('Invalid user data');
  }
});

// @desc    Authenticate a user
const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  // 🚪 Item 47 step 12a: after the launch, five wrong passwords = wait five minutes
  const P = require('../utils/ownPassword');
  const guarded = (await P.settings()).launched;
  if (guarded && P.mustWait(email)) {
    res.status(429);
    return res.json({ message: 'Too many wrong passwords. Please wait 5 minutes and try again, or ask the academy for a new one.' });
  }
  const user = await User.findOne({ email });

  if (user && (await bcrypt.compare(password, user.password))) {
    // 💼 Item 10: the owner account only logs in on the owner page (never a normal 30-day token)
    if (user.role === 'owner') {
      res.status(403);
      throw new Error('This account can only log in on the owner page.');
    }
    P.wasRight(email);
    res.json({
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      teacherGroupId: user.teacherGroupId, 
      currency: user.currency,
      token: generateToken(user._id),
    });
  } else {
    if (guarded) P.wasWrong(email);
    res.status(400);
    throw new Error('Invalid credentials');
  }
});

// @desc    Get user data
const getMe = asyncHandler(async (req, res) => {
  res.status(200).json(req.user);
});

// @desc    Get all users (Admin only)
const getAllUsers = asyncHandler(async (req, res) => {
  const users = await User.find({ role: { $ne: 'owner' } }); // 💼 Item 10: the owner account is not listed
  res.json(users);
});

// Generate JWT
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

// @desc    Delete a user
const deleteUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    res.status(404);
    throw new Error('User not found');
  }

  // 💼 Item 10: admins cannot delete the owner account
  if (user.role === 'owner') {
    res.status(403);
    throw new Error('The owner account cannot be deleted here.');
  }

  await user.deleteOne();
  res.status(200).json({ id: req.params.id });
});

// --- WHATSAPP BOT TEST (Admin Dashboard button) ---
// Sends a test message to the Admin Alerts group through the normal phone queue.
const testGroupMessage = asyncHandler(async (req, res) => {
  const adminGroupTarget = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';
  const timeString = new Date().toLocaleString('en-US', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  const message = `✅ *WhatsApp Bot Test*\n\nTest successful! The LMS → phone connection is working.\n\n🕒 *Sent at:* ${timeString} (Cairo)\n\n*Learn With Ayman System*`;

  const delivered = await whatsappClient.sendMessage(adminGroupTarget, message);

  if (delivered) {
    res.status(200).json({ success: true, message: 'Test message handed to the phone. Check the Admin Alerts group.' });
  } else {
    res.status(500).json({ success: false, message: 'The phone did not accept the test message. Check MacroDroid and the Message Logs.' });
  }
});

// ==========================================
// 🎒 PAYPAL & WALLET SYNC ENGINE
// ==========================================
// @desc    Update student subscription & billing info
const updateSubscription = asyncHandler(async (req, res) => {
  // ✨ Added paypal and recurringSlots to the incoming body parsing
  const { status, startDate, endDate, totalClassesBought, classesUsed, paypal, recurringSlots } = req.body;
  const user = await User.findById(req.params.id);

  if (!user) {
    res.status(404);
    throw new Error('User not found');
  }

  // Legacy Subscription Object updates
  if (status) user.subscription.status = status;
  if (startDate) user.subscription.startDate = startDate;
  if (endDate) user.subscription.endDate = endDate;
  if (totalClassesBought !== undefined) user.subscription.totalClassesBought = Number(totalClassesBought);
  if (classesUsed !== undefined) user.subscription.classesUsed = Number(classesUsed);

  // ✨ PayPal Billing Object updates
  if (paypal) {
    if (!user.paypal) user.paypal = {};
    if (paypal.billingType) user.paypal.billingType = paypal.billingType;
    if (paypal.subscriptionId !== undefined) user.paypal.subscriptionId = paypal.subscriptionId;
    if (paypal.recurringSeriesId !== undefined) user.paypal.recurringSeriesId = paypal.recurringSeriesId;
    if (paypal.invoiceId !== undefined) user.paypal.invoiceId = paypal.invoiceId;
    if (paypal.planName) user.paypal.planName = paypal.planName;
    if (paypal.amount !== undefined) user.paypal.amount = Number(paypal.amount);
    if (['monthly', 'quarterly', 'semiannual', 'yearly', 'calendar_year'].includes(paypal.billingCycle)) user.paypal.billingCycle = paypal.billingCycle; // ⏳ Billing cycle length (+ calendar year, Step 17)
    if (paypal.packagesPaid !== undefined && Number(paypal.packagesPaid) >= 1) user.paypal.packagesPaid = Math.floor(Number(paypal.packagesPaid)); // 📦 Step 18
  }

  // ✨ Recurring Slots updates
  if (recurringSlots && Array.isArray(recurringSlots)) {
    user.recurringSlots = recurringSlots;
  }

  await user.save();
  res.status(200).json({ message: 'Subscription & Billing Info updated successfully!', user });
});

// ⚡ STRICT 2-PHASE CALCULATION ENGINE
const syncStudentWallet = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { startDate, endDate, totalClassesBought: inputTotal, resetZero } = req.body;

  const student = await User.findById(id);
  if (!student) {
    res.status(404);
    throw new Error('Student not found');
  }

  const start = startDate ? new Date(startDate) : new Date();
  start.setHours(0, 0, 0, 0);

  const end = endDate ? new Date(endDate) : new Date(start.getTime() + 28 * 24 * 60 * 60 * 1000);
  end.setHours(23, 59, 59, 999);

  const now = new Date();

  const studentFullName = (student.name || '').toLowerCase().trim();
  const studentFirstName = studentFullName.split(' ')[0];
  const studentGroupId = (student.studentGroupId || '').toLowerCase().trim();

  let phase1Done = 0;      // Past classes (Start Date -> TODAY)
  let phase2Remaining = 0; // Future classes (TODAY -> End Date)

  try {
    const response = await calendar.events.list({
      calendarId: 'admin@learnwithayman.com',
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
    });

    const events = response.data.items || [];

    events.forEach(evt => {
      if (evt.status === 'cancelled') return;

      const summary = (evt.summary || '').toLowerCase();
      const description = (evt.description || '').toLowerCase();

      const matchesFullName = studentFullName && (summary.includes(studentFullName) || description.includes(studentFullName));
      const matchesFirstName = studentFirstName && studentFirstName.length >= 3 && (summary.includes(studentFirstName) || description.includes(studentFirstName));
      const matchesGroupId = studentGroupId && studentGroupId.length > 3 && description.includes(studentGroupId);

      if (matchesFullName || matchesFirstName || matchesGroupId) {
        const rawTime = evt.start?.dateTime || evt.start?.date;
        if (!rawTime) return;

        const eventTime = new Date(rawTime).getTime();

        // Strict comparison against server current time
        if (eventTime < now.getTime()) {
          phase1Done++;
        } else {
          phase2Remaining++;
        }
      }
    });

  } catch (err) {
    console.error("Google Calendar Auto-Sync Error:", err.message);
  }

  // If resetZero is triggered, explicitly force Phase 1 = 0
  if (resetZero) {
    phase1Done = 0;
  }

  const calendarTotal = phase1Done + phase2Remaining;
  const finalTotal = Number(inputTotal) > 0 ? Number(inputTotal) : calendarTotal;

  student.subscription = {
    status: 'active',
    totalClassesBought: finalTotal,
    classesUsed: phase1Done,
    startDate: start,
    endDate: end
  };

  await student.save();

  res.status(200).json({
    message: resetZero 
      ? `✅ Reset Complete!\n\nPhase 1 (Classes Completed): 0\nPhase 2 (Classes Remaining): ${finalTotal}\nTotal Package: ${finalTotal}`
      : `⚡ 2-Phase Auto-Sync Complete!\n\nPhase 1 (Classes Completed): ${phase1Done}\nPhase 2 (Classes Remaining): ${phase2Remaining}\nTotal Package: ${finalTotal}`,
    subscription: student.subscription,
    phase1Done,
    phase2Remaining
  });
});

// ==========================================
// 🧑‍🏫 TEACHER STUDENTS ENGINE
// ==========================================
const getMyStudents = asyncHandler(async (req, res) => {
  const students = await User.find({ 
    role: 'student', 
    $or: [
      { assignedTeacher: req.user.id }, 
      { assignedTeachers: { $in: [req.user.id] } } 
    ]
  }).select('-password'); 
  
  res.status(200).json(students);
});

const assignTeachers = asyncHandler(async (req, res) => {
  const { assignedTeachers } = req.body;
  const user = await User.findById(req.params.id);

  if (!user) {
    res.status(404);
    throw new Error('User not found');
  }

  user.assignedTeachers = assignedTeachers;
  await user.save();

  res.status(200).json({ message: 'Teachers updated successfully!', user });
});

const updateUserProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  
  if (!user) {
    res.status(404);
    throw new Error('User not found');
  }

  // 💼 Item 10: admins cannot change the owner account, and nobody can be made owner here
  if (user.role === 'owner') {
    res.status(403);
    throw new Error('The owner account cannot be changed here.');
  }
  if (req.body && req.body.role !== undefined && String(req.body.role).trim().toLowerCase() === 'owner') {
    res.status(403);
    throw new Error('Nobody can be made owner here.');
  }

  // 🔐 26 Nov: a password from the Edit box is scrambled before saving (it was saved as plain text, so that login failed).
  // Empty password = keep the current one. useSharedPassword = the shared student password.
  const changes = { ...req.body };
  delete changes._id;
  delete changes.useSharedPassword;
  delete changes.passwordKind; // 🔐 step 12a: only the lines below change it
  let newPassword = typeof req.body.password === 'string' ? req.body.password.trim() : '';
  if (req.body.useSharedPassword) newPassword = require('../utils/studentLogin').STUDENT_PASSWORD;
  if (newPassword) {
    if (newPassword.length < 6) {
      res.status(400);
      throw new Error('The new password must be at least 6 characters.');
    }
    changes.password = await bcrypt.hash(newPassword, await bcrypt.genSalt(10));
    if (req.body.useSharedPassword) changes.passwordKind = '';
    else if (user.passwordKind) changes.passwordKind = 'temp'; // they had chosen their own: the pop-up comes again
  } else {
    delete changes.password;
  }

  // ✏️ Row 56 (28 Dec): a student's new name goes to their classes in Google Calendar too (automatic, Ayman chose A)
  let calendarNote = '';
  const newName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (user.role === 'student' && newName && newName !== String(user.name || '').trim()) {
    try {
      const n = await require('../utils/renameClasses').renameStudentClasses(user, newName);
      calendarNote = n ? `📅 ${n} class(es) renamed in Google Calendar.` : '📅 No classes in Google Calendar had the old name.';
    } catch (error) {
      console.error('✏️ Rename: Google Calendar classes not renamed:', error.message);
      calendarNote = '⚠️ The name was saved, but the classes in Google Calendar could not be renamed. Please change them by hand.';
    }
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.params.id,
    changes,
    { new: true }
  ).select('-password');

  res.status(200).json(calendarNote ? { ...updatedUser.toObject(), calendarNote } : updatedUser);
});

module.exports = {
  registerUser,
  loginUser,
  getMe,
  getAllUsers, 
  deleteUser, 
  testGroupMessage, 
  updateSubscription,
  syncStudentWallet,
  getMyStudents,
  assignTeachers,
  updateUserProfile
};