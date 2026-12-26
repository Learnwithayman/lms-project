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
//     they have a WhatsApp group link (or they would never hear about the booking), and they have
//     hours saved in My Schedule.
//   * 📅 16 Dec (Ayman): hours no longer have to be confirmed since Monday. Until this date a
//     teacher who had not pressed the green button was skipped, and if NO teacher of that gender
//     had pressed, the visitor was shown an empty list with no explanation. On 16 Dec that is
//     exactly what was happening: female returned 0 times while male returned 300, so every
//     family asking for a female teacher silently left. Now the hours a teacher already saved
//     simply carry on, and the Monday message only asks them to update if something changed.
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
    else offered.push(t); // 📅 16 Dec: no Monday freshness test any more — see the note at the top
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

// ---------- 3. 🗓️ 6 Dec (Item 11): the admin books a time already agreed in a chat ----------
//
// A family from Instagram (or Facebook, a phone call...) agrees the trial time with us in a chat. On the website
// form they tick "my trial time is already agreed", so the website books nothing. In Enrollments the admin chooses
// the day and the time (in the family's own time zone) and the teacher, and presses "Book". It is booked like a
// website booking: the 30-minute class on Google Calendar (so the teacher gets the normal reminders), the lead
// marked "Trial Scheduled", and the same three WhatsApp messages (family, teacher, admin group). Two differences,
// on purpose:
//   * the time does not have to be one of the teacher's free times: it was agreed in the chat;
//   * a class the teacher already has at that time is shown first, and booked only with "Book anyway".
// Expected problems answer with JSON { message } so the admin page can show the reason.

const AGREED_MAX_DAYS = 60; // a slip in the month or the year must not book a class months away

// @desc    The teachers the admin can choose for a trial
// @route   GET /api/admin/leads/trial-teachers
// @access  Admin
const listTrialTeachers = asyncHandler(async (req, res) => {
  const teachers = await User.find({ role: 'teacher' }, 'name gender trialsOpen teacherGroupId').sort({ name: 1 }).lean();
  res.status(200).json({
    teachers: teachers.map((t) => ({
      id: String(t._id),
      name: t.name || 'Teacher',
      gender: t.gender || '',
      trialsOpen: Boolean(t.trialsOpen),
      hasGroup: Boolean(String(t.teacherGroupId || '').trim()) // without a group the teacher could not be told
    }))
  });
});

