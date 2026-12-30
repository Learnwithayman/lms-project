const User = require('../models/User');
const ClassSession = require('../models/ClassSession');
const ClassChange = require('../models/ClassChange');
const { sendMessage } = require('../utils/whatsappBot');
const A = require('../utils/availability');
const M = require('../utils/rescheduleMessages');
const U = require('../utils/adminUndo'); // ↩️ Step 31: admin actions can be undone; their messages wait 1 minute
const { parseEventStudent, eventTeacherCodes, eventGroupLinks, classBelongsToStudent, classBelongsToTeacher, classIsStudents } = require('../utils/classMatch');
const { parseTrial } = require('../utils/trialReminder'); // 🎁 13 Dec: a free trial (no LMS account) can be moved too

// ==========================================
// 🔁 STEP 7: POSTPONE, MAKEUP BOOKING, ADMIN POSTPONE / CANCEL, TEACHER "MY SCHEDULE"
// ==========================================

const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';
const CREDIT_DAYS = 90;

// Errors always come back as JSON { message } so the pages can show them
class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra; // 📅 Item 34: e.g. { clashes } sent with the message
  }
}
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (res.headersSent) return;
    if (error instanceof HttpError) return res.status(error.status).json({ ...(error.extra || {}), message: error.message });
    console.error('🔁 Reschedule error:', error);
    res.status(500).json({ message: 'Server error. Please try again or contact the admin.' });
  }
};

const send = async (target, text) => {
  const to = (target || '').trim();
  if (!to) return false;
  try {
    await sendMessage(to, text);
    return true;
  } catch (error) {
    console.error('WhatsApp send failed:', error.message);
    return false;
  }
};
// 🔗 Group fix: send to the invite link written in the Google Calendar class first (like the older messages),
// then to the link saved in the LMS
// ctx (admin actions only): the message is held for 1 minute and remembered for Undo
const toStudent = (student, text, ev, ctx) => {
  const fromClass = ev && ev.description ? eventGroupLinks(ev).student : null;
  const to = fromClass || (student && student.studentGroupId);
  return ctx ? U.heldSend(ctx, to, text) : send(to, text);
};
const toTeacher = (teacher, text, ev, ctx) => {
  const fromClass = ev && ev.description && classBelongsToTeacher(eventTeacherCodes(ev), teacher) ? eventGroupLinks(ev).teacher : null;
  const to = fromClass || (teacher && teacher.teacherGroupId);
  // 🕒 Item 9 (2 Dec): remember the teacher groups, so an Undo correction to them uses Cairo time
  if (ctx && to && to.trim()) { ctx.undo.teacherTargets = ctx.undo.teacherTargets || []; if (!ctx.undo.teacherTargets.includes(to.trim())) ctx.undo.teacherTargets.push(to.trim()); }
  return ctx ? U.heldSend(ctx, to, text) : send(to, text);
};
const undoNote = (act) => (act && act.actionId ? ' Messages go out in 1 minute. ↩️ You can undo this for 10 minutes (Manage window → Recent actions).' : '');

