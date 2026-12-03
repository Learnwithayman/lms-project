const asyncHandler = require('express-async-handler');
const Lead = require('../models/Lead');
const { queueMessages } = require('../utils/whatsappBot'); // Your existing MacroDroid bot!

// 🚨 W2 Phase A: the new-trial alert goes to the ADMIN GROUP, the same target the rest of the LMS
// uses (it used to be one hard-coded personal number, so only one phone saw a new family arrive).
const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

// 🛡️ W2 Phase A: one trial per WhatsApp number per day. This one is a DATABASE check, not a
// memory check, so a restart of the server cannot be used to get around it.
const DAY_MS = 24 * 60 * 60 * 1000;
const askedAlreadyToday = async (whatsappNumber) => {
  const since = new Date(Date.now() - DAY_MS);
  const digits = String(whatsappNumber || '').replace(/\D/g, ''); // spaces, dashes and brackets must not get around it
  if (!digits) return false;
  const recent = await Lead.find({ createdAt: { $gte: since } }, 'whatsappNumber');
  return recent.some((l) => String(l.whatsappNumber || '').replace(/\D/g, '') === digits);
};

// @desc    Capture new lead from WordPress Fluent Forms
// @route   POST /api/leads/trial
// @access  Public (WordPress will hit this securely)
const captureTrialLead = asyncHandler(async (req, res) => {
  // 1. Extract the data sent by WordPress
  const { fullName, email, whatsappNumber, studentAge, preferredSubjects, referral, classKind, studentLevel, preferredTimes } = req.body;

  if (!fullName || !whatsappNumber) {
    res.status(400);
    throw new Error('Name and WhatsApp number are required.');
  }

  // 🛡️ W2 Phase A: the same phone already asked for a trial in the last 24 hours. We answer
  // kindly instead of sending the welcome message twice and alerting the team twice.
  if (await askedAlreadyToday(whatsappNumber)) {
    res.status(429);
    throw new Error('We already have your trial request. Our team will message you on WhatsApp very soon.');
  }

  // 🛟 26 Nov: the form may send no subjects at all, or one subject as plain text instead of a
  // list. Either used to crash this endpoint with a 500 when the alert was built.
  const subjects = Array.isArray(preferredSubjects)
    ? preferredSubjects.map((s) => String(s).trim()).filter(Boolean)
    : (preferredSubjects ? [String(preferredSubjects).trim()] : []);

  // 👥 W6-G: the website form now asks whether the family wants a one-to-one class or a
  // group class, and for a group it also asks the level and the times that suit them.
  const kindRaw = String(classKind || '').trim().toLowerCase();
  const kind = kindRaw.startsWith('group') ? 'group'
    : kindRaw.startsWith('one') ? 'one-to-one'
    : kindRaw ? 'not sure' : '';
  const level = String(studentLevel || '').trim();
  const times = String(preferredTimes || '').trim();

  // 2. Save the lead to your MongoDB database
  const newLead = await Lead.create({
    fullName,
    email,
    whatsappNumber,
    studentAge,
    preferredSubjects: subjects,
    referral, // 🎁 W5: "Who told you about us?" (optional, empty when they skip it)
    classKind: kind,       // 👥 W6-G: '', 'one-to-one', 'group' or 'not sure'
    studentLevel: level,   // 👥 W6-G: only filled in for a group class
    preferredTimes: times  // 👥 W6-G: only filled in for a group class
  });

  // 3. ✨ AUTOMATION: Send the immediate WhatsApp Welcome Message
  const welcomeDraft = `السلام عليكم / Assalamu Alaikum ${fullName}! ✨\n\nWelcome to Learn With Ayman! We have successfully received your request for a Free Trial class.\n\nOur admin team is currently reviewing your preferred subjects and will reach out shortly to schedule your session.\n\nIf you have any immediate questions, feel free to reply to this message! 📚\n\nWarm regards,\n*Learn With Ayman Support Team*`;
  
  // 4. Alert the Admin (You)
  const referralLine = referral && String(referral).trim() ? `\n*Told about us by:* ${String(referral).trim()}` : '';
  // 👥 W6-G: a group request needs the age, the level and the times to place the child in a group.
  const groupLines = kind === 'group'
    ? `\n*Wants:* a GROUP class${studentAge ? ` · age ${String(studentAge).trim()}` : ''}${level ? `\n*Level:* ${level}` : ''}${times ? `\n*Times that suit them:* ${times}` : ''}`
    : (kind === 'not sure' ? '\n*Wants:* not sure yet (asked us to advise)' : '');
  const adminAlert = `🚨 *New Trial Request!*\n\n*Name:* ${fullName}\n*Phone:* ${whatsappNumber}\n*Subjects:* ${subjects.join(', ') || 'not said'}${groupLines}${referralLine}\n\nPlease check the dashboard to schedule them.`;
  // 🚀 3 Dec: both messages go into the queue and we answer the website at once. Waiting for the
  // phone used to hold this reply for about 20 seconds (longer when the queue was busy), so the
  // family sat on "Sending your request..." and thought the form was broken. The messages
  // themselves are unchanged: same order, same 20-second gap, same durable copies.
  await queueMessages([
    { to: whatsappNumber, text: welcomeDraft },
    { to: ADMIN_GROUP_TARGET, text: adminAlert }
  ]);

  res.status(201).json({ message: 'Lead captured and welcome message sent!', lead: newLead });
});

module.exports = { captureTrialLead };