// @desc    Book the trial at a time agreed with the family in a chat
// @route   POST /api/admin/leads/:id/book-trial  { day: 'YYYY-MM-DD', time: 'HH:MM', timeZone, teacherId, bookAnyway }
// @access  Admin
const bookAgreedTrial = asyncHandler(async (req, res) => {
  const refuse = (status, message, extra = {}) => res.status(status).json({ message, ...extra });
  const { day, time, timeZone, teacherId, bookAnyway } = req.body || {};

  const lead = await Lead.findById(req.params.id).catch(() => null);
  if (!lead) return refuse(404, 'That submission is not there any more.');
  if (lead.trialEventId) return refuse(409, `${lead.fullName} already has a trial on the calendar.`);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(time || ''))) {
    return refuse(400, 'Please choose the day and the time.');
  }
  const tz = safeTz(timeZone || lead.timezone);
  const when = A.zonedToUtc(String(day), String(time).padStart(5, '0'), tz);
  if (isNaN(when.getTime())) return refuse(400, 'That day or time is not valid.');
  const now = new Date();
  if (when.getTime() <= now.getTime()) {
    return refuse(400, `That time has already passed (${A.fmtTime(when, tz)}, their time). Please check the day and the time zone.`);
  }
  if (when.getTime() > now.getTime() + AGREED_MAX_DAYS * A.DAY) {
    return refuse(400, `That is more than ${AGREED_MAX_DAYS} days away. Please check the day.`);
  }

  const teacher = teacherId ? await User.findOne({ _id: teacherId, role: 'teacher' }).catch(() => null) : null;
  if (!teacher) return refuse(400, 'Please choose the teacher.');
  if (!String(teacher.teacherGroupId || '').trim()) {
    return refuse(400, `${teacher.name} has no WhatsApp group link, so they could not be told. Add it in Manage Users first, or choose another teacher.`);
  }

  const end = new Date(when.getTime() + TRIAL_MIN * A.MIN);
  const childName = String(lead.fullName || 'New student').trim();
  const familyTime = A.fmtTime(when, tz);
  const cairoTime = A.fmtTime(when, A.CAIRO_TZ);

  // A class this teacher already has at that time is shown first; "Book anyway" books it all the same.
  if (!bookAnyway) {
    let events;
    try {
      events = await A.listEvents(when.getTime() - A.DAY, when.getTime() + A.DAY);
    } catch (e) {
      return refuse(502, `Google Calendar could not be read to check ${teacher.name}'s classes (${e.message}). Nothing was booked. Please try again.`);
    }
    const clash = events.find((ev) => A.teacherOfEvent(ev, [teacher])
      && A.eventStart(ev).getTime() < end.getTime() && A.eventEnd(ev).getTime() > when.getTime());
    if (clash) {
      return refuse(409, `${teacher.name} already has a class then: "${clash.summary || 'a class'}" at ${A.fmtTime(A.eventStart(clash), A.CAIRO_TZ)} Cairo. Choose another time or teacher, or press "Book anyway".`, { clash: true });
    }
  }

  // The class itself: the same as a website booking, except the last line says how it was booked.
  let created;
  try {
    created = await A.insertEvent({
      summary: `🎁 Free trial: ${childName}`,
      description: [
        `TeacherGroupLink: ${teacher.teacherGroupId}`,
        `FreeTrialFor: ${childName}`,
        `ParentWhatsApp: ${lead.whatsappNumber}`,
        `FamilyTimeZone: ${tz}`,
        `LeadId: ${lead._id}`,
        lead.referral ? `ToldAboutUsBy: ${lead.referral}` : null,
        '',
        'Booked by the admin team in Enrollments: the time was agreed with the family in a chat (free trial, 30 minutes).'
      ].filter((line) => line !== null).join('\n'),
      start: { dateTime: when.toISOString(), timeZone: tz },
      end: { dateTime: end.toISOString(), timeZone: tz }
    });
  } catch (e) {
    return refuse(502, `Google Calendar did not accept the class (${e.message}). Nothing was booked and nothing was sent.`);
  }

  lead.status = 'Trial Scheduled';
  lead.trialStart = when;
  lead.trialTeacher = teacher._id;
  lead.trialTeacherName = teacher.name;
  lead.trialEventId = created.id;
  lead.timezone = tz;
  await lead.save();

  // The same three messages as a website booking. The family's one names the teacher (Ayman's decision, 26 Nov).
  const bookedBy = req.user && req.user.name ? String(req.user.name) : '';
  let warning = '';
  try {
    await queueMessages([
      { to: lead.whatsappNumber, text:
        `السلام عليكم / Assalamu Alaikum *${childName}* 🌿\n\n✅ Your *free trial class* is booked!\n\n` +
        `👤 *Teacher:* ${teacher.name}\n🗓️ *When:* ${familyTime} (your time)\n⏱️ *Length:* ${TRIAL_MIN} minutes\n\n` +
        `We will send you the joining link before the class, Insha'Allah.\nIf this time does not suit you any more, just reply to this message.\n\n` +
        `*Learn With Ayman Admin Team* 💚` },

      { to: teacher.teacherGroupId, text:
        `السلام عليكم ${teacher.name},\n\n🎁 A *free trial class* has been booked with you (the time was agreed with the family in a chat):\n\n` +
        `👤 *Student:* ${childName}\n🗓️ *${cairoTime} Cairo*\n⏱️ ${TRIAL_MIN} minutes\n\n` +
        `It is on the calendar now. Please be ready a few minutes early.` },

      { to: ADMIN_GROUP_TARGET, text:
        `🎁 *Free trial BOOKED in Enrollments* (time agreed in chat)\n\n*Student:* ${childName}\n*Phone:* ${lead.whatsappNumber}\n` +
        `*Teacher:* ${teacher.name}\n*When:* ${cairoTime} Cairo (${familyTime} family time)\n` +
        `${bookedBy ? `*Booked by:* ${bookedBy}\n` : ''}${lead.referral ? `*Told about us by:* ${lead.referral}\n` : ''}` +
        `\nThe class is on the calendar. The family and the teacher have both been told.` }
    ]);
  } catch (e) {
    warning = ` ⚠️ But the WhatsApp messages could not be queued (${e.message}): please tell the family and ${teacher.name} yourself.`;
  }

  console.log(`🗓️ Enrollments: free trial booked for ${childName} with ${teacher.name}, ${cairoTime} Cairo (time agreed in chat).`);
  res.status(201).json({
    message: `Booked: ${childName} with ${teacher.name}, ${familyTime} their time (${cairoTime} Cairo).${warning || ' WhatsApp messages are on their way to the family, the teacher and the admin group.'}`,
    teacherName: teacher.name,
    start: when.toISOString(),
    familyTime,
    cairoTime,
    timeZone: tz,
    durationMinutes: TRIAL_MIN
  });
});

