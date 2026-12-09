// ==========================================
// 📅 ITEM 21 (9 Dec 2026): "CHOOSE YOUR WEEKLY TIMES" LINKS
// ==========================================
// Ayman's decisions (9 Dec):
//   - The admin sends a personal link (from Enrollments for a new family, or from Manage Users for any student).
//   - ONE teacher per link (two teachers / one per subject: later). The admin sets the teacher, the number of classes
//     a week, their length and the first week; the family only chooses WHEN.
//   - The link is a SIGN-IN link: 7 days, that student only. Opening it signs the student in (a normal LMS login) and
//     shows the teacher's free weekly times in the family's own time zone. The message also has the normal login.
//   - The family picks exactly that many times (or leaves a note: "none of these suit us"); the admin is told on
//     WhatsApp and presses Confirm. Confirm = the same code as "Set up weekly classes": weekly recurring classes,
//     messages, 10-minute undo. If the student already has weekly classes with that teacher, those stop just
//     before the first new class (a CHANGE, Ayman chose A) and the family + teacher get the old and new times.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const ScheduleLink = require('../models/ScheduleLink');
const User = require('../models/User');
const Lead = require('../models/Lead');
const A = require('../utils/availability');
const { sendMessage } = require('../utils/whatsappBot');
const { classIsStudents, classBelongsToTeacher, eventTeacherCodes } = require('../utils/classMatch');

const LINK_DAYS = 7;
const LMS_URL = process.env.LMS_URL || 'https://lms.learnwithayman.com';
const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKS_CHECKED = 4; // a weekly time is offered only if it is free in each of the first 4 weeks
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const hashOf = (key) => crypto.createHash('sha256').update(String(key || '')).digest('hex');
const newKey = () => crypto.randomBytes(24).toString('base64url');
const linkUrl = (key) => `${LMS_URL}/choose-times?k=${key}`;
const validTz = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
const hm12 = (hm) => { const [h, m] = hm.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const slotText = (s) => `${WEEKDAYS[s.weekday]} ${hm12(s.time)}`;
const zoneText = (tz) => String(tz || '').replace(/_/g, ' ');
const isOpen = (link) => link && ['sent', 'chosen'].includes(link.status);
const expired = (link) => new Date(link.expiresAt).getTime() < Date.now();

// ---------- the teacher's free WEEKLY times, in the family's time zone ----------
// A weekly time (e.g. Monday 17:00) is offered when the class fits inside the teacher's hours ("My Schedule") and does
// not overlap any class, in each of the first 4 weeks (a day the teacher blocked does not count against it). For a
// change, the student's own classes with this teacher are ignored: they are the ones being replaced.
const firstDayFrom = (link, now = new Date()) => {
  const today = A.dayIn(now, link.timeZone);
  return DATE.test(link.startDate || '') && link.startDate > today ? link.startDate : A.addDays(today, 1);
};
const weeklyFreeTimes = async (link, teacher, student, now = new Date()) => {
  const tz = link.timeZone;
  const fromDay = firstDayFrom(link, now);
  const from = A.zonedToUtc(fromDay, '00:00', tz);
  const earliest = new Date(now.getTime() + A.NOTICE_HOURS * A.HOUR);
  const start = from < earliest ? earliest : from;
  const to = new Date(from.getTime() + WEEKS_CHECKED * 7 * A.DAY);
  const all = await A.listEvents(start.getTime() - A.DAY, to.getTime() + A.DAY);
  const students = await User.find({ role: 'student' });
  const events = all.filter((ev) => !(classIsStudents(ev, student, students) && classBelongsToTeacher(eventTeacherCodes(ev), teacher)));
  const free = A.freeSlots({ teacher, student, durationMin: link.minutes, from: start, to, events });
  const freeSet = new Set(free.map((d) => d.getTime()));
  const blocked = new Set((teacher.availability && teacher.availability.blocked) || []);
  const keys = new Map(); // "weekday|HH:MM" → { weekday, time }
  for (const d of free) {
    const day = A.dayIn(d, tz);
    const time = d.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    keys.set(`${A.weekdayOf(day)}|${time}`, { weekday: A.weekdayOf(day), time });
  }
  const offered = [];
  for (const k of keys.values()) {
    let day = fromDay;
    while (A.weekdayOf(day) !== k.weekday) day = A.addDays(day, 1);
    let ok = true;
    for (let w = 0; w < WEEKS_CHECKED && ok; w++) {
      const at = A.zonedToUtc(A.addDays(day, 7 * w), k.time, tz);
      if (at < earliest) continue; // too soon: the classes start the week after
      if (!freeSet.has(at.getTime()) && !blocked.has(A.dayIn(at, A.CAIRO_TZ))) ok = false;
    }
    if (ok) offered.push(k);
  }
  offered.sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time));
  return { fromDay, times: offered };
};
const groupByDay = (times) => WEEKDAYS.map((name, weekday) => ({
  weekday, name, times: times.filter((t) => t.weekday === weekday).map((t) => ({ time: t.time, label: hm12(t.time) }))
})).filter((d) => d.times.length);

