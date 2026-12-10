import React, { useEffect, useState } from 'react';
import axios from 'axios';

// 🎁 ITEM 23 (11 Dec 2026): the parent's page of a free-trial link (…/book-trial?k=…).
// No form and no login: the teacher's free times in the parent's own time zone, tap one, Book.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const myZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };

const page = { minHeight: '100vh', background: '#f1f2f6', padding: '24px 14px', boxSizing: 'border-box', fontFamily: 'Segoe UI, Arial, sans-serif', color: '#2d3436' };
const card = { maxWidth: '720px', margin: '0 auto 16px auto', background: 'white', borderRadius: '14px', padding: '22px', boxShadow: '0 6px 20px rgba(0,0,0,0.05)', boxSizing: 'border-box' };

function BookTrial() {
  const key = new URLSearchParams(window.location.search).get('k') || '';
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState(null); // { start, label, day }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const errText = (e) => (e && e.response && e.response.data && e.response.data.message) || 'Something went wrong. Please try again in a minute.';

  const load = async () => {
    try {
      const res = await axios.get(`${API_URL}/api/trial-links/open`, { params: { k: key, tz: myZone() } });
      setData(res.data);
    } catch (e) {
      setError(errText(e));
    }
  };
  useEffect(() => {
    if (!key) { setError('This link is not complete. Please open it again from WhatsApp.'); return; }
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const book = async () => {
    if (!picked || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await axios.post(`${API_URL}/api/trial-links/book`, { k: key, start: picked.start, tz: myZone() });
      setData((d) => ({ ...d, booked: res.data.booked }));
    } catch (e) {
      setError(errText(e));
      setPicked(null);
      load(); // the times may have changed
    }
    setBusy(false);
  };

  const zone = data ? data.timeZone.replace(/_/g, ' ') : '';
  const teacherLine = data && (data.kind === 'teacher' ? data.teacherName : data.kind === 'female' ? 'A female teacher' : 'A male teacher');

  return (
    <div style={page}>
      <div style={{ ...card, textAlign: 'center', borderTop: '5px solid #00b894' }}>
        <img src="/logo512.png" alt="Learn With Ayman" style={{ width: '70px', height: '70px', objectFit: 'contain' }} />
        <h1 style={{ margin: '8px 0 4px 0', fontSize: '24px' }}>🎁 Book your free trial</h1>
        {data && <p style={{ margin: 0, color: '#636e72' }}>Assalamu alaikum! A free class for <strong>{data.childName}</strong> 🌙</p>}
      </div>

      {!data && <div style={card}>{error ? <p style={{ color: '#c0392b', fontWeight: 'bold', margin: 0 }}>⚠️ {error}</p> : <p style={{ margin: 0 }}>Loading the free times...</p>}</div>}

      {data && data.booked && (
        <div style={card}>
          <h2 style={{ margin: '0 0 10px 0', fontSize: '20px', color: '#00866b' }}>✅ The free trial is booked!</h2>
          {data.booked.teacherName && <p style={{ margin: '0 0 6px 0', fontSize: '16px' }}>👤 Teacher: <strong>{data.booked.teacherName}</strong></p>}
          {data.booked.label && <p style={{ margin: '0 0 6px 0', fontSize: '16px' }}>🗓️ <strong>{data.booked.label}</strong> ({zone} time)</p>}
          <p style={{ margin: '0 0 6px 0', fontSize: '16px' }}>⏱️ {data.durationMinutes} minutes</p>
          <p style={{ margin: '12px 0 0 0', color: '#636e72' }}>The details are on their way to you on WhatsApp. We will send the joining link before the class, Insha'Allah.</p>
        </div>
      )}

      {data && !data.booked && (
        <>
          <div style={card}>
            <p style={{ margin: '0 0 6px 0', fontSize: '16px' }}>👤 Teacher: <strong>{teacherLine}</strong></p>
            <p style={{ margin: 0, fontSize: '16px' }}>⏱️ {data.durationMinutes} minutes, free. Please tap the time you like.</p>
            <p style={{ margin: '8px 0 0 0', fontSize: '13px', color: '#636e72' }}>🌍 Times are shown in your time zone: <strong>{zone}</strong>.</p>
          </div>

          <div style={card}>
            {data.days.length === 0 && <p style={{ margin: 0, color: '#d35400', fontWeight: 'bold' }}>There are no free times right now. Please message us on WhatsApp and we will arrange it with you. 🌿</p>}
            {data.days.map((d) => (
              <div key={d.day} style={{ marginBottom: '14px' }}>
                <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{d.label}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {d.times.map((t) => {
                    const on = picked && picked.start === t.start;
                    return (
                      <button key={t.start} type="button" disabled={busy} onClick={() => { setError(''); setPicked({ ...t, day: d.label }); }}
                        style={{ width: 'auto', padding: '8px 12px', borderRadius: '8px', border: on ? '2px solid #00b894' : '1px solid #dfe6e9', backgroundColor: on ? '#e6fbf5' : 'white', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', color: '#2d3436' }}>
                        {on ? '✅ ' : ''}{t.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {error && !picked && <p style={{ color: '#c0392b', fontWeight: 'bold', margin: '10px 0 0 0' }}>⚠️ {error}</p>}
          </div>

          {picked && (
            <div style={{ ...card, position: 'sticky', bottom: '10px', border: '2px solid #00b894' }}>
              <div style={{ marginBottom: '10px' }}>Your time: <strong>{picked.day}, {picked.label}</strong></div>
              <button onClick={book} disabled={busy} style={{ width: '100%', backgroundColor: busy ? '#b2bec3' : '#00b894', color: 'white', border: 'none', borderRadius: '8px', padding: '13px 18px', fontWeight: 'bold', fontSize: '16px', cursor: busy ? 'not-allowed' : 'pointer' }}>
                {busy ? 'Booking...' : '✅ Book this time'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default BookTrial;
