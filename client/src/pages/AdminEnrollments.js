import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import ScheduleLinksPanel from '../components/ScheduleLinksPanel'; // 📅 Item 21
import { useFreshStart } from '../utils/freshStart'; // 🌱 Item 47 step 12c
import TrialLinkBox from '../components/TrialLinkBox'; // 🎁 Item 23
import { postWithClashCheck } from '../components/WeeklyClassesForm'; // 📅 Item 34: clash warning + Book anyway

// 📝 ENROLLMENTS (3 Dec 2026): every family who filled in the free-trial form on the website.
// Until now a submission could not be read anywhere: the email was saved and then invisible,
// and "who told you about us" only appeared in a WhatsApp alert that could fail to arrive.
// This page reads them all. It can change only two things (Ayman, option B): the status, and
// deleting one submission. It sends no WhatsApp and never touches Google Calendar.
// 🗓️ 6 Dec (Item 11, Ayman chose B): a family that agreed its trial time with us in a chat (Instagram, Facebook...)
// ticks "my time is already agreed" on the website form, so nothing is booked yet. "📅 Book the trial" books it:
// the day and time in the family's own time zone, and the teacher. Only that button touches Google Calendar and
// sends WhatsApp (the same three messages as a website booking); status and Delete still send nothing.

const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const CAIRO_TZ = 'Africa/Cairo';
const DEFAULT_FAMILY_TZ = 'America/New_York';

// 🗓️ 6 Dec: the family time zones offered when booking (the zone their browser sent is added when it is not here).
const ZONES = [
  ['America/New_York', 'US Eastern (New York, North Carolina, Florida...)'],
  ['America/Chicago', 'US Central (Chicago, Texas...)'],
  ['America/Denver', 'US Mountain (Denver...)'],
  ['America/Phoenix', 'Arizona'],
  ['America/Los_Angeles', 'US Pacific (California...)'],
  ['America/Toronto', 'Canada Eastern (Toronto)'],
  ['America/Edmonton', 'Canada Mountain (Edmonton)'],
  ['Europe/London', 'UK (London)'],
  ['Europe/Istanbul', 'Turkey (Istanbul)'],
  ['Africa/Cairo', 'Egypt (Cairo)'],
  ['Asia/Riyadh', 'Saudi Arabia (Riyadh)'],
  ['Asia/Dubai', 'UAE (Dubai)'],
  ['Australia/Sydney', 'Australia (Sydney)']
];

// 🗓️ 6 Dec: 'YYYY-MM-DD' + 'HH:MM' in a time zone → the moment it is (the same sum as the server's
// availability.zonedToUtc), so the box can show the Cairo time BEFORE anything is booked.
const tzOffsetMin = (date, timeZone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return Math.round((asUtc - date.getTime()) / 60000);
};
const zonedToUtc = (day, hm, timeZone) => {
  try {
    const [y, m, d] = day.split('-').map(Number);
    const [h, mi] = hm.split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, h, mi);
    const off1 = tzOffsetMin(new Date(guess), timeZone);
    let t = guess - off1 * 60000;
    const off2 = tzOffsetMin(new Date(t), timeZone);
    if (off2 !== off1) t = guess - off2 * 60000;
    return isNaN(t) ? null : new Date(t);
  } catch (e) { return null; }
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']; // 🎓 Item 17: 0 = Sunday, like the server
const GENDER_WORDS = { female: '👩 Female teacher', male: '👨 Male teacher' };

