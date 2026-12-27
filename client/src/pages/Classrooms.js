import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Banner } from './MyMaterials';

// 🏫 LWA CLASSROOM for the teacher (27 Dec 2026, Ayman): /classrooms = my students and group classes, each with "Open class".
// 🛡️ 28 Dec: the admin opens the same page from the admin dashboard: every student and group, only to look.
// ClassroomsButton = the button at the top of the teacher's dashboard; nothing until the new system is on for one of their students.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, padding: '9px 14px', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' });
const load = () => axios.get(`${API_URL}/api/homework/classrooms`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }).then((r) => r.data);

export const ClassroomsButton = ({ refresh }) => {
  const navigate = useNavigate();
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    load().then((d) => { if (alive) setOn(d.students.length + d.groups.length > 0); }).catch(() => {});
    return () => { alive = false; };
  }, [refresh]);
  return on ? <button onClick={() => navigate('/classrooms')} style={{ backgroundColor: '#0984e3', color: 'white', padding: '10px 20px' }}>🏫 LWA Classroom</button> : null;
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
              <b style={{ marginRight: 'auto', fontSize: '16px' }}>{r.kind === 'group' ? '👥' : '👤'} {r.name}{r.questions > 0 && <span style={{ color: '#6c5ce7', fontSize: '14px' }}> · ❓ {r.questions} question{r.questions > 1 ? 's' : ''}</span>}{list.admin && <span style={{ display: 'block', fontWeight: 'normal', fontSize: '13px', color: '#636e72' }}>{r.teacher || 'No teacher chosen yet'}</span>}</b>
              <button onClick={() => navigate(`/classroom?${r.kind}=${r.id}`)} style={btn('#1A4D2E')}>🏫 Open class</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
