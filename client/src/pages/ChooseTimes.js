import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

// 📅 ITEM 21 (9 Dec 2026): "Choose your weekly times"
// The family opens their personal link from WhatsApp (…/choose-times?k=…). The link signs the student in (a normal
// LMS login) and shows the teacher's free weekly times in the family's own time zone. They pick exactly the number
// of classes the admin set (or write a note), and the admin confirms on WhatsApp.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';

const page = { minHeight: '100vh', background: '#f1f2f6', padding: '24px 14px', boxSizing: 'border-box', fontFamily: 'Segoe UI, Arial, sans-serif', color: '#2d3436' };
const card = { maxWidth: '720px', margin: '0 auto 16px auto', background: 'white', borderRadius: '14px', padding: '22px', boxShadow: '0 6px 20px rgba(0,0,0,0.05)' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '8px', padding: '12px 18px', fontWeight: 'bold', fontSize: '15px', cursor: 'pointer' });

function ChooseTimes() {
  const navigate = useNavigate();
  const key = new URLSearchParams(window.location.search).get('k') || '';
  const [link, setLink] = useState(null);
  const [days, setDays] = useState(null);
  const [picked, setPicked] = useState([]);
  const [note, setNote] = useState('');
  const [noneSuit, setNoneSuit] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [editing, setEditing] = useState(false);

  const errText = (e) => (e && e.response && e.response.data && e.response.data.message) || 'Something went wrong. Please try again in a minute.';

  const loadTimes = async () => {
    setDays(null);
    try {
      const res = await axios.get(`${API_URL}/api/schedule-links/times`, { params: { k: key } });
      setDays(res.data.days || []);
    } catch (e) {
      setError(errText(e));
    }
  };

  useEffect(() => {
    if (!key) { setError('This link is not complete. Please open it again from WhatsApp.'); return; }
    (async () => {
      try {
        const res = await axios.get(`${API_URL}/api/schedule-links/open`, { params: { k: key } });
        // the link signs the student in, like the normal login
        localStorage.setItem('token', res.data.user.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        setLink(res.data.link);
        if (res.data.link.status === 'sent') { setEditing(true); loadTimes(); }
      } catch (e) {
        setError(errText(e));
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const isPicked = (weekday, time) => picked.some((p) => p.weekday === weekday && p.time === time);
  const toggle = (weekday, time) => {
    setError('');
    setNoneSuit(false);
    if (isPicked(weekday, time)) return setPicked(picked.filter((p) => !(p.weekday === weekday && p.time === time)));
    if (link && picked.length >= link.perWeek) {
      if (link.perWeek === 1) return setPicked([{ weekday, time }]);
      return setError(`You already chose ${link.perWeek} times. Tap one of them to remove it first.`);
    }
    return setPicked([...picked, { weekday, time }]);
  };
  const labelOf = (p) => {
    const d = (days || []).find((x) => x.weekday === p.weekday);
    const t = d && d.times.find((x) => x.time === p.time);
    return `${d ? d.name : ''} ${t ? t.label : p.time}`;
  };

  const submit = async () => {
    if (!noneSuit && picked.length !== link.perWeek) return setError(`Please choose ${link.perWeek} time${link.perWeek === 1 ? '' : 's'}.`);
    if (noneSuit && !note.trim()) return setError('Please write which days and times would suit you.');
    setBusy(true);
    setError('');
    try {
      const res = await axios.post(`${API_URL}/api/schedule-links/choose`, { k: key, slots: noneSuit ? [] : picked, note: note.trim() });
      setLink(res.data.link);
      setDone(res.data.message);
      setEditing(false);
    } catch (e) {
      setError(errText(e));
      if (e && e.response && e.response.status === 409) { setPicked([]); loadTimes(); }
    }
    setBusy(false);
  };

  const zone = link ? link.timeZone.replace(/_/g, ' ') : '';
  const header = (
    <div style={{ ...card, textAlign: 'center', borderTop: '5px solid #6c5ce7' }}>
      <img src="/logo512.png" alt="Learn With Ayman" style={{ width: '70px', height: '70px', objectFit: 'contain' }} />
      <h1 style={{ margin: '8px 0 4px 0', fontSize: '24px' }}>📅 Choose your weekly times</h1>
      {link && <p style={{ margin: 0, color: '#636e72' }}>Assalamu alaikum, <strong>{link.studentName}</strong>! 🌙</p>}
    </div>
  );

  if (!link) {
    return (
      <div style={page}>
        {header}
        <div style={card}>
          {error ? (
            <>
              <p style={{ color: '#c0392b', fontWeight: 'bold', margin: '0 0 14px 0' }}>⚠️ {error}</p>
              <button onClick={() => navigate('/')} style={btn('#0984e3')}>Go to the login page</button>
            </>
          ) : <p style={{ margin: 0 }}>Opening your link...</p>}
        </div>
      </div>
    );
  }

  return (
    <div style={page}>
      {header}

      {!editing ? (
        <div style={card}>
          {link.status === 'confirmed' ? (
            <p style={{ margin: '0 0 14px 0', fontSize: '16px' }}>✅ Your weekly classes with <strong>{link.teacherName}</strong> are booked. You can see them on your dashboard.</p>
          ) : (
            <>
              <p style={{ margin: '0 0 10px 0', fontSize: '16px' }}>{done || 'We received your choice. We will confirm on WhatsApp very soon.'}</p>
              {link.chosen.length > 0 && (
                <div style={{ background: '#f5f3ff', borderRadius: '8px', padding: '12px', marginBottom: '12px' }}>
                  <strong>Your times ({zone} time, {link.minutes} min):</strong>
                  {link.chosen.map((c) => <div key={`${c.weekday}${c.time}`}>• {c.label}</div>)}
                </div>
              )}
              {link.note && <p style={{ margin: '0 0 12px 0', color: '#636e72' }}>📝 {link.note}</p>}
            </>
          )}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button onClick={() => navigate('/dashboard')} style={btn('#6c5ce7')}>🏠 Go to my dashboard</button>
            {link.status === 'chosen' && <button onClick={() => { setEditing(true); setPicked([]); setDone(''); loadTimes(); }} style={btn('#dfe6e9', '#2d3436')}>✏️ Change my times</button>}
          </div>
          <p style={{ margin: '14px 0 0 0', fontSize: '13px', color: '#636e72' }}>🎓 New here? Your dashboard has short <strong>How-to videos</strong>.</p>
        </div>
      ) : (
        <>
          <div style={card}>
            <p style={{ margin: '0 0 6px 0', fontSize: '16px' }}>
              👩‍🏫 Your teacher: <strong>{link.teacherName}</strong>
            </p>
            <p style={{ margin: 0, fontSize: '16px' }}>
              Please choose <strong>{link.perWeek}</strong> weekly class{link.perWeek === 1 ? '' : 'es'} of <strong>{link.minutes} minutes</strong>.
              The class will be at the same time every week.
            </p>
            <p style={{ margin: '8px 0 0 0', fontSize: '13px', color: '#636e72' }}>🌍 Times are shown in your time zone: <strong>{zone}</strong>.</p>
          </div>

          <div style={card}>
            {days === null ? <p style={{ margin: 0 }}>Loading {link.teacherName}'s free times...</p>
              : days.length === 0 ? <p style={{ margin: 0, color: '#d35400', fontWeight: 'bold' }}>No free weekly times right now. Please write us a note below, and we will help you. 🌿</p>
              : days.map((d) => (
                <div key={d.weekday} style={{ marginBottom: '14px' }}>
                  <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>Every {d.name}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {d.times.map((t) => {
                      const on = isPicked(d.weekday, t.time);
                      return (
                        <button key={t.time} type="button" onClick={() => toggle(d.weekday, t.time)} disabled={busy}
                          style={{ padding: '8px 12px', borderRadius: '8px', border: on ? '2px solid #6c5ce7' : '1px solid #dfe6e9', backgroundColor: on ? '#f1efff' : 'white', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', color: '#2d3436' }}>
                          {on ? '✅ ' : ''}{t.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>

          <div style={card}>
            <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>Your choice ({picked.length} of {link.perWeek})</div>
            {picked.length ? picked.map((p) => <div key={`${p.weekday}${p.time}`}>• Every {labelOf(p)}</div>) : <div style={{ color: '#b2bec3' }}>Tap the times you want above.</div>}
            <label style={{ display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-start', marginTop: '14px', cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 'auto', margin: 0, flex: '0 0 auto' }} checked={noneSuit} onChange={(e) => { setNoneSuit(e.target.checked); if (e.target.checked) setPicked([]); setError(''); }} />
              None of these times suit us
            </label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500}
              placeholder={noneSuit ? 'Which days and times would suit you? (your time zone)' : 'A note for us (optional)'}
              style={{ width: '100%', boxSizing: 'border-box', marginTop: '10px', padding: '10px', borderRadius: '8px', border: '1px solid #dfe6e9', fontFamily: 'inherit', fontSize: '14px' }} />
            {error && <p style={{ color: '#c0392b', fontWeight: 'bold', margin: '10px 0 0 0' }}>⚠️ {error}</p>}
            <button onClick={submit} disabled={busy} style={{ ...btn(busy ? '#b2bec3' : '#00b894'), width: '100%', marginTop: '14px' }}>
              {busy ? 'Sending...' : noneSuit ? '📝 Send my note' : `✅ Send my ${link.perWeek === 1 ? 'time' : 'times'}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default ChooseTimes;