const studentTz = (ev) => (ev && ev.start && ev.start.timeZone) || A.STUDENT_TZ;
// 🌍 ITEM 29 (13 Dec, Ayman: a family got "moved to 2:30 AM", the Cairo time of a class made in Google Calendar in Cairo time).
// Messages to the family show the time in THEIR zone and always name it. Their zone = the one saved on the student
// (Manage Users), else the class's own zone. Cairo is only used when both say Cairo (the old default of a student).
// The calendar events themselves are never changed here.
const okTz = (tz) => { try { return !!tz && !!new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch (e) { return false; } };
const msgTz = (ev, student) => [student && student.timezone !== A.CAIRO_TZ ? student.timezone : null, ev && ev.start && ev.start.timeZone, student && student.timezone, A.STUDENT_TZ].find(okTz);
const zoneName = (tz) => (tz === A.CAIRO_TZ ? 'Cairo' : String(tz).split('/').pop().replace(/_/g, ' '));
const stuTime = (date, tz) => `${A.fmtTime(date, tz)} (${zoneName(tz)} time)`;

// 🎥 30 Nov: a class booked / moved for a teacher uses THAT teacher's own Zoom room (Manage Users → Edit teacher),
// not the Zoom of the class it was copied from. No room saved for the teacher → the copied Zoom stays.
const ZOOM_RE = /https:\/\/[^\s"<]*zoom\.us\/j\/\d+[^\s"<]*/g;
const withTeacherZoom = (description, teacher) => {
  const link = String((teacher && teacher.zoomLink) || '').trim();
  if (!link) return description || '';
  const d = description || '';
  return new RegExp(ZOOM_RE.source).test(d) ? d.replace(new RegExp(ZOOM_RE.source, 'g'), () => link) : `${d}${d ? '\n' : ''}Zoom Link: ${link}`;
};
const zoomLocation = (location, teacher) => {
  const link = String((teacher && teacher.zoomLink) || '').trim();
  return link && /zoom\.us/i.test(location || '') ? link : location;
};
const cairo = (date) => A.fmtTime(date, A.CAIRO_TZ);

const activeCredits = (student, now = new Date()) =>
  (student.makeupBank || []).filter((c) => !c.isUsed && new Date(c.expirationDate) > now);

const addCredit = (student, { source, teacher, ev, reason, waiting = false }) => {
  const expirationDate = new Date(Date.now() + CREDIT_DAYS * A.DAY);
  student.makeupBank.push({
    originalClassDate: ev ? A.eventStart(ev) : new Date(),
    expirationDate,
    reason,
    isUsed: false,
    source,
    teacher: teacher ? teacher._id : undefined,
    teacherName: teacher ? teacher.name : undefined,
    durationMinutes: ev ? A.eventMinutes(ev) : 60,
    template: ev ? A.templateOf(ev) : undefined,
    waitingTeacherUpdate: waiting
  });
  return student.makeupBank[student.makeupBank.length - 1];
};

const logChange = (data) => ClassChange.create(data).catch((e) => console.error('Could not save class change:', e.message));

// Loads a class from Google Calendar (404 when gone)
const loadEvent = async (eventId, res) => {
  if (!eventId) {
    throw new HttpError(400, 'Missing class id.');
  }
  try {
    const ev = await A.getEvent(eventId);
    if (!ev || ev.status === 'cancelled' || !ev.start || !ev.start.dateTime) throw new Error('gone');
    return ev;
  } catch (error) {
    throw new HttpError(404, 'This class was not found on Google Calendar (it may have been moved or removed already).');
  }
};

// After a teacher confirms their hours: tell students who were waiting (message 2)
const notifyWaitingStudents = async (teacher) => {
  const students = await User.find({ role: 'student' });
  const notified = [];
  for (const s of students) {
    const waiting = (s.makeupBank || []).filter((c) => !c.isUsed && c.waitingTeacherUpdate && String(c.teacher) === String(teacher._id));
    if (!waiting.length) continue;
    waiting.forEach((c) => { c.waitingTeacherUpdate = false; });
    await s.save();
    await toStudent(s, M.studentScheduleUpdated(s), waiting[0].template);
    notified.push(s.name);
  }
  return notified;
};

const waitingStudentNames = async (teacher) => {
  const students = await User.find({ role: 'student' });
  return students
    .filter((s) => (s.makeupBank || []).some((c) => !c.isUsed && c.waitingTeacherUpdate && String(c.teacher) === String(teacher._id)))
    .map((s) => s.name);
};

// ------------------------------------------------------------
// 👨‍🏫 TEACHER: 🗓️ My Schedule
// ------------------------------------------------------------
const availabilityView = async (teacher) => ({
  availability: {
    weekly: (teacher.availability && teacher.availability.weekly) || [],
    blocked: (teacher.availability && teacher.availability.blocked) || [],
    extra: (teacher.availability && teacher.availability.extra) || [],
    confirmedAt: (teacher.availability && teacher.availability.confirmedAt) || null
  },
  fresh: A.isFresh(teacher),
  waitingStudents: await waitingStudentNames(teacher)
});

// @route GET /api/schedule/my-availability (Teacher)
const getMyAvailability = handle(async (req, res) => {
  const teacher = await User.findById(req.user._id);
  res.status(200).json(await availabilityView(teacher));
});

// @route PUT /api/schedule/my-availability (Teacher) — saving also confirms the hours
const saveMyAvailability = handle(async (req, res) => {
  const teacher = await User.findById(req.user._id);
  const clean = A.cleanAvailability(req.body || {});
  teacher.availability = { ...clean, confirmedAt: new Date() };
  await teacher.save();
  const notified = await notifyWaitingStudents(teacher);
  res.status(200).json({ ...(await availabilityView(teacher)), notified });
});

// @route POST /api/schedule/my-availability/confirm (Teacher) — "✅ My hours are correct" / "✅ Schedule updated"
const confirmMyAvailability = handle(async (req, res) => {
  const teacher = await User.findById(req.user._id);
  teacher.availability = teacher.availability || {};
  teacher.availability.confirmedAt = new Date();
  teacher.markModified('availability');
  await teacher.save();
  const notified = await notifyWaitingStudents(teacher);
  res.status(200).json({ ...(await availabilityView(teacher)), notified });
});

// ------------------------------------------------------------
// 👩‍🎓 STUDENT: credits, free times, postpone, book
// ------------------------------------------------------------

// @route GET /api/schedule/makeup-info (Student)
const getMakeupInfo = handle(async (req, res) => {
  const { teachers, students } = await A.loadPeople();
  const student = students.find((s) => String(s._id) === String(req.user._id)) || await User.findById(req.user._id);
  // 👪 The whole family's credits (brothers / sisters on the same group link), each labelled with the child
  const family = A.familyOf(student, students);
  const all = family.flatMap((s) => activeCredits(s).map((c) => ({ c, s })))
    .sort((a, b) => new Date(a.c.expirationDate) - new Date(b.c.expirationDate));
  const credits = all.map((x) => x.c);

  // Teachers the student can book with: teachers of their credits, else the teachers of their classes
  const ids = new Set(credits.filter((c) => c.teacher).map((c) => String(c.teacher)));
  if (credits.some((c) => !c.teacher) || ids.size === 0) {
    const now = Date.now();
    const events = await A.listEvents(now - 30 * A.DAY, now + 30 * A.DAY);
    events.filter((ev) => classBelongsToStudent(parseEventStudent(ev), student)).forEach((ev) => {
      const t = A.teacherOfEvent(ev, teachers);
      if (t) ids.add(String(t._id));
    });
  }
  const myTeachers = teachers.filter((t) => ids.has(String(t._id))).map((t) => ({ id: String(t._id), name: t.name, fresh: A.isFresh(t) }));
  const children = family.filter((s) => all.some((x) => x.s === s)).map((s) => ({ id: String(s._id), name: s.name }));

  res.status(200).json({
    credits: all.map(({ c, s }) => ({
      id: String(c._id),
      expirationDate: c.expirationDate,
      originalClassDate: c.originalClassDate,
      teacherId: c.teacher ? String(c.teacher) : null,
      teacherName: c.teacherName || '',
      waiting: !!c.waitingTeacherUpdate,
      studentId: String(s._id),
      studentName: s.name
    })),
    children,                 // family members who have credits (choose "For:" when more than one)
    meId: String(student._id),
    teachers: myTeachers,
    noticeHours: A.NOTICE_HOURS,
    windowDays: A.BOOK_WINDOW_DAYS
  });
});

// 👪 The child a makeup is for: the logged-in student, or a brother / sister on the same group link
const familyChild = async (req, studentId) => {
  if (!studentId || String(studentId) === String(req.user._id)) return User.findById(req.user._id);
  const { students } = await A.loadPeople();
  const me = students.find((s) => String(s._id) === String(req.user._id));
  const child = me ? A.familyOf(me, students).find((s) => String(s._id) === String(studentId)) : null;
  if (!child) throw new HttpError(403, 'This student is not part of your family.');
  return User.findById(child._id);
};

// ==========================================
// 🧩 ITEM 28 (15 Dec): A LONG MAKEUP CLASS MAY BE TAKEN IN SHORTER PIECES
// ==========================================
// The DEFAULT never changes: the student is offered only times where the WHOLE class fits. If there is no such time,
// they may choose a shorter piece; the rest stays on the same credit (minutesLeft) and is booked later. One class is
// still ONE credit however it is split. A piece is at least 30 minutes, and never leaves a remainder under 30.
const PIECE_MIN = 30;
const minutesLeftOf = (c) => (c.minutesLeft == null ? (c.durationMinutes || 60) : c.minutesLeft);
const splitChoices = (left) => [...new Set([left, 90, 60, 45, 30])]
  .filter((m) => m >= PIECE_MIN && m <= left && (left - m === 0 || left - m >= PIECE_MIN))
  .sort((a, b) => b - a);
// the length the student asked for: empty = the whole of what is left; an unoffered value = refused (null)
const readPiece = (raw, left) => {
  if (raw === undefined || raw === null || raw === '') return left;
  const m = Number(raw);
  return splitChoices(left).includes(m) ? m : null;
};

// Credit used for a booking with this teacher: a part-used one first (finish it before starting another),
// then the same teacher, then credits with no teacher, then the oldest
// 🎒 Row 59 (30 Dec): { familyOnly: true } = the family books. A credit from a class missed with one teacher is
// then used ONLY with that teacher (a student with two teachers can't spend Islam's credit on the other teacher);
// a credit with no teacher saved still fits any teacher. The admin (Manage window) keeps the free choice.
const pickCredit = (student, teacherId, { familyOnly = false } = {}) => {
  const credits = activeCredits(student).sort((a, b) => new Date(a.expirationDate) - new Date(b.expirationDate))
    .filter((c) => !familyOnly || !c.teacher || String(c.teacher) === String(teacherId));
  const started = credits.filter((c) => c.minutesLeft != null && c.minutesLeft < (c.durationMinutes || 60)); // 🧩 Item 28
  return started.find((c) => String(c.teacher) === String(teacherId)) || started[0]
    || credits.find((c) => String(c.teacher) === String(teacherId)) || credits.find((c) => !c.teacher) || credits[0] || null;
};

// @route GET /api/schedule/free-slots?teacherId= (Student)
const getStudentFreeSlots = handle(async (req, res) => {
  const student = await familyChild(req, req.query.studentId);
  const teacher = await User.findById(req.query.teacherId);
  if (!teacher || teacher.role !== 'teacher') {
    throw new HttpError(404, 'Teacher not found.');
  }
  const credit = pickCredit(student, teacher._id, { familyOnly: true }); // 🎒 Row 59
  // 📅 16 Dec (Ayman): hours carry forward. "fresh" here means "can be booked" (the teacher has
  // hours saved), not "pressed the button since Monday" — an unpressed week no longer hides times.
  if (!credit) return res.status(200).json({ fresh: A.hasHours(teacher), slots: [], noCredit: true });
  if (!A.hasHours(teacher)) return res.status(200).json({ fresh: false, slots: [] });

  // 🧩 Item 28: by default the whole class (or whatever is left of it); ?pieceMinutes asks for a shorter piece
  const left = minutesLeftOf(credit);
  const piece = readPiece(req.query.pieceMinutes, left);
  if (piece === null) throw new HttpError(400, 'Please choose one of the class lengths offered.');

  const slots = await A.bookableSlots({ teacher, student, durationMin: piece });
  if (!slots.length && piece === left && !credit.noSlotsAlertAt) { // only the full length tells the admin
    credit.noSlotsAlertAt = new Date();
    await student.save();
    await send(ADMIN_GROUP_TARGET, M.adminNoFreeTimes(student.name, teacher.name));
  }
  res.status(200).json({
    fresh: true,
    slots,
    durationMinutes: piece,                       // the length each time below would book
    classMinutes: credit.durationMinutes || 60,   // the whole class
    minutesLeft: left,                            // still to book on this credit
    splitChoices: splitChoices(left),             // 🧩 Item 28: the lengths the student may pick
    noSlots: slots.length === 0
  });
});

// @route POST /api/schedule/postpone { eventId } (Student) — 5+ hours before the class
const studentPostpone = handle(async (req, res) => {
  const ev = await loadEvent(req.body.eventId, res);
  // 👪 Any child of the family (same group link) may postpone; the class is for the child it names
  if (!classBelongsToStudent(parseEventStudent(ev), req.user)) {
    throw new HttpError(403, 'This class is not yours.');
  }
  const start = A.eventStart(ev);
  if (start.getTime() - Date.now() < A.NOTICE_HOURS * A.HOUR) {
    throw new HttpError(400, `It is too late to change the time of this class online (less than ${A.NOTICE_HOURS} hours before). The class follows our attendance policy. For an emergency, please contact the admin.`);
  }

  const { teachers, students } = await A.loadPeople();
  const me = students.find((s) => String(s._id) === String(req.user._id)) || req.user;
  const family = A.familyOf(me, students);
  const who = A.resolveStudentOfEvent(ev, family, req.body.studentId);
  if (!who.student && who.choices.length > 1) {
    return res.status(409).json({ message: 'Which child is this class for?', choices: who.choices.map((s) => ({ id: String(s._id), name: s.name })) });
  }
  const teacher = A.teacherOfEvent(ev, teachers);
  // 📅 16 Dec (Ayman): "fresh" now means the teacher can be booked (has hours saved). Not having
  // pressed the Monday button no longer parks the student's makeup credit in "waiting".
  const fresh = !!teacher && A.hasHours(teacher);

  await A.deleteEvent(ev.id);
  const student = await User.findById((who.student || me)._id); // credit, history and message → the child of the class
  addCredit(student, { source: 'postpone', teacher, ev, reason: 'Postponed by student', waiting: !!teacher && !fresh });
  await student.save();

  logChange({ action: 'postpone', by: 'student', byUser: req.user._id, student: student._id, studentName: student.name, teacher: teacher && teacher._id, teacherName: teacher && teacher.name, eventId: ev.id, title: ev.summary, oldStart: start, reason: String(student._id) === String(req.user._id) ? 'Postponed by student' : `Postponed by student (from ${req.user.name}'s login)`, credit: true });

  await toStudent(student, M.studentPostponed(student, stuTime(start, msgTz(ev, student))), ev);
  if (teacher) {
    if (fresh) await toTeacher(teacher, M.teacherChanged(teacher, student.name, cairo(start), 'changed by the student. They will book the new time from your free hours'), ev);
    else await toTeacher(teacher, M.teacherUpdateNow(teacher, student.name, cairo(start)), ev);
  } else {
    await send(ADMIN_GROUP_TARGET, M.adminNoFreeTimes(student.name, 'their teacher (no teacher found for this class)'));
  }

  res.status(200).json({ message: 'Class time will be changed.', fresh, teacherId: teacher ? String(teacher._id) : null, studentId: String(student._id), studentName: student.name });
});

// @route POST /api/schedule/book-makeup { teacherId, start } (Student)
const bookMakeup = handle(async (req, res) => {
  const student = await familyChild(req, req.body.studentId); // 👪 may be a brother / sister
  const teacher = await User.findById(req.body.teacherId);
  if (!teacher || teacher.role !== 'teacher') {
    throw new HttpError(404, 'Teacher not found.');
  }
  // 📅 16 Dec (Ayman): only a teacher with NO hours at all blocks a makeup now. Not having pressed
  // the Monday button no longer stops the booking: the hours already saved carry on.
  if (!A.hasHours(teacher)) {
    throw new HttpError(400, "Your teacher's schedule is being updated. You will get a WhatsApp message when you can choose a time.");
  }
  const credit = pickCredit(student, teacher._id, { familyOnly: true }); // 🎒 Row 59
  if (!credit) {
    throw new HttpError(400, 'You have no makeup credit to use with this teacher.');
  }

  const start = new Date(req.body.start);
  // 🧩 Item 28: the whole of what is left, or the shorter piece the student picked
  const left = minutesLeftOf(credit);
  const durationMin = readPiece(req.body.pieceMinutes, left);
  if (durationMin === null) throw new HttpError(400, 'Please choose one of the class lengths offered.');
  const slots = await A.bookableSlots({ teacher, student, durationMin });
  if (Number.isNaN(start.getTime()) || !slots.some((s) => s.getTime() === start.getTime())) {
    throw new HttpError(409, 'This time is no longer free. Please choose another time.');
  }

  // Build the class from the original one (same links and format)
  let template = credit.template && credit.template.description ? credit.template : null;
  if (!template) {
    const ev = await A.findTemplateEvent(student, teacher);
    if (ev) template = A.templateOf(ev);
  }
  if (!template) {
    throw new HttpError(400, 'We could not prepare your class automatically. Please contact the admin.');
  }
  let description = template.description || '';
  const oldCodes = eventTeacherCodes({ description });
  if (!classBelongsToTeacher(oldCodes, teacher)) description = A.swapTeacherLink(description, oldCodes, teacher);
  description = withTeacherZoom(description, teacher); // 🎥 30 Nov: the booked teacher's Zoom room
  const summary = (template.summary || student.name).startsWith('🎒 Makeup') ? template.summary : `🎒 Makeup: ${template.summary || student.name}`;
  const timeZone = template.timeZone || A.STUDENT_TZ;

  const created = await A.insertEvent({
    summary,
    description,
    start: { dateTime: start.toISOString(), timeZone },
    end: { dateTime: new Date(start.getTime() + durationMin * A.MIN).toISOString(), timeZone },
    ...(template.location ? { location: zoomLocation(template.location, teacher) } : {}),
    ...(template.colorId ? { colorId: template.colorId } : {})
  });

  // 🧩 Item 28: the credit is finished only when nothing is left of the class
  const rest = Math.max(0, left - durationMin);
  credit.minutesLeft = rest;
  credit.pieces = [...(credit.pieces || []), { eventId: created.id, start, minutes: durationMin }];
  if (rest === 0) {
    credit.isUsed = true;
    credit.usedAt = new Date();
    credit.usedForEventId = created.id;
  }
  credit.waitingTeacherUpdate = false;
  await student.save();

  logChange({ action: 'book', by: 'student', byUser: req.user._id, student: student._id, studentName: student.name, teacher: teacher._id, teacherName: teacher.name, eventId: created.id, title: summary, oldStart: credit.originalClassDate, newStart: start, reason: 'Makeup booked by student', credit: true });

  await toStudent(student, M.studentMakeupBooked(student, stuTime(start, msgTz({ start: { timeZone } }, student)), teacher.name), created);
  await toTeacher(teacher, M.teacherBooked(teacher, student.name, cairo(start), { makeup: true, oldTime: credit.source === 'postpone' || credit.source === 'admin-postpone' ? cairo(credit.originalClassDate) : null }), created);

  res.status(200).json({ message: 'Makeup class booked!', start, eventId: created.id, studentName: student.name, minutesLeft: rest, classMinutes: credit.durationMinutes || 60, bookedMinutes: durationMin }); // 🧩 Item 28
});

// ------------------------------------------------------------
// 🛡️ ADMIN: free times, 🔁 Postpone (3 choices), 🚫 Cancel, 📜 history
// ------------------------------------------------------------

// @route GET /api/schedule/admin/free-slots?teacherId=&durationMinutes=&eventId= (Admin) — any time from now, 14 days
const getAdminFreeSlots = handle(async (req, res) => {
  const teacher = await User.findById(req.query.teacherId);
  if (!teacher || teacher.role !== 'teacher') {
    throw new HttpError(404, 'Teacher not found.');
  }
  let student = null;
  if (req.query.eventId) {
    try {
      const ev = await A.getEvent(req.query.eventId);
      const { students } = await A.loadPeople();
      student = A.resolveStudentOfEvent(ev, students, req.query.studentId).student;
    } catch (e) { /* the class may be gone; free times still work */ }
  } else if (req.query.studentId) {
    student = await User.findById(req.query.studentId); // 🛠️ Step 11: booking for a student (their own classes count as busy too)
  }
  const durationMin = Math.max(15, Number(req.query.durationMinutes) || 60);
  const slots = await A.bookableSlots({ teacher, student, durationMin, minNoticeHours: 0 });
  res.status(200).json({ teacher: { id: String(teacher._id), name: teacher.name }, fresh: A.isFresh(teacher), hasHours: !!(teacher.availability && ((teacher.availability.weekly || []).length || (teacher.availability.extra || []).length)), slots });
});

// @route GET /api/schedule/admin/class-info/:eventId (Admin) — teacher, student, length for the Postpone / Cancel boxes
const getAdminClassInfo = handle(async (req, res) => {
  const ev = await loadEvent(req.params.eventId, res);
  const { teachers, students } = await A.loadPeople();
  const teacher = A.teacherOfEvent(ev, teachers);
  const who = A.resolveStudentOfEvent(ev, students); // 👪 named child; choices when brothers / sisters share the link
  const student = who.student;
  res.status(200).json({
    eventId: ev.id,
    title: ev.summary,
    start: A.eventStart(ev),
    durationMinutes: A.eventMinutes(ev),
    teacher: teacher ? { id: String(teacher._id), name: teacher.name, fresh: A.isFresh(teacher) } : null,
    student: student ? { id: String(student._id), name: student.name } : null,
    studentChoices: who.choices.length > 1 ? who.choices.map((s) => ({ id: String(s._id), name: s.name })) : [],
    teachers: teachers.filter((t) => (t.teacherGroupId || '').trim()).map((t) => ({ id: String(t._id), name: t.name }))
  });
});

// @route POST /api/schedule/admin-postpone { eventId, mode: 'student'|'time'|'teacher', newStart, newTeacherId, reason } (Admin)
// 📅 ITEM 34 (19 Dec): an admin-TYPED time (Set up weekly classes, Enroll "I set the times now", Change the weekly
// times, Postpone with a typed time) is checked against the teacher's and the student's classes. A clash is not
// refused: the admin is warned (409 + the list) and can press "Book anyway" (allowClash), Ayman chose A.
// ranges = [[startMs, endMs], ...]; ignore(ev, students) = classes that will not be there (the class being moved,
// the old weekly classes being replaced).
const findClashes = async ({ teacher, student, ranges, ignore = () => false }) => {
  if (!ranges.length) return [];
  const from = Math.min(...ranges.map((r) => r[0]));
  const to = Math.max(...ranges.map((r) => r[1]));
  const { students } = await A.loadPeople();
  const events = await A.listEvents(from - A.HOUR, to + A.HOUR);
  const out = [];
  for (const ev of events) {
    if (ignore(ev, students)) continue;
    const s = A.eventStart(ev).getTime();
    const e = A.eventEnd(ev).getTime();
    if (!ranges.some(([a, b]) => a < e && b > s)) continue;
    const forTeacher = !!teacher && classBelongsToTeacher(eventTeacherCodes(ev), teacher);
    const forStudent = !!student && classIsStudents(ev, student, students);
    if (forTeacher || forStudent) out.push({ id: ev.id, title: ev.summary || 'a class', start: new Date(s), who: forTeacher ? teacher.name : student.name, cairo: cairo(new Date(s)) });
  }
  return out;
};
const clashError = (list) => new HttpError(409,
  `⚠️ This time clashes with ${list.length === 1 ? 'a class' : `${list.length} classes`} already booked:\n${list.slice(0, 6).map((c) => `• ${c.who} already has "${c.title}" on ${c.cairo} Cairo`).join('\n')}${list.length > 6 ? `\n• and ${list.length - 6} more` : ''}`,
  { clashes: list.map((c) => ({ who: c.who, title: c.title, start: c.start, cairo: c.cairo })) });

const adminPostpone = handle(async (req, res) => {
  const { mode, newStart, newTeacherId, reason } = req.body;
  if (!['student', 'time', 'teacher'].includes(mode)) {
    throw new HttpError(400, 'Choose how to change the class time.');
  }
  const ev = await loadEvent(req.body.eventId, res);
  const { teachers, students } = await A.loadPeople();
  const teacher = A.teacherOfEvent(ev, teachers);
  const who = A.resolveStudentOfEvent(ev, students, req.body.studentId);
  if (!who.student && who.choices.length > 1) {
    throw new HttpError(400, `This class can belong to ${who.choices.map((s) => s.name).join(' or ')}. Please choose the child first.`);
  }
  const studentLite = who.student;
  // 🎁 13 Dec (Ayman): a FREE TRIAL has no LMS account. It can still move to a new time or another teacher
  // (not "let the student choose": no makeup credit without an account). Its family is told on the trial's WhatsApp.
  const trial = studentLite ? null : parseTrial(ev.description);
  if (!studentLite && mode === 'student') {
    throw new HttpError(400, 'This class has no student account in the LMS, so it cannot get a makeup credit. Choose "I\'ll pick the new time" or "Move to another teacher", or cancel it.');
  }
  const student = studentLite ? await User.findById(studentLite._id) : null;
  const sName = student ? student.name : ((trial && trial.name) || parseEventStudent(ev).name || ev.summary || 'the student');
  const oldStart = A.eventStart(ev);
  const tz = studentTz(ev);
  const mtz = student ? msgTz(ev, student) : [trial && trial.timeZone, ev.start && ev.start.timeZone, A.STUDENT_TZ].find(okTz); // 🌍 Item 29: the time in the family's own zone, named
  const base = { by: 'admin', byUser: req.user._id, student: student ? student._id : null, studentName: sName, teacher: teacher && teacher._id, teacherName: teacher && teacher.name, eventId: ev.id, title: ev.summary, oldStart, reason: reason || '' };
  const ctx = U.newAction(req, 'postpone', { student }); // ↩️ Step 31
  if (!student) ctx.studentName = sName;
  ctx.undo.studentId = student ? student._id : null;
  // the family: their group (LMS student), else the trial parent's WhatsApp, else nobody
  const toFamily = (oldTime, newTime, newTeacherName) => {
    if (student) return toStudent(student, M.studentMoved(student, oldTime, newTime, newTeacherName), ev, ctx);
    if (trial) return U.heldSend(ctx, trial.phone, M.trialMoved(trial.name, oldTime, newTime, newTeacherName));
    return Promise.resolve(false);
  };
  const familyNote = student || trial ? '' : ' No message to the family (no LMS account and no trial WhatsApp in this class).';
  ctx.undo.title = ev.summary;

  // 1) Let the student choose
  if (mode === 'student') {
    // 📅 16 Dec (Ayman): same as the student postpone above — hours saved, not pressed this week.
    const fresh = !!teacher && A.hasHours(teacher);
    ctx.undo.event = U.snapshot(ev);
    await A.deleteEvent(ev.id);
    const credit = addCredit(student, { source: 'admin-postpone', teacher, ev, reason: reason || 'Postponed by admin', waiting: !!teacher && !fresh });
    ctx.undo.creditAddedId = credit._id;
    await student.save();
    const ch = await logChange({ ...base, action: 'postpone', credit: true });
    ctx.undo.changeId = ch && ch._id;
    ctx.label = `Changed the time of ${student.name}'s class (${cairo(oldStart)} Cairo, new time later)`;
    ctx.undo.correction = `✅ The class on ${stuTime(oldStart, mtz)} stays as it was.`;
    ctx.undo.correctionTeacher = `✅ The class on ${cairo(oldStart)} Cairo stays as it was.`;
    await toStudent(student, M.studentPostponed(student, stuTime(oldStart, mtz)), ev, ctx);
    if (teacher) {
      if (fresh) await toTeacher(teacher, M.teacherChanged(teacher, student.name, cairo(oldStart), 'changed by the admin. The student will book the new time from your free hours'), ev, ctx);
      else await toTeacher(teacher, M.teacherUpdateNow(teacher, student.name, cairo(oldStart)), ev, ctx);
    }
    const act = await U.saveAction(ctx);
    return res.status(200).json({ message: (fresh ? 'Time change started. The student can choose the new time now.' : "Time change started. The teacher was asked to update their schedule first; the student will be told when they can choose.") + undoNote(act), actionId: act.actionId });
  }

  const durationMin = A.eventMinutes(ev);
  const start = newStart ? new Date(newStart) : oldStart;
  if (Number.isNaN(start.getTime()) || start.getTime() < Date.now()) {
    throw new HttpError(400, 'Please choose a new time in the future.');
  }
  const when = { start: { dateTime: start.toISOString(), timeZone: tz }, end: { dateTime: new Date(start.getTime() + durationMin * A.MIN).toISOString(), timeZone: tz } };

  // 📅 Item 34: the new time / new teacher must not quietly double-book (warn; "Book anyway" = allowClash)
  if (req.body.allowClash !== true) {
    const checkTeacher = mode === 'teacher' && newTeacherId ? await User.findById(newTeacherId) : teacher;
    const clashes = await findClashes({ teacher: checkTeacher, student, ranges: [[start.getTime(), start.getTime() + durationMin * A.MIN]], ignore: (x) => x.id === ev.id });
    if (clashes.length) throw clashError(clashes);
  }

  // 2) Admin picks the new time
  if (mode === 'time') {
    ctx.kind = 'move';
    ctx.undo.eventId = ev.id;
    ctx.undo.before = { start: ev.start, end: ev.end };
    await A.patchEvent(ev.id, when);
    const ch = await logChange({ ...base, action: 'move', newStart: start });
    ctx.undo.changeId = ch && ch._id;
    ctx.label = `Moved ${sName}'s class from ${cairo(oldStart)} to ${cairo(start)} Cairo`;
    ctx.undo.correction = `✅ The class stays at its original time: ${stuTime(oldStart, mtz)}.`;
    ctx.undo.correctionTeacher = `✅ The class stays at its original time: ${cairo(oldStart)} Cairo.`;
    await toFamily(stuTime(oldStart, mtz), stuTime(start, mtz), null);
    if (teacher) await toTeacher(teacher, M.teacherChanged(teacher, sName, cairo(oldStart), `changed to *${cairo(start)} Cairo*`), ev, ctx);
    const act = await U.saveAction(ctx);
    return res.status(200).json({ message: 'Class moved and both sides notified.' + familyNote + undoNote(act), actionId: act.actionId });
  }

  // 3) Move to another teacher (same time unless a new time is chosen)
  const newTeacher = teachers.find((t) => String(t._id) === String(newTeacherId));
  if (!newTeacher || !(newTeacher.teacherGroupId || '').trim()) {
    throw new HttpError(400, 'Choose a teacher who has a group link saved.');
  }
  const description = withTeacherZoom(A.swapTeacherLink(ev.description || '', eventTeacherCodes(ev), newTeacher), newTeacher); // 🎥 30 Nov: the new teacher's Zoom room
  ctx.kind = 'move';
  ctx.undo.eventId = ev.id;
  ctx.undo.before = { start: ev.start, end: ev.end, description: ev.description || '' };
  await A.patchEvent(ev.id, { ...when, description });
  const ch = await logChange({ ...base, action: 'teacher-change', newStart: start, newTeacher: newTeacher._id, newTeacherName: newTeacher.name });
  ctx.undo.changeId = ch && ch._id;
  ctx.label = `Moved ${sName}'s class (${cairo(oldStart)} Cairo) to ${newTeacher.name}`;
  ctx.undo.correction = `✅ The class stays as it was: ${stuTime(oldStart, mtz)}${teacher ? ` with ${teacher.name}` : ''}.`;
  ctx.undo.correctionTeacher = `✅ The class stays as it was: ${cairo(oldStart)} Cairo${teacher ? ` with ${teacher.name}` : ''}.`;
  await toFamily(stuTime(oldStart, mtz), stuTime(start, mtz), newTeacher.name);
  if (teacher && String(teacher._id) !== String(newTeacher._id)) await toTeacher(teacher, M.teacherChanged(teacher, sName, cairo(oldStart), 'moved to another teacher'), ev, ctx);
  await toTeacher(newTeacher, M.teacherBooked(newTeacher, sName, cairo(start), { byAdmin: true }), { description }, ctx);
  const act = await U.saveAction(ctx);
  res.status(200).json({ message: `Class moved to ${newTeacher.name}. Please check the meeting link in Google Calendar.` + familyNote + undoNote(act), actionId: act.actionId });
});

// @route POST /api/schedule/admin-cancel { eventId, cancelledBy, giveCredit, payTeacher, reason } (Admin)
const adminCancel = handle(async (req, res) => {
  const { cancelledBy, reason } = req.body;
  const giveCredit = req.body.giveCredit === true;
  const payTeacher = req.body.payTeacher === true;
  if (!['student', 'teacher', 'admin'].includes(cancelledBy)) {
    throw new HttpError(400, 'Choose who cancelled the class.');
  }
  const ev = await loadEvent(req.body.eventId, res);
  const { teachers, students } = await A.loadPeople();
  const teacher = A.teacherOfEvent(ev, teachers);
  const who = A.resolveStudentOfEvent(ev, students, req.body.studentId); // 👪 the credit goes to the named / chosen child
  if (!who.student && who.choices.length > 1) {
    throw new HttpError(400, `This class can belong to ${who.choices.map((s) => s.name).join(' or ')}. Please choose the child first.`);
  }
  const studentLite = who.student;
  const student = studentLite ? await User.findById(studentLite._id) : null;
  const start = A.eventStart(ev);
  const durationMin = A.eventMinutes(ev);

  const ctx = U.newAction(req, 'cancel', { student }); // ↩️ Step 31
  ctx.undo.studentId = student ? student._id : null;
  ctx.undo.title = ev.summary;
  ctx.undo.event = U.snapshot(ev);
  await A.deleteEvent(ev.id); // no reminders, the time is free again

  let countedUsed = false;
  if (student) {
    if (giveCredit) {
      ctx.undo.creditAddedId = addCredit(student, { source: 'cancel', teacher, ev, reason: reason || `Cancelled by ${cancelledBy}` })._id;
    } else if(student.subscription && student.subscription.status === 'active') {
      // No credit → counted from the package, like Absent
      student.subscription.classesUsed = (student.subscription.classesUsed || 0) + 1;
      // 🔄 Step 17: no more "expired" here; the cycle always renews on its PayPal date (classes are calculated)
      countedUsed = true;
    }
    await student.save();
  }

  ctx.undo.countedUsed = countedUsed;
  const session = await ClassSession.create({
    teacher: teacher ? teacher._id : req.user._id,
    student: student ? student._id : null,
    subject: ev.summary || 'Google Calendar Lesson',
    startTime: start,
    durationMinutes: durationMin,
    status: payTeacher && teacher ? 'completed' : 'cancelled',
    notes: payTeacher && teacher ? `Cancelled by ${cancelledBy}. Counted for teacher pay (admin choice).` : `Cancelled by ${cancelledBy}.`,
    studentGroupName: parseEventStudent(ev).name || (student && student.name) || ''
  });

  ctx.undo.sessionId = session && session._id;
  const ch = await logChange({ action: 'cancel', by: 'admin', byUser: req.user._id, cancelledBy,student: student && student._id, studentName: student ? student.name : (parseEventStudent(ev).name || ''), teacher: teacher && teacher._id, teacherName: teacher && teacher.name, eventId: ev.id, title: ev.summary, oldStart: start, reason: reason || '', credit: giveCredit && !!student, countedUsed, teacherPaid: payTeacher && !!teacher });

  ctx.undo.changeId = ch && ch._id;
  ctx.label = `Cancelled ${student ? student.name : (ev.summary || 'the')}'s class (${cairo(start)} Cairo)`;
  ctx.undo.correction = `✅ The class on ${stuTime(start, msgTz(ev, student))} is NOT cancelled; it stays as planned.`;
  ctx.undo.correctionTeacher = `✅ The class on ${cairo(start)} Cairo is NOT cancelled; it stays as planned.`;
  if (student) await toStudent(student, M.studentCancelled(student, stuTime(start, msgTz(ev, student)), giveCredit), ev, ctx);
  if (teacher) await toTeacher(teacher, M.teacherChanged(teacher, student ? student.name : (parseEventStudent(ev).name || 'the student'), cairo(start), 'cancelled'), ev, ctx);

  const act = await U.saveAction(ctx);
  res.status(200).json({ message: 'Class cancelled and removed from Google Calendar.' + undoNote(act), actionId: act.actionId, credit: giveCredit && !!student, countedUsed, teacherPaid: payTeacher && !!teacher });
});

// ------------------------------------------------------------
// 🛠️ STEP 11 (23 Nov): ADMIN "MANAGE" WINDOW
// One place for the admin to do what a student or teacher can do on scheduling:
// see a student's upcoming classes + credits, grant a credit, book a makeup / extra class.
// (Postpone / cancel use adminPostpone / adminCancel above.) Every change goes to Google Calendar
// and messages BOTH the student's group and the teacher's group.
// ------------------------------------------------------------

const MANAGE_DAYS_AHEAD = 30;
const fmtDayOnly = (date) => new Date(date).toLocaleDateString('en-US', { timeZone: A.CAIRO_TZ, dateStyle: 'medium' });

// The student's main teacher: the teacher of their next class, else of their latest credit
const mainTeacherOf = (classes, credits, teachers) => {
  const id = (classes.find((c) => c.teacherId) || {}).teacherId || ((credits.find((c) => c.teacher) || {}).teacher);
  return id ? teachers.find((t) => String(t._id) === String(id)) || null : null;
};

// @route GET /api/schedule/admin/student/:id/manage (Admin)
const getAdminStudentManage = handle(async (req, res) => {
  const { teachers, students } = await A.loadPeople();
  const student = students.find((s) => String(s._id) === String(req.params.id));
  if (!student) throw new HttpError(404, 'Student not found.');
  const now = Date.now();
  const events = await A.listEvents(now, now + MANAGE_DAYS_AHEAD * A.DAY);
  const classes = events
    .filter((ev) => classIsStudents(ev, student, students))
    .map((ev) => {
      const t = A.teacherOfEvent(ev, teachers);
      return { id: ev.id, title: ev.summary || '', startTime: A.eventStart(ev), durationMinutes: A.eventMinutes(ev), teacherId: t ? String(t._id) : null, teacherName: t ? t.name : '' };
    });
  const credits = activeCredits(student).sort((a, b) => new Date(a.expirationDate) - new Date(b.expirationDate));
  const main = mainTeacherOf(classes, credits, teachers);
  const history = await ClassChange.find({ student: student._id }).sort({ createdAt: -1 }).limit(10);
  res.status(200).json({
    student: { id: String(student._id), name: student.name, hasGroup: !!(student.studentGroupId || '').trim(), paused: !!(student.pause && student.pause.kind === 'full') },
    classes,
    credits: credits.map((c) => ({ id: String(c._id), expirationDate: c.expirationDate, originalClassDate: c.originalClassDate, teacherId: c.teacher ? String(c.teacher) : null, teacherName: c.teacherName || '', reason: c.reason || '', durationMinutes: c.durationMinutes || 60, minutesLeft: minutesLeftOf(c), waiting: !!c.waitingTeacherUpdate })),
    teachers: teachers.filter((t) => (t.teacherGroupId || '').trim()).map((t) => ({ id: String(t._id), name: t.name, fresh: A.isFresh(t) })),
    mainTeacherId: main ? String(main._id) : null,
    history: history.map((h) => ({ action: h.action, by: h.by, when: h.createdAt, oldStart: h.oldStart, newStart: h.newStart, teacherName: h.teacherName, reason: h.reason, credit: h.credit }))
  });
});

// @route POST /api/schedule/admin/grant-credit { studentId, teacherId?, reason?, originalDate?, durationMinutes? } (Admin)
const adminGrantCredit = handle(async (req, res) => {
  const student = await User.findById(req.body.studentId);
  if (!student || student.role !== 'student') throw new HttpError(404, 'Student not found.');
  const { teachers } = await A.loadPeople();
  let teacher = req.body.teacherId ? teachers.find((t) => String(t._id) === String(req.body.teacherId)) : null;
  if (!teacher) { // the teacher of their latest class, so the credit can be booked with them
    const ev = await A.findTemplateEvent(student, null).catch(() => null);
    teacher = ev ? A.teacherOfEvent(ev, teachers) : null;
  }
  const reason = (req.body.reason || '').trim() || 'Added by the admin';
  const credit = addCredit(student, { source: 'admin', teacher, ev: null, reason });
  if (req.body.originalDate && !Number.isNaN(new Date(req.body.originalDate).getTime())) credit.originalClassDate = new Date(req.body.originalDate);
  const minutes = Number(req.body.durationMinutes);
  if (minutes >= 15 && minutes <= 240) credit.durationMinutes = minutes;
  if (teacher) { // keep a copy of a real class so booking it later keeps the same links / Zoom
    const ev = await A.findTemplateEvent(student, teacher).catch(() => null);
    if (ev) credit.template = A.templateOf(ev);
  }
  await student.save();

  const ctx = U.newAction(req, 'credit', { student }); // ↩️ Step 31
  ctx.undo.studentId = student._id;
  ctx.undo.creditAddedId = credit._id;
  ctx.undo.title = 'a makeup credit';
  ctx.undo.correction = 'The makeup credit mentioned was not added.';
  ctx.label = `Added a makeup credit for ${student.name}`;
  const ch = await logChange({ action: 'credit', by: 'admin', byUser: req.user._id, student: student._id, studentName: student.name, teacher: teacher && teacher._id, teacherName: teacher && teacher.name, oldStart: credit.originalClassDate, reason, credit: true });
  ctx.undo.changeId = ch && ch._id;
  const sentStudent = await toStudent(student, M.studentCreditGranted(student, fmtDayOnly(credit.expirationDate), req.body.reason ? reason : ''), credit.template, ctx);
  const sentTeacher = teacher ? await toTeacher(teacher, M.teacherCreditGranted(teacher, student.name), credit.template, ctx) : false;
  const act = await U.saveAction(ctx);
  res.status(200).json({ message: `Makeup credit added (valid until ${fmtDayOnly(credit.expirationDate)}).${sentStudent ? ' Student will be notified.' : ' Student NOT notified (no group link).'}${teacher ? (sentTeacher ? ' Teacher will be notified.' : ' Teacher NOT notified (no group link).') : ' No teacher found to notify.'}` + undoNote(act), actionId: act.actionId });
});

// @route POST /api/schedule/admin/book-class { studentId, teacherId, start, useCredit, creditId?, durationMinutes? } (Admin)
// useCredit true → a makeup that uses one of the student's credits; false → an extra class (no credit used).
const adminBookClass = handle(async (req, res) => {
  const student = await User.findById(req.body.studentId);
  if (!student || student.role !== 'student') throw new HttpError(404, 'Student not found.');
  const teacher = await User.findById(req.body.teacherId);
  if (!teacher || teacher.role !== 'teacher' || !(teacher.teacherGroupId || '').trim()) throw new HttpError(400, 'Choose a teacher who has a group link saved.');
  const start = new Date(req.body.start);
  if (Number.isNaN(start.getTime()) || start.getTime() < Date.now()) throw new HttpError(400, 'Please choose a time in the future.');

  const useCredit = req.body.useCredit !== false;
  let credit = null;
  if (useCredit) {
    credit = req.body.creditId
      ? activeCredits(student).find((c) => String(c._id) === String(req.body.creditId)) || null
      : pickCredit(student, teacher._id);
    if (!credit) throw new HttpError(400, `${student.name} has no makeup credit to use. Choose "Extra class" or add a credit first.`);
  }
  const durationMin = Math.max(15, Math.min(240, Number(req.body.durationMinutes) || (credit && credit.durationMinutes) || 60));
  const end = new Date(start.getTime() + durationMin * A.MIN);

  // No double booking: the teacher or the student already has a class at that time
  const { students } = await A.loadPeople();
  const around = await A.listEvents(start.getTime() - A.DAY, end.getTime() + A.DAY);
  const clash = around.find((ev) => A.eventStart(ev) < end && A.eventEnd(ev) > start &&
    (classBelongsToTeacher(eventTeacherCodes(ev), teacher) || classIsStudents(ev, student, students)));
  if (clash) throw new HttpError(409, `That time overlaps "${clash.summary || 'another class'}" (${cairo(A.eventStart(clash))} Cairo). Please choose another time.`);

  // Build the class from a real one (same links, Zoom and format)
  let template = credit && credit.template && credit.template.description ? credit.template : null;
  if (!template) {
    const ev = (await A.findTemplateEvent(student, teacher)) || (await A.findTemplateEvent(student, null));
    if (ev) template = A.templateOf(ev);
  }
  let description;
  if (template) {
    description = template.description || '';
    const oldCodes = eventTeacherCodes({ description });
    if (!classBelongsToTeacher(oldCodes, teacher)) description = A.swapTeacherLink(description, oldCodes, teacher);
  } else { // no class to copy: the saved links (no Zoom link)
    description = `TeacherGroupLink: ${teacher.teacherGroupId}\nStudentGroupLink: ${student.studentGroupId || ''}\nStudentGroupName: ${student.name}`;
  }
  description = withTeacherZoom(description, teacher); // 🎥 30 Nov: the booked teacher's Zoom room
  const baseTitle = (template && template.summary ? template.summary : student.name).replace(/^🎒 Makeup:\s*/, '');
  const summary = credit ? `🎒 Makeup: ${baseTitle}` : baseTitle;
  const timeZone = (template && template.timeZone) || A.STUDENT_TZ;

  const created = await A.insertEvent({
    summary,
    description,
    start: { dateTime: start.toISOString(), timeZone },
    end: { dateTime: end.toISOString(), timeZone },
    ...(template && template.location ? { location: zoomLocation(template.location, teacher) } : {}),
    ...(template && template.colorId ? { colorId: template.colorId } : {})
  });

  if (credit) {
    credit.isUsed = true;
    credit.usedAt = new Date();
    credit.usedForEventId = created.id;
    credit.waitingTeacherUpdate = false;
    await student.save();
  }
  const ctx = U.newAction(req, 'book', { student }); // ↩️ Step 31
  ctx.undo.studentId = student._id;
  ctx.undo.createdEventId = created.id;
  ctx.undo.creditUsedId = credit ? credit._id : null;
  ctx.undo.title = summary;
  ctx.undo.correction = `The class on ${stuTime(start, msgTz({ start: { timeZone } }, student))} is NOT booked.`;
  ctx.undo.correctionTeacher = `The class on ${cairo(start)} Cairo is NOT booked.`;
  ctx.label = `Booked ${credit ? 'a makeup' : 'an extra class'} for ${student.name} (${cairo(start)} Cairo, ${teacher.name})`;
  const ch = await logChange({ action: 'book', by: 'admin', byUser: req.user._id, student: student._id, studentName: student.name, teacher: teacher._id, teacherName: teacher.name, eventId: created.id, title: summary,oldStart: credit ? credit.originalClassDate : undefined, newStart: start, reason: credit ? 'Makeup booked by the admin' : 'Extra class booked by the admin', credit: !!credit });

  ctx.undo.changeId = ch && ch._id;
  const studentText = credit ? M.studentMakeupBooked(student, stuTime(start, msgTz({ start: { timeZone } }, student)), teacher.name) : M.studentClassBooked(student, stuTime(start, msgTz({ start: { timeZone } }, student)), teacher.name);
  await toStudent(student, studentText, created, ctx);
  await toTeacher(teacher, M.teacherBooked(teacher, student.name, cairo(start), { makeup: !!credit, byAdmin: true, oldTime: credit && (credit.source === 'postpone' || credit.source === 'admin-postpone') ? cairo(credit.originalClassDate) : null }), created, ctx);
  const act = await U.saveAction(ctx);
  res.status(200).json({ message: `${credit ? 'Makeup' : 'Extra class'} booked for ${cairo(start)} Cairo with ${teacher.name}. Student and teacher will be notified.${template ? '' : ' (No earlier class to copy: please add the Zoom link in Google Calendar.)'}` + undoNote(act), eventId: created.id, actionId: act.actionId });
});

// ------------------------------------------------------------
// 📅 STEP 33 (30 Nov): SET UP A STUDENT'S WEEKLY CLASSES FROM THE LMS (+ welcome message)
// ------------------------------------------------------------
// The admin chooses the teacher and the weekly slots (day + time in the student's time zone + length). Each slot
// becomes a weekly class in Google Calendar already filled the way the reminders and dashboards read it (Classroom,
// teacher + student WhatsApp links, student name, the teacher's Zoom). The teacher is assigned. The student group gets
// a welcome (teacher, schedule, Zoom, Classroom, LMS login) and the teacher's group a short note. Messages wait
// 1 minute; the whole set-up can be undone for 10 minutes.
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const isHm = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));
const validTz = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
const addDaysStr = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekdayOfDay = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
const localEnd = (day, hm, minutes) => {
  const [h, m] = hm.split(':').map(Number);
  const total = h * 60 + m + minutes;
  return `${addDaysStr(day, Math.floor(total / 1440))}T${String(Math.floor((total % 1440) / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}:00`;
};
const firstSlotDay = (weekday, hm, tz, fromDay) => {
  let day = fromDay;
  for (let i = 0; i < 7 && weekdayOfDay(day) !== weekday; i++) day = addDaysStr(day, 1);
  if (A.zonedToUtc(day, hm, tz).getTime() <= Date.now()) day = addDaysStr(day, 7);
  return day;
};
const hm12 = (hm) => { const [h, m] = hm.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
// 7 Dec (Item 18): + "Quick rules" (Ayman's wording) and the link to the full student policy on the website
const welcomeMessage = async (student, teacher, slots, tz, firstStart, firstLabel = 'First class') => {
  const { zoomLines } = require('../utils/zoomInfo');
  const { loginBlock } = require('../utils/studentLogin');
  const first = String(student.name || '').trim().split(/\s+/)[0] || 'there';
  const launched = (await require('../utils/freshStart').readSafe()).launched; // 🌱 Item 47 step 12c: no Google Classroom after the launch
  const zoom = String(teacher.zoomLink || '').trim();
  const lines = slots.map((s) => `• ${WEEKDAYS[s.weekday]} ${hm12(s.time)}${s.minutes !== 60 ? ` (${s.minutes} min)` : ''}`).join('\n');
  return `السلام عليكم / Assalamu Alaikum 🌙

🌟 *Welcome to Learn With Ayman, ${first}!* 🌟
We're so happy to have you with us. Here is everything you need:

👩‍🏫 *Your teacher:* ${teacher.name}
📅 *Your weekly classes* (${tz.replace(/_/g, ' ')} time):
${lines}
⏭️ *${firstLabel}:* ${A.fmtTime(firstStart, tz)}
${zoom ? `
🎥 *Join on Zoom:*
${zoom}${await zoomLines(zoom)}` : ''}${launched ? `

📱 *Where to find everything:*
• *This WhatsApp group:* class reminders, short updates and quick contact with us.
• *Your LMS account:* your classroom (*LWA Classroom*). Lessons, homework, materials, questions to your teacher and progress reports are all there.
🎬 *Watch how it works* (1.5 minutes): https://lms.learnwithayman.com/watch/students` : student.classroomLink ? `

📚 *Google Classroom* (homework and materials):
${student.classroomLink}` : ''}

📌 *Quick rules:*
• Be ready *2 minutes early*. If you're late, the class still ends on time.
• If nobody joins within *15 minutes*, the class is counted as missed.
• Need to move a class? Press *Postpone* on your LMS dashboard at least *${A.NOTICE_HOURS} hours before*. The hour goes to your makeup credits. Later than that, the class counts.${launched ? `
• Log in to your LMS account *before every class*: do your homework there. Announcements and your teacher's answers are only there, not on WhatsApp.` : ''}
📖 Full student policy: https://learnwithayman.com/student-policy/

💻 *Your LMS account* (schedule, progress and reports):
${loginBlock(student)}${launched && !student.passwordKind ? `The first time you log in, the LMS asks you to choose your own password. From then on, use your new password.
` : ''}
🎓 New here? Watch the short *How-to videos* on your dashboard: logging in, postponing a class, booking a makeup and your reports.

If you have any question, just reply here. We look forward to learning together, in shā’ Allāh! 💚

*Learn With Ayman Team*`;
};

// 📅 Item 21 (9 Dec): stop the student's weekly classes with this teacher just before `from` (the first new class).
// Returns what was stopped (to undo it) and the old times as text: in the family's time and in Cairo time.
const endTeacherSeries = async (student, teacher, from, keepIds, tz) => {
  const { endSeriesNow } = require('./pauseController'); // loaded when used
  const events = await A.listEvents(Date.now(), new Date(from).getTime() + 35 * A.DAY);
  const students = await User.find({ role: 'student' });
  const mine = events.filter((ev) => ev.recurringEventId && !keepIds.includes(ev.recurringEventId) &&
    classIsStudents(ev, student, students) && classBelongsToTeacher(eventTeacherCodes(ev), teacher));
  const seriesIds = [...new Set(mine.map((ev) => ev.recurringEventId))];
  const firstOf = (id) => mine.find((ev) => ev.recurringEventId === id);
  const textOf = (zone, label) => seriesIds.map((id) => {
    const ev = firstOf(id);
    const s = A.eventStart(ev);
    return `• ${s.toLocaleString('en-US', { timeZone: zone, weekday: 'long' })} ${s.toLocaleString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' })}${label}`;
  }).join('\n') || '• (none)';
  const oldFamily = textOf(tz, '');
  const oldCairo = textOf(A.CAIRO_TZ, ' Cairo');
  const ended = [];
  for (const id of seriesIds) {
    const out = await endSeriesNow(id, from);
    if (out) ended.push(out);
  }
  return { ended, oldFamily, oldCairo };
};

