import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import LessonViewer from '../components/LessonViewer';

// 🔎 ITEM 47 step 1 (24 Dec 2026): REVIEW MATERIALS (/review), for the lesson reviewers only (Teacher Mariam + the admin).
// - "Start reviewing" runs a timer on the server; lessons (drafts too) open only while it runs; "End review session" stops
//   it and the time is paid by itself. No touch for 10 minutes → "Still reviewing?"; no answer → paused, not counted.
// - Each lesson: "Reviewed" or "Needs a fix" + a note. These marks do not open a lesson to other teachers.
// - The admin also sees every session (and can correct the minutes) and all the notes in one list, with Copy.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';
const imgUrl = (lessonId, token) => (name) => `${API_URL}/api/lessons/${encodeURIComponent(lessonId)}/images/${encodeURIComponent(name)}?t=${encodeURIComponent(token || '')}`;
const PING_MS = 30 * 1000;

const box = { backgroundColor: '#fff', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)', padding: '18px 22px', marginBottom: '18px', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '6px', padding: '9px 16px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' });
const pill = (bg, color) => ({ backgroundColor: bg, color, padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold', whiteSpace: 'nowrap' });
const STATES = {
  waiting: { text: 'Waiting for review', style: pill('#eef1f4', '#4b5563') },
  fix: { text: '🔧 Needs a fix', style: pill('#fff3cd', '#8a6d00') },
  ok: { text: '✅ Reviewed', style: pill('#e3f9ee', '#1e8449') }
};
const timeText = (m) => [Math.floor(m / 60) ? `${Math.floor(m / 60)} h` : '', m % 60 || !m ? `${m % 60} min` : ''].filter(Boolean).join(' ');
const clock = (s) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const day = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const arabic = { fontFamily: "'Traditional Arabic','Amiri',serif", fontWeight: 'normal' };

// The marks of a lesson (an old version's note stays readable)
const Marks = ({ marks }) => (marks || []).map((m, i) => (
  <div key={i} style={{ fontSize: '13px', color: m.current ? '#2d3436' : '#95a5a6', marginTop: '4px', whiteSpace: 'pre-wrap' }}>
    {m.result === 'fix' ? '🔧' : '✅'} <b>{m.name}</b>, {day(m.at)}{m.current ? '' : ' (before the last change)'}{m.note ? `: ${m.note}` : ''}
  </div>
));

export default function ReviewLessons() {
  const navigate = useNavigate();
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [shown, setShown] = useState(0); // seconds on the clock
  const [one, setOne] = useState(null); // the open lesson
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [offline, setOffline] = useState(false);
  const touched = useRef(false);
  const got = useRef({ seconds: 0, at: Date.now() }); // the server's time, and when it arrived
  const running = !!session;
  const asking = !!session && (session.ask || session.paused);
  const askingRef = useRef(false);
  askingRef.current = asking;

  const take = useCallback((s) => {
    got.current = { seconds: s ? s.seconds : 0, at: Date.now() };
    setShown(s ? s.seconds : 0);
    setSession(s);
    setOffline(false);
    if (!s) setOne(null);
  }, []);
  const load = useCallback(() => axios.get(`${API_URL}/api/reviews`, auth()).then((r) => { setPage(r.data); take(r.data.session); }).catch((e) => setError(errText(e))), [take]);

  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    load();
  }, [navigate, load]);

  // Any touch of the page counts; while "Still reviewing?" is open only its button counts
  useEffect(() => {
    const mark = () => { if (!askingRef.current) touched.current = true; };
    const names = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'];
    names.forEach((n) => window.addEventListener(n, mark, { passive: true, capture: true }));
    return () => names.forEach((n) => window.removeEventListener(n, mark, { capture: true }));
  }, []);

  const ping = useCallback(async (yes) => {
    const t = yes === true || touched.current;
    touched.current = false;
    try {
      const { data } = await axios.post(`${API_URL}/api/reviews/ping`, { touched: t }, auth());
      take(data.session);
      if (!data.session) { setMessage('This review session has ended.'); load(); }
    } catch (e) {
      if (t) touched.current = true;
      setOffline(true);
    }
  }, [take, load]);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(ping, PING_MS);
    return () => clearInterval(timer);
  }, [running, ping]);

  // The clock on the screen (the server's time is the one that counts)
  const paused = session?.paused;
  useEffect(() => {
    if (!running || paused || offline) return undefined;
    const timer = setInterval(() => setShown(got.current.seconds + Math.floor((Date.now() - got.current.at) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [running, paused, offline]);

  useEffect(() => {
    if (asking && document.fullscreenElement) document.exitFullscreen().catch(() => {}); // the question must be seen
  }, [asking]);

  const act = async (fn) => {
    setBusy(true);
    setMessage('');
    try { await fn(); } catch (e) { alert(errText(e)); }
    setBusy(false);
  };
  const start = () => act(async () => { take((await axios.post(`${API_URL}/api/reviews/start`, {}, auth())).data.session); });
  const end = () => act(async () => {
    const s = (await axios.post(`${API_URL}/api/reviews/end`, {}, auth())).data.session;
    await load();
    if (s) setMessage(`Session ended: ${timeText(s.minutes)}${s.amount ? `, $${s.amount.toFixed(2)} added to your earnings` : ''}. Thank you!`);
  });
  const openLesson = (id) => act(async () => {
    const { data } = await axios.get(`${API_URL}/api/reviews/lessons/${encodeURIComponent(id)}`, auth());
    setNote('');
    setOne(data);
    window.scrollTo(0, 0);
  });
  const mark = (result) => act(async () => {
    const { data } = await axios.put(`${API_URL}/api/reviews/lessons/${encodeURIComponent(one.lesson.lessonId)}`, { result, note, version: one.version }, auth());
    setPage((p) => ({ ...p, lessons: p.lessons.map((l) => (l.lessonId === data.lesson.lessonId ? { ...l, ...data.lesson } : l)) }));
    setMessage(`Saved: ${one.lesson.title.en}, ${result === 'ok' ? 'reviewed' : 'needs a fix'}.`);
    setOne(null);
    window.scrollTo(0, 0);
  });
  const correct = (s) => {
    const typed = window.prompt(`${s.userName}, ${day(s.startedAt)}: how many minutes should count? (0 = not paid)`, String(s.minutes));
    if (typed === null) return;
    act(async () => {
      if (!/^\d+$/.test(typed.trim())) throw new Error('Type the minutes as a whole number.');
      await axios.put(`${API_URL}/api/reviews/sessions/${s.id}`, { minutes: Number(typed.trim()) }, auth());
      await load();
    });
  };

  const wrap = { maxWidth: '1100px', margin: '0 auto', padding: '24px 16px 60px' };
  if (error) {
    return (
      <div style={wrap}>
        <p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {error}</p>
        <button onClick={() => navigate('/dashboard')} style={btn('#dfe6e9', '#2d3436')}>← Back</button>
      </div>
    );
  }
  if (!page) return <div style={wrap}>Loading the lessons...</div>;

  const courses = [];
  page.lessons.forEach((l) => {
    let c = courses.find((x) => x.key === l.course.key && x.part === l.part);
    if (!c) { c = { key: l.course.key, part: l.part, title: l.course.title, lessons: [] }; courses.push(c); }
    c.lessons.push(l);
  });
  const partLabel = (key) => page.parts.find((p) => p.key === key)?.label || key;
  const fixes = page.lessons.flatMap((l) => l.marks.filter((m) => m.current && m.result === 'fix').map((m) => ({ ...m, lesson: l })));
  const fixText = fixes.map((f) => `${f.lesson.lessonId} (lesson ${f.lesson.order}, ${f.lesson.title.en}), ${f.name}, ${day(f.at)}: ${f.note}`).join('\n');

  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px', flexWrap: 'wrap' }}>
        <button onClick={() => navigate(page.isAdmin ? '/admin' : '/dashboard')} style={btn('#dfe6e9', '#2d3436')}>{page.isAdmin ? '← Back' : '← My classes'}</button>
        <h1 style={{ margin: 0, fontSize: '26px' }}>🔎 Review materials</h1>
      </div>

      {/* ⏱️ The timer */}
      <div style={{ ...box, position: 'sticky', top: 0, zIndex: 50, display: 'flex', alignItems: 'center', gap: '10px 18px', flexWrap: 'wrap', borderLeft: `6px solid ${!running ? '#b2bec3' : asking || offline ? '#f39c12' : '#00b894'}` }}>
        <div style={{ flex: '1 1 120px' }}>
          <div style={{ fontSize: '13px', color: '#636e72' }}>{!running ? 'Not reviewing now' : paused ? 'Paused' : 'Reviewing now'}</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold' }}>{running ? clock(shown) : '0:00:00'}</div>
          {offline && <div style={{ fontSize: '13px', color: '#d35400' }}>No connection: trying again. Please check your internet.</div>}
        </div>
        <div style={{ flex: '1 1 120px', fontSize: '14px' }}>
          <div style={{ fontSize: '13px', color: '#636e72' }}>This month (ended sessions)</div>
          <b>{timeText(page.month.minutes)}</b>{page.paid ? <> · <b>${page.month.amount.toFixed(2)}</b></> : null}
        </div>
        {running
          ? <button disabled={busy} onClick={end} style={btn('#d63031')}>⏹ End review session</button>
          : <button disabled={busy} onClick={start} style={btn('#00b894')}>▶ Start reviewing</button>}
      </div>
      {message && <p style={{ ...box, backgroundColor: '#f1f8f4', padding: '12px 18px' }}>{message}</p>}

      {/* The question after 10 minutes without a touch */}
      {asking && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 4000, padding: '16px' }}>
          <div style={{ ...box, maxWidth: '420px', textAlign: 'center', marginBottom: 0 }}>
            <h2 style={{ marginTop: 0 }}>{paused ? '⏸ The timer is paused' : 'Still reviewing?'}</h2>
            <p style={{ fontSize: '15px' }}>{paused ? 'The page was not used for more than 10 minutes, so that time was not counted.' : 'The page was not used for 10 minutes. Without an answer, the timer pauses and these minutes are not counted.'}</p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button disabled={busy} onClick={() => act(() => ping(true))} style={btn('#00b894')}>Yes, still reviewing</button>
              {paused && <button disabled={busy} onClick={end} style={btn('#dfe6e9', '#2d3436')}>End review session</button>}
            </div>
          </div>
        </div>
      )}

      {/* One lesson */}
      {one && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '14px' }}>
            <button onClick={() => setOne(null)} style={btn('#dfe6e9', '#2d3436')}>← All lessons</button>
            <h2 style={{ margin: '0 auto 0 6px', fontSize: '22px' }}>{one.lesson.title.en} <span style={arabic}>{one.lesson.title.ar}</span></h2>
            <span style={STATES[one.lesson.state].style}>{STATES[one.lesson.state].text}</span>
          </div>
          <LessonViewer lesson={one.lesson} imgUrl={imgUrl(one.lesson.lessonId, one.access?.imageToken)} watermark={one.access?.name} />
          <div style={{ ...box, marginTop: '18px' }}>
            <h3 style={{ margin: '0 0 6px' }}>Your review</h3>
            <div style={{ fontSize: '14px', color: '#636e72', marginBottom: '8px' }}>Please check every level, in English and in Arabic. If something is wrong, write where it is: level, slide number, and what to change.</div>
            <Marks marks={one.lesson.marks} />
            <textarea value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.stopPropagation()} maxLength={2000} rows={4} dir="auto" placeholder="e.g. Junior, slide 6: a word is missing" style={{ width: '100%', boxSizing: 'border-box', margin: '10px 0', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', fontSize: '15px', fontFamily: 'inherit' }} />
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button disabled={busy} onClick={() => mark('ok')} style={btn('#00b894')}>✅ Reviewed</button>
              <button disabled={busy} onClick={() => mark('fix')} style={btn('#e67e22')}>🔧 Needs a fix</button>
            </div>
          </div>
        </>
      )}

      {/* All lessons */}
      {!one && !running && <p style={{ ...box, backgroundColor: '#fffbea', fontSize: '14px' }}>Press <b>Start reviewing</b> to open the lessons.</p>}
      {!one && courses.map((c) => (
        <div key={c.part + c.key} style={box}>
          <h2 style={{ marginTop: 0, fontSize: '20px' }}>{c.title} <span style={{ color: '#636e72', fontWeight: 'normal', fontSize: '14px' }}>· {partLabel(c.part)} · {c.lessons.filter((l) => l.state === 'ok').length} of {c.lessons.length} reviewed</span></h2>
          {c.lessons.map((l) => (
            <div key={l.lessonId} style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid #eee', marginBottom: '6px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                <span style={{ minWidth: '70px', color: '#636e72', fontSize: '13px' }}>Lesson {l.order}</span>
                <span style={{ fontWeight: 600 }}>{l.title.en}</span>
                <span style={{ ...arabic, fontSize: '19px', color: '#1A4D2E', marginRight: 'auto' }}>{l.title.ar}</span>
                <span style={STATES[l.state].style}>{STATES[l.state].text}</span>
                {running && <button disabled={busy} onClick={() => openLesson(l.lessonId)} style={{ ...btn('#1A4D2E'), padding: '6px 14px', fontSize: '13px' }}>Open</button>}
              </div>
              <Marks marks={l.marks} />
            </div>
          ))}
        </div>
      ))}
      {!one && !page.lessons.length && <p style={box}>No lessons yet.</p>}

      {/* The admin: the notes in one list + every session */}
      {!one && page.isAdmin && (
        <>
          <div style={box}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '19px' }}>🔧 To fix ({fixes.length})</h2>
              {fixes.length > 0 && <button onClick={() => navigator.clipboard.writeText(fixText).then(() => setMessage('The notes are copied.')).catch(() => window.prompt('Copy the notes:', fixText))} style={{ ...btn('#0984e3'), padding: '6px 12px', fontSize: '13px' }}>📋 Copy</button>}
            </div>
            {fixes.map((f, i) => <div key={i} style={{ borderTop: '1px solid #eee', padding: '8px 0', marginTop: i ? 0 : '8px', fontSize: '14px', whiteSpace: 'pre-wrap' }}><b>{f.lesson.title.en}</b> · {f.name}, {day(f.at)}: {f.note}</div>)}
          </div>
          <div style={{ ...box, overflowX: 'auto' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '19px' }}>⏱️ Review sessions</h2>
            {!page.sessions?.length ? <p style={{ color: '#636e72', fontSize: '14px' }}>No sessions yet.</p> : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
                <thead><tr style={{ textAlign: 'left', color: '#636e72' }}><th style={{ padding: '6px' }}>When</th><th>Reviewer</th><th>Time</th><th>Lessons opened</th><th>Pay</th><th></th></tr></thead>
                <tbody>
                  {page.sessions.map((s) => (
                    <tr key={s.id} style={{ borderTop: '1px solid #eee' }}>
                      <td style={{ padding: '6px' }}>{new Date(s.startedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td>
                      <td>{s.userName}</td>
                      <td>{s.status === 'open' ? 'Now' : timeText(s.minutes)}{s.corrected ? ' (corrected)' : ''}</td>
                      <td>{s.lessons.join(', ') || '-'}</td>
                      <td>{s.rate ? `$${s.amount.toFixed(2)}` : '-'}</td>
                      <td>{s.status === 'ended' && s.rate > 0 && <button disabled={busy} onClick={() => correct(s)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '5px 10px', fontSize: '12px' }}>Correct</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
