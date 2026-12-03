// 🎁 W2 Phase B: the two PUBLIC endpoints the website uses to book a free trial class.
//
//   GET  /api/leads/trial-times?gender=female&tz=America/New_York   → the free times to show
//   POST /api/leads/trial-book  { leadId, whatsappNumber, gender, start, tz } → books one of them
//
// How it works, and why:
//   * The visitor chooses a female or a male teacher, never a person by name (Ayman's decision,
//     26 Nov). The times of ALL offered teachers of that gender are merged into one list, so the
//     visitor sees the academy's free times, not one teacher's diary.
//   * A teacher is offered only when: role teacher, the gender matches, the free-trial tick is on,
//     they have a WhatsApp group link (or they would never hear about the booking), and their hours
//     were confirmed since Monday (isFresh). If no teacher is fresh, the list is empty ON PURPOSE:
//     showing stale hours would book classes into times a teacher no longer has.
//   * The free times themselves come from the LMS exactly as the student dashboard gets them:
//     availability.freeSlots = the teacher's confirmed hours minus the classes already on Google
//     Calendar, at least 5 hours ahead (NOTICE_HOURS) and within 14 days (BOOK_WINDOW_DAYS).
//   * Teacher hours are kept in Cairo time. Everything shown to the visitor is converted to THEIR
//     time zone, or a family would book the wrong hour.
//   * The booking step assigns a real teacher BEFORE the messages go out, because the confirmation
//     must name the teacher (Ayman's decision, 26 Nov).

const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Lead = require('../models/Lead');
const A = require('../utils/availability');
const { queueMessages } = require('../utils/whatsappBot');

const TRIAL_MIN = 30;           // Ayman's decision 26 Nov: the free trial class is 30 minutes
const MAX_TIMES = 300;          // more than this is a wall of buttons nobody reads
const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

// ---------- small helpers ----------

// A time zone we can actually use. A visitor's browser sends its own (America/New_York, Europe/London
// …); anything we do not recognise falls back to the family default rather than throwing.
const safeTz = (tz) => {
  const wanted = String(tz || '').trim();
  if (!wanted) return A.STUDENT_TZ;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: wanted });
    return wanted;
  } catch (e) {
    return A.STUDENT_TZ;
  }
};

const askedGender = (value) => {
  const g = String(value || '').trim().toLowerCase();
  return g === 'female' || g === 'male' ? g : null;
};

// The teachers who may take a free trial right now, and why one was left out (for the admin's eyes,
// never shown to the visitor).
const trialTeachers = async (gender, now = new Date()) => {
  const all = await User.find({ role: 'teacher', gender, trialsOpen: true });
  const offered = [];
  const skipped = [];
  for (const t of all) {
    const hasHours = !!(t.availability && ((t.availability.weekly || []).length || (t.availability.extra || []).length));
    if (!String(t.teacherGroupId || '').trim()) skipped.push(`${t.name}: no WhatsApp group link`);
    else if (!hasHours) skipped.push(`${t.name}: no hours in My Schedule`);
    else if (!A.isFresh(t, now)) skipped.push(`${t.name}: hours not confirmed since Monday`);
    else offered.push(t);
  }
  return { offered, skipped };
};

// 'Sat, Nov 28' and '6:00 PM' in the family's own time zone
const dayLabel = (date, tz) => new Date(date).toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' });
const timeLabel = (date, tz) => new Date(date).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });

// ---------- 1. the free times ----------