// ==========================================
// ✏️ 26 Dec 2026 (Ayman): CHANGE A BOOKED TRIAL
// ==========================================
// Families always book 30 minutes (website, trial links). Only an admin, in Enrollments, can change ONE trial that is
// already on the calendar: make it 1 hour (or back to 30 minutes) and / or give it to another teacher. The day and the
// start time stay. The Google Calendar class is changed in place (new end, the new teacher's group in the description),
// so the reminders, the teacher's schedule, End Class and the pay (End Class counts the calendar minutes) all follow.
// A class the new teacher already has at that time is shown first; "Change anyway" changes it all the same.
// Messages: the family (new teacher / length), the new teacher, the old teacher (when it moved away), the admin group.
const CHANGE_LENGTHS = [30, 60];
const lengthText = (min) => (min === 60 ? '1 hour' : `${min} minutes`);
const withTeacher = (description, teacher) => {
  const text = String(description || '');
  const line = `TeacherGroupLink: ${teacher.teacherGroupId}`;
  return /TeacherGroupLink\s*:[^\n<]*/i.test(text) ? text.replace(/TeacherGroupLink\s*:[^\n<]*/i, line) : `${line}\n${text}`;
};
const withLength = (description, min) => String(description || '').replace(/\(free trial, (?:\d+ minutes|1 hour)\)/i, `(free trial, ${lengthText(min)})`);

