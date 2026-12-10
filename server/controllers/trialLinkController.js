// ==========================================
// 🎁 ITEM 23 (11 Dec 2026): FREE TRIAL LINKS (no website form)
// ==========================================
// Ayman's decisions (11 Dec): in Enrollments the admin makes a link for a brother / sister (phone, email and time zone
// copied from the parent's card) or for anyone else (name + WhatsApp), and chooses the teacher:
//   - any FEMALE or any MALE teacher: the website's own rules (ticked for trials, hours confirmed since Monday);
//   - ONE teacher by name: saved hours + a WhatsApp group are enough (the admin is warned when the hours are old).
// The parent opens it, sees the free times in their own time zone, taps one and it is booked like a website booking:
// the class on Google Calendar, the child's card "Trial Scheduled", and the usual three WhatsApp messages.
// One child, one booking, 7 days. The website's own booking (trialController) is not touched.
const crypto = require('crypto');
const mongoose = require('mongoose');
const TrialLink = require('../models/TrialLink');
const Lead = require('../models/Lead');
const User = require('../models/User');
const A = require('../utils/availability');
const { queueMessages } = require('../utils/whatsappBot');
const { phoneLink } = require('../utils/phoneLink');
const { trialTeachers, safeTz, TRIAL_MIN } = require('./trialController');

const LINK_DAYS = 7;
const MAX_TIMES = 300;
const BUSY_MS = 2 * A.MIN; // a booking that died half way does not block the link for ever
const LMS_URL = process.env.LMS_URL || 'https://lms.learnwithayman.com';
const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

const hashOf = (key) => crypto.createHash('sha256').update(String(key || '')).digest('hex');
const digits = (v) => String(v || '').replace(/\D/g, '');
const validId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));
const hasHours = (t) => !!(t.availability && ((t.availability.weekly || []).length || (t.availability.extra || []).length));
const hasGroup = (t) => !!String(t.teacherGroupId || '').trim();

// The teachers this link may book
const linkTeachers = async (link, now = new Date()) => {
  if (link.kind !== 'teacher') return (await trialTeachers(link.kind, now)).offered;
  const t = await User.findOne({ _id: link.teacher, role: 'teacher' });
  return t && hasGroup(t) && hasHours(t) ? [t] : [];
};

// The window families may book in: 5+ hours from now, within 14 days
const bookingWindow = (now = new Date()) => ({
  from: new Date(now.getTime() + A.NOTICE_HOURS * A.HOUR),
  to: new Date(now.getTime() + A.BOOK_WINDOW_DAYS * A.DAY)
});

// Every free start time (ms, sorted) over those teachers
const freeTimes = async (teachers, now = new Date()) => {
  if (!teachers.length) return [];
  const { from, to } = bookingWindow(now);
  const events = await A.listEvents(from.getTime() - A.DAY, to.getTime() + A.DAY);
  const times = new Set();
  teachers.forEach((teacher) => A.freeSlots({ teacher, durationMin: TRIAL_MIN, from, to, events }).forEach((d) => times.add(d.getTime())));
  return [...times].sort((a, b) => a - b).slice(0, MAX_TIMES);
};

