import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import OpenMaterial from '../components/OpenMaterial';

// 🕰 ITEM 47 step 9 (27 Dec 2026): CLASS HISTORY (/class-history): one card per class, newest first, a button per subject.
// The student sees their own classes; the teacher opens it from the class card (?class=), at class time; the admin opens any
// student (?student=) and can keep a recording longer than 30 days.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || 'No answer from the LMS. Check the internet and try again.';
const box = { backgroundColor: 'white', border: '1px solid #dfe6e9', padding: '15px 20px', borderRadius: '10px', marginBottom: '16px', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, padding: '9px 14px', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' });
const small = { fontSize: '13px', color: '#636e72' };
const chip = (on) => ({ padding: '7px 13px', borderRadius: '16px', fontSize: '14px', cursor: 'pointer', fontWeight: on ? 'bold' : 'normal', border: `1px solid ${on ? '#0984e3' : '#dfe6e9'}`, backgroundColor: on ? '#e8f4fd' : '#fff', color: on ? '#0b66b3' : '#2d3436' });
const day = (d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const short = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const STATUS = { attended: ['✅ Attended', '#e8f8f5', '#1e8449'], absent: ['❌ Absent', '#fdecea', '#c0392b'], cancelled: ['🔄 Makeup given', '#e8f4fd', '#0b66b3'] };

// "Done ✓" · "Handed in ✓" · "Do it again" · "Not handed in" · "To do"
const result = (h) => {
  if (h.of) return h.done === h.of ? ['Done by all ✓', '#1e8449'] : [`Done: ${h.done} of ${h.of}${h.notYet.length ? ` (not yet: ${h.notYet.join(', ')})` : ''}`, '#b9770e'];
  if (h.state === 'done') return ['Done ✓', '#1e8449'];
  if (h.state === 'handedIn') return ['Handed in ✓', '#1e8449'];
  if (h.state === 'closed') return ['Not handed in', '#636e72'];
  return [h.again ? 'Do it again' : 'To do', '#b9770e'];
};
const Row = ({ title, children }) => <div style={{ marginTop: '10px' }}><div style={{ ...small, fontWeight: 'bold' }}>{title}</div>{children}</div>;

const ClassCard = ({ c, kids, child, isAdmin, onKeep, busy, navigate }) => {
  const [text, bg, color] = STATUS[c.status];
  const name = (idOf) => kids.find((k) => k.id === idOf)?.name;
  const homework = c.homework.filter((h) => !child || !h.child || h.child === child);
  const materials = c.materials.filter((m) => !child || !m.child || m.child === child);
  const r = c.recording;
  return (
    <div style={box}>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <b style={{ fontSize: '17px' }}>{day(c.at)}</b>
        <span style={{ backgroundColor: bg, color, padding: '4px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold' }}>{c.attendance.length ? `✅ ${c.attendance.filter((a) => a.status === 'present').length} of ${c.attendance.length} came` : text}</span>
      </div>
      <div style={small}>{[c.parts.join(', '), c.teacherName, c.minutes ? `${c.minutes} minutes` : '', c.isGroup ? 'Group class' : ''].filter(Boolean).join(' · ')}</div>
      {c.attendance.some((a) => a.status === 'absent') && <div style={{ ...small, color: '#c0392b' }}>Absent: {c.attendance.filter((a) => a.status === 'absent').map((a) => a.name).join(', ')}</div>}
      {c.notes && <Row title="📝 Notes"><div dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{c.notes}</div></Row>}
      {c.lessons.length > 0 && (
        <Row title="📖 Lesson">
          {c.lessons.map((l) => <div key={l.title} style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', padding: '3px 0' }}><span dir="auto">{l.title}{l.result === 'passed' ? ' · Passed ✓' : l.result === 'repeat' ? ' · Repeat' : ''}</span>{l.open && <button onClick={() => navigate(`/my-lessons/${l.open}${child ? `?child=${child}` : ''}`)} style={{ ...btn('#1A4D2E'), padding: '6px 12px', fontSize: '13px' }}>Open the lesson</button>}</div>)}
        </Row>
      )}
      {(homework.length > 0 || c.homeworkText) && (
        <Row title="🏠 Homework">
          {homework.map((h, i) => {
            const [say, tone] = result(h);
            return <div key={i} style={{ padding: '3px 0' }}>{!child && name(h.child) ? <b>{name(h.child)}: </b> : null}<span dir="auto">{h.what}</span> · <b style={{ color: tone, fontSize: '14px' }}>{say}</b>{h.comment && <div style={{ fontSize: '14px' }}>💬 {h.comment}</div>}</div>;
          })}
          {!homework.length && <div dir="auto">{c.homeworkText}</div>}
        </Row>
      )}
      {materials.length > 0 && (
        <Row title="📎 Materials and extras">
          {materials.map((m) => <div key={m.id + m.child} style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', padding: '4px 0' }}><span dir="auto">{m.title}{m.source === 'extra' && <span style={small}> · Extra</span>}</span><OpenMaterial m={m} /></div>)}
        </Row>
      )}
      {r && (
        <Row title="🎥 Recording">
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginTop: '3px' }}>
            {r.url && <a href={r.url.startsWith('/api/') ? `${API_URL}${r.url}` : r.url} target="_blank" rel="noopener noreferrer" style={{ ...btn('#6c5ce7'), padding: '6px 12px', fontSize: '13px', textDecoration: 'none' }}>Watch</a>}
            <span style={small}>{r.deleted ? 'Recording no longer available (deleted after 30 days)' : r.gone ? (isAdmin ? 'The family can no longer open it' : 'Recording no longer available') : r.until ? `Available until ${short(r.until)}` : isAdmin ? 'Kept: no time limit' : ''}</span>
            {isAdmin && <button disabled={busy} onClick={() => onKeep(c, !r.keep)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '6px 12px', fontSize: '13px' }}>{r.keep ? 'Back to 30 days' : 'Keep'}</button>}
          </div>
        </Row>
      )}
    </div>
  );
};

export default function ClassHistory() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const cls = params.get('class') || '';
  const student = params.get('student') || '';
  const myStudent = params.get('myStudent') || ''; // 🏫 the teacher, from LWA Classroom
  const myGroup = params.get('myGroup') || '';
  const taught = !!(myStudent || myGroup);
  const [page, setPage] = useState(null); // { name, children, parts, classes, more }
  const [part, setPart] = useState('');
  const [child, setChild] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (key, before) => {
    const where = cls ? 'class' : taught ? 'taught' : student ? `student/${encodeURIComponent(student)}` : 'mine';
    const { data } = await axios.get(`${API_URL}/api/class-history/${where}`, { ...auth(), params: { ...(cls ? { class: cls } : myGroup ? { group: myGroup } : myStudent ? { student: myStudent } : {}), ...(key ? { part: key } : {}), ...(before ? { before } : {}) } });
    return data;
  }, [cls, student, taught, myStudent, myGroup]);
  const act = async (fn) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (e) { setError(errText(e)); }
    setBusy(false);
  };
  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    load('').then((d) => { setPage(d); if (!cls && !student && !taught) setChild(d.children[0]?.id || ''); }).catch((e) => setError(errText(e)));
  }, [navigate, load, cls, student, taught]);

  const own = !cls && !student && !taught;
  const choose = (key) => act(async () => { const d = await load(key); setPart(key); setPage(d); });
  const more = () => act(async () => { const d = await load(part, page.classes[page.classes.length - 1].at); setPage((p) => ({ ...p, more: d.more, classes: [...p.classes, ...d.classes] })); });
  const keep = (c, on) => act(async () => { const { data } = await axios.put(`${API_URL}/api/class-history/${c.id}/keep`, { on }, auth()); setPage((p) => ({ ...p, classes: p.classes.map((x) => (x.id === c.id ? { ...x, recording: data.recording } : x)) })); });

  const wrap = { maxWidth: '760px', margin: '0 auto', padding: '20px 14px 60px' };
  const back = <button onClick={() => (cls ? window.close() : navigate(student ? '/fresh-start' : myGroup ? `/classroom?group=${myGroup}` : myStudent ? `/classroom?student=${myStudent}` : '/classroom'))} style={btn('#dfe6e9', '#2d3436')}>{cls ? 'Close' : student ? '← Back' : '← LWA Classroom'}</button>;
  if (!page) return <div style={wrap}>{error ? <><p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {error}</p>{back}</> : 'Loading...'}</div>;
  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {back}
        <h1 style={{ margin: 0, fontSize: '25px' }}>🕰 Class history{own ? '' : `: ${page.name}`}</h1>
      </div>
      {own && page.children.length > 0 && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
          {page.children.map((c) => <button key={c.id} aria-pressed={child === c.id} onClick={() => setChild(c.id)} style={{ ...btn(child === c.id ? '#0984e3' : '#dfe6e9', child === c.id ? 'white' : '#2d3436'), fontSize: '16px', padding: '10px 18px' }}>{c.name}</button>)}
        </div>
      )}
      {page.parts.length > 1 && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {[{ key: '', label: 'All' }, ...page.parts].map((p) => <button key={p.key} disabled={busy} aria-pressed={part === p.key} onClick={() => choose(p.key)} style={chip(part === p.key)}>{p.label}</button>)}
        </div>
      )}
      {error && <p role="alert" style={{ color: '#c0392b' }}>{error}</p>}
      {!page.classes.length && <p style={small}>No classes yet. Each class shows here after it ends.</p>}
      {page.classes.map((c) => <ClassCard key={c.id} c={c} kids={page.children} child={own ? child : ''} isAdmin={!!student} onKeep={keep} busy={busy} navigate={own ? navigate : () => {}} />)}
      {page.more && <button disabled={busy} onClick={more} style={btn('#dfe6e9', '#2d3436')}>Show older classes</button>}
    </div>
  );
}
