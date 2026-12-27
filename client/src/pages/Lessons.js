import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import LessonViewer from '../components/LessonViewer';

// 📚 ITEM 19 B (14 Dec 2026): the lesson library. /lessons = Subject → Course → Lesson list;
// /lessons/:lessonId = one lesson's slides + teacher guide. Teachers see only lessons the admin marked "checked";
// the admin sees drafts too and marks them checked (or back to draft).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';
// 🔒 Item 19 B4: pictures need the short-lived link given with the lesson
const imgUrl = (lessonId, token) => (name) => `${API_URL}/api/lessons/${encodeURIComponent(lessonId)}/images/${encodeURIComponent(name)}?t=${encodeURIComponent(token || '')}`;

const box = { backgroundColor: '#fff', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)', padding: '18px 22px', marginBottom: '18px' };
const badge = (status) => (status === 'checked'
  ? { backgroundColor: '#e3f9ee', color: '#1e8449', padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' }
  : { backgroundColor: '#fff3cd', color: '#8a6d00', padding: '3px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' });

function StatusButton({ lesson, onChange }) {
  const [busy, setBusy] = useState(false);
  const next = lesson.status === 'checked' ? 'draft' : 'checked';
  const click = async (e) => {
    e.stopPropagation();
    if (next === 'checked' && !window.confirm('Mark this lesson as CHECKED? All teachers will see it.')) return;
    setBusy(true);
    try {
      const { data } = await axios.put(`${API_URL}/api/lessons/${encodeURIComponent(lesson.lessonId)}/status`, { status: next }, auth());
      onChange(data.lesson);
    } catch (err) { alert(errText(err)); }
    setBusy(false);
  };
  return (
    <button onClick={click} disabled={busy} style={{ padding: '6px 12px', fontSize: '13px', backgroundColor: next === 'checked' ? '#00b894' : '#dfe6e9', color: next === 'checked' ? 'white' : '#2d3436' }}>
      {busy ? '...' : next === 'checked' ? '✅ Mark checked' : '↩️ Back to draft'}
    </button>
  );
}

// 📂 Item 19 (27 Dec 2026): each course opens and closes; the open ones are remembered in this browser tab
const OPEN_KEY = 'lessonsOpenCourses';
const readOpen = () => { try { return JSON.parse(sessionStorage.getItem(OPEN_KEY)) || {}; } catch (e) { return {}; } };

export default function Lessons() {
  const navigate = useNavigate();
  const { lessonId } = useParams();
  const [list, setList] = useState(null);
  const [one, setOne] = useState(null);
  const [error, setError] = useState('');
  const [ended, setEnded] = useState(false); // 🔒 Item 19 B4: the class ended while the lesson was open
  const [opens, setOpens] = useState(null); // 🔒 Item 19 B4: the admin's "Lesson opens" list
  const [openCourses, setOpenCourses] = useState(readOpen); // 📂 { 'part|course': true/false }

  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    setError('');
    if (lessonId) {
      setOne(null);
      setEnded(false);
      const classId = new URLSearchParams(window.location.search).get('class') || ''; // 🔒 Item 19 B4: the class card's class
      axios.get(`${API_URL}/api/lessons/${encodeURIComponent(lessonId)}`, { ...auth(), params: classId ? { class: classId } : {} }).then((r) => setOne(r.data)).catch((e) => setError(errText(e)));
    } else {
      axios.get(`${API_URL}/api/lessons`, auth()).then((r) => setList(r.data)).catch((e) => setError(errText(e)));
    }
  }, [lessonId, navigate]);

  // 🔒 Item 19 B4: a teacher's lesson closes itself when the class ends
  const until = one?.access?.until;
  useEffect(() => {
    if (!until) return undefined;
    const check = () => {
      if (Date.now() > new Date(until).getTime()) {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        setEnded(true);
      }
    };
    check();
    const timer = setInterval(check, 20000);
    return () => clearInterval(timer);
  }, [until]);

  // 🔒 Item 19 B4: the admin sees who opened which lesson
  const showOpens = () => axios.get(`${API_URL}/api/lessons/opens`, auth()).then((r) => setOpens(r.data.opens)).catch((e) => alert(errText(e)));

  const isAdmin = (one || list)?.isAdmin;
  const home = isAdmin ? '/admin' : '/dashboard';
  const page = { maxWidth: '1100px', margin: '0 auto', padding: '24px 16px 60px' };

  if (error) {
    return (
      <div style={page}>
        <p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {error}</p>
        <button onClick={() => navigate(lessonId ? '/lessons' : '/dashboard')} style={{ padding: '8px 16px' }}>← Back</button>
      </div>
    );
  }

  // One lesson: slides + teacher guide
  if (lessonId) {
    if (!one) return <div style={page}>Loading the lesson...</div>;
    if (ended) {
      return (
        <div style={page}>
          <p style={{ fontSize: '17px' }}>🔒 The class has ended, so the lesson is closed. It opens again at your next class.</p>
          <button onClick={() => navigate('/dashboard')} style={{ padding: '8px 16px' }}>← Back</button>
        </div>
      );
    }
    const l = one.lesson;
    return (
      <div style={page}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '14px' }}>
          <button onClick={() => navigate('/lessons')} style={{ padding: '8px 14px', backgroundColor: '#dfe6e9', color: '#2d3436' }}>← All lessons</button>
          <h2 style={{ margin: '0 auto 0 6px', fontSize: '22px' }}>{l.title.en} <span style={{ fontFamily: "'Traditional Arabic','Amiri',serif", fontWeight: 'normal' }}>{l.title.ar}</span></h2>
          <span style={badge(l.status)}>{l.status === 'checked' ? 'Checked' : 'Draft (admin only)'}</span>
          {one.isAdmin && <StatusButton lesson={l} onChange={(nl) => setOne({ ...one, lesson: { ...l, ...nl } })} />}
        </div>
        <div style={{ color: '#636e72', fontSize: '14px', marginBottom: '14px' }}>{l.course.title} · Lesson {l.order}</div>
        <LessonViewer lesson={l} imgUrl={imgUrl(l.lessonId, one.access?.imageToken)} watermark={one.access?.name} />
      </div>
    );
  }

  // The library
  if (!list) return <div style={page}>Loading the lessons...</div>;
  const partLabel = (key) => list.parts.find((p) => p.key === key)?.label || key;
  const partSubject = (key) => list.parts.find((p) => p.key === key)?.subject;
  const subjects = Object.keys(list.subjects).map((s) => {
    const lessons = list.lessons.filter((l) => partSubject(l.part) === s);
    const courses = [];
    lessons.forEach((l) => {
      let c = courses.find((x) => x.key === l.course.key && x.part === l.part);
      if (!c) { c = { key: l.course.key, part: l.part, title: l.course.title, lessons: [] }; courses.push(c); }
      c.lessons.push(l);
    });
    // 📂 Arabic Level 1, 2, 3: in the order of the study parts
    if (s === 'arabic') courses.sort((x, y) => list.parts.findIndex((p) => p.key === x.part) - list.parts.findIndex((p) => p.key === y.part));
    return { key: s, label: list.subjects[s], courses };
  });
  const updateRow = (nl) => setList({ ...list, lessons: list.lessons.map((x) => (x.lessonId === nl.lessonId ? { ...x, ...nl } : x)) });
  // 📂 All courses start closed; when there is only one course, it starts open
  const onlyOne = subjects.reduce((n, s) => n + s.courses.length, 0) === 1;
  const courseId = (c) => `${c.part}|${c.key}`;
  const isOpen = (c) => openCourses[courseId(c)] ?? onlyOne;
  const toggle = (c) => {
    const next = { ...openCourses, [courseId(c)]: !isOpen(c) };
    setOpenCourses(next);
    try { sessionStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch (e) { /* not remembered */ }
  };
  const countText = (c) => {
    const checked = c.lessons.filter((l) => l.status === 'checked').length;
    return `${c.lessons.length} ${c.lessons.length === 1 ? 'lesson' : 'lessons'}${isAdmin ? ` · ${checked} checked` : ''}`;
  };

  return (
    <div style={page}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
        <button onClick={() => navigate(home)} style={{ padding: '8px 14px', backgroundColor: '#dfe6e9', color: '#2d3436' }}>← Back</button>
        <h1 style={{ margin: 0, fontSize: '26px' }}>📚 Lessons</h1>
      </div>
      {isAdmin && (
        <p style={{ ...box, backgroundColor: '#fffbea', fontSize: '14px' }}>
          Admin: drafts are seen by you only. Open a lesson, go through its slides and the check list at the end of the Teacher guide, then press <b>Mark checked</b>: all teachers will see it.
        </p>
      )}
      {!isAdmin && (
        <p style={{ ...box, backgroundColor: '#f1f8f4', fontSize: '14px' }}>
          🔒 Lessons open from your class card (<b>Open slides</b>), from 10 minutes before the class until it ends. They are for Learn With Ayman classes only.
        </p>
      )}
      {list.lessons.length === 0 && <p style={box}>No lessons yet.</p>}
      {subjects.filter((s) => s.courses.length).map((s) => (
        <div key={s.key} style={box}>
          <h2 style={{ marginTop: 0, fontSize: '21px' }}>{s.label}</h2>
          {s.courses.map((c) => (
            <div key={c.part + c.key} style={{ marginBottom: '14px' }}>
              <button type="button" onClick={() => toggle(c)} aria-expanded={isOpen(c)}
                style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', padding: '12px 14px', marginBottom: '6px', textAlign: 'left', fontSize: '16px', fontWeight: 'bold', fontFamily: 'inherit', color: '#1A4D2E', backgroundColor: '#f1f8f4', borderRadius: '8px', transform: 'none' }}>
                <span aria-hidden="true" style={{ flex: '0 0 14px', fontSize: '12px' }}>{isOpen(c) ? '▼' : '▶'}</span>
                <span style={{ flex: 1, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px' }}>
                  <span style={{ marginRight: 'auto' }}>{c.title} <span style={{ color: '#636e72', fontWeight: 'normal', fontSize: '13px' }}>· {partLabel(c.part)}</span></span>
                  <span style={{ color: '#636e72', fontWeight: 'normal', fontSize: '13px' }}>{countText(c)}</span>
                </span>
              </button>
              {isOpen(c) && c.lessons.map((l) => (
                <div key={l.lessonId} onClick={() => navigate(`/lessons/${encodeURIComponent(l.lessonId)}`)}
                  style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #eee', marginBottom: '6px', cursor: 'pointer' }}>
                  <span style={{ minWidth: '70px', color: '#636e72', fontSize: '13px' }}>Lesson {l.order}</span>
                  <span style={{ fontWeight: 600 }}>{l.title.en}</span>
                  <span style={{ fontFamily: "'Traditional Arabic','Amiri',serif", fontSize: '19px', color: '#1A4D2E', marginRight: 'auto' }}>{l.title.ar}</span>
                  {isAdmin && <span style={badge(l.status)}>{l.status === 'checked' ? 'Checked' : 'Draft'}</span>}
                  {isAdmin && <StatusButton lesson={l} onChange={updateRow} />}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
      {/* 🔒 ITEM 19 B4: who opened which lesson (admin) */}
      {isAdmin && (
        <div style={box}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '19px' }}>🔒 Lesson opens</h2>
            <button onClick={showOpens} style={{ padding: '6px 12px', fontSize: '13px' }}>{opens ? '🔄 Refresh' : 'Show'}</button>
          </div>
          {opens && opens.length === 0 && <p style={{ color: '#636e72', fontSize: '14px' }}>No openings yet.</p>}
          {opens && opens.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', marginTop: '10px' }}>
              <thead><tr style={{ textAlign: 'left', color: '#636e72' }}><th style={{ padding: '4px' }}>When</th><th>Teacher</th><th>Lesson</th><th>Class</th><th>Result</th></tr></thead>
              <tbody>
                {opens.map((o) => (
                  <tr key={o.id} style={{ borderTop: '1px solid #eee', backgroundColor: o.allowed ? 'transparent' : '#fff4e5' }}>
                    <td style={{ padding: '4px' }}>{new Date(o.at).toLocaleString()}</td>
                    <td>{o.userName}</td>
                    <td>{o.lessonId}</td>
                    <td>{o.classTitle || '-'}</td>
                    <td>{o.allowed ? '✅ Opened' : `⚠️ Refused: ${o.reason}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