// ---------- the admin makes a link ----------
// @route POST /api/trial-links { leadId?, childName, whatsappNumber?, kind, teacherId? } (Admin)
// leadId = the card the button was pressed on: the parent's phone, email and time zone are copied from it.
const makeLink = async (req, res) => {
  try {
    const refuse = (status, message) => res.status(status).json({ message });
    const body = req.body || {};
    const childName = String(body.childName || '').trim().slice(0, 100);
    const kind = String(body.kind || '');
    if (!childName) return refuse(400, 'Type the child\'s name.');
    if (!['female', 'male', 'teacher'].includes(kind)) return refuse(400, 'Choose the teacher.');

    let teacher = null;
    if (kind === 'teacher') {
      teacher = validId(body.teacherId) ? await User.findOne({ _id: body.teacherId, role: 'teacher' }) : null;
      if (!teacher) return refuse(400, 'Choose the teacher.');
      if (!hasGroup(teacher)) return refuse(400, `${teacher.name} has no WhatsApp group link, so they could not be told. Add it in Manage Users first.`);
      if (!hasHours(teacher)) return refuse(400, `${teacher.name} has no hours in My Schedule, so there are no times to show. Ask them to add their hours first.`);
    }

    let from = null;
    if (body.leadId) {
      from = validId(body.leadId) ? await Lead.findById(body.leadId) : null;
      if (!from) return refuse(404, 'That card is not there any more.');
    }
    const phone = from ? String(from.whatsappNumber || '').trim() : String(body.whatsappNumber || '').trim();
    if (!phoneLink(phone)) return refuse(400, from ? 'This card has no valid WhatsApp number.' : 'Type the parent\'s WhatsApp number, with the country code (for example +1...).');
    if (!from && !/^(\+|00)/.test(phone)) return refuse(400, 'Start the WhatsApp number with + and the country code (for example +1...).');

    // The child's card: the same child's card when its trial is not booked yet, otherwise a new one
    const sameName = (l) => String(l.fullName || '').trim().toLowerCase() === childName.toLowerCase();
    let lead = from && sameName(from) && !from.trialEventId ? from : null;
    if (from && sameName(from) && from.trialEventId) return refuse(409, `${from.fullName} already has a trial. For a brother or sister, type the other child's name.`);
    if (!lead) {
      const open = await Lead.find({ trialEventId: { $in: ['', null] }, status: 'New Request' });
      lead = open.find((l) => sameName(l) && digits(l.whatsappNumber) === digits(phone)) || null;
    }
    let newCard = false;
    if (!lead) {
      newCard = true;
      lead = await Lead.create({
        fullName: childName, email: from ? from.email : '', whatsappNumber: phone, timezone: from ? from.timezone : '',
        referral: from ? from.referral : '', teacherGender: kind === 'teacher' ? '' : kind, fromTrialLink: true
      });
    }

    await TrialLink.updateMany({ lead: lead._id, status: 'sent' }, { $set: { status: 'cancelled' } }); // only the newest link works
    const key = crypto.randomBytes(24).toString('base64url');
    const link = await TrialLink.create({
      keyHash: hashOf(key), lead: lead._id, kind, teacher: teacher ? teacher._id : undefined,
      expiresAt: new Date(Date.now() + LINK_DAYS * A.DAY), madeBy: req.user ? req.user._id : undefined
    });

    // What the parent will find, so an empty page never surprises anyone
    let warning = '';
    try {
      const teachers = await linkTeachers(link);
      const count = (await freeTimes(teachers)).length;
      if (!count) {
        warning = kind === 'teacher'
          ? `${teacher.name} has no free time in the next 14 days, so the parent will see no times yet.`
          : `No ${kind} teacher has a free time now (they must be ticked for trials and have confirmed their hours this week), so the parent will see no times yet.`;
      } else if (kind === 'teacher' && !A.isFresh(teacher)) {
        warning = `${teacher.name} has not confirmed their hours this week: the times may be old.`;
      }
    } catch (e) {
      warning = 'The free times could not be checked just now (Google Calendar).';
    }
    console.log(`🎁 Trial link made for ${childName} (${kind === 'teacher' ? teacher.name : `any ${kind} teacher`}).`);
    return res.status(201).json({ url: `${LMS_URL}/book-trial?k=${key}`, childName: lead.fullName, newCard, warning, days: LINK_DAYS });
  } catch (error) {
    console.error('🎁 Make trial link error:', error);
    return res.status(500).json({ message: 'Server error while making the link.' });
  }
};

