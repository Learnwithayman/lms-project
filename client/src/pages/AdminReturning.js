import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import '../App.css';

// 🔙 ITEM 39 (18 Dec 2026): the Returning students page.
//
// Every student on a Full pause or Away, and every pause planned ahead, with the return date in front of the
// name and the days left (Cairo days). Soonest first. Colours: late red, within 7 days orange, later green,
// no date grey. 3 days before a return the admin group gets a WhatsApp heads-up by itself (pauseCrons), and
// on the day the usual "Student Return Today". "Open" goes to the student in Manage Users (pause, reactivate).
// Nothing on this page sends a message.

const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';

const box = { backgroundColor: 'white', borderRadius: '10px', padding: '16px', marginBottom: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ padding: '8px 14px', backgroundColor: bg, color, border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px', width: 'auto' });

const colourOf = (d) => (d === null ? '#b2bec3' : d < 0 ? '#d63031' : d <= 7 ? '#e17055' : '#00b894');
const leftText = (d) => {
  if (d === null) return 'No return date';
  if (d === 0) return 'Returns today';
  if (d === 1) return 'Tomorrow';
  if (d > 1) return `In ${d} days`;
  return d === -1 ? '1 day late' : `${-d} days late`;
};
const fmtDay = (iso) => {
  if (!iso) return '';
  try { return new Date(iso).toLocaleDateString(undefined, { timeZone: 'UTC', dateStyle: 'medium' }); } catch (e) { return ''; }
};
const kindText = (s) => `${s.planned ? '📅 Planned: ' : ''}${s.kind === 'full' ? '⏸️ Full pause' : '🧳 Away'}`;

function AdminReturning() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API_URL}/api/users/returning`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      setStudents(res.data.students || []);
    } catch (e) {
      setError(e.response?.data?.message || 'The returning students could not be loaded.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const count = (fn) => students.filter(fn).length;
  const CountBox = ({ title, value, colour }) => (
    <div style={{ ...box, marginBottom: 0, flex: '1 1 130px', borderTop: `4px solid ${colour}`, textAlign: 'center', padding: '12px' }}>
      <div style={{ fontSize: '26px', fontWeight: 'bold' }}>{value || 0}</div>
      <div style={{ fontSize: '12px', color: '#636e72', fontWeight: 'bold' }}>{title}</div>
    </div>
  );

  return (
    <div style={{ padding: '16px', maxWidth: '980px', margin: '0 auto', fontFamily: 'Segoe UI, Arial, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
        <h1 style={{ margin: 0, color: '#2d3436' }}>🔙 Returning students</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button onClick={load} style={btn('#3498db')}>🔄 Refresh</button>
          <button onClick={() => navigate('/admin')} style={btn('#636e72')}>⬅ Back to dashboard</button>
        </div>
      </div>
      <p style={{ marginTop: 0, color: '#636e72', fontSize: '14px' }}>
        Every student on a pause or away, and pauses planned ahead, soonest return first. <b>3 days before</b> a return the admin
        group gets a WhatsApp heads-up, and on the day "Student Return Today". To change a date or reactivate, press <b>Open</b>.
      </p>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <CountBox title="Late" value={count((s) => s.daysLeft !== null && s.daysLeft < 0)} colour="#d63031" />
        <CountBox title="Within 7 days" value={count((s) => s.daysLeft !== null && s.daysLeft >= 0 && s.daysLeft <= 7)} colour="#e17055" />
        <CountBox title="Later" value={count((s) => s.daysLeft !== null && s.daysLeft > 7)} colour="#00b894" />
        <CountBox title="No date" value={count((s) => s.daysLeft === null)} colour="#b2bec3" />
      </div>

      {error && <div style={{ ...box, borderLeft: '4px solid #d63031', color: '#d63031', fontWeight: 'bold' }}>{error}</div>}
      {loading && <div style={box}>Loading…</div>}
      {!loading && !error && !students.length && <div style={{ ...box, textAlign: 'center', color: '#636e72' }}>No student is paused or away right now.</div>}

      {!loading && students.map((s) => {
        const colour = colourOf(s.daysLeft);
        return (
          <div key={s._id} style={{ ...box, borderLeft: `5px solid ${colour}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ minWidth: '220px' }}>
              <div style={{ fontWeight: 'bold', fontSize: '16px' }}>{s.name}</div>
              <div style={{ fontSize: '13px', color: '#636e72', marginTop: '3px' }}>
                {kindText(s)}{s.since ? ` · ${s.planned ? 'from' : 'since'} ${fmtDay(s.since)}` : ''}
                {s.savedClasses !== null && s.savedClasses !== undefined ? ` · 🎒 ${s.savedClasses} saved class(es)` : ''}
              </div>
              {(s.soonAlertSentAt || s.adminAlertSentAt) && (
                <div style={{ fontSize: '12px', color: '#00b894', marginTop: '3px' }}>
                  ✅ {s.adminAlertSentAt ? '"Student Return Today" sent to the admin group' : '3-day heads-up sent to the admin group'}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '15px', fontWeight: 'bold' }}>📅 {s.returnText || 'Not known yet'}{s.precision === 'month' ? ' (month only)' : ''}</div>
                <div style={{ display: 'inline-block', marginTop: '4px', backgroundColor: colour, color: 'white', borderRadius: '999px', padding: '3px 11px', fontSize: '12px', fontWeight: 'bold' }}>{leftText(s.daysLeft)}</div>
              </div>
              <button onClick={() => navigate(`/users?open=${s._id}`)} style={btn('#0984e3')}>👤 Open</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default AdminReturning;