// @desc    The free trial times to show on the website (merged over all offered teachers)
// @route   GET /api/leads/trial-times?gender=female&tz=America/New_York
// @access  Public (protected by publicGuard)
const getTrialTimes = asyncHandler(async (req, res) => {
  const gender = askedGender(req.query.gender);
  if (!gender) {
    res.status(400);
    throw new Error('Please choose a female or a male teacher first.');
  }
  const tz = safeTz(req.query.tz);
  const now = new Date();
  const { offered, skipped } = await trialTeachers(gender, now);

  if (!offered.length) {
    console.log(`🎁 Trial times (${gender}): no teacher is available. ${skipped.join(' | ') || 'No teacher is ticked for trials.'}`);
    return res.status(200).json({ durationMinutes: TRIAL_MIN, timeZone: tz, days: [], teachersOffered: 0 });
  }

  // One calendar read for every teacher, not one each: the same window serves them all.
  const from = new Date(now.getTime() + A.NOTICE_HOURS * A.HOUR);
  const to = new Date(now.getTime() + A.BOOK_WINDOW_DAYS * A.DAY);
  const events = await A.listEvents(from.getTime() - A.DAY, to.getTime() + A.DAY);

  const times = new Set();
  for (const teacher of offered) {
    for (const slot of A.freeSlots({ teacher, durationMin: TRIAL_MIN, from, to, events })) times.add(slot.getTime());
  }

  // Group the merged times by the day they fall on IN THE FAMILY'S TIME ZONE.
  const byDay = new Map();
  for (const ms of [...times].sort((a, b) => a - b).slice(0, MAX_TIMES)) {
    const when = new Date(ms);
    const key = A.dayIn(when, tz); // YYYY-MM-DD in their zone
    if (!byDay.has(key)) byDay.set(key, { day: key, label: dayLabel(when, tz), times: [] });
    byDay.get(key).times.push({ start: when.toISOString(), label: timeLabel(when, tz) });
  }

  res.status(200).json({
    durationMinutes: TRIAL_MIN,
    timeZone: tz,
    teachersOffered: offered.length,
    days: [...byDay.values()]
  });
});

// ---------- 2. the booking ----------

