import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Banner } from './MyMaterials';

// 🏫 LWA CLASSROOM for the teacher (27 Dec 2026, Ayman): /classrooms = my students and group classes, each with "Open class".
// 🛡️ 28 Dec: the admin opens the same page from the admin dashboard: every student and group, only to look.
// ClassroomsButton = at the top of the teacher's dashboard: this page, and ✉️ with a red number = the questions and messages of their students that
// wait (28 Dec, Ayman: they see it when they open their account; no WhatsApp message); nothing until the new system is on for one of their students.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, padding: '9px 14px', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' });
const load = () => axios.get(`${API_URL}/api/homework/classrooms`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }).then((r) => r.data);

export const ClassroomsButton = ({ refresh }) => {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    const read = () => { if (!document.hidden) load().then((d) => { if (alive) setList(d); }).catch(() => {}); };
    read();
    document.addEventListener('visibilitychange', read); // back to this tab: the number is fresh
    return () => { alive = false; document.removeEventListener('visibilitychange', read); };
  }, [refresh]);
  if (!list || !(list.students.length + list.groups.length)) return null;
  const waiting = list.waiting || [];
  const n = waiting.length;
  return (
    <>
      <button onClick={() => navigate('/classrooms')} style={{ backgroundColor: '#0984e3', color: 'white', padding: '10px 20px' }}>🏫 LWA Classroom</button>
      <button onClick={() => setOpen(true)} title="Messages from your students" aria-label={`Messages from your students: ${n || 'none'}`} style={{ position: 'relative', backgroundColor: '#6c5ce7', color: 'white', padding: '7px 14px', fontSize: '18px', lineHeight: '22px' }}>
        ✉️{n > 0 && <span style={{ position: 'absolute', top: '-8px', right: '-8px', minWidth: '20px', height: '20px', lineHeight: '20px', borderRadius: '10px', padding: '0 5px', boxSizing: 'border-box', backgroundColor: '#d63031', color: 'white', fontSize: '12px', fontWeight: 'bold', textAlign: 'center' }}>{n > 99 ? '99+' : n}</span>}
      </button>
      {open && (
        <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px' }}>
          <div role="dialog" aria-label="Messages from your students" onClick={(e) => e.stopPropagation()} style={{ background: 'white', color: '#2d3436', borderRadius: '12px', padding: '16px 20px', width: '520px', maxWidth: '100%', maxHeight: '85vh', overflowY: 'auto', boxSizing: 'border-box', textAlign: 'left', fontSize: '15px', fontWeight: 'normal' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <b style={{ fontSize: '18px' }}>✉️ From your students</b>
              <button onClick={() => setOpen(false)} style={btn('#dfe6e9', '#2d3436')}>Close</button>
            </div>
            <p style={{ margin: '6px 0 10px', fontSize: '13px', color: '#636e72' }}>{n ? 'You can answer in the next class. After your answer it leaves this list.' : 'Nothing is waiting.'}</p>
            {waiting.map((q) => (
              <div key={q.id} style={{ borderTop: '1px solid #f1f2f6', padding: '10px 0' }}>
                <div style={{ fontSize: '13px', color: '#636e72' }}><b style={{ color: '#2d3436' }}>{q.name}</b> · {q.what} · {new Date(q.at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
                <div dir="auto" style={{ margin: '4px 0 8px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{q.text}{q.attached > 0 && <div style={{ fontSize: '13px', color: '#636e72' }}>📎 {q.attached} attached</div>}</div>
                <button onClick={() => navigate(`/classroom?${q.kind}=${q.room}`)} style={btn('#1A4D2E')}>🏫 Open class</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

export default function Classrooms() {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [find, setFind] = useState('');
  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    load().then(setList).catch((e) => setError(e.response?.data?.message || 'No answer from the LMS. Check the internet and open the page again.'));
  }, [navigate]);
  const rows = list ? [...list.groups.map((g) => ({ ...g, kind: 'group' })), ...list.students.map((s) => ({ ...s, kind: 'student' }))] : [];
  const shown = rows.filter((r) => `${r.name} ${r.teacher || ''}`.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', padding: '20px 14px 60px', color: '#2d3436' }}>
      <Banner name={list?.admin ? 'All classrooms' : 'My students'}><button onClick={() => navigate(list?.admin ? '/admin' : '/dashboard')} style={btn('#dfe6e9', '#2d3436')}>← My dashboard</button></Banner>
      {error ? <p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {error}</p> : !list ? 'Loading...' : (
        <div style={{ backgroundColor: 'white', border: '1px solid #dfe6e9', borderRadius: '10px', padding: '15px 20px' }}>
          {rows.length > 8 && <input aria-label="Find a student" placeholder={list.admin ? 'Find a student, a group or a teacher' : 'Find a student'} value={find} onChange={(e) => setFind(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', font: 'inherit', marginBottom: '8px' }} />}
          {!shown.length && <p style={{ margin: 0, color: '#636e72' }}>{rows.length ? 'No student with this name.' : 'No students here yet.'}</p>}
          {shown.map((r, i) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderTop: i ? '1px solid #f1f2f6' : 'none' }}>
              <b style={{ marginRight: 'auto', fontSize: '16px' }}>{r.kind === 'group' ? '👥' : '👤'} {r.name}{r.questions > 0 && <span style={{ color: '#6c5ce7', fontSize: '14px' }}> · ✉️ {r.questions} waiting</span>}{list.admin && <span style={{ display: 'block', fontWeight: 'normal', fontSize: '13px', color: '#636e72' }}>{r.teacher || 'No teacher chosen yet'}</span>}</b>
              <button onClick={() => navigate(`/classroom?${r.kind}=${r.id}`)} style={btn('#1A4D2E')}>🏫 Open class</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
