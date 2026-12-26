import React, { useEffect, useState } from 'react';
import axios from 'axios';

// 🔗 ROW 51 (26 Dec 2026): a teacher's free spots (…/free-times?k=…), view only.
// No login, no booking: the teacher's free times for the next 2 weeks, in the visitor's own time zone (they can
// change it), with Cairo time beside each one. Families look before choosing a regular schedule.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const myZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };
const ZONES = [
  ['America/New_York', 'US Eastern (New York)'], ['America/Chicago', 'US Central (Chicago)'], ['America/Denver', 'US Mountain (Denver)'],
  ['America/Los_Angeles', 'US Pacific (Los Angeles)'], ['America/Toronto', 'Canada Eastern (Toronto)'], ['America/Edmonton', 'Canada Mountain (Edmonton)'],
  ['Europe/London', 'UK (London)'], ['Europe/Paris', 'Central Europe (Paris, Berlin)'], ['Europe/Istanbul', 'Turkey (Istanbul)'],
  ['Africa/Cairo', 'Egypt (Cairo)'], ['Asia/Riyadh', 'Saudi Arabia (Riyadh)'], ['Asia/Dubai', 'UAE (Dubai)'],
  ['Asia/Karachi', 'Pakistan (Karachi)'], ['Asia/Kuala_Lumpur', 'Malaysia (Kuala Lumpur)'], ['Australia/Sydney', 'Australia (Sydney)']
];

const page = { minHeight: '100vh', background: '#f1f2f6', padding: '24px 14px', boxSizing: 'border-box', fontFamily: 'Segoe UI, Arial, sans-serif', color: '#2d3436' };
const card = { maxWidth: '720px', margin: '0 auto 16px auto', background: 'white', borderRadius: '14px', padding: '22px', boxShadow: '0 6px 20px rgba(0,0,0,0.05)', boxSizing: 'border-box' };

function FreeTimes() {
  const key = new URLSearchParams(window.location.search).get('k') || '';
  const [zone, setZone] = useState(myZone() || 'America/New_York');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const errText = (e) => (e && e.response && e.response.data && e.response.data.message) || 'Something went wrong. Please try again in a minute.';

  const load = async (tz) => {
    setBusy(true);
    setError('');
    try {
      const res = await axios.get(`${API_URL}/api/free-times/open`, { params: { k: key, tz } });
      setData(res.data);
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  };
  useEffect(() => {
    if (!key) { setError('This link is not complete. Please open it again from WhatsApp.'); return; }
    load(zone);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pickZone = (e) => { setZone(e.target.value); load(e.target.value); };
  const zones = ZONES.some(([z]) => z === zone) ? ZONES : [[zone, `${zone.replace(/_/g, ' ')} (your device)`], ...ZONES];
  const length = data && (data.minutes === 60 ? '1 hour' : `${data.minutes} minutes`);
  const showCairo = data && data.timeZone !== 'Africa/Cairo';

  return (
    <div style={page}>
      <div style={{ ...card, textAlign: 'center', borderTop: '5px solid #00b894' }}>
        <img src="/logo512.png" alt="Learn With Ayman" style={{ width: '70px', height: '70px', objectFit: 'contain' }} />
        <h1 style={{ margin: '8px 0 4px 0', fontSize: '24px' }}>🗓️ Free times{data ? ` with ${data.teacherName}` : ''}</h1>
        {data && <p style={{ margin: 0, color: '#636e72' }}>Assalamu alaikum! These are the times {data.teacherName} is free for a <strong>{length}</strong> class in the next 2 weeks. 🌙</p>}
      </div>

      {!data && <div style={card}>{error ? <p style={{ color: '#c0392b', fontWeight: 'bold', margin: 0 }}>⚠️ {error}</p> : <p style={{ margin: 0 }}>Loading the free times...</p>}</div>}

      {data && (
        <>
          <div style={card}>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: 'bold', marginBottom: '6px' }}>🌍 Your time zone</label>
            <select value={zone} onChange={pickZone} disabled={busy} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #dfe6e9', fontSize: '15px', boxSizing: 'border-box' }}>
              {zones.map(([z, words]) => <option key={z} value={z}>{words}</option>)}
            </select>
            <p style={{ margin: '10px 0 0 0', fontSize: '14px', color: '#636e72' }}>
              Each time is when the class can <b>start</b>.{showCairo ? ' Cairo time is shown in grey.' : ''} To choose your regular class times, message us on WhatsApp with the days and times you like. 🌿
            </p>
            {error && <p style={{ color: '#c0392b', fontWeight: 'bold', margin: '10px 0 0 0' }}>⚠️ {error}</p>}
          </div>

          <div style={{ ...card, opacity: busy ? 0.5 : 1 }}>
            {data.days.length === 0 && <p style={{ margin: 0, color: '#d35400', fontWeight: 'bold' }}>There are no free times in the next 2 weeks right now. Please message us on WhatsApp and we will help you. 🌿</p>}
            {data.days.map((d) => (
              <div key={d.day} style={{ marginBottom: '16px' }}>
                <div style={{ fontWeight: 'bold', marginBottom: '6px', borderBottom: '1px solid #f1f2f6', paddingBottom: '4px' }}>{d.label}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {d.times.map((t) => (
                    <div key={t.start} style={{ padding: '7px 11px', borderRadius: '8px', border: '1px solid #c8f2e6', backgroundColor: '#f0fcf8', fontSize: '14px', textAlign: 'center' }}>
                      <div style={{ fontWeight: 'bold' }}>{t.label}</div>
                      {showCairo && <div style={{ fontSize: '11px', color: '#95a5a6' }}>{t.cairo} Cairo</div>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default FreeTimes;
