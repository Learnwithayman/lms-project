import React, { useEffect, useState } from 'react';
import axios from 'axios';

// ==========================================
// 🕒 ITEM 54 (28 Dec 2026): THE FAMILY CHANGES A CLASS TIME THEMSELVES
// ==========================================
// Ayman: "make it just easy to use". Two clear choices:
//   🕒 Change this class time       → ONE class moves (earlier or later, within 7 days), the others stay
//   🔁 Change my weekly times (every week) → one weekly class moves for good, from the week they choose
// Only the teacher's free times are offered; the change happens at once (no admin approval) and the teacher is told.
// Families see their own time only (no Cairo time). The admin uses the weekly one from the Manage window (admin).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

const overlay = { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '14px' };
const card = { backgroundColor: 'white', padding: '22px', borderRadius: '14px', width: '560px', maxWidth: '100%', maxHeight: '92vh', overflowY: 'auto', color: '#2d3436', boxSizing: 'border-box' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '8px', padding: '10px 16px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' });
const chip = (on) => ({ padding: '8px 12px', borderRadius: '8px', border: on ? '2px solid #0984e3' : '1px solid #dfe6e9', backgroundColor: on ? '#e8f4fd' : 'white', color: '#2d3436', fontWeight: on ? 'bold' : 'normal', cursor: 'pointer', fontSize: '14px' });
const note = { fontSize: '13px', color: '#636e72', margin: '6px 0 14px 0', lineHeight: 1.5 };

const dayLabel = (d, tz) => new Date(d).toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'short', day: 'numeric' });
const timeLabel = (d, tz) => new Date(d).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
const fullLabel = (d, tz) => `${dayLabel(d, tz)}, ${timeLabel(d, tz)}`;
const zoneName = (tz) => String(tz || '').split('/').pop().replace(/_/g, ' ');
const errOf = (e, fallback) => e?.response?.data?.message || fallback;

function Header({ title, onClose }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
      <h2 style={{ margin: 0, fontSize: '20px' }}>{title}</h2>
      <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>✖</button>
    </div>
  );
}

