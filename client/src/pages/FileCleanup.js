import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { sizeText } from '../utils/photo';

// 🧹 ITEM 47 step 11 (27 Dec 2026): CLEAN-UP OF FILES (/file-cleanup), admin only: homework photos older than 90 days go to the
// Google Drive bin; the marks and comments stay. It works by itself only after it is turned on here.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';
const box = { backgroundColor: '#fff', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)', padding: '18px 22px', marginBottom: '18px', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '6px', padding: '9px 16px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' });
const mini = (bg, color) => ({ ...btn(bg, color), padding: '6px 12px', fontSize: '13px', textDecoration: 'none' });
const small = { fontSize: '13px', color: '#636e72' };
const line = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '10px 0', borderTop: '1px solid #eee' };
const title = { marginTop: 0, fontSize: '20px' };
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const files = (n) => `${n} ${n === 1 ? 'file' : 'files'}`;
const said = (r) => `${files(r.done)} moved to the Drive bin (${r.done ? sizeText(r.bytes) : '0 KB'}).${r.stopped ? ` Google Drive stopped answering: ${files(r.left)} left. Please try again later.` : r.left ? ` ${files(r.left)} left for the next time.` : ''}`;

export default function FileCleanup() {
  const navigate = useNavigate();
  const [page, setPage] = useState(null);
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    axios.get(`${API_URL}/api/file-cleanup`, auth()).then((r) => setPage(r.data)).catch((e) => setError(errText(e)));
    axios.get(`${API_URL}/api/fresh-start`, auth()).then((r) => setStudents(r.data.students)).catch(() => {});
  }, [navigate]);

  const act = async (fn) => {
    setBusy(true);
    setMessage(null);
    try { const text = await fn(); if (text) setMessage({ ok: true, text }); } catch (e) { setMessage({ ok: false, text: errText(e) }); }
    setBusy(false);
  };
  const turn = () => {
    if (!page.auto && !window.confirm(`Turn the clean-up on? Every night, homework photos gone over more than ${page.days} days ago go to the Google Drive bin. Google empties the bin after 30 days.`)) return;
    act(async () => { const { data } = await axios.put(`${API_URL}/api/file-cleanup/auto`, { on: !page.auto }, auth()); setPage(data); return data.auto ? 'The clean-up now works by itself every night.' : 'The clean-up is off. Nothing is deleted by itself.'; });
  };
  const runNow = () => {
    if (!window.confirm(`Move ${files(page.due.files)} to the Google Drive bin? You can take them back from the bin for up to 30 days.`)) return;
    act(async () => { const { data } = await axios.post(`${API_URL}/api/file-cleanup/run`, {}, auth()); setPage(data); return said(data.result); });
  };
  const keep = (f, on) => act(async () => { const { data } = await axios.put(`${API_URL}/api/file-cleanup/keep/${f.id}`, { on }, auth()); setPage(data); });
  const removeAll = (studentId) => act(async () => {
    const { data: s } = await axios.get(`${API_URL}/api/file-cleanup/student/${studentId}`, auth());
    if (!s.files) return `${s.name} has no files in the LMS.`;
    if (!window.confirm(`Move ALL ${files(s.files)} of ${s.name} to the Google Drive bin, also the first and last samples and the kept ones? The marks, comments and reports stay.`)) return '';
    const { data } = await axios.delete(`${API_URL}/api/file-cleanup/student/${studentId}`, auth());
    setPage(data);
    return `${s.name}: ${said(data.result)}`;
  });

  const wrap = { maxWidth: '800px', margin: '0 auto', padding: '24px 16px 60px' };
  const back = <button onClick={() => navigate('/fresh-start')} style={btn('#dfe6e9', '#2d3436')}>← Back</button>;
  if (error) return <div style={wrap}><p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {error}</p>{back}</div>;
  if (!page) return <div style={wrap}>Loading...</div>;
  const row = (f, on) => (
    <div key={f.id} style={line}>
      <span style={{ marginRight: 'auto' }}><b>{f.who}</b>: {f.what} <span style={small}>· {day(f.at)} · {sizeText(f.size)}</span></span>
      {f.open && <a href={`${API_URL}${f.open}`} target="_blank" rel="noopener noreferrer" style={mini('#0984e3')}>Open</a>}
      {!f.video && f.what !== 'Material taken off' && <button disabled={busy} onClick={() => keep(f, on)} style={mini('#dfe6e9', '#2d3436')}>{on ? '⭐ Keep' : 'Do not keep'}</button>}
    </div>
  );
  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px', flexWrap: 'wrap' }}>
        {back}
        <h1 style={{ margin: 0, fontSize: '26px' }}>🧹 Clean-up of files</h1>
      </div>
      {message && <p role="status" style={{ ...box, position: 'sticky', top: '8px', zIndex: 10, padding: '12px 18px', backgroundColor: message.ok ? '#f1f8f4' : '#fdecea', color: message.ok ? '#1e8449' : '#c0392b' }}>{message.text}</p>}

      <div style={{ ...box, borderLeft: `6px solid ${page.auto ? '#00b894' : '#b2bec3'}` }}>
        <h2 style={title}>By itself, every night: {page.auto ? 'ON' : 'OFF'}</h2>
        <p style={{ margin: '0 0 10px', fontSize: '14px' }}>Homework photos and PDFs go to the Google Drive bin {page.days} days after the teacher has gone over them. The text, Done / Do again, comments and marks stay for good. Recordings of group classes go 30 days after the class.</p>
        <p style={{ ...small, margin: '0 0 12px' }}>Always kept while the student studies here: homework not gone over yet, files with ⭐ Keep, and the first and last picture of every {page.days} days in each subject.</p>
        <button disabled={busy} onClick={turn} style={btn(page.auto ? '#dfe6e9' : '#00b894', page.auto ? '#2d3436' : 'white')}>{page.auto ? 'Turn off' : 'Turn on'}</button>
      </div>

      <div style={box}>
        <h2 style={title}>Ready for the bin now: {files(page.due.files)}{page.due.files ? `, ${sizeText(page.due.bytes)}` : ''}</h2>
        {!page.due.files && <p style={{ ...small, margin: 0 }}>Nothing is old enough.</p>}
        {page.due.list.map((f) => row(f, true))}
        {page.due.files > page.due.list.length && <p style={small}>and {page.due.files - page.due.list.length} more</p>}
        {page.due.files > 0 && <button disabled={busy} onClick={runNow} style={{ ...btn('#d63031'), marginTop: '12px' }}>Move them to the bin now</button>}
      </div>

      {page.kept.length > 0 && <div style={box}><h2 style={title}>⭐ Kept</h2>{page.kept.map((f) => row(f, false))}</div>}

      <div style={box}>
        <h2 style={title}>👋 No class for {page.days} days</h2>
        <p style={{ ...small, marginTop: 0 }}>Did the student leave? Then move their files to the bin. The LMS never does this by itself.</p>
        {!page.quiet.length && <p style={{ ...small, margin: 0 }}>Nobody.</p>}
        {page.quiet.map((s) => (
          <div key={s.id} style={line}>
            <span style={{ marginRight: 'auto' }}><b>{s.name}</b>{s.paused ? ' ⏸️ paused, comes back' : ''} <span style={small}>· {s.lastClass ? `last class ${day(s.lastClass)}` : 'no class yet'} · {files(s.files)}, {sizeText(s.bytes)}</span></span>
            <button disabled={busy} onClick={() => removeAll(s.id)} style={mini('#fdecea', '#c0392b')}>Move their files to the bin</button>
          </div>
        ))}
        <h3 style={{ fontSize: '16px', margin: '18px 0 6px' }}>A family asks to delete the files</h3>
        <select aria-label="Delete the files of" value="" disabled={busy} onChange={(e) => removeAll(e.target.value)} style={{ width: '100%', padding: '9px', borderRadius: '6px', border: '1px solid #ccc', fontSize: '14px' }}>
          <option value="">Choose a student...</option>
          {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <p style={{ ...small, margin: '6px 0 0' }}>You are asked once more before anything is deleted.</p>
      </div>
    </div>
  );
}