// @desc    Book one of those times: assign a real teacher, create the class, tell everyone
// @route   POST /api/leads/trial-book  { leadId, gender, start, tz }
// @access  Public (protected by publicGuard)
const bookTrial = asyncHandler(async (req, res) => {
  const { leadId, start, tz: askedForTz, whatsappNumber } = req.body;
  const gender = askedGender(req.body.gender);
  if (!gender) {
    res.status(400);
    throw new Error('Please choose a female or a male teacher first.');
  }
  const when = new Date(start);
  if (!start || isNaN(when.getTime())) {
    res.status(400);
    throw new Error('Please choose a time for the trial class.');
  }

  const lead = leadId ? await Lead.findById(leadId).catch(() => null) : null;
  if (!lead) {
    res.status(404);
    throw new Error('We could not find your trial request. Please fill in the form again.');
  }
  // 🛡️ 26 Nov: the booking must prove it is the same family. A Mongo id is partly guessable, so
  // the id alone would let someone book a trial on top of another family's request. The number
  // the website sends must be the one on the request (digits only, so +1 555 0100 and +15550100
  // are the same phone).
  const digits = (value) => String(value || '').replace(/\D/g, '');
  if (!digits(whatsappNumber) || digits(whatsappNumber) !== digits(lead.whatsappNumber)) {
    res.status(403);
    throw new Error('We could not match this trial request. Please fill in the form again.');
  }
  if (lead.trialEventId) {
    res.status(409);
    throw new Error('Your free trial is already booked. Check your WhatsApp for the details.');
  }

  const tz = safeTz(askedForTz || lead.timezone);
  const now = new Date();

  // The time must still be inside the window the website was allowed to show.
  const earliest = now.getTime() + A.NOTICE_HOURS * A.HOUR;
  const latest = now.getTime() + A.BOOK_WINDOW_DAYS * A.DAY;
  if (when.getTime() < earliest || when.getTime() > latest) {
    res.status(400);
    throw new Error('That time is no longer available. Please pick another time.');
  }

  const { offered } = await trialTeachers(gender, now);
  if (!offered.length) {
    res.status(409);
    throw new Error('No teacher is free for a trial just now. Our team will message you on WhatsApp to arrange it.');
  }

  // 🛡️ The live check, done right before we write anything: read the calendar NOW and ask which of
  // the offered teachers is really free at that exact time. This is what stops two visitors who
  // picked the same minute from double-booking one teacher.
  const events = await A.listEvents(when.getTime() - A.DAY, when.getTime() + A.DAY);
  const free = [];
  for (const teacher of offered) {
    const slots = A.freeSlots({ teacher, durationMin: TRIAL_MIN, from: when, to: when, events });
    if (slots.some((s) => s.getTime() === when.getTime())) {
      // How much free time this teacher has in the next days: the quietest teacher gets the trial,
      // so trials spread out instead of landing on one person.
      const room = A.freeSlots({
        teacher,
        durationMin: TRIAL_MIN,
        from: new Date(now.getTime() + A.NOTICE_HOURS * A.HOUR),
        to: new Date(now.getTime() + A.BOOK_WINDOW_DAYS * A.DAY),
        events
      }).length;
      free.push({ teacher, room });
    }
  }
  if (!free.length) {
    res.status(409);
    throw new Error('Sorry, that time was just taken. Please pick another time.');
  }
  free.sort((a, b) => b.room - a.room || String(a.teacher.name).localeCompare(String(b.teacher.name)));
  const teacher = free[0].teacher;

  // The class itself. A trial family has no WhatsApp group and no earlier class to copy, so the
  // description carries the teacher's link plus who this trial is for.
  const end = new Date(when.getTime() + TRIAL_MIN * A.MIN);
  const childName = String(lead.fullName || 'New student').trim();
  const created = await A.insertEvent({
    summary: `🎁 Free trial: ${childName}`,
    description: [
      `TeacherGroupLink: ${teacher.teacherGroupId}`,
      `FreeTrialFor: ${childName}`,
      `ParentWhatsApp: ${lead.whatsappNumber}`,
      `FamilyTimeZone: ${tz}`,
      `LeadId: ${lead._id}`,
      lead.referral ? `ToldAboutUsBy: ${lead.referral}` : null,
      '',
      'Booked by the family from the website (free trial, 30 minutes).'
    ].filter((line) => line !== null).join('\n'),
    start: { dateTime: when.toISOString(), timeZone: tz },
    end: { dateTime: end.toISOString(), timeZone: tz }
  });

  lead.status = 'Trial Scheduled';
  lead.trialStart = when;
  lead.trialTeacher = teacher._id;
  lead.trialTeacherName = teacher.name;
  lead.trialEventId = created.id;
  lead.timezone = tz;
  await lead.save();

  // --- the three messages. The family's one NAMES THE TEACHER (Ayman's decision, 26 Nov). ---
  const familyTime = A.fmtTime(when, tz);
  const cairoTime = A.fmtTime(when, A.CAIRO_TZ);

  // 🚀 3 Dec: all three go into the queue and the family is told at once. Waiting for the phone
  // used to hold this reply for about 40 seconds - and much longer when class reminders were
  // already in the queue, in which case the page gave up and told the family their booking had
  // failed, even though the class was already on the calendar. Same messages, same order, same
  // 20-second gap; only the waiting is gone.
  await queueMessages([
    { to: lead.whatsappNumber, text:
      `السلام عليكم / Assalamu Alaikum *${childName}* 🌿\n\n✅ Your *free trial class* is booked!\n\n` +
      `👤 *Teacher:* ${teacher.name}\n🗓️ *When:* ${familyTime} (your time)\n⏱️ *Length:* ${TRIAL_MIN} minutes\n\n` +
      `We will send you the joining link before the class, Insha'Allah.\nIf this time does not suit you any more, just reply to this message.\n\n` +
      `*Learn With Ayman Admin Team* 💚` },

    { to: teacher.teacherGroupId, text:
      `السلام عليكم ${teacher.name},\n\n🎁 A *free trial class* has been booked with you from the website:\n\n` +
      `👤 *Student:* ${childName}\n🗓️ *${cairoTime} Cairo*\n⏱️ ${TRIAL_MIN} minutes\n\n` +
      `It is on the calendar now. Please be ready a few minutes early.` },

    { to: ADMIN_GROUP_TARGET, text:
      `🎁 *Free trial BOOKED from the website*\n\n*Student:* ${childName}\n*Phone:* ${lead.whatsappNumber}\n` +
      `*Teacher:* ${teacher.name}\n*When:* ${cairoTime} Cairo (${familyTime} family time)\n` +
      `*Asked for:* ${gender} teacher\n${lead.referral ? `*Told about us by:* ${lead.referral}\n` : ''}` +
      `\nThe class is on the calendar. The family and the teacher have both been told.` }
  ]);

  res.status(201).json({
    message: `Your free trial is booked with ${teacher.name} on ${familyTime}.`,
    teacherName: teacher.name,
    start: when.toISOString(),
    label: familyTime,
    timeZone: tz,
    durationMinutes: TRIAL_MIN
  });
});

module.exports = { getTrialTimes, bookTrial, TRIAL_MIN, safeTz, askedGender, trialTeachers };
