// 💼 Item 10 (3 Dec 2026): OWNER PAGE months and dates. Months follow Cairo time, like the server
// (server/utils/owner/time.js). A month is written 'YYYY-MM'.

const CAIRO_TZ = 'Africa/Cairo';
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const isMonthKey = (key) => typeof key === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(key);

// 'YYYY-MM-DD' in Cairo
export const cairoDay = (date = new Date()) => new Date(date).toLocaleDateString('en-CA', { timeZone: CAIRO_TZ });
export const cairoMonth = (date = new Date()) => cairoDay(date).slice(0, 7);

export const addMonths = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
};

export const compareMonths = (a, b) => (a === b ? 0 : a < b ? -1 : 1);

// The date a form starts with for a month: today in this month, else the last day of that month
export const defaultDayFor = (month, today = cairoDay()) => {
  if (!isMonthKey(month) || today.slice(0, 7) === month) return today;
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

// '2026-11' → 'November 2026'
export const monthLabel = (key) => {
  if (!isMonthKey(key)) return key || '';
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
};

// '2026-11' → 'Nov 26' (chart labels)
export const shortMonthLabel = (key) => {
  if (!isMonthKey(key)) return key || '';
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAMES[m - 1].slice(0, 3)} ${String(y).slice(2)}`;
};

// A saved date → '3 Dec 2026' (Cairo)
export const formatDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { timeZone: CAIRO_TZ, day: 'numeric', month: 'short', year: 'numeric' });
};

// A saved time → '3 Dec, 9:40 AM' (Cairo)
export const formatDateTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('en-GB', { timeZone: CAIRO_TZ, day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-US', { timeZone: CAIRO_TZ, hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time}`;
};

// A saved time → '6:40 PM' (Cairo)
export const formatTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { timeZone: CAIRO_TZ, hour: 'numeric', minute: '2-digit' });
};

// A server message with month keys made easier to read: "Please close 2026-10 first" → "Please close October 2026 first"
export const friendlyText = (text) =>
  String(text || '').replace(/\b\d{4}-(0[1-9]|1[0-2])\b(?!-\d)/g, (key) => monthLabel(key));

// 125 seconds → '2:05'
export const clockText = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
