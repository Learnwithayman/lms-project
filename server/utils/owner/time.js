// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD months. A business month follows Cairo time ("YYYY-MM").
// (Small copies of the time-zone helpers in utils/availability.js, so the owner code does not load Google Calendar.)

const CAIRO_TZ = 'Africa/Cairo';
const MIN = 60 * 1000;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const tzOffsetMin = (date, timeZone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return Math.round((asUtc - date.getTime()) / MIN);
};

// 'YYYY-MM-DD' + 'HH:MM' in a time zone → Date
const zonedToUtc = (day, hm, timeZone = CAIRO_TZ) => {
  const [y, m, d] = day.split('-').map(Number);
  const [h, mi] = hm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const off1 = tzOffsetMin(new Date(guess), timeZone);
  let t = guess - off1 * MIN;
  const off2 = tzOffsetMin(new Date(t), timeZone);
  if (off2 !== off1) t = guess - off2 * MIN;
  return new Date(t);
};

const isMonthKey = (key) => typeof key === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
const dayIn = (date, timeZone = CAIRO_TZ) => new Date(date).toLocaleDateString('en-CA', { timeZone }); // 'YYYY-MM-DD'
const monthOf = (date, timeZone = CAIRO_TZ) => dayIn(date, timeZone).slice(0, 7);
const currentMonth = (now = new Date()) => monthOf(now);

const addMonths = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
};
const compareMonths = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
const monthsFromTo = (from, to) => {
  const list = [];
  for (let k = from; compareMonths(k, to) <= 0 && list.length < 600; k = addMonths(k, 1)) list.push(k);
  return list;
};

// A Cairo month as an instant range [start, end)
const monthRange = (key, timeZone = CAIRO_TZ) => ({
  start: zonedToUtc(`${key}-01`, '00:00', timeZone),
  end: zonedToUtc(`${addMonths(key, 1)}-01`, '00:00', timeZone)
});

// The LMS payroll (payrollCron / payroll report) uses the server's own month (UTC on Render)
const utcMonthRange = (key) => {
  const [y, m] = key.split('-').map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
};

// '2026-11' → 'November 2026' (the month label saved in PayrollHistory)
const monthLabel = (key) => {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
};

// A day inside a month at noon Cairo (day clamped to 1..28, so it exists in every month)
const dateInMonth = (key, day) => zonedToUtc(`${key}-${String(Math.min(28, Math.max(1, Number(day) || 1))).padStart(2, '0')}`, '12:00');

// 'YYYY-MM-DD' (Cairo) → Date at noon Cairo; any other date value → Date
const parseDay = (value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return zonedToUtc(value, '12:00');
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

module.exports = {
  CAIRO_TZ, MONTH_NAMES, tzOffsetMin, zonedToUtc, isMonthKey, dayIn, monthOf, currentMonth, addMonths,
  compareMonths, monthsFromTo, monthRange, utcMonthRange, monthLabel, dateInMonth, parseDay
};