// @desc    Change a booked trial: length and / or teacher
// @route   POST /api/admin/leads/:id/change-trial  { minutes: 30 | 60, teacherId, changeAnyway }
// @access  Admin
const changeTrial = asyncHandler(async (req, res) => {
  const refuse = (status, message, extra = {}) => res.status(status).json({ message, ...extra });
  const { minutes, teacherId, changeAnyway } = req.body || {};

  const lead = await Lead.findById(req.params.id).catch(() => null);
  if (!lead) return refuse(404, 'That submission is not there any more.');
  if (!lead.trialEventId) return refuse(400, `${lead.fullName} has no trial on the calendar yet. Book it first.`);
  const length = Number(minutes);
  if (!CHANGE_LENGTHS.includes(length)) return refuse(400, 'Please choose 30 minutes or 1 hour.');

  let ev;
  try {
    ev = await A.getEvent(lead.trialEventId);
  } catch (e) {
    return refuse(502, `Google Calendar could not be read (${e.message}). Nothing was changed.`);
  }
  if (!ev || ev.status === 'cancelled' || !ev.start || !ev.start.dateTime) {
    return refuse(409, `${lead.fullName}'s trial is not on the calendar any more. Nothing was changed.`);
  }
  const when = A.eventStart(ev);
  const now = new Date();
  if (when.getTime() <= now.getTime()) return refuse(400, 'This trial has already started or passed, so it cannot be changed.');

  const teachers = await User.find({ role: 'teacher' });
  const oldTeacher = A.teacherOfEvent(ev, teachers) || teachers.find((t) => String(t._id) === String(lead.trialTeacher)) || null;
  const teacher = teacherId ? teachers.find((t) => String(t._id) === String(teacherId)) : oldTeacher;
  if (!teacher) return refuse(400, 'Please choose the teacher.');
  if (!String(teacher.teacherGroupId || '').trim()) {
    return refuse(400, `${teacher.name} has no WhatsApp group link, so they could not be told. Add it in Manage Users first, or choose another teacher.`);
  }
  const oldLength = A.eventMinutes(ev);
  const teacherChanged = !oldTeacher || String(oldTeacher._id) !== String(teacher._id);
  if (!teacherChanged && oldLength === length) return refuse(400, 'Nothing to change: that is already the teacher and the length.');

  const end = new Date(when.getTime() + length * A.MIN);
  // A class the (new) teacher already has in that time, other than this trial, is shown first.
  if (!changeAnyway) {
    let events;
    try {
      events = await A.listEvents(when.getTime() - A.DAY, when.getTime() + A.DAY);
    } catch (e) {
      return refuse(502, `Google Calendar could not be read to check ${teacher.name}'s classes (${e.message}). Nothing was changed.`);
    }
    const clash = events.find((other) => other.id !== ev.id && A.teacherOfEvent(other, [teacher])
      && A.eventStart(other).getTime() < end.getTime() && A.eventEnd(other).getTime() > when.getTime());
    if (clash) {
      return refuse(409, `${teacher.name} already has a class then: "${clash.summary || 'a class'}" at ${A.fmtTime(A.eventStart(clash), A.CAIRO_TZ)} Cairo. Choose another teacher or length, or press "Change anyway".`, { clash: true });
    }
  }

  const tz = safeTz(lead.timezone || (ev.start && ev.start.timeZone));
  try {
    await A.patchEvent(ev.id, {
      description: withLength(withTeacher(ev.description, teacher), length),
      end: { dateTime: end.toISOString(), timeZone: (ev.end && ev.end.timeZone) || (ev.start && ev.start.timeZone) || tz }
    });
  } catch (e) {
    return refuse(502, `Google Calendar did not accept the change (${e.message}). Nothing was changed and nothing was sent.`);
  }

  lead.trialTeacher = teacher._id;
  lead.trialTeacherName = teacher.name;
  lead.trialMinutes = length;
  await lead.save();

  const childName = String(lead.fullName || 'New student').trim();
  const familyTime = A.fmtTime(when, tz);
  const cairoTime = A.fmtTime(when, A.CAIRO_TZ);
  const changedBy = req.user && req.user.name ? String(req.user.name) : '';
  const what = [teacherChanged ? `new teacher ${teacher.name}` : null, oldLength !== length ? `${lengthText(length)} (was ${lengthText(oldLength)})` : null].filter(Boolean).join(', ');
  const list = [];
  if (lead.whatsappNumber) {
    list.push({ to: lead.whatsappNumber, text:
      `السلام عليكم / Assalamu Alaikum *${childName}* 🌿\n\n✏️ Your *free trial class* has been updated:\n\n` +
      `👤 *Teacher:* ${teacher.name}\n🗓️ *When:* ${familyTime} (your time)\n⏱️ *Length:* ${lengthText(length)}\n\n` +
      `We will send you the joining link before the class, Insha'Allah.\nIf this does not suit you, just reply to this message.\n\n` +
      `*Learn With Ayman Admin Team* 💚` });
  }
  list.push({ to: teacher.teacherGroupId, text: teacherChanged
    ? `السلام عليكم ${teacher.name},\n\n🎁 A *free trial class* has been given to you:\n\n👤 *Student:* ${childName}\n🗓️ *${cairoTime} Cairo*\n⏱️ ${lengthText(length)}\n\nIt is on the calendar now. Please be ready a few minutes early.`
    : `السلام عليكم ${teacher.name},\n\n✏️ The *free trial class* with *${childName}* (${cairoTime} Cairo) is now *${lengthText(length)}* (was ${lengthText(oldLength)}).\n\nIt is on the calendar now.` });
  if (teacherChanged && oldTeacher && String(oldTeacher.teacherGroupId || '').trim()) {
    list.push({ to: oldTeacher.teacherGroupId, text:
      `السلام عليكم ${oldTeacher.name},\n\nℹ️ The *free trial class* with *${childName}* (${cairoTime} Cairo) has been given to another teacher. It is no longer on your schedule. JazakAllahu khayran.` });
  }
  list.push({ to: ADMIN_GROUP_TARGET, text:
    `✏️ *Free trial CHANGED in Enrollments*\n\n*Student:* ${childName}\n*When:* ${cairoTime} Cairo (${familyTime} family time)\n` +
    `*Teacher:* ${teacher.name}${teacherChanged && oldTeacher ? ` (was ${oldTeacher.name})` : ''}\n*Length:* ${lengthText(length)}${oldLength !== length ? ` (was ${lengthText(oldLength)})` : ''}\n` +
    `${changedBy ? `*Changed by:* ${changedBy}\n` : ''}\nThe calendar is updated and everyone has been told.` });
  let warning = '';
  try {
    await queueMessages(list);
  } catch (e) {
    warning = ` ⚠️ But the WhatsApp messages could not be queued (${e.message}): please tell the family and the teacher yourself.`;
  }

  console.log(`✏️ Enrollments: free trial of ${childName} changed: ${what}.`);
  res.status(200).json({
    message: `Changed: ${childName}'s trial is now with ${teacher.name}, ${lengthText(length)}, ${familyTime} their time (${cairoTime} Cairo).${warning || ' WhatsApp messages are on their way.'}`,
    teacherName: teacher.name,
    durationMinutes: length
  });
});

module.exports = { getTrialTimes, bookTrial, TRIAL_MIN, safeTz, askedGender, trialTeachers, listTrialTeachers, bookAgreedTrial, changeTrial };