// @route POST /api/schedule/admin/student/:id/weekly-classes { teacherId, timeZone, slots: [{ weekday, time, minutes }], startDate?, sendWelcome, replaceWithTeacher? } (Admin)
const adminSetupWeekly = handle(async (req, res) => {
  const student = await User.findById(req.params.id);
  if (!student || student.role !== 'student') throw new HttpError(404, 'Student not found.');
  if (!(student.studentGroupId || '').trim()) throw new HttpError(400, `${student.name} has no WhatsApp group link saved. Add it first (Edit).`);
  const teacher = await User.findById(req.body.teacherId);
  if (!teacher || teacher.role !== 'teacher' || !(teacher.teacherGroupId || '').trim()) throw new HttpError(400, 'Choose a teacher who has a group link saved.');
  const tz = String(req.body.timeZone || student.timezone || A.STUDENT_TZ);
  if (!validTz(tz)) throw new HttpError(400, 'That time zone is not valid.');
  const slots = (Array.isArray(req.body.slots) ? req.body.slots : []).map((s) => ({ weekday: Number(s.weekday), time: String(s.time || '').trim(), minutes: Number(s.minutes) || 60 }));
  if (!slots.length || slots.length > 7) throw new HttpError(400, 'Add 1 to 7 weekly classes.');
  if (slots.some((s) => !(s.weekday >= 0 && s.weekday <= 6) || !isHm(s.time) || s.minutes < 15 || s.minutes > 240)) throw new HttpError(400, 'Each class needs a day, a time (HH:MM) and a length of 15 to 240 minutes.');
  const today = A.dayIn(new Date(), tz);
  const fromDay = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.startDate || '')) && req.body.startDate > today ? req.body.startDate : today;

  // 📅 Item 34: the first 4 weeks of each typed weekly time are checked against the teacher's and the student's
  // classes (a Change skips the old weekly classes with this teacher: they stop). Warn; "Book anyway" = allowClash.
  if (req.body.allowClash !== true) {
    const ranges = [];
    for (const s of slots) {
      const first = firstSlotDay(s.weekday, s.time, tz, fromDay);
      for (let k = 0; k < 4; k++) {
        const st = A.zonedToUtc(A.addDays(first, 7 * k), s.time, tz).getTime();
        ranges.push([st, st + s.minutes * A.MIN]);
      }
    }
    const replacing = req.body.replaceWithTeacher === true;
    const clashes = await findClashes({
      teacher, student, ranges,
      ignore: (ev, students) => replacing && !!ev.recurringEventId && classBelongsToTeacher(eventTeacherCodes(ev), teacher) && classIsStudents(ev, student, students)
    });
    if (clashes.length) throw clashError(clashes);
  }

  const description = [
    student.classroomLink ? `classroom: ${student.classroomLink}` : null, // first: the dashboards take the first link after a "classroom/link" label
    `TeacherGroupLink: ${teacher.teacherGroupId}`,
    `StudentGroupLink: ${student.studentGroupId}`,
    `StudentGroupName: ${student.name}`,
    teacher.zoomLink ? `Zoom Link: ${teacher.zoomLink}` : null
  ].filter(Boolean).join('\n');

  const ctx = U.newAction(req, 'setup', { student });
  ctx.undo = { studentId: student._id, teacherId: teacher._id, createdSeries: [], assignedAdded: false, title: `${student.name}'s weekly classes`, correction: 'The weekly classes in that message were set up by mistake and are not booked.' };
  const created = [];
  try {
    for (const s of slots) {
      const day = firstSlotDay(s.weekday, s.time, tz, fromDay);
      const ev = await A.insertEvent({
        summary: student.name,
        description,
        start: { dateTime: `${day}T${s.time}:00`, timeZone: tz },
        end: { dateTime: localEnd(day, s.time, s.minutes), timeZone: tz },
        recurrence: ['RRULE:FREQ=WEEKLY']
      });
      ctx.undo.createdSeries.push(ev.id);
      created.push({ ...s, start: A.zonedToUtc(day, s.time, tz) });
    }
  } catch (error) {
    for (const id of ctx.undo.createdSeries) { try { await A.deleteEvent(id); } catch (e) {} } // nothing half done
    throw new HttpError(500, `Google Calendar refused the classes (${error.message}). Nothing was created.`);
  }

  if (!(student.assignedTeachers || []).some((x) => String(x) === String(teacher._id))) {
    student.assignedTeachers = [...(student.assignedTeachers || []), teacher._id];
    ctx.undo.assignedAdded = true;
  }
  if (req.body.timeZone) student.timezone = tz;
  await student.save();

  const firstStart = created.reduce((a, c) => (c.start < a ? c.start : a), created[0].start);

  // 📅 Item 21 (9 Dec): a CHANGE of schedule (from a "choose your weekly times" link): the student's old weekly
  // classes WITH THIS TEACHER stop just before the first new class (Ayman chose A); other teachers are not touched.
  let replaced = null;
  if (req.body.replaceWithTeacher === true) {
    try {
      replaced = await endTeacherSeries(student, teacher, firstStart, ctx.undo.createdSeries, tz);
      ctx.undo.endedSeries = replaced.ended;
    } catch (error) {
      for (const id of ctx.undo.createdSeries) { try { await A.deleteEvent(id); } catch (e) {} } // nothing half done
      throw new HttpError(500, `The old weekly classes could not be stopped (${error.message}). Nothing was changed.`);
    }
  }

  ctx.label = `${replaced && replaced.ended.length ? 'Changed' : 'Set up'} ${created.length} weekly class(es) for ${student.name} with ${teacher.name}`;
  const cairoList = created.map((c) => `• ${A.fmtTime(c.start, A.CAIRO_TZ)} Cairo, then every week (${c.minutes} min)`).join('\n');
  let sentStudent;
  let sentTeacher;
  const launched = (await require('../utils/freshStart').readSafe()).launched; // 🌱 Item 47 step 12c
  if (replaced && replaced.ended.length) {
    const lines = slots.map((s) => `• ${WEEKDAYS[s.weekday]} ${hm12(s.time)}${s.minutes !== 60 ? ` (${s.minutes} min)` : ''}`).join('\n');
    ctx.undo.correction = 'Your weekly classes were NOT changed: they stay as they were.';
    ctx.undo.title = `${student.name}'s new weekly classes`;
    sentStudent = await U.heldSend(ctx, student.studentGroupId, `السلام عليكم / Assalamu Alaikum 🌙\n\n📅 *Your weekly classes have changed*\n👩‍🏫 *Teacher:* ${teacher.name}\n\n❌ *Before:*\n${replaced.oldFamily}\n\n✅ *From now on* (${tz.replace(/_/g, ' ')} time):\n${lines}\n⏭️ *First new class:* ${A.fmtTime(firstStart, tz)}\n\nYour dashboard shows the new times already.\n\n*Learn With Ayman Team*`);
    sentTeacher = await U.heldSend(ctx, teacher.teacherGroupId, `السلام عليكم / Assalamu Alaikum 🌿\n\n📅 *Weekly classes changed*\n👤 *Student:* ${student.name}\n\n❌ *Before:*\n${replaced.oldCairo}\n\n✅ *From now on:*\n${cairoList}\n\nThey are on your dashboard now.\n\n*Learn With Ayman Admin Team*`);
  } else {
    sentStudent = req.body.sendWelcome !== false ? await U.heldSend(ctx, student.studentGroupId, await welcomeMessage(student, teacher, slots, tz, firstStart)) : null;
    sentTeacher = await U.heldSend(ctx, teacher.teacherGroupId, `السلام عليكم / Assalamu Alaikum 🌿\n\n📅 *New weekly classes*\n👤 *Student:* ${student.name}\n${cairoList}${!launched && student.classroomLink ? `\n📚 *Classroom:* ${student.classroomLink}` : ''}\n\nThey are on your dashboard now.\n\n*Learn With Ayman Admin Team*`);
  }
  const act = await U.saveAction(ctx);
  res.status(200).json({
    message: `📅 ${created.length} weekly class(es) created for ${student.name} with ${teacher.name}; first class ${A.fmtTime(firstStart, tz)} (${tz}).${replaced && replaced.ended.length ? ` ${replaced.ended.length} old weekly class(es) with ${teacher.name} stop before it; the family gets the old and new times.` : sentStudent === null ? ' No welcome message (unticked).' : sentStudent ? ' Welcome message will go to the student group.' : ' Welcome NOT sent (no group link).'}${sentTeacher ? ' Teacher will be told.' : ''}${!teacher.zoomLink ? ' ⚠️ The teacher has no Zoom room saved: add it in Manage Users, then in the classes.' : ''}${!launched && !student.classroomLink ? ' ⚠️ No Classroom link saved for the student.' : ''}${undoNote(act)}`,
    actionId: act.actionId
  });
});

