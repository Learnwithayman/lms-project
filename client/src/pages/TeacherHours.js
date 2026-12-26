import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

// 🗓️ ITEM 16 (10 Dec 2026): teacher hours week view (admin, read only)
// One section per day; inside it one bar per teacher, in Cairo time: light = free hours (My Schedule),
// dark = booked classes, red = a class outside their hours. A red list at the top names who has not confirmed
// their hours this week. Previous / next week. Nothing here changes anything.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';

const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '6px', padding: '8px 14px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' });
const box = { background: 'white', borderRadius: '10px', padding: '14px', marginBottom: '14px', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' };
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const dayName = (day, opts) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
const hm = (min) => { const h = Math.floor(min / 60) % 24; const m = min % 60; return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`; };
const hours = (min) => { const h = Math.round((min / 60) * 10) / 10; return `${h} h`; };

const FREE = '#c8f2e6';
const CLASS = '#0c7d63';
const OUTSIDE = '#d63031';

export default function TeacherHours() {
  const navigate = useNavigate();
  const [week, setWeek] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // 🔗 Row 51 (26 Dec): each teacher's "free spots" links (view only), "teacherId|minutes" → url
  const [links, setLinks] = useState({});
  const [copied, setCopied] = useState('');
  const [linkBusy, setLinkBusy] = useState('');

  const load = async (w) => {
    setBusy(true);
    setError('');
    try {
      const res = await axios.get(`${API_URL}/api/admin/teacher-hours`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, params: w ? { week: w } : {} });
      setData(res.data);
      setWeek(res.data.week);
    } catch (e) {
      if (e.response && e.response.status === 401) { navigate('/'); return; }
      setError((e.response && e.response.data && e.response.data.message) || 'Could not load the teacher hours.');
    }
    setBusy(false);
  };
  useEffect(() => { load(''); loadLinks(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 🔗 Row 51: the links already made, so a click can copy at once
  const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
  const loadLinks = async () => {
    try {
      const res = await axios.get(`${API_URL}/api/free-times/links`, authHeader());
      const map = {};
      (res.data.links || []).forEach((l) => { map[`${l.teacherId}|${l.minutes}`] = l.url; });
      setLinks(map);
    } catch (e) { /* the buttons make the link on the first click */ }
  };
  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
  };
  const copyLink = async (t, minutes, renew) => {
    const id = `${t.id}|${minutes}`;
    const length = minutes === 60 ? '1-hour' : '30-minute';
    if (renew && !window.confirm(`Make a NEW ${length} link for ${t.name}?\n\nThe old link stops working: families who have it will see "no longer in use".`)) return;
    let url = renew ? '' : links[id];
    if (!url) {
      setLinkBusy(id);
      try {
        const res = await axios.post(`${API_URL}/api/free-times/links`, { teacherId: t.id, minutes, renew: Boolean(renew) }, authHeader());
        url = res.data.url;
        setLinks((m) => ({ ...m, [id]: url }));
      } catch (e) {
        setLinkBusy('');
        alert(`❌ ${(e.response && e.response.data && e.response.data.message) || 'The link could not be made. Please try again.'}`);
        return;
      }
      setLinkBusy('');
    }
    if (await copyText(url)) {
      setCopied(id);
      setTimeout(() => setCopied((c) => (c === id ? '' : c)), 2500);
    } else {
      window.prompt(`The ${length} spots link for ${t.name} (copy it):`, url);
    }
  };

  // the hour range shown: from the earliest free hour / class of the week to the latest (at least 8 AM to midnight)
  let lo = 8 * 60;
  let hi = 24 * 60;
  if (data) {
    data.teachers.forEach((t) => t.days.forEach((d) => {
      [...d.free, ...d.classes.map((c) => [c.start, c.end])].forEach(([s, e]) => { lo = Math.min(lo, s); hi = Math.max(hi, e); });
    }));
    lo = Math.floor(lo / 60) * 60;
    hi = Math.ceil(hi / 60) * 60;
  }
  const span = hi - lo;
  const pct = (min) => `${((min - lo) / span) * 100}%`;
  const ticks = [];
  for (let m = lo; m <= hi; m += (span > 14 * 60 ? 180 : 120)) ticks.push(m);

  const bar = (d) => (
    <div style={{ position: 'relative', height: '26px', background: d.blocked ? 'repeating-linear-gradient(45deg,#f1f2f6,#f1f2f6 6px,#e4e6eb 6px,#e4e6eb 12px)' : '#f5f6f8', borderRadius: '5px', overflow: 'hidden' }}>
      {ticks.map((m) => <div key={m} style={{ position: 'absolute', left: pct(m), top: 0, bottom: 0, width: '1px', background: '#e1e4e8' }} />)}
      {d.free.map(([s, e]) => (
        <div key={`f${s}`} title={`Free ${hm(s)} – ${hm(e)}`} style={{ position: 'absolute', left: pct(s), width: `calc(${pct(e)} - ${pct(s)})`, top: '3px', bottom: '3px', background: FREE, borderRadius: '4px' }} />
      ))}
      {d.classes.map((c) => (
        <div key={`c${c.start}${c.title}`} title={`${c.title}: ${hm(c.start)} – ${hm(c.end)}${c.outside ? ' (outside their hours!)' : ''}`}
          style={{ position: 'absolute', left: pct(c.start), width: `calc(${pct(c.end)} - ${pct(c.start)} - 2px)`, marginLeft: '1px', top: '3px', bottom: '3px', background: c.outside ? OUTSIDE : CLASS, borderRadius: '4px', color: 'white', fontSize: '11px', lineHeight: '20px', paddingLeft: '4px', overflow: 'hidden', whiteSpace: 'nowrap', boxSizing: 'border-box' }}>
          {c.title}
        </div>
      ))}
      {d.blocked && <div style={{ position: 'absolute', left: '8px', top: 0, lineHeight: '26px', fontSize: '12px', color: '#636e72', fontWeight: 'bold' }}>Day off</div>}
    </div>
  );

  return (
    <div style={{ padding: '16px', maxWidth: '1100px', margin: '0 auto', fontFamily: 'Segoe UI, Arial, sans-serif', color: '#2d3436' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
        <h1 style={{ margin: 0 }}>🗓️ Teacher hours</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button onClick={() => load(week)} style={btn('#3498db')}>🔄 Refresh</button>
          <button onClick={() => navigate('/admin')} style={btn('#636e72')}>⬅ Back to dashboard</button>
        </div>
      </div>
      <p style={{ marginTop: 0, color: '#636e72', fontSize: '14px' }}>
        Each teacher's hours from <b>My Schedule</b> and their classes on Google Calendar, in <b>Cairo time</b>. Read only: nothing here changes anything.
      </p>

      <div style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
        <button disabled={busy || !week} onClick={() => load(addDays(week, -7))} style={btn('#dfe6e9', '#2d3436')}>◀ Previous week</button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 'bold', fontSize: '17px' }}>{week ? `${dayName(week, { month: 'short', day: 'numeric' })} – ${dayName(addDays(week, 6), { month: 'short', day: 'numeric', year: 'numeric' })}` : '...'}</div>
          {data && !data.thisWeek && <button onClick={() => load('')} style={{ ...btn('transparent', '#0984e3'), padding: '2px 6px', fontSize: '13px' }}>Back to this week</button>}
          {data && data.thisWeek && <div style={{ fontSize: '13px', color: '#00b894', fontWeight: 'bold' }}>This week</div>}
        </div>
        <button disabled={busy || !week} onClick={() => load(addDays(week, 7))} style={btn('#dfe6e9', '#2d3436')}>Next week ▶</button>
      </div>

      {error && <div style={{ ...box, color: '#c0392b', fontWeight: 'bold' }}>⚠️ {error}</div>}
      {!data && !error && <div style={box}>Loading...</div>}

      {data && (
        <>
          {data.notConfirmed.length > 0 && (
            <div style={{ ...box, background: '#fff0f0', border: '1px solid #f5b7b1' }}>
              <div style={{ fontWeight: 'bold', color: '#c0392b', marginBottom: '4px' }}>⚠️ Not confirmed this week ({data.notConfirmed.length})</div>
              <div style={{ fontSize: '14px' }}>
                {data.notConfirmed.map((t) => `${t.name}${t.confirmedAt ? ` (last ${new Date(t.confirmedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})` : ' (never)'}`).join(' · ')}
              </div>
              <div style={{ fontSize: '12px', color: '#636e72', marginTop: '4px' }}>Their free times may be old: families and the website still see them.</div>
            </div>
          )}

          <div style={{ ...box, display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '13px', alignItems: 'center' }}>
            <span><span style={{ display: 'inline-block', width: '14px', height: '14px', background: FREE, borderRadius: '3px', verticalAlign: 'middle', marginRight: '5px' }} />Free hours</span>
            <span><span style={{ display: 'inline-block', width: '14px', height: '14px', background: CLASS, borderRadius: '3px', verticalAlign: 'middle', marginRight: '5px' }} />Booked class</span>
            <span><span style={{ display: 'inline-block', width: '14px', height: '14px', background: OUTSIDE, borderRadius: '3px', verticalAlign: 'middle', marginRight: '5px' }} />Class outside their hours</span>
            <span style={{ color: '#636e72' }}>Point at a bar to see the times.</span>
          </div>

          <div style={box}>
            <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>Week totals</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {data.teachers.map((t) => (
                <div key={t.id} style={{ background: '#f5f6f8', borderRadius: '6px', padding: '6px 10px', fontSize: '13px' }}>
                  <b>{t.name}</b>{!t.confirmed && !t.noHours ? ' ⚠️' : ''} · free {hours(t.freeMin)} · classes {hours(t.classMin)}
                </div>
              ))}
            </div>
            {data.noHours.length > 0 && <div style={{ fontSize: '12px', color: '#636e72', marginTop: '8px' }}>No hours set and no classes this week: {data.noHours.join(', ')}</div>}
          </div>

          {/* 🔗 Row 51 (26 Dec): a link that shows a teacher's free spots (view only, never expires), to send to families */}
          <div style={box}>
            <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>🔗 Free spots links</div>
            <div style={{ fontSize: '13px', color: '#636e72', marginBottom: '8px' }}>
              A click copies the link: it shows that teacher's free times for the next 2 weeks, in the family's own time zone (with Cairo time).
              View only: nothing is booked. The link never expires; <b>New link</b> stops the old one.
            </div>
            <div style={{ display: 'grid', gap: '6px' }}>
              {data.teachers.map((t) => (
                <div key={t.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                  <span style={{ fontSize: '13px', fontWeight: 'bold', minWidth: '130px' }}>{t.name}</span>
                  {[30, 60].map((m) => {
                    const id = `${t.id}|${m}`;
                    return (
                      <React.Fragment key={m}>
                        <button onClick={() => copyLink(t, m, false)} disabled={linkBusy === id} style={{ ...btn(copied === id ? '#00b894' : '#0984e3'), padding: '6px 10px', fontSize: '13px' }}>
                          {copied === id ? '✅ Copied' : linkBusy === id ? '...' : `📋 ${m === 60 ? '1-hour' : '30-minute'} spots for ${t.name}`}
                        </button>
                        {links[id] && <a href={links[id]} target="_blank" rel="noopener noreferrer" style={{ fontSize: '12px', color: '#0984e3' }}>open</a>}
                        {links[id] && <button onClick={() => copyLink(t, m, true)} disabled={linkBusy === id} title="Make a new link; the old one stops working" style={{ ...btn('transparent', '#636e72'), padding: '2px 6px', fontSize: '12px', textDecoration: 'underline' }}>New link</button>}
                      </React.Fragment>
                    );
                  })}
                </div>
              ))}
            </div>
            {!data.teachers.length && <div style={{ color: '#636e72', fontSize: '13px' }}>No teacher has hours set.</div>}
          </div>

          {data.days.map((day, i) => (
            <div key={day} style={{ ...box, border: day === data.today ? '2px solid #00b894' : 'none' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '8px' }}>
                <span style={{ fontWeight: 'bold', fontSize: '16px' }}>{dayName(day, { weekday: 'long' })}</span>
                <span style={{ color: '#636e72', fontSize: '13px' }}>{dayName(day, { month: 'short', day: 'numeric' })}{day === data.today ? ' · today' : ''}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 150px) 1fr', gap: '6px 10px', alignItems: 'center' }}>
                <div />
                <div style={{ position: 'relative', height: '14px', fontSize: '11px', color: '#95a5a6' }}>
                  {ticks.map((m) => <span key={m} style={{ position: 'absolute', left: pct(m), transform: m === lo ? 'none' : m === hi ? 'translateX(-100%)' : 'translateX(-50%)', whiteSpace: 'nowrap' }}>{hm(m)}</span>)}
                </div>
                {data.teachers.map((t) => (
                  <React.Fragment key={t.id}>
                    <div style={{ fontSize: '13px', fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: !t.confirmed && !t.noHours ? '#c0392b' : '#2d3436' }} title={t.name}>
                      {t.name}{!t.confirmed && !t.noHours ? ' ⚠️' : ''}
                    </div>
                    {bar(t.days[i])}
                  </React.Fragment>
                ))}
              </div>
              {!data.teachers.length && <div style={{ color: '#636e72', fontSize: '13px' }}>No teacher has hours set.</div>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