// ---------- making and sending a link ----------
const linkMessage = (link, student, teacher, url) => {
  const { loginBlock } = require('../utils/studentLogin');
  const until = new Date(link.expiresAt).toLocaleDateString('en-US', { timeZone: link.timeZone, weekday: 'long', month: 'long', day: 'numeric' });
  return `السلام عليكم / Assalamu Alaikum 🌙

📅 *Choose your weekly class times*
👩‍🏫 *Teacher:* ${teacher.name}
🗓️ Please choose *${link.perWeek}* weekly class${link.perWeek === 1 ? '' : 'es'} of *${link.minutes} minutes*, from ${teacher.name}'s free times (shown in your own time zone).

👉 *Tap your personal link* (it signs you in to your account):
${url}
⏳ The link works until ${until}.

After that, log in the usual way:
${loginBlock(student)}
*Learn With Ayman Team*`;
};

// Makes the link (an older open link for the same student is cancelled) and sends it to the student's WhatsApp group.
// Returns { link, url, sent }.
const createAndSendLink = async ({ student, teacher, perWeek, minutes, timeZone, startDate, lead = null, by = null }) => {
  await ScheduleLink.updateMany({ student: student._id, status: { $in: ['sent', 'chosen'] } }, { $set: { status: 'cancelled', cancelledAt: new Date(), result: 'A newer link was sent.' } });
  const key = newKey();
  const link = await ScheduleLink.create({
    keyHash: hashOf(key), student: student._id, teacher: teacher._id, lead: lead ? lead._id : null,
    perWeek, minutes, timeZone, startDate: DATE.test(startDate || '') ? startDate : '',
    expiresAt: new Date(Date.now() + LINK_DAYS * A.DAY), sentBy: by
  });
  const url = linkUrl(key);
  let sent = false;
  const target = String(student.studentGroupId || '').trim();
  if (target) {
    try { sent = await sendMessage(target, linkMessage(link, student, teacher, url)); } catch (e) { console.error('📅 Schedule link message failed:', e.message); }
  }
  console.log(`📅 Schedule link sent for ${student.name} with ${teacher.name} (${perWeek} x ${minutes} min).`);
  return { link, url, sent: !!sent };
};

// Checks the admin's choices; returns { error } or the clean values
const readLinkSettings = (body, fallbackTz) => {
  const perWeek = Number(body.perWeek);
  const minutes = Number(body.minutes);
  const timeZone = String(body.timeZone || fallbackTz || A.STUDENT_TZ);
  if (!(perWeek >= 1 && perWeek <= 7 && Number.isInteger(perWeek))) return { error: 'Choose 1 to 7 classes a week.' };
  if (![30, 45, 60, 90, 120].includes(minutes)) return { error: 'Choose the class length (30, 45, 60, 90 or 120 minutes).' };
  if (!validTz(timeZone)) return { error: 'That time zone is not valid.' };
  return { perWeek, minutes, timeZone, startDate: DATE.test(String(body.startDate || '')) ? body.startDate : '' };
};
const teacherFor = async (teacherId) => {
  const t = mongoose.Types.ObjectId.isValid(String(teacherId || '')) ? await User.findById(teacherId) : null;
  return t && t.role === 'teacher' && (t.teacherGroupId || '').trim() ? t : null;
};

