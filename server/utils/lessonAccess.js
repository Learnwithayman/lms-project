// 🔒 Item 19 B4 (15 Dec): lesson protection.
// A teacher opens a lesson only from a class card, from 10 minutes before that class until 5 minutes after it: the class is
// read from Google Calendar and must be this teacher's class (same code matching as the class card).
// Pictures need a short-lived link (signed with the server secret), given with the lesson.
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const { userGroupCodes, codesMatch, eventTeacherCodes, cleanCode } = require('./classMatch');

const BEFORE_MINUTES = 10;
const AFTER_MINUTES = 5; // 28 Dec (Ayman): the teacher often stays a minute or two longer with the student
const IMAGE_LINK_HOURS = 3;

let calendar = null;
const getCalendar = () => {
  if (!calendar) {
    const { google } = require('googleapis');
    let keyFile = path.join(__dirname, '..', 'credentials.json');
    if (!fs.existsSync(keyFile)) keyFile = path.join(__dirname, '..', '..', 'credentials.json');
    const auth = new google.auth.GoogleAuth({ keyFile, scopes: ['https://www.googleapis.com/auth/calendar.readonly'] });
    calendar = google.calendar({ version: 'v3', auth });
  }
  return calendar;
};

// Reads one calendar class (replaceable in tests)
let fetchEvent = async (eventId) => (await getCalendar().events.get({ calendarId: 'admin@learnwithayman.com', eventId })).data;
const _setFetchEvent = (fn) => { fetchEvent = fn; };

const fmt = (d) => new Date(d).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' });

// → { ok: true, start, end, title, event } or { ok: false, message }
// lateMinutes: how long after its end the class still counts (a lesson: AFTER_MINUTES; the homework check gives more: End Class is often pressed late)
const teacherClassNow = async (teacher, eventId, now = new Date(), lateMinutes = 0) => {
  if (!eventId || typeof eventId !== 'string' || eventId.length > 300) {
    return { ok: false, message: 'Open the lesson from your class card (Open slides), at class time.' };
  }
  let ev;
  try {
    ev = await fetchEvent(eventId);
  } catch (err) {
    return { ok: false, message: 'This class was not found. Open the lesson from your class card.' };
  }
  if (!ev || ev.status === 'cancelled') return { ok: false, message: 'This class was not found. Open the lesson from your class card.' };
  const myCodes = [...userGroupCodes(teacher, 'teacherGroupId'), ...[teacher.groupId, teacher.whatsappGroup].map(cleanCode)].filter((c) => c && c.length > 5);
  if (!myCodes.length || !codesMatch(eventTeacherCodes(ev), myCodes)) return { ok: false, message: 'This is not one of your classes.' };
  const start = new Date(ev.start?.dateTime || ev.start?.date);
  const end = new Date(ev.end?.dateTime || ev.end?.date);
  if (now < new Date(start.getTime() - BEFORE_MINUTES * 60000)) {
    return { ok: false, message: `This lesson opens ${BEFORE_MINUTES} minutes before your class (${fmt(start)} New York time).` };
  }
  if (now > new Date(end.getTime() + lateMinutes * 60000)) return { ok: false, message: 'This class has ended. The lesson opens again at your next class.' };
  return { ok: true, start, end, title: ev.summary || '', event: ev };
};

// Picture links
const imageToken = (lessonId) => jwt.sign({ img: lessonId }, process.env.JWT_SECRET, { expiresIn: `${IMAGE_LINK_HOURS}h` });
const imageTokenOk = (token, lessonId) => {
  try { return jwt.verify(String(token || ''), process.env.JWT_SECRET).img === lessonId; } catch (e) { return false; }
};

module.exports = { teacherClassNow, imageToken, imageTokenOk, BEFORE_MINUTES, AFTER_MINUTES, _setFetchEvent };