// ---------- the parent's side (public: the link's key is the pass) ----------
const ASK = 'Please ask us for a new one on WhatsApp.';
const findLink = async (key) => {
  const link = key ? await TrialLink.findOne({ keyHash: hashOf(key) }) : null;
  if (!link) return { status: 404, message: `This link is not valid. ${ASK}` };
  if (link.status === 'cancelled') return { status: 410, message: `This link is no longer used. ${ASK}` };
  const lead = await Lead.findById(link.lead);
  if (!lead) return { status: 410, message: `This link is no longer used. ${ASK}` };
  if (link.status !== 'booked' && !lead.trialEventId && new Date(link.expiresAt).getTime() < Date.now()) return { status: 410, message: `This link has expired. ${ASK}` };
  return { link, lead };
};
const isBooked = (link, lead) => link.status === 'booked' || !!lead.trialEventId;
const bookedView = (lead, tz) => ({ teacherName: lead.trialTeacherName, label: lead.trialStart ? A.fmtTime(lead.trialStart, tz) : '' });

// @route GET /api/trial-links/open?k=&tz= (public): who it is for + the free times
const openLink = async (req, res) => {
  try {
    const found = await findLink(req.query.k);
    if (!found.link) return res.status(found.status).json({ message: found.message });
    const { link, lead } = found;
    const tz = safeTz(req.query.tz || lead.timezone);
    const base = { childName: lead.fullName, kind: link.kind, durationMinutes: TRIAL_MIN, timeZone: tz };
    if (isBooked(link, lead)) return res.status(200).json({ ...base, booked: bookedView(lead, tz), days: [] });
    const teachers = await linkTeachers(link);
    const named = link.kind === 'teacher' ? await User.findById(link.teacher).select('name') : null;
    const byDay = new Map();
    (await freeTimes(teachers)).forEach((ms) => {
      const when = new Date(ms);
      const day = A.dayIn(when, tz);
      if (!byDay.has(day)) byDay.set(day, { day, label: when.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' }), times: [] });
      byDay.get(day).times.push({ start: when.toISOString(), label: when.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }) });
    });
    return res.status(200).json({ ...base, teacherName: named ? named.name : '', booked: null, days: [...byDay.values()] });
  } catch (error) {
    console.error('🎁 Open trial link error:', error);
    return res.status(500).json({ message: 'The free times could not be loaded. Please try again in a minute.' });
  }
};

