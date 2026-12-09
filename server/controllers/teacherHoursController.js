// ==========================================
// 🗓️ ITEM 16 (10 Dec 2026): TEACHER HOURS WEEK VIEW (admin, read only)
// ==========================================
// Ayman chose A (7 Dec): a "Teacher hours" button on the admin dashboard with a week view and a red "Not confirmed" list.
// Layout A (10 Dec): one section per day, inside it one bar per teacher (light = free hours, dark = booked classes),
// all in Cairo time; previous / next week. Reads only: nothing is changed and nothing is sent.
const User = require('../models/User');
const A = require('../utils/availability');
const { classBelongsToTeacher, eventTeacherCodes } = require('../utils/classMatch');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const toMin = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };

// The Monday (Cairo) of the week that holds `day`
const mondayOf = (day) => A.addDays(day, -((A.weekdayOf(day) + 6) % 7));

// Joins touching / overlapping [start, end] minute ranges
const mergeRanges = (ranges) => {
  const out = [];
  [...ranges].sort((a, b) => a[0] - b[0]).forEach((r) => {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([...r]);
  });
  return out;
};

// One teacher's week: per day the free ranges (minutes from 00:00 Cairo), the classes, and whether the day is blocked
const teacherWeek = (teacher, days, events) => {
  const av = teacher.availability || {};
  const blocked = new Set(av.blocked || []);
  const mine = events.filter((ev) => classBelongsToTeacher(eventTeacherCodes(ev), teacher));
  return days.map((day) => {
    const free = blocked.has(day) ? [] : mergeRanges([
      ...(av.weekly || []).filter((w) => w.day === A.weekdayOf(day)),
      ...(av.extra || []).filter((e) => e.date === day)
    ].map((r) => [toMin(r.start), toMin(r.end)]).filter((r) => r[1] > r[0]));
    const dayStart = A.zonedToUtc(day, '00:00', A.CAIRO_TZ).getTime();
    const dayEnd = A.zonedToUtc(A.addDays(day, 1), '00:00', A.CAIRO_TZ).getTime();
    const classes = mine
      .filter((ev) => A.eventStart(ev).getTime() < dayEnd && A.eventEnd(ev).getTime() > dayStart)
      .map((ev) => {
        const s = Math.max(A.eventStart(ev).getTime(), dayStart);
        const e = Math.min(A.eventEnd(ev).getTime(), dayEnd);
        return {
          start: Math.round((s - dayStart) / A.MIN), end: Math.round((e - dayStart) / A.MIN),
          title: String(ev.summary || 'Class').slice(0, 80),
          outside: false
        };
      })
      .sort((a, b) => a.start - b.start);
    // a class outside the teacher's hours is shown too, marked, so a clash is easy to spot
    classes.forEach((c) => { c.outside = !free.some(([fs, fe]) => c.start >= fs && c.end <= fe); });
    const freeMin = free.reduce((n, [s, e]) => n + (e - s), 0);
    const classMin = classes.reduce((n, c) => n + (c.end - c.start), 0);
    return { day, blocked: blocked.has(day), free, classes, freeMin, classMin };
  });
};

// @route GET /api/admin/teacher-hours?week=YYYY-MM-DD (Admin): the week that holds that day (default: this week)
const getTeacherHours = async (req, res) => {
  try {
    const today = A.dayIn(new Date(), A.CAIRO_TZ);
    const asked = DATE.test(String(req.query.week || '')) ? req.query.week : today;
    const monday = mondayOf(asked);
    const days = [0, 1, 2, 3, 4, 5, 6].map((n) => A.addDays(monday, n));
    const from = A.zonedToUtc(monday, '00:00', A.CAIRO_TZ);
    const to = A.zonedToUtc(A.addDays(monday, 7), '00:00', A.CAIRO_TZ);
    const [teachers, events] = await Promise.all([
      User.find({ role: 'teacher' }).select('name availability teacherGroupId').sort({ name: 1 }),
      A.listEvents(from.getTime(), to.getTime())
    ]);
    const rows = [];
    const noHours = [];
    teachers.forEach((t) => {
      const week = teacherWeek(t, days, events);
      const hasHours = ((t.availability && t.availability.weekly) || []).length > 0 || ((t.availability && t.availability.extra) || []).length > 0;
      const hasClasses = week.some((d) => d.classes.length);
      if (!hasHours && !hasClasses) { noHours.push(t.name); return; }
      rows.push({
        id: String(t._id), name: t.name,
        confirmed: A.isFresh(t),
        confirmedAt: (t.availability && t.availability.confirmedAt) || null,
        noHours: !hasHours,
        days: week,
        freeMin: week.reduce((n, d) => n + d.freeMin, 0),
        classMin: week.reduce((n, d) => n + d.classMin, 0)
      });
    });
    res.status(200).json({
      week: monday, days, today,
      thisWeek: mondayOf(today) === monday,
      teachers: rows,
      notConfirmed: rows.filter((r) => !r.confirmed && !r.noHours).map((r) => ({ id: r.id, name: r.name, confirmedAt: r.confirmedAt })),
      noHours
    });
  } catch (error) {
    console.error('🗓️ Teacher hours error:', error);
    res.status(500).json({ message: 'Could not load the teacher hours. Please try again in a minute.' });
  }
};

module.exports = { getTeacherHours, _test: { mondayOf, mergeRanges, teacherWeek } };