// @route POST /api/schedule-links { studentId, teacherId, perWeek, minutes, startDate?, timeZone? } (Admin, Manage Users)
const adminSendLink = async (req, res) => {
  try {
    const student = mongoose.Types.ObjectId.isValid(String(req.body.studentId || '')) ? await User.findById(req.body.studentId) : null;
    if (!student || student.role !== 'student') return res.status(404).json({ message: 'Student not found.' });
    if (!(student.studentGroupId || '').trim()) return res.status(400).json({ message: `${student.name} has no WhatsApp group link saved. Add it first (Edit).` });
    const teacher = await teacherFor(req.body.teacherId);
    if (!teacher) return res.status(400).json({ message: 'Choose a teacher who has a WhatsApp group link saved.' });
    const s = readLinkSettings(req.body, student.timezone);
    if (s.error) return res.status(400).json({ message: s.error });
    const out = await createAndSendLink({ student, teacher, ...s, by: req.user ? req.user._id : null });
    res.status(201).json({
      message: `📅 Link ${out.sent ? 'sent to the student group' : 'made (the WhatsApp message could NOT be sent: copy the link and send it yourself)'}: ${student.name} chooses ${s.perWeek} weekly class(es) of ${s.minutes} min with ${teacher.name}. It works for ${LINK_DAYS} days. You will get a WhatsApp alert when they choose.${A.isFresh(teacher) ? '' : ` ⚠️ ${teacher.name} has not confirmed their hours this week: the free times may be old.`}`,
      url: out.url, linkId: String(out.link._id)
    });
  } catch (error) {
    console.error('📅 Send schedule link error:', error);
    res.status(500).json({ message: 'Server error while making the link.' });
  }
};

// ---------- the family side (public: the link's key is the pass) ----------
const linkFromKey = async (key) => (key ? ScheduleLink.findOne({ keyHash: hashOf(key) }) : null);
const refuseLink = (res, link) => {
  if (!link) return res.status(404).json({ message: 'This link is not valid. Please ask us for a new one on WhatsApp.' });
  if (link.status === 'cancelled') return res.status(410).json({ message: 'This link is no longer used. Please check WhatsApp for the newest link, or ask us for a new one.' });
  if (expired(link)) return res.status(410).json({ message: 'This link has expired. Please log in the usual way, or ask us for a new link on WhatsApp.' });
  return null;
};
const linkView = (link, student, teacher) => ({
  studentName: student.name, teacherName: teacher.name, perWeek: link.perWeek, minutes: link.minutes,
  timeZone: link.timeZone, status: link.status, expiresAt: link.expiresAt, note: link.note,
  chosen: (link.chosen || []).map((c) => ({ weekday: c.weekday, time: c.time, label: slotText(c) }))
});

// @route GET /api/schedule-links/open?k= (public): signs the student in + what the link is about
const openLink = async (req, res) => {
  try {
    const link = await linkFromKey(req.query.k);
    if (refuseLink(res, link)) return undefined;
    const [student, teacher] = await Promise.all([User.findById(link.student), User.findById(link.teacher)]);
    if (!student || student.role !== 'student' || !teacher) return res.status(404).json({ message: 'This link is not valid any more. Please ask us for a new one on WhatsApp.' });
    if (!link.openedAt) { link.openedAt = new Date(); await link.save(); }
    res.status(200).json({
      user: { _id: student.id, name: student.name, email: student.email, role: student.role, token: jwt.sign({ id: student._id }, process.env.JWT_SECRET, { expiresIn: '30d' }) },
      link: linkView(link, student, teacher)
    });
  } catch (error) {
    console.error('📅 Open schedule link error:', error);
    res.status(500).json({ message: 'Something went wrong. Please try again in a minute.' });
  }
};

// @route GET /api/schedule-links/times?k= (public): the teacher's free weekly times
const linkTimes = async (req, res) => {
  try {
    const link = await linkFromKey(req.query.k);
    if (refuseLink(res, link)) return undefined;
    const [student, teacher] = await Promise.all([User.findById(link.student), User.findById(link.teacher)]);
    if (!student || !teacher) return res.status(404).json({ message: 'This link is not valid any more.' });
    const { fromDay, times } = await weeklyFreeTimes(link, teacher, student);
    res.status(200).json({ fromDay, days: groupByDay(times), perWeek: link.perWeek, minutes: link.minutes, timeZone: link.timeZone });
  } catch (error) {
    console.error('📅 Schedule link times error:', error);
    res.status(500).json({ message: 'The free times could not be loaded. Please try again in a minute.' });
  }
};