// @route POST /api/trial-links/book { k, start, tz } (public)
const bookLink = async (req, res) => {
  let claimed = null;
  try {
    const found = await findLink(req.body.k);
    if (!found.link) return res.status(found.status).json({ message: found.message });
    if (isBooked(found.link, found.lead)) return res.status(409).json({ message: 'Your free trial is already booked. Check your WhatsApp for the details.' });
    const now = new Date();
    const when = new Date(req.body.start);
    if (!req.body.start || isNaN(when.getTime())) return res.status(400).json({ message: 'Please choose a time.' });
    const { from, to } = bookingWindow(now);
    if (when < from || when > to) return res.status(409).json({ message: 'That time is no longer available. Please choose another time.' });

    // One booking at a time for this link: a double tap gets a kind answer instead of a second class
    claimed = await TrialLink.findOneAndUpdate(
      { _id: found.link._id, status: 'sent', $or: [{ busyAt: null }, { busyAt: { $lt: new Date(now.getTime() - BUSY_MS) } }] },
      { $set: { busyAt: now } }, { new: true }
    );
    if (!claimed) return res.status(409).json({ message: 'Your booking is already being made. Please wait a moment.' });
    const release = () => TrialLink.updateOne({ _id: claimed._id }, { $set: { busyAt: null } });
    const lead = await Lead.findById(claimed.lead); // read again: it may have been booked a second ago
    if (!lead || lead.trialEventId) {
      await release();
      return res.status(409).json({ message: 'Your free trial is already booked. Check your WhatsApp for the details.' });
    }

    const tz = safeTz(req.body.tz || lead.timezone);
    // The live check, right before anything is written: who is really free at that exact time?
    const teachers = await linkTeachers(claimed, now);
    const events = await A.listEvents(from.getTime() - A.DAY, to.getTime() + A.DAY);
    const free = teachers
      .filter((teacher) => A.freeSlots({ teacher, durationMin: TRIAL_MIN, from: when, to: when, events }).some((s) => s.getTime() === when.getTime()))
      .map((teacher) => ({ teacher, room: A.freeSlots({ teacher, durationMin: TRIAL_MIN, from, to, events }).length }))
      .sort((a, b) => b.room - a.room || String(a.teacher.name).localeCompare(String(b.teacher.name)));
    if (!free.length) {
      await release();
      return res.status(409).json({ message: 'Sorry, that time was just taken. Please choose another time.' });
    }
    const teacher = free[0].teacher;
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
        'Booked by the family from a free-trial link (free trial, 30 minutes).'
      ].filter((line) => line !== null).join('\n'),
      start: { dateTime: when.toISOString(), timeZone: tz },
      end: { dateTime: new Date(when.getTime() + TRIAL_MIN * A.MIN).toISOString(), timeZone: tz }
    });

    // The class exists from here on: the link is used up, whatever happens next
    await TrialLink.updateOne({ _id: claimed._id }, { $set: { status: 'booked', bookedAt: new Date() } });
    claimed = null;
    lead.status = 'Trial Scheduled';
    lead.trialStart = when;
    lead.trialTeacher = teacher._id;
    lead.trialTeacherName = teacher.name;
    lead.trialEventId = created.id;
    lead.timezone = tz;
    await lead.save();

    const familyTime = A.fmtTime(when, tz);
    const cairoTime = A.fmtTime(when, A.CAIRO_TZ);
    try {
      await queueMessages([
        { to: lead.whatsappNumber, text:
          `السلام عليكم / Assalamu Alaikum *${childName}* 🌿\n\n✅ Your *free trial class* is booked!\n\n` +
          `👤 *Teacher:* ${teacher.name}\n🗓️ *When:* ${familyTime} (your time)\n⏱️ *Length:* ${TRIAL_MIN} minutes\n\n` +
          `We will send you the joining link before the class, Insha'Allah.\nIf this time does not suit you any more, just reply to this message.\n\n` +
          `*Learn With Ayman Admin Team* 💚` },
        { to: teacher.teacherGroupId, text:
          `السلام عليكم ${teacher.name},\n\n🎁 A *free trial class* has been booked with you:\n\n` +
          `👤 *Student:* ${childName}\n🗓️ *${cairoTime} Cairo*\n⏱️ ${TRIAL_MIN} minutes\n\n` +
          `It is on the calendar now. Please be ready a few minutes early.` },
        { to: ADMIN_GROUP_TARGET, text:
          `🎁 *Free trial BOOKED from a trial link*\n\n*Student:* ${childName}\n*Phone:* ${lead.whatsappNumber}\n` +
          `*Teacher:* ${teacher.name}\n*When:* ${cairoTime} Cairo (${familyTime} family time)\n` +
          `\nThe class is on the calendar. The family and the teacher have both been told.` }
      ]);
    } catch (e) {
      console.error('🎁 Trial link: the messages could not be queued:', e.message);
    }
    return res.status(201).json({ message: 'Your free trial is booked!', booked: { teacherName: teacher.name, label: familyTime }, timeZone: tz, durationMinutes: TRIAL_MIN });
  } catch (error) {
    console.error('🎁 Book trial link error:', error);
    if (claimed) await TrialLink.updateOne({ _id: claimed._id }, { $set: { busyAt: null } }).catch(() => {});
    return res.status(500).json({ message: 'Something went wrong. Please try again in a minute, or message us on WhatsApp.' });
  }
};

module.exports = { makeLink, openLink, bookLink };
