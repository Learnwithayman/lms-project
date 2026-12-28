// ✏️ Row 56 (28 Dec 2026): renaming a student also renames their classes in Google Calendar.
// Ayman: a boy's classes kept his mother's name from the trial form; he renamed him in Manage Users, but End Class and
// the dashboards still showed the old name (they read the class title / "StudentGroupName:" from Google Calendar).
// Brothers and sisters on one group link are told apart by that name, so the calendar must follow the LMS. Ayman chose
// A: automatic on every name change. A weekly class is renamed once for its whole series; group classes and other
// children's classes are never touched; no WhatsApp message.

const DAYS_AHEAD = 120;
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// the old name → the new one, in the title and on the StudentGroupName line only (everything else stays)
const renamedFields = (ev, oldName, newName) => {
  const re = new RegExp(escapeRe(oldName), 'gi');
  const summary = String(ev.summary || '');
  const description = String(ev.description || '');
  const newSummary = summary.replace(re, newName);
  const newDescription = description.replace(/^(\s*StudentGroupName\s*:)(.*)$/gim, (line, label, rest) => `${label}${rest.replace(re, newName)}`);
  const body = {};
  if (newSummary !== summary) body.summary = newSummary;
  if (newDescription !== description) body.description = newDescription;
  return Object.keys(body).length ? body : null;
};

// oldStudent = the student as saved BEFORE the rename. Returns how many calendar classes / weekly series were renamed.
const renameStudentClasses = async (oldStudent, newName) => {
  const oldName = String(oldStudent.name || '').trim();
  const name = String(newName || '').trim();
  if (!oldName || !name || oldName === name) return 0;
  const A = require('./availability'); // loaded when used
  const { classIsStudents } = require('./classMatch');
  const User = require('../models/User');
  const students = await User.find({ role: 'student' });
  const now = Date.now();
  const events = await A.listEvents(now - A.HOUR, now + DAYS_AHEAD * A.DAY);
  const mine = events.filter((ev) => !/LMSGroupID\s*:/i.test(ev.description || '') && classIsStudents(ev, oldStudent, students));
  const done = new Set();
  let count = 0;
  for (const ev of mine) {
    const id = ev.recurringEventId || ev.id; // a weekly class: its whole series at once
    if (done.has(id)) continue;
    done.add(id);
    const target = ev.recurringEventId ? await A.getEvent(ev.recurringEventId) : ev;
    const body = target && renamedFields(target, oldName, name);
    if (!body) continue;
    await A.patchEvent(id, body);
    count += 1;
  }
  return count;
};

module.exports = { renameStudentClasses, renamedFields };