// @route POST /api/schedule-links/choose { k, slots: [{ weekday, time }], note } (public)
const chooseTimes = async (req, res) => {
  try {
    const link = await linkFromKey(req.body.k);
    if (refuseLink(res, link)) return undefined;
    if (link.status === 'confirmed') return res.status(409).json({ message: 'Your weekly classes are already booked. To change them, please message us on WhatsApp.' });
    const [student, teacher] = await Promise.all([User.findById(link.student), User.findById(link.teacher)]);
    if (!student || !teacher) return res.status(404).json({ message: 'This link is not valid any more.' });
    const note = String(req.body.note || '').trim().slice(0, 500);
    const slots = (Array.isArray(req.body.slots) ? req.body.slots : []).map((s) => ({ weekday: Number(s.weekday), time: String(s.time || '') }));
    if (!slots.length && !note) return res.status(400).json({ message: `Please choose ${link.perWeek} time${link.perWeek === 1 ? '' : 's'}, or write us a note.` });
    if (slots.length) {
      if (slots.length !== link.perWeek) return res.status(400).json({ message: `Please choose exactly ${link.perWeek} time${link.perWeek === 1 ? '' : 's'}.` });
      if (slots.some((s) => !(s.weekday >= 0 && s.weekday <= 6) || !HM.test(s.time))) return res.status(400).json({ message: 'One of the times is not valid. Please choose again.' });
      const mins = (s) => s.weekday * 1440 + Number(s.time.slice(0, 2)) * 60 + Number(s.time.slice(3));
      const sorted = [...slots].sort((a, b) => mins(a) - mins(b));
      if (sorted.some((s, i) => i && mins(s) - mins(sorted[i - 1]) < link.minutes)) return res.status(400).json({ message: 'Two of your times overlap. Please choose times that do not overlap.' });
      const { times } = await weeklyFreeTimes(link, teacher, student);
      const free = new Set(times.map((t) => `${t.weekday}|${t.time}`));
      const taken = slots.filter((s) => !free.has(`${s.weekday}|${s.time}`));
      if (taken.length) return res.status(409).json({ message: `Sorry, ${taken.map(slotText).join(' and ')} ${taken.length === 1 ? 'is' : 'are'} not free any more. Please choose again.` });
    }
    link.chosen = slots;
    link.note = note;
    link.status = 'chosen';
    link.chosenAt = new Date();
    await link.save();
    const list = slots.length ? slots.map((s) => `• ${slotText(s)}`).join('\n') : '• (no time chosen)';
    try {
      await sendMessage(ADMIN_GROUP_TARGET, `📅 *Weekly times chosen*\n👤 *Student:* ${student.name}\n👩‍🏫 *Teacher:* ${teacher.name}\n🕒 *Their times* (${zoneText(link.timeZone)}, ${link.minutes} min):\n${list}${note ? `\n📝 *Note:* ${note}` : ''}\n\n👉 Confirm in the LMS: *Enrollments → 📅 Schedule links*.`);
    } catch (e) { console.error('📅 Admin alert failed:', e.message); }
    res.status(200).json({
      message: slots.length
        ? `Thank you! We received your ${slots.length === 1 ? 'time' : 'times'}. We will confirm on WhatsApp very soon, then your classes appear on your dashboard.`
        : 'Thank you! We received your note and will contact you on WhatsApp very soon.',
      link: linkView(link, student, teacher)
    });
  } catch (error) {
    console.error('📅 Choose times error:', error);
    res.status(500).json({ message: 'Something went wrong. Please try again in a minute.' });
  }
};

// ---------- the admin side ----------
// @route GET /api/schedule-links?studentId= (Admin): open links (sent / chosen) + the last few done ones
const listLinks = async (req, res) => {
  try {
    const q = { updatedAt: { $gte: new Date(Date.now() - 30 * A.DAY) } };
    if (mongoose.Types.ObjectId.isValid(String(req.query.studentId || ''))) q.student = req.query.studentId;
    const links = await ScheduleLink.find(q).sort({ updatedAt: -1 }).limit(40).populate('student', 'name').populate('teacher', 'name availability');
    res.status(200).json({
      links: links.map((l) => ({
        id: String(l._id), status: l.status, expired: isOpen(l) && expired(l),
        studentId: l.student ? String(l.student._id) : '', studentName: l.student ? l.student.name : '(deleted student)',
        teacherName: l.teacher ? l.teacher.name : '(deleted teacher)', teacherHoursOld: l.teacher ? !A.isFresh(l.teacher) : false,
        perWeek: l.perWeek, minutes: l.minutes, timeZone: l.timeZone, startDate: l.startDate, fromLead: !!l.lead,
        chosen: (l.chosen || []).map((c) => ({ weekday: c.weekday, time: c.time, label: slotText(c) })), note: l.note,
        sentAt: l.createdAt, openedAt: l.openedAt, chosenAt: l.chosenAt, confirmedAt: l.confirmedAt, expiresAt: l.expiresAt, result: l.result
      }))
    });
  } catch (error) {
    console.error('📅 List schedule links error:', error);
    res.status(500).json({ message: 'Server error while loading the links.' });
  }
};

