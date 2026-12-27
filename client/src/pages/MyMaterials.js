import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import HandIn, { Checked } from '../components/HandIn'; // 📥 step 5
import OpenMaterial, { kindText } from '../components/OpenMaterial'; // 📎 step 7
import { MyLetters } from '../components/LetterTracker'; // 🔤 step 8
import ChoosePassword from '../components/ChoosePassword'; // 🔐 step 12a

// 🏠 ITEM 47 step 4 (25 Dec 2026): the student's page MY MATERIALS (/my-materials): the homework to do, then one box per
// subject. HomeworkBox is the small box at the top of the dashboard. Both show nothing to students the new system is not
// on for (the server answers "Not found").
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const HOW = { class: '🗣️ Say it in class', file: '📷 Photo or file', writing: '✍️ Writing' };
const ICONS = { quran: '📖', arabic: '🔤', islamicStudies: '🕌' };
const box = { backgroundColor: 'white', border: '1px solid #dfe6e9', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, padding: '9px 14px', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' });
const small = { fontSize: '13px', color: '#636e72' };
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const forWhen = (h) => (h.due ? `For ${new Date(`${h.due}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}` : 'For your next class');

const Line = ({ h, label, material, navigate, onChange }) => (
  <div style={{ borderTop: '1px solid #f1f2f6', padding: '9px 0', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
    <div style={{ flex: '1 1 200px' }}>
      <div style={{ fontWeight: 'bold' }}>{h.lesson ? `Lesson: ${h.what}` : h.what}</div>
      <div style={small}>{[label, h.checked?.result === 'done' ? '' : forWhen(h), h.checked?.result === 'done' ? '' : h.lesson ? `Read it, do its homework, take the quiz, then tap "I finished the homework"` : HOW[h.handIn]].filter(Boolean).join(' · ')}</div>
      {h.note && <div style={{ fontSize: '14px', marginTop: '2px' }}>💬 {h.note}</div>}
      <Checked h={h} />
    </div>
    {material && <OpenMaterial m={material} label={material.youtube ? '▶ Play the video' : '📖 Open it'} />}
    {h.lesson
      ? <span>{h.handedAt && <b style={{ color: '#1e8449', fontSize: '14px' }}>Handed in ✓ {date(h.handedAt)} </b>}<button onClick={() => navigate(`/my-lessons/${h.lesson}${h.child ? `?child=${h.child}` : ''}`)} style={btn('#1A4D2E')}>Open the lesson</button></span>
      : <HandIn h={h} onChange={onChange} />}
  </div>
);

// 📎 Step 7: the material of the library a homework points to
const materialOf = (page, h) => h.library && (page.materials || []).find((m) => m.library === h.library && (!m.child || !h.child || m.child === h.child));
// A subject's materials / extras: the newest 5, then "Show more"
const Materials = ({ title, list, extra }) => {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  return (
    <div style={{ marginTop: '12px' }}>
      <b>{title}</b>
      {(all ? list : list.slice(0, 5)).map((m) => (
        <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '7px 0', borderTop: '1px solid #f1f2f6' }}>
          <span dir="auto" style={{ marginRight: 'auto' }}>{m.title} <span style={small}>· {kindText(m)} · {date(m.at)}{extra ? ' · From your teacher' : ''}</span></span>
          <OpenMaterial m={m} />
        </div>
      ))}
      {list.length > 5 && !all && <button onClick={() => setAll(true)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '6px 12px', fontSize: '13px' }}>Show more ({list.length - 5})</button>}
    </div>
  );
};

// 🖼️ Step 11: the first and the last piece of every 90 days, side by side; the newest period first
const ThenAndNow = ({ list }) => {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const piece = (x, name) => (
    <a href={`${API_URL}${x.open}`} target="_blank" rel="noopener noreferrer" style={{ flex: '1 1 0', minWidth: 0, color: '#2d3436', textDecoration: 'none' }}>
      <div style={{ ...small, fontWeight: 'bold' }}>{name} · {date(x.at)}</div>
      {x.type === 'application/pdf' ? <div style={{ border: '1px solid #dfe6e9', borderRadius: '8px', padding: '30px 8px', textAlign: 'center' }}>📄 Open the PDF</div> : <img src={`${API_URL}${x.open}`} alt={`${name}: ${x.what}`} loading="lazy" style={{ width: '100%', height: '170px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #dfe6e9', display: 'block' }} />}
      <div style={small}>{x.what}</div>
    </a>
  );
  return (
    <div style={{ marginTop: '12px' }}>
      <b>My work, then and now</b>
      {(all ? list : list.slice(0, 1)).map((s) => <div key={s.first.id} style={{ display: 'flex', gap: '12px', padding: '6px 0' }}>{piece(s.first, 'First')}{piece(s.last, 'Last')}</div>)}
      {list.length > 1 && !all && <button onClick={() => setAll(true)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '6px 12px', fontSize: '13px' }}>Show earlier ({list.length - 1})</button>}
    </div>
  );
};

// To do on top, then "Handed in". ONE list, so a homework that moves keeps its open form (e.g. a photo is being replaced)
const Lines = ({ todo, done, page, navigate, change }) => [
  ...todo.map((h) => <Line key={h.id} h={h} label={partLabel(page, h)} material={materialOf(page, h)} navigate={navigate} onChange={change} />),
  done.length > 0 && <div key="handed-in" style={{ margin: '14px 0 6px', fontWeight: 'bold', color: '#1e8449' }}>Handed in and done</div>,
  ...done.map((h) => <Line key={h.id} h={h} label={partLabel(page, h)} material={materialOf(page, h)} navigate={navigate} onChange={change} />)
];

const load = () => axios.get(`${API_URL}/api/homework/mine`, auth()).then((r) => r.data);
// 📥 Step 5: a homework changed (handed in, a photo added...): it goes to the right list, without loading the page again
const put = (page, h) => {
  const out = (list) => (list || []).filter((x) => x.id !== h.id);
  const same = (list) => (list || []).map((x) => (x.id === h.id ? h : x));
  const isDone = (page.done || []).some((x) => x.id === h.id);
  if (h.handedAt || h.checked?.result === 'done') return isDone ? { ...page, done: same(page.done) } : { ...page, todo: out(page.todo), done: [h, ...(page.done || [])] };
  return isDone ? { ...page, done: out(page.done), todo: [h, ...page.todo] } : { ...page, todo: same(page.todo) };
};
const partLabel = (page, h) => page.boxes.find((b) => b.key === h.part)?.label || '';

// The top of the dashboard
export const HomeworkBox = () => {
  const navigate = useNavigate();
  const [page, setPage] = useState(null);
  useEffect(() => {
    let alive = true;
    load().then((d) => { if (alive) setPage(d); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!page) return null;
  const fresh = (page.done || []).filter((h) => Date.now() - new Date(h.handedAt || h.checked?.at) < (h.handedAt ? 1 : 3) * 86400000); // handed in today or checked in the last 3 days: still shown here
  const groups = page.children.length ? page.children.map((c) => ({ ...c, todo: page.todo.filter((h) => !h.child || h.child === c.id) })) : [{ id: '', name: '', todo: page.todo }];
  return (
    <div style={{ ...box, border: '2px solid #0984e3' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
        <strong style={{ fontSize: '17px' }}>🏠 Homework to do</strong>
        <button onClick={() => navigate('/my-materials')} style={btn('#0984e3')}>📚 My materials</button>
      </div>
      {groups.map((g) => (
        <div key={g.id}>
          {g.name && <div style={{ fontWeight: 'bold', color: '#0984e3', marginTop: '6px' }}>{g.name}</div>}
          {!g.todo.length && <p style={{ ...small, margin: '4px 0' }}>No homework now.</p>}
          <Lines todo={g.todo.slice(0, 4)} done={fresh.filter((h) => !g.id || !h.child || h.child === g.id)} page={page} navigate={navigate} change={(x) => setPage((p) => put(p, x))} />
          {g.todo.length > 4 && <div style={small}>and {g.todo.length - 4} more in My materials</div>}
        </div>
      ))}
    </div>
  );
};

export default function MyMaterials() {
  const navigate = useNavigate();
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [child, setChild] = useState('');
  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    load().then((d) => { setPage(d); setChild(d.children[0]?.id || ''); })
      .catch((e) => setError(e.response?.data?.message || 'No answer from the LMS. Check the internet and open the page again.'));
  }, [navigate]);

  const wrap = { maxWidth: '760px', margin: '0 auto', padding: '20px 14px 60px' };
  const back = <button onClick={() => navigate('/dashboard')} style={btn('#dfe6e9', '#2d3436')}>← My dashboard</button>;
  if (error) return <div style={wrap}><p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {error}</p>{back}</div>;
  if (!page) return <div style={wrap}>Loading...</div>;
  const mineOnly = (h) => !page.children.length || !h.child || h.child === child;
  const todo = page.todo.filter(mineOnly);
  const done = (page.done || []).filter(mineOnly);
  const change = (x) => setPage((p) => put(p, x));

  return (
    <div style={wrap}>
      <ChoosePassword />
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {back}
        <h1 style={{ margin: 0, fontSize: '25px' }}>📚 My materials</h1>
        <button onClick={() => navigate('/class-history')} style={btn('#6c5ce7')}>🕰 Class history</button>
      </div>
      {page.children.length > 0 && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {page.children.map((c) => <button key={c.id} aria-pressed={child === c.id} onClick={() => setChild(c.id)} style={{ ...btn(child === c.id ? '#0984e3' : '#dfe6e9', child === c.id ? 'white' : '#2d3436'), fontSize: '16px', padding: '10px 18px' }}>{c.name}</button>)}
        </div>
      )}

      <div style={{ ...box, border: '2px solid #0984e3' }}>
        <h2 style={{ margin: '0 0 6px', fontSize: '19px' }}>🏠 Homework to do</h2>
        {!todo.length && <p style={{ ...small, margin: 0 }}>No homework now.</p>}
        <Lines todo={todo} done={done} page={page} navigate={navigate} change={change} />
      </div>

      {page.boxes.map((b) => {
        const mine = todo.filter((h) => h.part === b.key).length;
        const materials = (page.materials || []).filter((m) => m.part === b.key && (!m.child || !page.children.length || m.child === child)); // 📎 step 7
        return (
          <div key={b.key || 'general'} style={box}>
            <h2 style={{ margin: 0, fontSize: '18px' }}>{ICONS[b.subject] || '📘'} {b.label}</h2>
            <div style={small}>{[b.teacherName, mine ? `${mine} homework to do` : ''].filter(Boolean).join(' · ')}</div>
            {b.at[child] && <p style={{ margin: '10px 0 0' }}><b>You are at:</b> {b.at[child]}</p>}
            <MyLetters letters={b.letters?.[child]} />
            <Materials title="Materials" list={materials.filter((m) => m.source === 'library')} />
            <Materials title="Extras" list={materials.filter((m) => m.source === 'extra')} extra />
            <ThenAndNow list={(b.samples || []).filter((s) => !s.child || !page.children.length || s.child === child)} />
            {b.lessons.length > 0 && (
              <div style={{ marginTop: '12px' }}>
                <b>Last lessons</b>
                {b.lessons.map((l) => (
                  <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '7px 0', borderTop: '1px solid #f1f2f6' }}>
                    <span style={{ marginRight: 'auto' }}>{l.title} <span style={small}>· {date(l.at)}</span></span>
                    <button onClick={() => navigate(`/my-lessons/${l.id}`)} style={{ ...btn('#1A4D2E'), padding: '6px 12px', fontSize: '13px' }}>Open</button>
                  </div>
                ))}
              </div>
            )}
            {b.marks.length > 0 && (
              <div style={{ marginTop: '12px' }}>
                <b>Last recitations</b>
                {b.marks.map((m) => <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '6px 0', borderTop: '1px solid #f1f2f6' }}><span>{m.what} <span style={small}>· {date(m.at)}</span></span><b>{m.mark}/10</b></div>)}
              </div>
            )}
            {!b.at[child] && !b.letters?.[child]?.work.length && !b.letters?.[child]?.ok.length && !materials.length && !b.lessons.length && !b.marks.length && <p style={{ ...small, margin: '8px 0 0' }}>Nothing here yet. It fills in after your classes.</p>}
          </div>
        );
      })}
    </div>
  );
}
