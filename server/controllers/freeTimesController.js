// ==========================================
// 🔗 ROW 51 (26 Dec 2026): A TEACHER'S "FREE SPOTS" LINK (view only)
// ==========================================
// Ayman's decisions (26 Dec):
//   - Separate from the free-trial links: "just normal links that show the teacher's spots". Families see when a
//     teacher is free before choosing a regular schedule, and Ayman can look at the slots himself.
//   - From Teacher hours: "30-minute spots for <teacher>" and "1-hour spots for <teacher>" copy the link.
//   - VIEW ONLY: no booking, no form, no account. The next 2 weeks, day by day, in the visitor's time zone (they can
//     change it) with Cairo time beside it.
//   - The link never expires; "New link" turns the old one off.
// The free times are the same ones the booking pages use (availability.freeSlots: the teacher's hours in My Schedule
// minus their classes on Google Calendar, 5+ hours ahead, within 14 days). Nothing here writes to the calendar.
const crypto = require('crypto');
const mongoose = require('mongoose');
const FreeTimesLink = require('../models/FreeTimesLink');
const User = require('../models/User');
const A = require('../utils/availability');

const LMS_URL = process.env.LMS_URL || 'https://lms.learnwithayman.com';
const LENGTHS = [30, 60];
const newKey = () => crypto.randomBytes(18).toString('base64url');
const linkUrl = (key) => `${LMS_URL}/free-times?k=${key}`;
const validId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));
const validTz = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
const TITLES = /^(teacher|ustadh|ustadha|ustaz|ustaza|sheikh|shaikh|mr|mrs|ms|miss|dr)\.?$/i;
// "Sara Ahmed" → "Sara"; "Ustadha Sara Ahmed" → "Ustadha Sara"
const shortName = (name) => {
  const words = String(name || 'Teacher').trim().split(/\s+/);
  return TITLES.test(words[0]) && words[1] ? `${words[0]} ${words[1]}` : words[0];
};

// ---------- the admin side (Teacher hours) ----------
// @route GET /api/free-times/links (Admin): every link in use, so the buttons can copy at once
const listLinks = async (req, res) => {
  try {
    const links = await FreeTimesLink.find({ active: true }).lean();
    res.status(200).json({ links: links.map((l) => ({ teacherId: String(l.teacher), minutes: l.minutes, url: linkUrl(l.key) })) });
  } catch (e) {
    console.error('🔗 Free-times links: could not list:', e.message);
    res.status(500).json({ message: 'The links could not be read. Please try again.' });
  }
};

// @route POST /api/free-times/links { teacherId, minutes, renew } (Admin)
// The teacher's link for that length: the one in use, or a new one. renew = turn the old one off first.
const getLink = async (req, res) => {
  try {
    const { teacherId, renew } = req.body || {};
    const minutes = Number((req.body || {}).minutes);
    if (!LENGTHS.includes(minutes)) return res.status(400).json({ message: 'Choose 30 minutes or 1 hour.' });
    const teacher = validId(teacherId) ? await User.findOne({ _id: teacherId, role: 'teacher' }) : null;
    if (!teacher) return res.status(400).json({ message: 'That teacher is not there any more.' });

    if (renew) await FreeTimesLink.updateMany({ teacher: teacher._id, minutes, active: true }, { active: false });
    let link = renew ? null : await FreeTimesLink.findOne({ teacher: teacher._id, minutes, active: true });
    const made = !link;
    if (!link) link = await FreeTimesLink.create({ key: newKey(), teacher: teacher._id, minutes, createdBy: req.user ? req.user._id : null });
    if (made) console.log(`🔗 Free-times link ${renew ? 'renewed' : 'made'}: ${teacher.name}, ${minutes} minutes.`);
    res.status(made ? 201 : 200).json({ teacherId: String(teacher._id), minutes, url: linkUrl(link.key), renewed: Boolean(renew) });
  } catch (e) {
    console.error('🔗 Free-times link: could not make it:', e.message);
    res.status(500).json({ message: 'The link could not be made. Please try again.' });
  }
};

// ---------- the public page ----------
// @route GET /api/free-times/open?k=&tz= (public, view only)
const openLink = async (req, res) => {
  try {
    const key = String((req.query || {}).k || '');
    const link = key ? await FreeTimesLink.findOne({ key }) : null;
    if (!link) return res.status(404).json({ message: 'This link is not complete or not right. Please open it again from WhatsApp.' });
    if (!link.active) return res.status(410).json({ message: 'This link is no longer in use. Please ask us on WhatsApp for the new one.' });
    const teacher = await User.findOne({ _id: link.teacher, role: 'teacher' });
    if (!teacher) return res.status(410).json({ message: 'This link is no longer in use. Please ask us on WhatsApp for the new one.' });

    const asked = String((req.query || {}).tz || '').trim();
    const tz = asked && validTz(asked) ? asked : A.STUDENT_TZ;
    const now = new Date();
    const from = new Date(now.getTime() + A.NOTICE_HOURS * A.HOUR);
    const to = new Date(now.getTime() + A.BOOK_WINDOW_DAYS * A.DAY);
    const events = await A.listEvents(from.getTime() - A.DAY, to.getTime() + A.DAY);
    const slots = A.freeSlots({ teacher, durationMin: link.minutes, from, to, events });

    const clock = (d, zone) => d.toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
    const byDay = new Map();
    for (const d of slots) {
      const day = A.dayIn(d, tz);
      if (!byDay.has(day)) {
        byDay.set(day, { day, label: d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' }), times: [] });
      }
      const cairoDay = A.dayIn(d, A.CAIRO_TZ);
      byDay.get(day).times.push({
        start: d.toISOString(),
        label: clock(d, tz),
        cairo: `${clock(d, A.CAIRO_TZ)}${cairoDay !== day ? ` (${d.toLocaleDateString('en-US', { timeZone: A.CAIRO_TZ, weekday: 'short' })})` : ''}`
      });
    }
    FreeTimesLink.updateOne({ _id: link._id }, { lastOpenedAt: now }).catch(() => {});
    res.status(200).json({ teacherName: shortName(teacher.name), minutes: link.minutes, timeZone: tz, days: [...byDay.values()] });
  } catch (e) {
    console.error('🔗 Free-times page: could not read the times:', e.message);
    res.status(502).json({ message: 'The free times could not be read just now. Please try again in a minute.' });
  }
};

module.exports = { listLinks, getLink, openLink, shortName };