// Runs a controller with a stand-in response and returns { status, data }
const runController = async (fn, req) => {
  let status = 200;
  let data = null;
  const res = { headersSent: false, status(s) { status = s; return this; }, json(d) { data = d; this.headersSent = true; return this; } };
  await fn(req, res);
  return { status, data };
};

// @route POST /api/schedule-links/:id/confirm (Admin): book the chosen times
const confirmLink = async (req, res) => {
  try {
    const link = mongoose.Types.ObjectId.isValid(String(req.params.id)) ? await ScheduleLink.findById(req.params.id) : null;
    if (!link) return res.status(404).json({ message: 'Link not found.' });
    if (link.status !== 'chosen') return res.status(400).json({ message: link.status === 'confirmed' ? 'This link was already confirmed.' : 'The family has not chosen their times yet.' });
    if (!(link.chosen || []).length) return res.status(400).json({ message: 'The family did not choose times (only a note). Contact them, or send a new link.' });
    const [student, teacher] = await Promise.all([User.findById(link.student), User.findById(link.teacher)]);
    if (!student || !teacher) return res.status(404).json({ message: 'The student or the teacher is not there any more.' });
    const { times } = await weeklyFreeTimes(link, teacher, student);
    const free = new Set(times.map((t) => `${t.weekday}|${t.time}`));
    const taken = link.chosen.filter((s) => !free.has(`${s.weekday}|${s.time}`));
    if (taken.length) return res.status(409).json({ message: `${taken.map(slotText).join(' and ')} (${zoneText(link.timeZone)}) ${taken.length === 1 ? 'is' : 'are'} not free any more. Contact the family, or send a new link.` });

    const { adminSetupWeekly } = require('./rescheduleController');
    const setup = await runController(adminSetupWeekly, {
      params: { id: String(student._id) },
      user: req.user,
      body: {
        teacherId: String(teacher._id), timeZone: link.timeZone, startDate: firstDayFrom(link),
        slots: link.chosen.map((c) => ({ weekday: c.weekday, time: c.time, minutes: link.minutes })),
        sendWelcome: true, replaceWithTeacher: true
      }
    });
    if (setup.status !== 200) return res.status(setup.status).json({ message: (setup.data && setup.data.message) || 'The classes could not be set up.' });

    link.status = 'confirmed';
    link.confirmedAt = new Date();
    link.result = setup.data.message;
    await link.save();
    let enrolled = '';
    if (link.lead) {
      const lead = await Lead.findById(link.lead);
      if (lead && !lead.enrolledStudent) {
        lead.status = 'Enrolled';
        lead.enrolledStudent = student._id;
        lead.enrolledAt = new Date();
        await lead.save();
        enrolled = ` 🎓 ${lead.fullName} is now Enrolled.`;
      }
    }
    res.status(200).json({ message: `${setup.data.message}${enrolled}`, actionId: setup.data.actionId || null });
  } catch (error) {
    console.error('📅 Confirm schedule link error:', error);
    res.status(500).json({ message: 'Server error while confirming. Check the student\'s classes before trying again.' });
  }
};

// @route POST /api/schedule-links/:id/cancel (Admin)
const cancelLink = async (req, res) => {
  try {
    const link = mongoose.Types.ObjectId.isValid(String(req.params.id)) ? await ScheduleLink.findById(req.params.id) : null;
    if (!link) return res.status(404).json({ message: 'Link not found.' });
    if (!isOpen(link)) return res.status(400).json({ message: 'This link is already closed.' });
    link.status = 'cancelled';
    link.cancelledAt = new Date();
    link.result = 'Cancelled by the admin.';
    await link.save();
    res.status(200).json({ message: 'Link cancelled: it no longer works.' });
  } catch (error) {
    console.error('📅 Cancel schedule link error:', error);
    res.status(500).json({ message: 'Server error while cancelling the link.' });
  }
};

module.exports = {
  adminSendLink, openLink, linkTimes, chooseTimes, listLinks, confirmLink, cancelLink,
  createAndSendLink, readLinkSettings, teacherFor, weeklyFreeTimes, LINK_DAYS,
  _test: { hashOf, linkMessage, firstDayFrom }
};