// 💌 13 Dec (Ayman): "Send the welcome again" (Manage Users): the full welcome (teacher, weekly times in the family's
// zone, Zoom, Classroom, quick rules, policy, login) built from the weekly classes already on Google Calendar.
// One message per teacher. Sent straight away (no undo: it only sends a message).
// @route POST /api/schedule/admin/student/:id/welcome (Admin)
const adminResendWelcome = handle(async (req, res) => {
  const student = await User.findById(req.params.id);
  if (!student || student.role !== 'student') throw new HttpError(404, 'Student not found.');
  if (!(student.studentGroupId || '').trim()) throw new HttpError(400, `${student.name} has no WhatsApp group link saved. Add it first (Edit).`);
  const { teachers, students } = await A.loadPeople();
  const now = Date.now();
  const events = (await A.listEvents(now, now + 14 * A.DAY))
    .filter((ev) => ev.recurringEventId && classIsStudents(ev, student, students))
    .sort((a, b) => A.eventStart(a) - A.eventStart(b));
  if (!events.length) throw new HttpError(400, `No weekly classes of ${student.name} on Google Calendar in the next 2 weeks.`);
  const tz = msgTz(events[0], student);
  const byTeacher = new Map(); // teacher id → { teacher, series: Map(recurringEventId → first class) }
  events.forEach((ev) => {
    const t = A.teacherOfEvent(ev, teachers);
    if (!t) return;
    const k = String(t._id);
    if (!byTeacher.has(k)) byTeacher.set(k, { teacher: t, series: new Map() });
    const g = byTeacher.get(k);
    if (!g.series.has(ev.recurringEventId)) g.series.set(ev.recurringEventId, ev);
  });
  if (!byTeacher.size) throw new HttpError(400, 'The teacher of these classes was not found in the LMS.');
  const parts = (d) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
    return { weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), time: `${p.hour}:${p.minute}` };
  };
  const sent = [];
  for (const { teacher, series } of byTeacher.values()) {
    const firsts = [...series.values()];
    const slots = firsts.map((ev) => ({ ...parts(A.eventStart(ev)), minutes: A.eventMinutes(ev) })).sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time));
    const ok = await send(student.studentGroupId, await welcomeMessage(student, teacher, slots, tz, A.eventStart(firsts[0]), 'Next class'));
    sent.push(`${ok ? '✅' : '❌'} ${teacher.name} (${slots.length} weekly class(es))`);
  }
  const fine = sent.every((x) => x.startsWith('✅'));
  res.status(fine ? 200 : 502).json({ message: `${fine ? 'Welcome message sent' : 'Not everything was sent'} to the group of ${student.name}, times in ${tz.replace(/_/g, ' ')} time:\n${sent.join('\n')}${!launched && !student.classroomLink ? '\n⚠️ No Classroom link saved, so it is not in the message.' : ''}` });
});

