import React, { useEffect, useState } from 'react';
import axios from 'axios';

// 📅 ITEM 21 (9 Dec 2026): the "choose your weekly times" links (admin): who was sent a link, who chose their times
// (→ Confirm books the weekly classes), notes from families, Cancel. Used in Enrollments (all links) and in a
// student's profile in Manage Users (that student's links).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '6px', padding: '6px 12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' });
const when = (d) => (d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

export default function ScheduleLinksPanel({ studentId = '', reloadKey = 0, onChanged }) {
  const [links, setLinks] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [showDone, setShowDone] = useState(false);
  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
  const errText = (e) => (e && e.response && e.response.data && e.response.data.message) || 'Something went wrong. Please try again.';

  const load = async () => {
    setError('');
    try {
      const res = await axios.get(`${API_URL}/api/schedule-links`, { ...auth(), params: studentId ? { studentId } : {} });
      setLinks(res.data.links || []);
    } catch (e) {
      setError(errText(e));
    }
  };
  useEffect(() => { load(); }, [studentId, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirmLink = async (l) => {
    if (!window.confirm(`Book ${l.studentName}'s weekly classes with ${l.teacherName}?\n\n${l.chosen.map((c) => `• ${c.label}`).join('\n')}\n(${l.timeZone}, ${l.minutes} min, every week)\n\nIf ${l.studentName} already has weekly classes with ${l.teacherName}, they stop just before the first new class, and the family + teacher get the old and new times. Otherwise the welcome message goes out. ↩️ Undo for 10 minutes (Manage window).`)) return;
    setBusyId(l.id);
    try {
      const res = await axios.post(`${API_URL}/api/schedule-links/${l.id}/confirm`, {}, auth());
      alert(`✅ ${res.data.message}`);
      await load();
      if (onChanged) onChanged();
    } catch (e) {
      alert(`❌ ${errText(e)}`);
    }
    setBusyId('');
  };
  const cancelLink = async (l) => {
    if (!window.confirm(`Cancel ${l.studentName}'s link? It will stop working.`)) return;
    setBusyId(l.id);
    try {
      await axios.post(`${API_URL}/api/schedule-links/${l.id}/cancel`, {}, auth());
      await load();
    } catch (e) {
      alert(`❌ ${errText(e)}`);
    }
    setBusyId('');
  };

  if (error) return <div style={{ color: '#c0392b', fontSize: '13px', margin: '6px 0' }}>⚠️ Schedule links: {error}</div>;
  if (!links) return null;
  const open = links.filter((l) => l.status === 'sent' || l.status === 'chosen');
  const closed = links.filter((l) => !(l.status === 'sent' || l.status === 'chosen'));
  if (!open.length && !closed.length && studentId) return null;

  const row = (l) => {
    const chosen = l.status === 'chosen';
    const colour = l.status === 'chosen' ? '#00b894' : l.status === 'sent' ? (l.expired ? '#b2bec3' : '#fdcb6e') : l.status === 'confirmed' ? '#0984e3' : '#b2bec3';
    const label = l.status === 'chosen' ? (l.chosen.length ? '✅ Times chosen' : '📝 Note only') : l.status === 'sent' ? (l.expired ? '⌛ Expired' : l.openedAt ? '👀 Opened, not chosen yet' : '📨 Sent, not opened yet') : l.status === 'confirmed' ? '📅 Booked' : '✖ Cancelled';
    return (
      <div key={l.id} style={{ borderLeft: `4px solid ${colour}`, background: 'white', borderRadius: '6px', padding: '10px 12px', marginBottom: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <div>
            <strong>{l.studentName}</strong> · {l.teacherName} · {l.perWeek} × {l.minutes} min{l.fromLead ? ' · from Enrollments' : ''}
            <div style={{ fontSize: '12px', color: '#636e72' }}>{label} · sent {when(l.sentAt)}{l.chosenAt ? ` · chosen ${when(l.chosenAt)}` : ''}{l.status === 'sent' && !l.expired ? ` · works until ${when(l.expiresAt)}` : ''}</div>
          </div>
          {(l.status === 'sent' || l.status === 'chosen') && (
            <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
              {chosen && l.chosen.length > 0 && <button disabled={busyId === l.id} onClick={() => confirmLink(l)} style={btn('#00b894')}>{busyId === l.id ? 'Booking...' : '✅ Confirm'}</button>}
              <button disabled={busyId === l.id} onClick={() => cancelLink(l)} style={btn('#dfe6e9', '#2d3436')}>Cancel</button>
            </div>
          )}
        </div>
        {l.chosen.length > 0 && <div style={{ fontSize: '14px', marginTop: '4px' }}>🕒 {l.chosen.map((c) => c.label).join(' · ')} <span style={{ color: '#636e72' }}>({l.timeZone.replace(/_/g, ' ')})</span></div>}
        {l.note && <div style={{ fontSize: '14px', marginTop: '4px' }}>📝 {l.note}</div>}
        {l.teacherHoursOld && (l.status === 'sent' || l.status === 'chosen') && <div style={{ fontSize: '12px', color: '#d35400', marginTop: '4px' }}>⚠️ {l.teacherName} has not confirmed their hours this week: the free times may be old.</div>}
        {l.status === 'confirmed' && l.result && <div style={{ fontSize: '12px', color: '#636e72', marginTop: '4px' }}>{l.result}</div>}
      </div>
    );
  };

  return (
    <div style={{ background: '#f5f3ff', border: '1px solid #d6cffd', borderRadius: '10px', padding: '12px', margin: '0 0 16px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px', flexWrap: 'wrap' }}>
        <strong>📅 Schedule links{open.length ? ` (${open.length} open)` : ''}</strong>
        <div style={{ display: 'flex', gap: '6px' }}>
          {closed.length > 0 && <button onClick={() => setShowDone(!showDone)} style={btn('#dfe6e9', '#2d3436')}>{showDone ? 'Hide done' : `Show done (${closed.length})`}</button>}
          <button onClick={load} style={btn('#a29bfe')}>↻ Refresh</button>
        </div>
      </div>
      {!open.length && <div style={{ fontSize: '13px', color: '#636e72' }}>No open links. Send one from 🎓 Enroll (Enrollments) or from a student's profile (Manage Users).</div>}
      {open.map(row)}
      {showDone && closed.map(row)}
    </div>
  );
}