const box = { backgroundColor: 'white', borderRadius: '10px', padding: '16px', marginBottom: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', color: '#2d3436' };
const input = { padding: '8px', border: '1px solid #ccc', borderRadius: '5px', fontSize: '14px', boxSizing: 'border-box' };
const label = { display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#636e72', marginBottom: '2px' };
const btn = (bg, color = 'white') => ({ padding: '8px 14px', backgroundColor: bg, color, border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' });

// The colour of the status pill, so the list can be read at a glance.
const STATUS_COLOUR = { 'New Request': '#e17055', 'Trial Scheduled': '#0984e3', 'Trial Done': '#6c5ce7', Enrolled: '#00b894' }; // 🎁 Item 22: Trial Done
const KIND_WORDS = { 'one-to-one': '👤 One to one', group: '👥 Group class', 'not sure': '❔ Not sure yet (asked us to advise)' };

// When it arrived, in the admin's own clock.
const fmtArrived = (iso) => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch (e) { return String(iso); }
};

// The booked trial, written in whichever zone we are given.
const fmtInZone = (iso, zone) => {
  if (!iso || !zone) return '';
  try {
    return new Date(iso).toLocaleString('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch (e) { return ''; }
};

const digitsOnly = (s) => String(s || '').replace(/\D/g, '');

// One labelled fact. The grid below makes these sit side by side on a computer and stack on a phone.
const Fact = ({ title, children }) => (
  <div>
    <span style={label}>{title}</span>
    <div style={{ fontSize: '14px', wordBreak: 'break-word' }}>{children}</div>
  </div>
);

function AdminEnrollments() {
  const navigate = useNavigate();
  const { launched } = useFreshStart();
  const [leads, setLeads] = useState([]);
  const [counts, setCounts] = useState({ total: 0, 'New Request': 0, 'Trial Scheduled': 0, 'Trial Done': 0, Enrolled: 0 });
  const [statuses, setStatuses] = useState(['New Request', 'Trial Scheduled', 'Trial Done', 'Enrolled']);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [busyId, setBusyId] = useState('');
  const [copied, setCopied] = useState('');
  // 🗓️ 6 Dec: "📅 Book the trial" (one request at a time)
  const [teachers, setTeachers] = useState(null);
  const [bookingFor, setBookingFor] = useState('');
  const [bk, setBk] = useState({ day: '', time: '', zone: DEFAULT_FAMILY_TZ, teacherId: '', busy: false, error: '', clash: false });
  // ✏️ 26 Dec: "Change the trial" (a booked trial: 1 hour and / or another teacher)
  const [changeFor, setChangeFor] = useState('');
  const [ch, setCh] = useState({ minutes: 30, teacherId: '', busy: false, error: '', clash: false });
  // 🎓 7 Dec (Item 17): the Enroll box (student account + weekly classes, then Enrolled)
  const [enrollFor, setEnrollFor] = useState('');
  const [en, setEn] = useState(null);
  // 🎓 7 Dec (Item 18): the student accounts, for "Student account" (read once, the first time the box opens)
  const [students, setStudents] = useState(null);
  const [trialLinkFor, setTrialLinkFor] = useState(''); // 🎁 Item 23: 'new' = the box at the top, or a card's id
  const [linksReload, setLinksReload] = useState(0); // 📅 Item 21: reload the links panel after a link is sent

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
  const errText = (e) => (e && e.response && e.response.data && e.response.data.message) || 'Something went wrong. Please try again.';

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API_URL}/api/admin/leads`, auth());
      setLeads(res.data.leads || []);
      setCounts(res.data.counts || {});
      if (res.data.statuses && res.data.statuses.length) setStatuses(res.data.statuses);
    } catch (e) {
      if (e && e.response && (e.response.status === 401 || e.response.status === 403)) { navigate('/'); return; }
      setError(errText(e));
    }
    setLoading(false);
  };

  useEffect(() => { loadAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changeStatus = async (lead, status) => {
    if (status === lead.status) return;
    setBusyId(lead._id);
    try {
      await axios.put(`${API_URL}/api/admin/leads/${lead._id}/status`, { status }, auth());
      await loadAll();
    } catch (e) {
      alert(`❌ ${errText(e)}`);
    }
    setBusyId('');
  };

  const removeLead = async (lead) => {
    const warning = lead.trialBooked
      ? `\n\n⚠️ This family has a trial class on the calendar. Deleting this submission does NOT cancel the class - cancel it in Google Calendar if you need to.`
      : '';
    if (!window.confirm(`Delete the submission of ${lead.fullName}?\n\nThis cannot be undone.${warning}`)) return;
    setBusyId(lead._id);
    try {
      const res = await axios.delete(`${API_URL}/api/admin/leads/${lead._id}`, auth());
      alert(`✅ ${res.data.message}`);
      await loadAll();
    } catch (e) {
      alert(`❌ ${errText(e)}`);
    }
    setBusyId('');
  };

  // 🎓 7 Dec (Item 17): the Enroll box. The teacher list is the same one the booking box reads.
  const loadTeachers = async () => {
    if (teachers) return;
    try {
      const res = await axios.get(`${API_URL}/api/admin/leads/trial-teachers`, auth());
      setTeachers(res.data.teachers || []);
    } catch (e) {
      setEn((x) => (x ? { ...x, error: `The teacher list could not be read: ${errText(e)}` } : x));
    }
  };
  const loadStudents = async () => {
    if (students) return;
    try {
      const res = await axios.get(`${API_URL}/api/users`, auth());
      setStudents((res.data || []).filter((u) => u.role === 'student')
        .map((u) => ({ id: u._id, name: u.name || '', email: u.email || '', group: u.studentGroupId || '', classroom: u.classroomLink || '' }))
        .sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      setEn((x) => (x ? { ...x, error: `The student list could not be read: ${errText(e)}` } : x));
    }
  };
  const openEnroll = (lead) => {
    setBookingFor('');
    setEnrollFor(lead._id);
    setEn({
      name: lead.fullName || '', email: lead.email || '', group: '', zone: lead.timezone || DEFAULT_FAMILY_TZ,
      teacherId: lead.trialTeacherId || '', startDate: '', welcome: true,
      slots: [{ weekday: 1, time: '17:00', minutes: 60 }], busy: false, error: '',
      account: '', search: '', classroom: '', // Item 18: '' = make a new student
      mode: 'link', perWeek: 2, minutes: 60 // 📅 Item 21: 'link' = the family chooses the times; 'now' = I set them here
    });
    loadTeachers();
    loadStudents();
  };
  // Item 18: "Student account": a new student, or an existing one (their saved group + Classroom links are filled in)
  const pickAccount = (e) => {
    const id = e.target.value;
    const s = (students || []).find((x) => x.id === id);
    setEn((x) => ({ ...x, account: id, error: '', ...(s ? { group: s.group || x.group, classroom: s.classroom || x.classroom } : {}) }));
  };
  const pickedStudent = () => (en && en.account ? (students || []).find((x) => x.id === en.account) : null);
  const takenBy = () => (en && !en.account && en.email.trim() ? (students || []).find((x) => x.email.toLowerCase() === en.email.trim().toLowerCase()) : null);
  const closeEnroll = () => { setEnrollFor(''); setEn(null); };
  const setEnField = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setEn((x) => ({ ...x, [key]: value, error: '' }));
  };
  const setSlot = (i, key) => (e) => {
    const value = key === 'time' ? e.target.value : Number(e.target.value);
    setEn((x) => ({ ...x, error: '', slots: x.slots.map((sl, j) => (j === i ? { ...sl, [key]: value } : sl)) }));
  };
  const addSlot = () => setEn((x) => (x.slots.length >= 7 ? x : { ...x, slots: [...x.slots, { weekday: 3, time: x.slots[0] ? x.slots[0].time : '17:00', minutes: x.slots[0] ? x.slots[0].minutes : 60 }] }));
  const removeSlot = (i) => setEn((x) => ({ ...x, slots: x.slots.filter((_, j) => j !== i) }));
  const enrollLead = async (lead) => {
    const picked = pickedStudent();
    if (en.account && !picked) return setEn((x) => ({ ...x, error: 'Choose the student account again.' }));
    if (!picked && (!en.name.trim() || !en.email.trim())) return setEn((x) => ({ ...x, error: 'Type the student\'s name and email.' }));
    const taken = takenBy();
    if (taken) return setEn((x) => ({ ...x, error: `${en.email.trim()} is already the login of ${taken.name}. Pick ${taken.name} under "Student account", or type another email.` }));
    if (en.classroom.trim() && !/^https:\/\/\S+$/.test(en.classroom.trim())) return setEn((x) => ({ ...x, error: 'The Google Classroom link must start with https:// (or leave it empty).' }));
    if (!/^https:\/\/chat\.whatsapp\.com\//.test(en.group.trim())) return setEn((x) => ({ ...x, error: 'Paste the family\'s WhatsApp group link (https://chat.whatsapp.com/...).' }));
    if (!en.teacherId) return setEn((x) => ({ ...x, error: 'Choose the teacher.' }));
    const byLink = en.mode === 'link'; // 📅 Item 21: the family chooses the times
    if (!byLink && (!en.slots.length || en.slots.some((sl) => !sl.time))) return setEn((x) => ({ ...x, error: 'Each weekly class needs a day and a time.' }));
    const teacher = (teachers || []).find((t) => t.id === en.teacherId);
    const list = en.slots.map((sl) => `• ${WEEKDAYS[sl.weekday]} ${sl.time} (${sl.minutes} min)`).join('\n');
    const who = picked ? picked.name : en.name.trim();
    const account = picked ? `The existing account of ${picked.name} (login ${picked.email}) is used` : `A new student account is made (login ${en.email.trim()}, shared student password)`;
    if (byLink && !window.confirm(`Send ${who} the "choose your weekly times" link?\n\nTeacher: ${teacher ? teacher.name : '?'} · ${en.perWeek} class(es) a week · ${en.minutes} min${en.startDate ? ` · from ${en.startDate}` : ''}\n\n${account}. The link (it signs them in, 7 days) goes to the family group with their login. You get a WhatsApp alert when they choose; then Confirm it in 📅 Schedule links at the top of this page.`)) return;
    if (!byLink && !window.confirm(`Enroll ${who} with ${teacher ? teacher.name : 'this teacher'}?\n\nWeekly classes, ${en.zone} time, every week${en.startDate ? ` from ${en.startDate}` : ''}:\n${list}\n\n${picked ? `The existing account of ${picked.name} (login ${picked.email}) is used` : `A new student account is made (login ${en.email.trim()}, shared student password)`}, the classes go on Google Calendar${en.welcome ? ', the welcome message goes to the family group' : ''}, and the teacher is told. The card turns Enrolled.`)) return;
    setEn((x) => ({ ...x, busy: true, error: '' }));
    try {
      const res = await postWithClashCheck(`${API_URL}/api/admin/leads/${lead._id}/enroll`, { // 📅 Item 34: a clash asks "Book anyway?"
        studentId: picked ? picked.id : undefined, classroomLink: en.classroom.trim(),
        studentName: en.name.trim(), email: en.email.trim(), studentGroupLink: en.group.trim(), timeZone: en.zone,
        teacherId: en.teacherId, slots: en.slots, startDate: en.startDate || undefined, sendWelcome: en.welcome,
        mode: en.mode, perWeek: en.perWeek, minutes: en.minutes // 📅 Item 21
      }, auth());
      alert(`✅ ${res.data.message}${res.data.url ? `\n\nThe link (to copy if needed):\n${res.data.url}` : ''}`);
      closeEnroll();
      setLinksReload((n) => n + 1);
      await loadAll();
    } catch (e) {
      setEn((x) => ({ ...x, busy: false, error: errText(e) }));
    }
  };

  // 🗓️ 6 Dec: open the booking box for one request; the teacher list is read once, the first time.
  const openBooking = async (lead) => {
    setBookingFor(lead._id);
    setBk({ day: '', time: '', zone: lead.timezone || DEFAULT_FAMILY_TZ, teacherId: '', busy: false, error: '', clash: false });
    if (teachers) return;
    try {
      const res = await axios.get(`${API_URL}/api/admin/leads/trial-teachers`, auth());
      setTeachers(res.data.teachers || []);
    } catch (e) {
      setBk((b) => ({ ...b, error: `The teacher list could not be read: ${errText(e)}` }));
    }
  };
  const closeBooking = () => setBookingFor('');
  // ✏️ 26 Dec: open the "Change the trial" box (same day and start time; only the length and the teacher change)
  const openChange = async (lead) => {
    setBookingFor('');
    setChangeFor(lead._id);
    setCh({ minutes: lead.trialMinutes || 30, teacherId: lead.trialTeacherId || '', busy: false, error: '', clash: false });
    if (teachers) return;
    try {
      const res = await axios.get(`${API_URL}/api/admin/leads/trial-teachers`, auth());
      setTeachers(res.data.teachers || []);
    } catch (e) {
      setCh((c) => ({ ...c, error: `The teacher list could not be read: ${errText(e)}` }));
    }
  };
  const closeChange = () => setChangeFor('');
  const changeTrial = async (lead, anyway) => {
    if (!ch.teacherId) { setCh((c) => ({ ...c, error: 'Please choose the teacher.' })); return; }
    const teacher = (teachers || []).find((t) => t.id === ch.teacherId);
    const sure = window.confirm(
      `Change the free trial of ${lead.fullName}?\n\n` +
      `🧑‍🏫 ${teacher ? teacher.name : 'the teacher'}\n⏱️ ${Number(ch.minutes) === 60 ? '1 hour' : '30 minutes'}\n🗓️ Same day and start time\n\n` +
      'Google Calendar is changed, and the family, the teacher(s) and the admin group get WhatsApp messages.'
    );
    if (!sure) return;
    setCh((c) => ({ ...c, busy: true, error: '' }));
    try {
      const res = await axios.post(`${API_URL}/api/admin/leads/${lead._id}/change-trial`,
        { minutes: Number(ch.minutes), teacherId: ch.teacherId, changeAnyway: Boolean(anyway) }, auth());
      alert(`✅ ${res.data.message}`);
      closeChange();
      await loadAll();
    } catch (e) {
      const clash = Boolean(e && e.response && e.response.data && e.response.data.clash);
      setCh((c) => ({ ...c, busy: false, error: errText(e), clash }));
    }
  };
  const setField = (key) => (e) => {
    const value = e.target.value;
    setBk((b) => ({ ...b, [key]: value, error: '', clash: false })); // a changed choice is checked again
  };

  const bookTrial = async (lead, anyway) => {
    if (!bk.day || !bk.time) { setBk((b) => ({ ...b, error: 'Please choose the day and the time.' })); return; }
    if (!bk.teacherId) { setBk((b) => ({ ...b, error: 'Please choose the teacher.' })); return; }
    const when = zonedToUtc(bk.day, bk.time, bk.zone);
    const teacher = (teachers || []).find((t) => t.id === bk.teacherId);
    const sure = window.confirm(
      `Book the free trial of ${lead.fullName}?\n\n` +
      `🧑‍🏫 ${teacher ? teacher.name : 'the teacher'}\n` +
      `🗓️ ${when ? fmtInZone(when.toISOString(), bk.zone) : `${bk.day} ${bk.time}`} (their time)\n` +
      `🗓️ ${when ? fmtInZone(when.toISOString(), CAIRO_TZ) : '?'} Cairo\n\n` +
      'It goes on Google Calendar, and the family, the teacher and the admin group get WhatsApp messages.'
    );
    if (!sure) return;
    setBk((b) => ({ ...b, busy: true, error: '' }));
    try {
      const res = await axios.post(`${API_URL}/api/admin/leads/${lead._id}/book-trial`,
        { day: bk.day, time: bk.time, timeZone: bk.zone, teacherId: bk.teacherId, bookAnyway: Boolean(anyway) }, auth());
      alert(`✅ ${res.data.message}`);
      closeBooking();
      await loadAll();
    } catch (e) {
      const clash = Boolean(e && e.response && e.response.data && e.response.data.clash);
      setBk((b) => ({ ...b, busy: false, error: errText(e), clash }));
    }
  };

  const copy = (text, id) => {
    try {
      navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(''), 1500);
    } catch (e) {
      window.prompt('Copy this:', text);
    }
  };

  // What the search box and the filter buttons leave on screen.
  const needle = search.trim().toLowerCase();
  const shown = leads.filter((l) => {
    if (filter !== 'All' && l.status !== filter) return false;
    if (!needle) return true;
    return [l.fullName, l.email, l.whatsappNumber, l.referral, l.trialTeacherName]
      .some((v) => String(v || '').toLowerCase().includes(needle));
  });

  const CountBox = ({ title, value, colour }) => (
    <div style={{ ...box, marginBottom: 0, flex: '1 1 140px', borderTop: `4px solid ${colour}`, textAlign: 'center', padding: '12px' }}>
      <div style={{ fontSize: '26px', fontWeight: 'bold' }}>{value || 0}</div>
      <div style={{ fontSize: '12px', color: '#636e72', fontWeight: 'bold' }}>{title}</div>
    </div>
  );

  return (
    <div style={{ padding: '16px', maxWidth: '980px', margin: '0 auto', fontFamily: 'Segoe UI, Arial, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
        <h1 style={{ margin: 0, color: '#2d3436' }}>📝 Enrollments</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button onClick={() => setTrialLinkFor(trialLinkFor === 'new' ? '' : 'new')} style={btn('#00b894')}>🎁 Make a trial link</button>
          <button onClick={loadAll} style={btn('#3498db')}>🔄 Refresh</button>
          <button onClick={() => navigate('/admin')} style={btn('#636e72')}>⬅ Back to dashboard</button>
        </div>
      </div>
      <p style={{ marginTop: 0, color: '#636e72', fontSize: '14px' }}>
        Every family who filled in the free-trial form on the website, newest first, with everything they typed.
        Changing a status or deleting a submission here sends nothing and does not touch Google Calendar.
        Only <b>📅 Book the trial</b> does: it puts the class on the calendar and sends the usual WhatsApp messages.
      </p>

      {/* 🎁 Item 23 (11 Dec): a free-trial link for a family with no card yet */}
      {trialLinkFor === 'new' && <TrialLinkBox onClose={() => { setTrialLinkFor(''); loadAll(); }} />}

      {/* 📅 Item 21 (9 Dec): the "choose your weekly times" links: who chose (→ Confirm), who has not yet */}
      <ScheduleLinksPanel reloadKey={linksReload} onChanged={loadAll} />

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <CountBox title="All submissions" value={counts.total} colour="#636e72" />
        <CountBox title="New Request" value={counts['New Request']} colour={STATUS_COLOUR['New Request']} />
        <CountBox title="Trial Scheduled" value={counts['Trial Scheduled']} colour={STATUS_COLOUR['Trial Scheduled']} />
        <CountBox title="Trial Done" value={counts['Trial Done']} colour={STATUS_COLOUR['Trial Done']} />
        <CountBox title="Enrolled" value={counts.Enrolled} colour={STATUS_COLOUR.Enrolled} />
      </div>

      <div style={{ ...box, display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          style={{ ...input, flex: '1 1 240px' }}
          placeholder="🔍 Search a name, email, phone, teacher or who told them about us"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {['All', ...statuses].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            style={{ ...btn(filter === s ? (STATUS_COLOUR[s] || '#2d3436') : '#dfe6e9', filter === s ? 'white' : '#2d3436') }}>
            {s}
          </button>
        ))}
      </div>

      {error && <div style={{ ...box, backgroundColor: '#ffeaea', color: '#c0392b' }}>⚠️ {error}</div>}
      {loading && <p>Loading the submissions...</p>}
      {!loading && !error && leads.length === 0 && (
        <div style={box}>No form submissions yet. Everything a family types on the website will appear here.</div>
      )}
      {!loading && !error && leads.length > 0 && shown.length === 0 && (
        <div style={box}>Nothing matches that search. Press <b>All</b> and clear the box to see everything again.</div>
      )}

      {shown.map((l) => {
        const phone = digitsOnly(l.whatsappNumber);
        const familyTime = fmtInZone(l.trialStart, l.timezone);
        const cairoTime = fmtInZone(l.trialStart, CAIRO_TZ);
        return (
          <div key={l._id} style={{ ...box, borderLeft: `5px solid ${STATUS_COLOUR[l.status] || '#636e72'}`, opacity: busyId === l._id ? 0.6 : 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ margin: '0 0 4px 0' }}>{l.fullName || '(no name)'}</h3>
                <div style={{ fontSize: '13px', color: '#636e72' }}>📥 Arrived {fmtArrived(l.createdAt)}</div>
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                {l.timeAgreedInChat && !l.trialBooked && (
                  <span style={{ backgroundColor: '#fdcb6e', color: '#2d3436', padding: '4px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold' }}>
                    🗓️ Time agreed in chat: book it
                  </span>
                )}
                <span style={{ backgroundColor: STATUS_COLOUR[l.status] || '#636e72', color: 'white', padding: '4px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold' }}>
                  {l.status}
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', marginTop: '14px' }}>
              <Fact title="📧 EMAIL">
                {l.email ? (
                  <>
                    <a href={`mailto:${l.email}`}>{l.email}</a>{' '}
                    <button onClick={() => copy(l.email, `e${l._id}`)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '2px 8px', fontSize: '11px' }}>
                      {copied === `e${l._id}` ? '✅ Copied' : '📋 Copy'}
                    </button>
                  </>
                ) : '-'}
              </Fact>

              <Fact title="💬 WHATSAPP">
                {phone
                  ? <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer">{l.whatsappNumber}</a>
                  : (l.whatsappNumber || '-')}
              </Fact>

              <Fact title="🎂 AGE">{l.studentAge || <span style={{ color: '#b2bec3' }}>- not answered -</span>}</Fact>

              <Fact title="📚 SUBJECTS">
                {l.preferredSubjects && l.preferredSubjects.length
                  ? l.preferredSubjects.join(', ')
                  : <span style={{ color: '#b2bec3' }}>- not said -</span>}
              </Fact>

              <Fact title="🧑‍🤝‍🧑 WANTS">
                {KIND_WORDS[l.classKind] || <span style={{ color: '#b2bec3' }}>- not asked -</span>}
              </Fact>

              {l.studentLevel && <Fact title="📈 LEVEL TODAY">{l.studentLevel}</Fact>}
              {l.preferredTimes && <Fact title="🕒 TIMES THAT SUIT THEM">{l.preferredTimes}</Fact>}

              <Fact title="🗣️ WHO TOLD THEM ABOUT US">
                {l.referral
                  ? <strong>{l.referral}</strong>
                  : <span style={{ color: '#b2bec3' }}>- not answered -</span>}
              </Fact>

              <Fact title="🌍 THEIR TIME ZONE">
                {l.timezone || <span style={{ color: '#b2bec3' }}>- not sent -</span>}
              </Fact>

              <Fact title="🧑‍🏫 TEACHER THEY ASKED FOR">
                {GENDER_WORDS[l.teacherGender] || <span style={{ color: '#b2bec3' }}>- not saved -</span>}
              </Fact>

              <Fact title="🎁 FREE TRIAL">
                {l.trialStart ? (
                  <>
                    {l.trialTeacherName ? <>🧑‍🏫 {l.trialTeacherName}<br /></> : null}
                    {l.trialMinutes === 60 && <>⏱️ <b>1 hour</b><br /></>}
                    {familyTime && <>🗓️ {familyTime} <span style={{ color: '#636e72' }}>(their time)</span><br /></>}
                    {cairoTime && <span style={{ color: '#636e72' }}>🗓️ {cairoTime} Cairo</span>}
                    {!l.trialBooked && <div style={{ color: '#e17055' }}>⚠️ No calendar class saved</div>}
                  </>
                ) : l.timeAgreedInChat
                  ? <span style={{ color: '#e17055', fontWeight: 'bold' }}>🗓️ Time agreed in a chat, not booked yet</span>
                  : <span style={{ color: '#b2bec3' }}>- not booked -</span>}
              </Fact>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginTop: '14px', borderTop: '1px solid #f1f2f6', paddingTop: '12px' }}>
              <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#636e72' }}>Status:</span>
              <select
                style={{ ...input, width: 'auto' }}
                value={l.status}
                disabled={busyId === l._id}
                onChange={(e) => changeStatus(l, e.target.value)}>
                {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button onClick={() => removeLead(l)} disabled={busyId === l._id} style={btn('#d63031')}>🗑️ Delete</button>
              {!l.trialBooked && bookingFor !== l._id && (
                <button onClick={() => openBooking(l)} disabled={busyId === l._id} style={btn('#0984e3')}>📅 Book the trial</button>
              )}
              {l.trialBooked && l.trialStart && new Date(l.trialStart).getTime() > Date.now() && changeFor !== l._id && (
                <button onClick={() => openChange(l)} disabled={busyId === l._id} style={btn('#fdcb6e', '#2d3436')}>✏️ Change the trial</button>
              )}
              {trialLinkFor !== l._id && (
                <button onClick={() => setTrialLinkFor(l._id)} disabled={busyId === l._id} style={btn('#00b894')}>🎁 Trial link</button>
              )}
              {!l.enrolledStudentId && enrollFor !== l._id && (
                <button onClick={() => openEnroll(l)} disabled={busyId === l._id} style={btn('#6c5ce7')}>🎓 Enroll</button>
              )}
              {l.enrolledStudentId && <span style={{ fontSize: '13px', color: '#00b894', fontWeight: 'bold', alignSelf: 'center' }}>🎓 Enrolled{l.enrolledAt ? ` on ${new Date(l.enrolledAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : ''}</span>}
            </div>

            {trialLinkFor === l._id && <TrialLinkBox lead={l} onClose={() => { setTrialLinkFor(''); loadAll(); }} />}

            {changeFor === l._id && (() => {
              // ✏️ 26 Dec: change a booked trial: length and / or teacher. The day and start time stay.
              const list = (teachers || []).slice().sort((a, b) =>
                (b.gender === l.teacherGender) - (a.gender === l.teacherGender) || a.name.localeCompare(b.name));
              const setC = (key) => (e) => { const value = e.target.value; setCh((c) => ({ ...c, [key]: value, error: '', clash: false })); };
              return (
                <div style={{ marginTop: '12px', padding: '12px', backgroundColor: '#fffbea', borderRadius: '8px', border: '1px solid #f6e0a0' }}>
                  <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>✏️ Change the free trial of {l.fullName}</div>
                  <div style={{ fontSize: '13px', color: '#636e72', marginBottom: '10px' }}>
                    The day and the start time stay the same. Choose the length and the teacher. Google Calendar is changed, and the family,
                    the teacher (and the old teacher, if it moves) and the admin group get WhatsApp messages. Families still book 30 minutes everywhere else.
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px' }}>
                    <div>
                      <span style={label}>LENGTH</span>
                      <select style={{ ...input, width: '100%' }} value={String(ch.minutes)} onChange={setC('minutes')} disabled={ch.busy}>
                        <option value="30">30 minutes</option>
                        <option value="60">1 hour</option>
                      </select>
                    </div>
                    <div>
                      <span style={label}>TEACHER</span>
                      <select style={{ ...input, width: '100%' }} value={ch.teacherId} onChange={setC('teacherId')} disabled={ch.busy || !teachers}>
                        <option value="">{teachers ? 'Choose the teacher...' : 'Loading the teachers...'}</option>
                        {list.map((t) => (
                          <option key={t.id} value={t.id} disabled={!t.hasGroup}>
                            {t.name}{t.gender ? ` (${t.gender})` : ''}{t.hasGroup ? '' : ' - no WhatsApp group'}{t.id === l.trialTeacherId ? ' - now' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {ch.error && <div style={{ marginTop: '10px', color: '#c0392b', fontSize: '14px' }}>⚠️ {ch.error}</div>}
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                    <button onClick={() => changeTrial(l, false)} disabled={ch.busy} style={btn('#00b894')}>
                      {ch.busy ? 'Changing...' : '✅ Change and send WhatsApp'}
                    </button>
                    {ch.clash && (
                      <button onClick={() => changeTrial(l, true)} disabled={ch.busy} style={btn('#e17055')}>Change anyway</button>
                    )}
                    <button onClick={closeChange} disabled={ch.busy} style={btn('#b2bec3', '#2d3436')}>Cancel</button>
                  </div>
                </div>
              );
            })()}

            {bookingFor === l._id && (() => {
              // 🗓️ 6 Dec: the booking box. The Cairo time is shown before anything is booked.
              const when = bk.day && bk.time ? zonedToUtc(bk.day, bk.time, bk.zone) : null;
              const zones = ZONES.some(([z]) => z === bk.zone) ? ZONES : [[bk.zone, `${bk.zone} (from their browser)`], ...ZONES];
              const list = (teachers || []).slice().sort((a, b) =>
                (b.gender === l.teacherGender) - (a.gender === l.teacherGender) || a.name.localeCompare(b.name));
              return (
                <div style={{ marginTop: '12px', padding: '12px', backgroundColor: '#f8f9fa', borderRadius: '8px', border: '1px solid #dfe6e9' }}>
                  <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>📅 Book the free trial of {l.fullName}</div>
                  <div style={{ fontSize: '13px', color: '#636e72', marginBottom: '10px' }}>
                    Type the day and the time you agreed with the family, in <b>their</b> time. 30 minutes.
                    The family, the teacher and the admin group get the usual WhatsApp messages.
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px' }}>
                    <div>
                      <span style={label}>DAY (THEIR DATE)</span>
                      <input type="date" style={{ ...input, width: '100%' }} value={bk.day} onChange={setField('day')} disabled={bk.busy} />
                    </div>
                    <div>
                      <span style={label}>TIME (THEIR TIME)</span>
                      <input type="time" style={{ ...input, width: '100%' }} value={bk.time} onChange={setField('time')} disabled={bk.busy} />
                    </div>
                    <div>
                      <span style={label}>THEIR TIME ZONE</span>
                      <select style={{ ...input, width: '100%' }} value={bk.zone} onChange={setField('zone')} disabled={bk.busy}>
                        {zones.map(([z, words]) => <option key={z} value={z}>{words}</option>)}
                      </select>
                    </div>
                    <div>
                      <span style={label}>TEACHER</span>
                      <select style={{ ...input, width: '100%' }} value={bk.teacherId} onChange={setField('teacherId')} disabled={bk.busy || !teachers}>
                        <option value="">{teachers ? 'Choose the teacher...' : 'Loading the teachers...'}</option>
                        {list.map((t) => (
                          <option key={t.id} value={t.id} disabled={!t.hasGroup}>
                            {t.name}{t.gender ? ` (${t.gender})` : ''}{t.hasGroup ? '' : ' - no WhatsApp group'}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {when && (
                    <div style={{ marginTop: '10px', fontSize: '14px' }}>
                      🗓️ {fmtInZone(when.toISOString(), bk.zone)} their time = <b>{fmtInZone(when.toISOString(), CAIRO_TZ)} Cairo</b>
                    </div>
                  )}
                  {bk.error && <div style={{ marginTop: '10px', color: '#c0392b', fontSize: '14px' }}>⚠️ {bk.error}</div>}
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                    <button onClick={() => bookTrial(l, false)} disabled={bk.busy} style={btn('#00b894')}>
                      {bk.busy ? 'Booking...' : '✅ Book and send WhatsApp'}
                    </button>
                    {bk.clash && (
                      <button onClick={() => bookTrial(l, true)} disabled={bk.busy} style={btn('#e17055')}>Book anyway</button>
                    )}
                    <button onClick={closeBooking} disabled={bk.busy} style={btn('#b2bec3', '#2d3436')}>Cancel</button>
                  </div>
                </div>
              );
            })()}

            {enrollFor === l._id && en && (
              <div style={{ marginTop: '12px', padding: '12px', backgroundColor: '#f5f3ff', borderRadius: '8px', border: '1px solid #d6cffd' }}>
                {/* 🎓 7 Dec (Item 17): student account + weekly recurring classes, then the card turns Enrolled */}
                <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>🎓 Enroll {l.fullName}</div>
                <div style={{ fontSize: '13px', color: '#636e72', marginBottom: '10px' }}>
                  Makes the student account (shared student password), puts the weekly classes on Google Calendar (every week),
                  sends the welcome message and tells the teacher, then the card turns Enrolled. Same as "📅 Set up weekly classes" in Manage Users, with its 10-minute undo.
                </div>
                {/* 🎓 7 Dec (Item 18): choose the account: a new student, or an existing one (a sibling, a returning student) */}
                <div style={{ marginBottom: '10px' }}>
                  <span style={label}>STUDENT ACCOUNT</span>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <input style={{ ...input, flex: '1 1 160px' }} placeholder="🔍 Search a student" value={en.search} onChange={setEnField('search')} disabled={en.busy || !students} />
                    <select style={{ ...input, flex: '2 1 240px' }} value={en.account} onChange={pickAccount} disabled={en.busy || !students}>
                      <option value="">{students ? '➕ Make a new student' : 'Loading the students...'}</option>
                      {(students || [])
                        .filter((s) => s.id === en.account || !en.search.trim() || `${s.name} ${s.email}`.toLowerCase().includes(en.search.trim().toLowerCase()))
                        .map((s) => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}
                    </select>
                  </div>
                  {pickedStudent() && (
                    <div style={{ fontSize: '13px', color: '#636e72', marginTop: '4px' }}>
                      Their existing account is used. Login: <b>{pickedStudent().email}</b> (no new account is made).
                    </div>
                  )}
                  {takenBy() && (
                    <div style={{ fontSize: '13px', color: '#c0392b', marginTop: '4px' }}>
                      ⚠️ {en.email.trim()} is already the login of {takenBy().name}. Pick them above, or type another email.
                    </div>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                  {!en.account && (
                    <div>
                      <span style={label}>STUDENT NAME</span>
                      <input style={{ ...input, width: '100%' }} value={en.name} onChange={setEnField('name')} disabled={en.busy} />
                    </div>
                  )}
                  {!en.account && (
                    <div>
                      <span style={label}>EMAIL (THEIR LOGIN)</span>
                      <input type="email" style={{ ...input, width: '100%' }} value={en.email} onChange={setEnField('email')} disabled={en.busy} />
                    </div>
                  )}
                  <div>
                    <span style={label}>WHATSAPP GROUP LINK</span>
                    <input style={{ ...input, width: '100%' }} placeholder="https://chat.whatsapp.com/..." value={en.group} onChange={setEnField('group')} disabled={en.busy} />
                  </div>
                  {!launched && <div>
                    <span style={label}>GOOGLE CLASSROOM LINK (OPTIONAL)</span>
                    <input style={{ ...input, width: '100%' }} placeholder="https://classroom.google.com/..." value={en.classroom} onChange={setEnField('classroom')} disabled={en.busy} />
                  </div>}
                  <div>
                    <span style={label}>THEIR TIME ZONE</span>
                    <select style={{ ...input, width: '100%' }} value={en.zone} onChange={setEnField('zone')} disabled={en.busy}>
                      {(ZONES.some(([z]) => z === en.zone) ? ZONES : [[en.zone, `${en.zone} (from their browser)`], ...ZONES]).map(([z, words]) => <option key={z} value={z}>{words}</option>)}
                    </select>
                  </div>
                  <div>
                    <span style={label}>TEACHER</span>
                    <select style={{ ...input, width: '100%' }} value={en.teacherId} onChange={setEnField('teacherId')} disabled={en.busy || !teachers}>
                      <option value="">{teachers ? 'Choose the teacher...' : 'Loading the teachers...'}</option>
                      {(teachers || []).map((t) => (
                        <option key={t.id} value={t.id} disabled={!t.hasGroup}>{t.name}{t.id === l.trialTeacherId ? ' (trial teacher)' : ''}{t.hasGroup ? '' : ' - no WhatsApp group'}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span style={label}>FIRST WEEK FROM (OPTIONAL)</span>
                    <input type="date" style={{ ...input, width: '100%' }} value={en.startDate} onChange={setEnField('startDate')} disabled={en.busy} />
                  </div>
                </div>
                {/* 📅 Item 21 (9 Dec): the family chooses the times (a sign-in link), or I set them here */}
                <div style={{ marginTop: '12px' }}>
                  <span style={label}>THE WEEKLY TIMES</span>
                  <label style={{ display: 'block', fontSize: '14px', marginBottom: '4px', cursor: 'pointer' }}>
                    <input type="radio" name={`mode${l._id}`} checked={en.mode === 'link'} onChange={() => setEn((x) => ({ ...x, mode: 'link', error: '' }))} disabled={en.busy} style={{ marginRight: '6px', width: 'auto', padding: 0, marginBottom: 0, verticalAlign: 'middle' }} />
                    📅 Send a link: the family chooses from the teacher's free times
                  </label>
                  <label style={{ display: 'block', fontSize: '14px', cursor: 'pointer' }}>
                    <input type="radio" name={`mode${l._id}`} checked={en.mode !== 'link'} onChange={() => setEn((x) => ({ ...x, mode: 'now', error: '' }))} disabled={en.busy} style={{ marginRight: '6px', width: 'auto', padding: 0, marginBottom: 0, verticalAlign: 'middle' }} />
                    ✍️ I set the times now
                  </label>
                </div>
                {en.mode === 'link' && (
                  <div style={{ marginTop: '10px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div>
                      <span style={label}>CLASSES A WEEK</span>
                      <select style={input} value={en.perWeek} onChange={(e) => setEn((x) => ({ ...x, perWeek: Number(e.target.value), error: '' }))} disabled={en.busy}>
                        {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                    <div>
                      <span style={label}>LENGTH</span>
                      <select style={input} value={en.minutes} onChange={(e) => setEn((x) => ({ ...x, minutes: Number(e.target.value), error: '' }))} disabled={en.busy}>
                        {[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
                      </select>
                    </div>
                    <div style={{ fontSize: '13px', color: '#636e72', flex: '1 1 260px' }}>
                      The family gets a personal link (it signs them in, 7 days) with the teacher's free weekly times in their time zone.
                      When they choose, you get a WhatsApp alert: press ✅ Confirm in 📅 Schedule links (top of this page). Then the classes are booked, the welcome goes out and the card turns Enrolled.
                    </div>
                  </div>
                )}
                {en.mode !== 'link' && (<>
                <div style={{ marginTop: '10px' }}>
                  <span style={label}>WEEKLY CLASSES (THEIR TIME)</span>
                  {en.slots.map((sl, i) => (
                    <div key={i} style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap' }}>
                      <select style={input} value={sl.weekday} onChange={setSlot(i, 'weekday')} disabled={en.busy}>
                        {WEEKDAYS.map((d, k) => <option key={d} value={k}>{d}</option>)}
                      </select>
                      <input type="time" style={input} value={sl.time} onChange={setSlot(i, 'time')} disabled={en.busy} />
                      <select style={input} value={sl.minutes} onChange={setSlot(i, 'minutes')} disabled={en.busy}>
                        {[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
                      </select>
                      {en.slots.length > 1 && <button onClick={() => removeSlot(i)} disabled={en.busy} style={btn('#b2bec3', '#2d3436')}>✖</button>}
                    </div>
                  ))}
                  {en.slots.length < 7 && <button onClick={addSlot} disabled={en.busy} style={btn('#a29bfe')}>➕ Add a weekly class</button>}
                </div>
                <label style={{ display: 'block', marginTop: '10px', fontSize: '14px' }}>
                  <input type="checkbox" checked={en.welcome} onChange={setEnField('welcome')} disabled={en.busy} style={{ marginRight: '6px' }} />
                  Send the welcome message to the family group
                </label>
                </>)}
                {en.error && <div style={{ marginTop: '10px', color: '#c0392b', fontSize: '14px' }}>⚠️ {en.error}</div>}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                  <button onClick={() => enrollLead(l)} disabled={en.busy} style={btn('#6c5ce7')}>{en.busy ? 'Working...' : en.mode === 'link' ? '📅 Make the account and send the link' : '🎓 Enroll and set the classes'}</button>
                  <button onClick={closeEnroll} disabled={en.busy} style={btn('#b2bec3', '#2d3436')}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default AdminEnrollments;