// ---------- 🕒 ONE class ----------
export function ChangeClassTime({ cls, onClose, onDone, onPostpone }) {
  const [info, setInfo] = useState(null);
  const [childId, setChildId] = useState('');
  const [choices, setChoices] = useState([]);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (studentId) => {
    setInfo(null); setPicked('');
    try {
      const q = new URLSearchParams({ eventId: cls.id, ...(studentId ? { studentId } : {}) });
      const res = await axios.get(`${API_URL}/api/schedule/change-time/options?${q}`, auth());
      setInfo(res.data);
    } catch (e) {
      if (e?.response?.status === 409 && e.response.data?.choices?.length) { setChoices(e.response.data.choices); setInfo({ choose: true }); return; }
      setInfo({ error: errOf(e, 'Could not load the free times.') });
    }
  };
  useEffect(() => { load(''); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      const res = await axios.post(`${API_URL}/api/schedule/change-time`, { eventId: cls.id, start: picked, ...(childId ? { studentId: childId } : {}) }, auth());
      alert(`✅ ${res.data.message}`);
      onDone && onDone();
    } catch (e) {
      alert(`❌ ${errOf(e, 'Could not change the time.')}`);
      if (e?.response?.status === 409) load(childId);
    } finally { setBusy(false); }
  };

  const tz = info?.timeZone;
  const groups = {};
  (info?.slots || []).forEach((s) => { const k = dayLabel(s, tz); (groups[k] = groups[k] || []).push(s); });

  return (
    <div style={overlay}>
      <div style={card}>
        <Header title="🕒 Change class time" onClose={onClose} />
        <p style={note}><strong>Only this one class</strong> moves. Your other classes stay the same.<br />Pick a free time of your teacher, earlier or later.</p>

        {!info && <p>Loading free times...</p>}
        {info?.error && <p style={{ color: '#d63031' }}>{info.error}</p>}
        {info?.choose && (
          <div style={{ marginBottom: '12px' }}>
            <strong>Which child is this class for?</strong>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
              {choices.map((c) => <button key={c.id} type="button" onClick={() => { setChildId(c.id); load(c.id); }} style={chip(false)}>{c.name}</button>)}
            </div>
          </div>
        )}

        {info?.slots && (
          <>
            <div style={{ backgroundColor: '#f5f6fa', borderRadius: '8px', padding: '10px 12px', fontSize: '14px', marginBottom: '12px' }}>
              Now: <strong>{fullLabel(info.start, tz)}</strong> · {info.minutes} min · {info.teacherName}
              <div style={{ fontSize: '12px', color: '#636e72', marginTop: '3px' }}>Times are in your time ({zoneName(tz)}).</div>
            </div>
            {info.slots.length === 0 && <p style={{ color: '#d35400' }}>Your teacher has no free time near this class. You can choose the new time later instead (below).</p>}
            <div style={{ maxHeight: '320px', overflowY: 'auto' }}>
              {Object.entries(groups).map(([label, list]) => (
                <div key={label} style={{ marginBottom: '10px' }}>
                  <div style={{ fontWeight: 'bold', fontSize: '14px', marginBottom: '5px' }}>{label}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {list.map((s) => <button key={s} type="button" onClick={() => setPicked(s)} style={chip(picked === s)}>{timeLabel(s, tz)}</button>)}
                  </div>
                </div>
              ))}
            </div>
            <button type="button" disabled={!picked || busy} onClick={save} style={{ ...btn(picked ? '#00b894' : '#b2bec3'), width: '100%', marginTop: '12px', cursor: picked && !busy ? 'pointer' : 'not-allowed' }}>
              {busy ? 'Changing...' : picked ? `✅ Move this class to ${fullLabel(picked, tz)}` : 'Choose a new time above'}
            </button>
          </>
        )}

        {onPostpone && (
          // 🕒 Row 58: the only button for this now lives here, so it is a full button, not a small link
          <div style={{ marginTop: '14px', textAlign: 'center' }}>
            <div style={{ fontSize: '13px', color: '#636e72', marginBottom: '6px' }}>In a rush or no time fits?</div>
            <button type="button" onClick={onPostpone} style={{ ...btn('#6c5ce7'), width: '100%' }}>🗓️ Choose the new time later (makeup credit)</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- 🔁 EVERY week ----------
export function ChangeWeeklyTimes({ admin = false, studentId = '', apiUrl = API_URL, onClose, onDone }) {
  const base = `${apiUrl}/api/schedule/${admin ? 'admin/' : ''}weekly-change`;
  const sid = admin && studentId ? { studentId } : {};
  const [list, setList] = useState(null);
  const [series, setSeries] = useState(null);
  const [from, setFrom] = useState('');
  const [free, setFree] = useState(null);
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  const loadList = async () => {
    setList(null); setSeries(null); setFree(null); setPicked(null);
    try {
      const res = await axios.get(`${base}/options?${new URLSearchParams(sid)}`, auth());
      setList(res.data.weekly || []);
    } catch (e) { setList({ error: errOf(e, 'Could not load the weekly classes.') }); }
  };
  useEffect(() => { loadList(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const loadFree = async (s, f) => {
    setFree(null); setPicked(null);
    try {
      const q = new URLSearchParams({ seriesId: s.seriesId, from: f, ...(admin ? sid : { studentId: s.studentId }) });
      const res = await axios.get(`${base}/free?${q}`, auth());
      setFree(res.data);
    } catch (e) { setFree({ error: errOf(e, 'Could not load the free times.') }); }
  };
  const choose = (s) => {
    setSeries(s); setDone('');
    const f = s.next[0] ? new Date(s.next[0]).toISOString() : '';
    setFrom(f);
    if (f) loadFree(s, f);
  };

  const save = async () => {
    if (!picked || !series) return;
    setBusy(true);
    try {
      const body = { seriesId: series.seriesId, from, weekday: picked.weekday, time: picked.time, studentId: admin ? studentId : series.studentId };
      const res = await axios.post(base, body, auth());
      setDone(res.data.message);
      onDone && onDone();
      loadList();
    } catch (e) {
      alert(`❌ ${errOf(e, 'Could not change the weekly time.')}`);
      if (e?.response?.status === 409) loadFree(series, from);
    } finally { setBusy(false); }
  };

  const tz = series?.timeZone;
  const kids = Array.isArray(list) ? new Set(list.map((s) => s.studentId)).size : 0;
  const byDay = {};
  (free?.times || []).forEach((x) => { const k = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][x.weekday]; (byDay[k] = byDay[k] || []).push(x); });

  return (
    <div style={overlay}>
      <div style={card}>
        <Header title="🔁 Change my weekly times" onClose={onClose} />
        <div style={{ backgroundColor: '#fff8e1', border: '1px solid #fdcb6e', borderRadius: '8px', padding: '10px 12px', fontSize: '14px', margin: '10px 0 14px 0', lineHeight: 1.5 }}>
          ⚠️ This changes the time for <strong>every week</strong>, from the class you choose.{!admin && <><br />To move just one class, close this and press <strong>🕒 Change this class time</strong> on that class.</>}
        </div>
        {done && <p style={{ color: '#00b894', fontWeight: 'bold' }}>✅ {done}</p>}

        {!list && <p>Loading your weekly classes...</p>}
        {list?.error && <p style={{ color: '#d63031' }}>{list.error}</p>}
        {Array.isArray(list) && list.length === 0 && <p style={{ color: '#636e72' }}>No weekly classes found{admin ? ' for this student' : ''}. Please message us on WhatsApp.</p>}

        {Array.isArray(list) && list.length > 0 && (
          <>
            <strong style={{ fontSize: '14px' }}>1. Which weekly class?</strong>
            <div style={{ display: 'grid', gap: '6px', margin: '8px 0 14px 0' }}>
              {list.map((s) => (
                <button key={`${s.studentId}-${s.seriesId}`} type="button" disabled={!s.canChange} onClick={() => choose(s)} style={{ ...chip(series?.seriesId === s.seriesId), textAlign: 'left', opacity: s.canChange ? 1 : 0.5, cursor: s.canChange ? 'pointer' : 'not-allowed' }}>
                  📅 Every <strong>{s.label}</strong> · {s.minutes} min{s.teacherName ? ` · ${s.teacherName}` : ''}{kids > 1 ? ` · ${s.studentName}` : ''}
                  {!s.canChange && <span style={{ fontSize: '12px', color: '#d35400' }}> (can't be changed online now)</span>}
                </button>
              ))}
            </div>
          </>
        )}

        {series && (
          <>
            <strong style={{ fontSize: '14px' }}>2. Starting from which class?</strong>
            <select value={from} onChange={(e) => { setFrom(e.target.value); loadFree(series, e.target.value); }} style={{ width: '100%', padding: '9px', borderRadius: '8px', border: '1px solid #dfe6e9', margin: '8px 0 14px 0', fontSize: '14px' }}>
              {series.next.map((d) => { const v = new Date(d).toISOString(); return <option key={v} value={v}>{fullLabel(d, tz)}{v === new Date(series.next[0]).toISOString() ? ' (the next one)' : ''}</option>; })}
            </select>

            <strong style={{ fontSize: '14px' }}>3. The new time, every week</strong>
            <div style={{ fontSize: '12px', color: '#636e72', margin: '3px 0 8px 0' }}>Times are in {admin ? "the family's" : 'your'} time ({zoneName(tz)}). Only times free every week are shown.</div>
            {!free && <p>Loading free times...</p>}
            {free?.error && <p style={{ color: '#d63031' }}>{free.error}</p>}
            {free?.times && free.times.length === 0 && <p style={{ color: '#d35400' }}>No time is free every week right now. Please message us on WhatsApp.</p>}
            <div style={{ maxHeight: '260px', overflowY: 'auto' }}>
              {Object.entries(byDay).map(([d, times]) => (
                <div key={d} style={{ marginBottom: '10px' }}>
                  <div style={{ fontWeight: 'bold', fontSize: '14px', marginBottom: '5px' }}>{d}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {times.map((x) => <button key={`${x.weekday}-${x.time}`} type="button" onClick={() => setPicked(x)} style={chip(picked && picked.weekday === x.weekday && picked.time === x.time)}>{timeLabel(x.firstStart, tz)}</button>)}
                  </div>
                </div>
              ))}
            </div>
            {picked && <p style={{ fontSize: '13px', margin: '10px 0 0 0' }}>First class at the new time: <strong>{fullLabel(picked.firstStart, tz)}</strong></p>}
            <button type="button" disabled={!picked || busy} onClick={save} style={{ ...btn(picked ? '#00b894' : '#b2bec3'), width: '100%', marginTop: '12px', cursor: picked && !busy ? 'pointer' : 'not-allowed' }}>
              {busy ? 'Changing...' : picked ? `✅ Change to every ${picked.label}` : 'Choose a new time above'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