// ↩️ Step 31: recent admin actions (with Undo) + undo one
// @route GET /api/schedule/admin/actions?studentId= (Admin)
const getAdminActions = handle(async (req, res) => {
  res.status(200).json(await U.recentActions({ studentId: req.query.studentId }));
});
// @route POST /api/schedule/admin/actions/:id/undo (Admin)
const undoAdminAction = handle(async (req, res) => {
  try {
    const out = await U.undoAction(req.params.id);
    res.status(200).json({ message: out.message });
  } catch (error) {
    if (error instanceof U.UndoError) throw new HttpError(error.status, error.message);
    throw error;
  }
});

// @route GET /api/users/:id/class-changes (Admin) — 📜 Class changes in the student profile
const getClassChanges = handle(async (req, res) => {
  const changes = await ClassChange.find({ student: req.params.id }).sort({ createdAt: -1 }).limit(100);
  res.status(200).json(changes);
});

// ==========================================
// 🕒 ITEM 54 (28 Dec 2026): THE FAMILY CHANGES A CLASS TIME THEMSELVES
// ==========================================
// Ayman's decisions: (1) "🕒 Change this class time" moves ONE class to a free time of the same teacher, earlier or
// later, within 7 days of its usual day (Q3 A); (2) "🔁 Change my weekly times (every week)" moves one weekly class
// for good, from a week the family chooses; (3) both change AT ONCE (no admin approval, Q1 B), up to 5 hours before
// the class (Q2 A); the teacher group is told (Cairo time) and the family gets a confirmation (their own time only,
// no Cairo time). Postpone stays as it is (Q4). The admin can change a weekly time from the Manage window too.
const MOVE_WINDOW_DAYS = 7;
const arg = (req, k) => ((req.body && req.body[k] != null) ? req.body[k] : (req.query && req.query[k] != null ? req.query[k] : undefined));
const WEEKS_CHECKED = 4; // a new weekly time must be free in each of the first 4 weeks
const isGroupClass = (ev) => /LMSGroupID\s*:/i.test((ev && ev.description) || ''); // 👥 a group class is moved by the admin only

