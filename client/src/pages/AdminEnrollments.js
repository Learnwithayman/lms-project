import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

// 📝 ENROLLMENTS (3 Dec 2026): every family who filled in the free-trial form on the website.
// Until now a submission could not be read anywhere: the email was saved and then invisible,
// and "who told you about us" only appeared in a WhatsApp alert that could fail to arrive.
// This page reads them all. It can change only two things (Ayman, option B): the status, and
// deleting one submission. It sends no WhatsApp and never touches Google Calendar.

const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const CAIRO_TZ = 'Africa/Cairo';

const box = { backgroundColor: 'white', borderRadius: '10px', padding: '16px', marginBottom: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', color: '#2d3436' };
const input = { padding: '8px', border: '1px solid #ccc', borderRadius: '5px', fontSize: '14px', boxSizing: 'border-box' };
const label = { display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#636e72', marginBottom: '2px' };
const btn = (bg, color = 'white') => ({ padding: '8px 14px', backgroundColor: bg, color, border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' });

// The colour of the status pill, so the list can be read at a glance.
const STATUS_COLOUR = { 'New Request': '#e17055', 'Trial Scheduled': '#0984e3', Enrolled: '#00b894' };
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
  const [leads, setLeads] = useState([]);
  const [counts, setCounts] = useState({ total: 0, 'New Request': 0, 'Trial Scheduled': 0, Enrolled: 0 });
  const [statuses, setStatuses] = useState(['New Request', 'Trial Scheduled', 'Enrolled']);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [busyId, setBusyId] = useState('');
  const [copied, setCopied] = useState('');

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
          <button onClick={loadAll} style={btn('#3498db')}>🔄 Refresh</button>
          <button onClick={() => navigate('/admin')} style={btn('#636e72')}>⬅ Back to dashboard</button>
        </div>
      </div>
      <p style={{ marginTop: 0, color: '#636e72', fontSize: '14px' }}>
        Every family who filled in the free-trial form on the website, newest first, with everything they typed.
        Changing a status or deleting a submission here sends nothing and does not touch Google Calendar.
      </p>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <CountBox title="All submissions" value={counts.total} colour="#636e72" />
        <CountBox title="New Request" value={counts['New Request']} colour={STATUS_COLOUR['New Request']} />
        <CountBox title="Trial Scheduled" value={counts['Trial Scheduled']} colour={STATUS_COLOUR['Trial Scheduled']} />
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
              <span style={{ backgroundColor: STATUS_COLOUR[l.status] || '#636e72', color: 'white', padding: '4px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold' }}>
                {l.status}
              </span>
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

              <Fact title="🎁 FREE TRIAL">
                {l.trialStart ? (
                  <>
                    {l.trialTeacherName ? <>🧑‍🏫 {l.trialTeacherName}<br /></> : null}
                    {familyTime && <>🗓️ {familyTime} <span style={{ color: '#636e72' }}>(their time)</span><br /></>}
                    {cairoTime && <span style={{ color: '#636e72' }}>🗓️ {cairoTime} Cairo</span>}
                    {!l.trialBooked && <div style={{ color: '#e17055' }}>⚠️ No calendar class saved</div>}
                  </>
                ) : <span style={{ color: '#b2bec3' }}>- not booked -</span>}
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
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default AdminEnrollments;