// the time of day and weekday of a date in a zone: { weekday: 0-6, time: 'HH:MM' }
const localParts = (date, tz) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  return { weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}` };
};
const weeklyLabel = (weekday, time) => `${WEEKDAYS[weekday]} ${hm12(time)}`;
const familyTime = (date, tz) => `${A.fmtTime(date, tz)} (${zoneName(tz)} time)`;

// The class a family wants to move, with its child and teacher (404 / 403 / 409 like Postpone)
const loadOwnClass = async (req) => {
  const ev = await loadEvent(arg(req, 'eventId'));
  if (isGroupClass(ev)) throw new HttpError(400, 'This is a group class, so its time can only be changed by the admin. Please message us on WhatsApp.');
  if (!classBelongsToStudent(parseEventStudent(ev), req.user)) throw new HttpError(403, 'This class is not yours.');
  const start = A.eventStart(ev);
  if (start.getTime() - Date.now() < A.NOTICE_HOURS * A.HOUR) {
    throw new HttpError(400, `It is too late to change this class online (less than ${A.NOTICE_HOURS} hours before). For an emergency, please contact the admin.`);
  }
  const { teachers, students } = await A.loadPeople();
  const me = students.find((s) => String(s._id) === String(req.user._id)) || req.user;
  const who = A.resolveStudentOfEvent(ev, A.familyOf(me, students), arg(req, 'studentId'));
  if (!who.student && who.choices.length > 1) {
    throw new HttpError(409, 'Which child is this class for?', { choices: who.choices.map((s) => ({ id: String(s._id), name: s.name })) });
  }
  const student = await User.findById((who.student || me)._id);
  const teacher = A.teacherOfEvent(ev, teachers);
  if (!teacher || !A.hasHours(teacher)) throw new HttpError(400, "Your teacher's free times are not in the LMS yet. Please use 'Choose the new time later', or message us on WhatsApp.");
  return { ev, start, student, teacher };
};

// Free times for ONE class: the same length, within 7 days of it, 5+ hours from now; the class itself does not count as busy
const oneClassSlots = async ({ ev, start, student, teacher }) => {
  const from = new Date(Math.max(Date.now() + A.NOTICE_HOURS * A.HOUR, start.getTime() - MOVE_WINDOW_DAYS * A.DAY));
  const to = new Date(start.getTime() + MOVE_WINDOW_DAYS * A.DAY);
  const events = (await A.listEvents(from.getTime() - A.DAY, to.getTime() + A.DAY)).filter((x) => x.id !== ev.id);
  return A.freeSlots({ teacher, student, durationMin: A.eventMinutes(ev), from, to, events }).filter((d) => d.getTime() !== start.getTime());
};

// @route GET /api/schedule/change-time/options?eventId=&studentId= (Student)
const getChangeTimeOptions = handle(async (req, res) => {
  const c = await loadOwnClass(req);
  const tz = msgTz(c.ev, c.student);
  const slots = await oneClassSlots(c);
  res.status(200).json({ title: c.ev.summary || '', start: c.start, minutes: A.eventMinutes(c.ev), teacherName: c.teacher.name, timeZone: tz, slots });
});

// @route POST /api/schedule/change-time { eventId, start, studentId? } (Student) — moves this one class at once
const studentChangeTime = handle(async (req, res) => {
  const c = await loadOwnClass(req);
  const newStart = new Date(arg(req, 'start'));
  const slots = await oneClassSlots(c);
  if (Number.isNaN(newStart.getTime()) || !slots.some((s) => s.getTime() === newStart.getTime())) {
    throw new HttpError(409, 'This time is no longer free. Please choose another time.');
  }
  const { ev, start, student, teacher } = c;
  const evTz = (ev.start && ev.start.timeZone) || A.STUDENT_TZ;
  await A.patchEvent(ev.id, {
    start: { dateTime: newStart.toISOString(), timeZone: evTz },
    end: { dateTime: new Date(newStart.getTime() + A.eventMinutes(ev) * A.MIN).toISOString(), timeZone: evTz }
  });
  logChange({ action: 'move', by: 'student', byUser: req.user._id, student: student._id, studentName: student.name, teacher: teacher._id, teacherName: teacher.name, eventId: ev.id, title: ev.summary, oldStart: start, newStart, reason: 'Class time changed by the family (this class only)' });
  const tz = msgTz(ev, student);
  await toStudent(student, M.studentMoved(student, familyTime(start, tz), familyTime(newStart, tz), null), ev);
  await toTeacher(teacher, M.teacherChanged(teacher, student.name, cairo(start), `changed by the family to *${cairo(newStart)} Cairo* (this class only)`), ev);
  res.status(200).json({ message: `Done! Your class is now on ${A.fmtTime(newStart, tz)}. Your teacher has been told.`, start: newStart });
});

// ---------- 🔁 every week ----------
// The weekly classes of these students (one line per weekly series) with their next classes (5+ hours away)
const weeklySeriesOf = async (kids, minNoticeHours) => {
  const { teachers, students } = await A.loadPeople();
  const now = Date.now();
  const events = await A.listEvents(now, now + 5 * 7 * A.DAY);
  const out = [];
  for (const kid of kids) {
    const mine = events.filter((ev) => ev.recurringEventId && !isGroupClass(ev) && classIsStudents(ev, kid, students))
      .sort((a, b) => A.eventStart(a) - A.eventStart(b));
    const ids = [...new Set(mine.map((ev) => ev.recurringEventId))];
    for (const id of ids) {
      const list = mine.filter((ev) => ev.recurringEventId === id);
      const first = list[0];
      const teacher = A.teacherOfEvent(first, teachers);
      const tz = msgTz(first, kid);
      const p = localParts(A.eventStart(first), tz);
      out.push({
        seriesId: id, studentId: String(kid._id), studentName: kid.name, teacher, teacherName: teacher ? teacher.name : '',
        timeZone: tz, weekday: p.weekday, time: p.time, minutes: A.eventMinutes(first), label: weeklyLabel(p.weekday, p.time),
        next: list.map((ev) => A.eventStart(ev)).filter((d) => d.getTime() - now >= minNoticeHours * A.HOUR).slice(0, 4)
      });
    }
  }
  return out.sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time));
};
const seriesView = (s) => ({ seriesId: s.seriesId, studentId: s.studentId, studentName: s.studentName, teacherName: s.teacherName, timeZone: s.timeZone, weekday: s.weekday, time: s.time, minutes: s.minutes, label: s.label, next: s.next, canChange: !!s.teacher && A.hasHours(s.teacher) && s.next.length > 0 });

// Weekly times free for this teacher and child in each of the first 4 weeks, starting in the week of `from`
// (the first class that changes). The old weekly class does not count as busy; the teacher's days off do not hide a
// weekly time (they are single days, not the weekly hours).
const weeklyFreeTimes = async (series, student, from, minNoticeHours) => {
  const tz = series.timeZone;
  const W = Math.max(Date.now() + minNoticeHours * A.HOUR, new Date(from).getTime() - 3 * A.DAY);
  const end = W + WEEKS_CHECKED * 7 * A.DAY;
  const events = (await A.listEvents(W - A.DAY, end + A.DAY)).filter((ev) => ev.recurringEventId !== series.seriesId && ev.id !== series.seriesId);
  const t = series.teacher.toObject ? series.teacher.toObject() : { ...series.teacher };
  t.availability = { ...(t.availability || {}), blocked: [] };
  const free = A.freeSlots({ teacher: t, student, durationMin: series.minutes, from: new Date(W), to: new Date(end), events });
  const set = new Set(free.map((d) => d.getTime()));
  const seen = new Set();
  const times = [];
  for (const d of free) {
    if (d.getTime() >= W + 7 * A.DAY) break;
    const p = localParts(d, tz);
    const key = `${p.weekday} ${p.time}`;
    if (seen.has(key) || (p.weekday === series.weekday && p.time === series.time)) continue;
    seen.add(key);
    const day = A.dayIn(d, tz);
    let ok = true;
    for (let k = 1; k < WEEKS_CHECKED && ok; k++) ok = set.has(A.zonedToUtc(A.addDays(day, 7 * k), p.time, tz).getTime());
    if (ok) times.push({ weekday: p.weekday, time: p.time, label: weeklyLabel(p.weekday, p.time), firstStart: d });
  }
  return times;
};

const kidsFor = async (req, admin) => {
  if (admin) {
    const s = await User.findById(arg(req, 'studentId'));
    if (!s || s.role !== 'student') throw new HttpError(404, 'Student not found.');
    return [s];
  }
  const { students } = await A.loadPeople();
  const me = students.find((s) => String(s._id) === String(req.user._id)) || req.user;
  return A.familyOf(me, students); // 👪 brothers / sisters on the same group link
};
const findSeries = async (req, admin) => {
  const kids = await kidsFor(req, admin);
  const all = await weeklySeriesOf(kids, admin ? 0 : A.NOTICE_HOURS);
  const seriesId = arg(req, 'seriesId');
  const series = all.find((s) => s.seriesId === seriesId && (!arg(req, 'studentId') || s.studentId === String(arg(req, 'studentId'))));
  if (!series) throw new HttpError(404, 'This weekly class was not found. Please refresh the page.');
  if (!series.teacher || !A.hasHours(series.teacher)) throw new HttpError(400, "The teacher's free times are not in the LMS yet. Please message us on WhatsApp.");
  const from = new Date(arg(req, 'from'));
  const fromOk = series.next.find((d) => Math.abs(d.getTime() - from.getTime()) < A.MIN);
  if (!fromOk) throw new HttpError(400, 'Please choose the first class that changes.');
  const student = kids.find((k) => String(k._id) === series.studentId);
  return { series, student: await User.findById(student._id), from: fromOk };
};

// @route GET /api/schedule/weekly-change/options (Student) · /admin/weekly-change/options?studentId= (Admin)
const weeklyOptions = (admin) => handle(async (req, res) => {
  const kids = await kidsFor(req, admin);
  const series = await weeklySeriesOf(kids, admin ? 0 : A.NOTICE_HOURS);
  res.status(200).json({ weekly: series.map(seriesView), noticeHours: admin ? 0 : A.NOTICE_HOURS });
});

// @route GET /api/schedule/weekly-change/free?seriesId=&from=&studentId= (Student) · /admin/weekly-change/free (Admin)
const weeklyFree = (admin) => handle(async (req, res) => {
  const { series, student, from } = await findSeries(req, admin);
  const times = await weeklyFreeTimes(series, student, from, admin ? 0 : A.NOTICE_HOURS);
  res.status(200).json({ timeZone: series.timeZone, minutes: series.minutes, times });
});

// @route POST /api/schedule/weekly-change { seriesId, from, weekday, time, studentId? } (Student) · /admin/weekly-change (Admin)
// The old weekly class stops just before `from`; a new weekly class starts in that week at the new time.
const weeklyChange = (admin) => handle(async (req, res) => {
  const { series, student, from } = await findSeries(req, admin);
  const times = await weeklyFreeTimes(series, student, from, admin ? 0 : A.NOTICE_HOURS);
  const pick = times.find((x) => x.weekday === Number(arg(req, 'weekday')) && x.time === String(arg(req, 'time')));
  if (!pick) throw new HttpError(409, 'This time is no longer free every week. Please choose another time.');
  const { endSeriesNow } = require('./pauseController');
  const master = await A.getEvent(series.seriesId);
  const tz = series.timeZone;
  const day = A.dayIn(pick.firstStart, tz);
  let created;
  try {
    created = await A.insertEvent({
      summary: master.summary || student.name,
      description: master.description || '',
      start: { dateTime: `${day}T${pick.time}:00`, timeZone: tz },
      end: { dateTime: localEnd(day, pick.time, series.minutes), timeZone: tz },
      recurrence: ['RRULE:FREQ=WEEKLY'],
      ...(master.location ? { location: master.location } : {}),
      ...(master.colorId ? { colorId: master.colorId } : {})
    });
  } catch (error) {
    throw new HttpError(500, `Google Calendar refused the change (${error.message}). Nothing was changed.`);
  }
  let ended;
  try {
    ended = await endSeriesNow(series.seriesId, from);
  } catch (error) {
    try { await A.deleteEvent(created.id); } catch (e) { /* nothing half done */ }
    throw new HttpError(500, `The old weekly class could not be stopped (${error.message}). Nothing was changed.`);
  }
  const teacher = series.teacher;
  const firstStart = pick.firstStart;
  const before = series.label;
  const cairoP = localParts(firstStart, A.CAIRO_TZ);
  const oldCairo = localParts(from, A.CAIRO_TZ);
  logChange({ action: 'move', by: admin ? 'admin' : 'student', byUser: req.user._id, student: student._id, studentName: student.name, teacher: teacher._id, teacherName: teacher.name, eventId: created.id, title: master.summary, oldStart: from, newStart: firstStart, reason: `Weekly time changed (every week) by the ${admin ? 'admin' : 'family'}: ${before} → ${pick.label}` });

  const familyText = `السلام عليكم / Assalamu Alaikum 🌙\n\n📅 *Your weekly class time has changed*\n👩‍🏫 *Teacher:* ${teacher.name}\n\n❌ *Before:* every ${before}\n✅ *From now on:* every *${pick.label}* (${zoneName(tz)} time)\n⏭️ *First class at the new time:* ${A.fmtTime(firstStart, tz)}\n\nYour other classes stay the same. Your dashboard shows the new time already.\n\n*Learn With Ayman Team*`;
  const teacherText = `السلام عليكم ${teacher.name} 🌿\n\n📅 *Weekly class time changed*\n👤 *Student:* ${student.name}\n\n❌ *Before:* every ${weeklyLabel(oldCairo.weekday, oldCairo.time)} Cairo\n✅ *From now on:* every *${weeklyLabel(cairoP.weekday, cairoP.time)} Cairo*\n⏭️ *First class:* ${cairo(firstStart)} Cairo\n\nIt is on your dashboard now.\n\n*Learn With Ayman Admin Team*`;
  let undoMsg = '';
  if (admin) { // ↩️ like Set up weekly classes: the admin can undo it for 10 minutes; messages wait 1 minute
    const ctx = U.newAction(req, 'setup', { student });
    ctx.undo = { studentId: student._id, teacherId: teacher._id, createdSeries: [created.id], assignedAdded: false, endedSeries: ended ? [ended] : [], title: `${student.name}'s weekly class`, correction: 'Your weekly class time was NOT changed: it stays as it was.' };
    ctx.label = `Changed ${student.name}'s weekly class: ${before} → ${pick.label} (${zoneName(tz)} time)`;
    await U.heldSend(ctx, (eventGroupLinks(master).student) || student.studentGroupId, familyText);
    await U.heldSend(ctx, (classBelongsToTeacher(eventTeacherCodes(master), teacher) && eventGroupLinks(master).teacher) || teacher.teacherGroupId, teacherText);
    undoMsg = undoNote(await U.saveAction(ctx));
  } else {
    await toStudent(student, familyText, master);
    await toTeacher(teacher, teacherText, master);
  }
  res.status(200).json({ message: `Done! From now on the class is every ${pick.label} (${zoneName(tz)} time). The first one is on ${A.fmtTime(firstStart, tz)}.${admin ? '' : ' Your teacher has been told.'}${undoMsg}`, firstStart });
});
const getWeeklyChangeOptions = weeklyOptions(false);
const getWeeklyChangeFree = weeklyFree(false);
const studentWeeklyChange = weeklyChange(false);
const getAdminWeeklyChangeOptions = weeklyOptions(true);
const getAdminWeeklyChangeFree = weeklyFree(true);
const adminWeeklyChange = weeklyChange(true);

module.exports = {
  getMyAvailability, saveMyAvailability, confirmMyAvailability,
  getMakeupInfo, getStudentFreeSlots, studentPostpone, bookMakeup,
  getAdminFreeSlots, getAdminClassInfo, adminPostpone, adminCancel, getClassChanges, adminResendWelcome,
  getAdminStudentManage, adminGrantCredit, adminBookClass, // 🛠️ Step 11
  getAdminActions, undoAdminAction, // ↩️ Step 31
  adminSetupWeekly, // 📅 Step 33
  getChangeTimeOptions, studentChangeTime, getWeeklyChangeOptions, getWeeklyChangeFree, studentWeeklyChange, // 🕒 Item 54
  getAdminWeeklyChangeOptions, getAdminWeeklyChangeFree, adminWeeklyChange, // 🕒 Item 54
  notifyWaitingStudents
};
