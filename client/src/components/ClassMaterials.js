import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { prepareFile, sizeText } from '../utils/photo';
import OpenMaterial, { kindText } from './OpenMaterial';

// 📎 ITEM 47 step 7 (27 Dec 2026): the teacher's box MATERIALS, on the class card and in the End Class window, at class time
// only: one tap gives a material of the library; "Add an extra" = their own photo, PDF or link (3 per class). The student
// sees it right away on "My materials". Never required. The server reads the class from the Calendar for every tap.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = (more) => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...more }, timeout: 45000 });
const errText = (e) => e.response?.data?.message || (e.isAxiosError ? 'No answer from the LMS. Check the internet and try again.' : e.message);
const BEFORE = 10 * 60000;
const AFTER = 30 * 60000;
const LEVEL = { young: 'Young', junior: 'Junior', intermediate: 'Intermediate', advanced: 'Advanced' };
const LANG = { en: 'English', ar: 'Arabic' };

const btn = (bg, color = 'white') => ({ display: 'inline-block', background: bg, color, border: 'none', borderRadius: '6px', padding: '7px 12px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' });
const plain = { background: 'none', border: 'none', color: '#636e72', textDecoration: 'underline', cursor: 'pointer', fontSize: '13px', padding: '4px' };
const small = { fontSize: '13px', color: '#636e72' };
const row = { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' };
const input = { width: '100%', boxSizing: 'border-box', padding: '8px', border: '1px solid #ccc', borderRadius: '6px', font: 'inherit', fontSize: '14px', margin: 0 };
const hidden = { position: 'absolute', width: '1px', height: '1px', opacity: 0, overflow: 'hidden' };
const line = { borderTop: '1px solid #e3e8e4', padding: '8px 0' };
const Chip = ({ on, onClick, children }) => (
  <button type="button" aria-pressed={on} onClick={onClick} style={{ padding: '6px 11px', borderRadius: '14px', fontSize: '13px', cursor: 'pointer', fontWeight: on ? 'bold' : 'normal', border: `1px solid ${on ? '#0984e3' : '#dfe6e9'}`, backgroundColor: on ? '#e8f4fd' : '#fff', color: on ? '#0984e3' : '#2d3436' }}>{children}</button>
);
const NEW = { title: '', url: '', file: null };

export default function ClassMaterials({ cls, today = [], inEndClass = false }) {
  const start = new Date(cls.startTime).getTime();
  const end = new Date(cls.endTime).getTime();
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null); // { parts, children, left, items, extras }
  const [part, setPart] = useState('');
  const [child, setChild] = useState(''); // '' = all
  const [find, setFind] = useState('');
  const [adding, setAdding] = useState(null); // NEW = the form "Add an extra" is open
  const [older, setOlder] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const preview = useRef('');
  const classId = cls.id || '';

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => { clearInterval(t); if (preview.current) URL.revokeObjectURL(preview.current); };
  }, []);
  if (now < start - BEFORE || now > end + AFTER) return null;

  const act = async (name, job, after) => {
    setBusy(name); setError('');
    try {
      const res = await job();
      setBox(res.data);
      if (after) after(res.data);
    } catch (e) { setError(errText(e)); }
    setBusy('');
  };
  const load = () => act('load', () => axios.get(`${API_URL}/api/library/class`, { ...auth(), params: { class: classId } }), (b) => {
    if (!b.parts.some((p) => p.key === part)) setPart((b.parts.find((p) => today.includes(p.key)) || b.parts[0]).key);
  });
  const children = child ? [child] : [];
  const give = (m) => act(m.id, () => axios.post(`${API_URL}/api/library/class/give`, { class: classId, item: m.id, children }, auth()));
  const takeOff = (kind, m) => act(m.id, () => axios.delete(`${API_URL}/api/library/class/${kind}/${m.id}`, { ...auth(), params: { class: classId } }));

  const setFile = (file) => {
    if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = file ? URL.createObjectURL(file.blob) : '';
    setAdding((a) => ({ ...a, file }));
  };
  const pick = async (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = ''; // the same photo can be chosen again
    if (!chosen) return;
    setBusy('file'); setError('');
    try { setFile(await prepareFile(chosen)); } catch (err) { setError(errText(err)); }
    setBusy('');
  };
  const close = () => { setFile(null); setAdding(null); setError(''); };
  const add = () => act('add', () => (adding.file
    ? axios.post(`${API_URL}/api/library/class/extra`, adding.file.blob, { ...auth({ 'Content-Type': adding.file.blob.type }), timeout: 150000, params: { class: classId, part, title: adding.title, children: children.join(',') } })
    : axios.post(`${API_URL}/api/library/class/extra-link`, { class: classId, part, title: adding.title, url: adding.url, children }, auth())), close);

  const frame = { border: '1px solid #b8d4ee', borderRadius: '10px', padding: inEndClass ? '8px 14px' : '10px 14px', margin: inEndClass ? '10px 0 0' : '0 0 14px', background: '#fff', color: '#2d3436', textAlign: 'left' };
  const head = (
    <div style={{ ...row, justifyContent: 'space-between' }}>
      <b>📎 Materials</b>
      <button type="button" disabled={busy === 'load'} aria-expanded={open} onClick={() => { if (!open) load(); setOpen(!open); }} style={btn(open ? '#dfe6e9' : '#0984e3', open ? '#2d3436' : 'white')}>{open ? 'Close' : 'Give a material'}</button>
    </div>
  );
  const wrong = error && <p role="alert" style={{ color: '#c0392b', fontSize: '14px', margin: '8px 0 0' }}>{error}</p>;
  if (!open || !box) return <div style={frame}>{head}{open && busy === 'load' && <p style={small}>Loading…</p>}{open && wrong}</div>;

  const name = box.children.find((c) => c.id === child)?.name;
  const items = box.items.filter((m) => m.part === part);
  const found = items.filter((m) => m.title.toLowerCase().includes(find.trim().toLowerCase()));
  const extras = box.extras.filter((m) => m.part === part);
  const has = (m) => (child ? m.who.includes(name) : m.has === 'all');
  const now3 = extras.filter((m) => m.today);
  const before = extras.filter((m) => !m.today);
  const extraLine = (m) => (
    <div key={m.id} style={line}>
      <div dir="auto"><b>{m.title}</b></div>
      <div style={small}>{[kindText(m), m.who.join(', '), m.today ? 'the student sees it now' : new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}</div>
      <div style={{ ...row, marginTop: '6px' }}><OpenMaterial m={m} /><button type="button" disabled={!!busy} onClick={() => takeOff('extra', m)} style={plain}>Take off</button></div>
    </div>
  );
  const ready = adding && adding.title.trim() && (adding.file || adding.url.trim());

  return (
    <div style={frame}>
      {head}
      {box.parts.length > 1 && <div style={{ ...row, marginTop: '10px' }}>{box.parts.map((p) => <Chip key={p.key} on={part === p.key} onClick={() => { setPart(p.key); setFind(''); }}>{p.label}</Chip>)}</div>}
      {box.children.length > 1 && <div style={{ ...row, marginTop: '8px' }}><span style={small}>For</span><Chip on={!child} onClick={() => setChild('')}>All</Chip>{box.children.map((c) => <Chip key={c.id} on={child === c.id} onClick={() => setChild(c.id)}>{c.name}</Chip>)}</div>}
      {wrong}

      <div style={{ marginTop: '12px', fontWeight: 'bold', fontSize: '14px' }}>📚 From the library</div>
      {items.length > 5 && <input aria-label="Search the library" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search" style={{ ...input, margin: '6px 0' }} />}
      {!found.length && <p style={{ ...small, margin: '4px 0 8px' }}>{items.length ? 'Nothing with this name.' : 'Nothing in the library for this subject yet.'}</p>}
      <div style={{ maxHeight: '320px', overflowY: 'auto' }}>
        {found.map((m) => (
          <div key={m.id} style={line}>
            <div dir="auto"><b>{m.title}</b></div>
            <div style={small}>{[kindText(m), LEVEL[m.level], LANG[m.lang]].filter(Boolean).join(' · ')}</div>
            <div style={{ ...row, marginTop: '6px' }}>
              <OpenMaterial m={m} />
              {!has(m) && <button type="button" disabled={!!busy} onClick={() => give(m)} style={btn('#00b894')}>{name ? `Give to ${name}` : cls.groupId ? 'Give to everyone' : 'Give'}</button>}
              {m.has && <span style={{ color: '#1e8449', fontWeight: 'bold', fontSize: '13px' }}>{m.has === 'all' ? 'Given ✓' : m.who.length ? `${m.who.join(', ')} ✓` : 'Some have it ✓'}</span>}
              {m.has && <button type="button" disabled={!!busy} onClick={() => takeOff('library', m)} style={plain}>Take off</button>}
            </div>
          </div>
        ))}
      </div>

      <div style={{ marginTop: '12px', fontWeight: 'bold', fontSize: '14px' }}>✏️ Your extras</div>
      {now3.map(extraLine)}
      {before.length > 0 && <button type="button" onClick={() => setOlder(!older)} style={plain}>{older ? 'Hide the earlier ones' : `Earlier ones (${before.length})`}</button>}
      {older && before.map(extraLine)}
      {!adding && (box.left > 0
        ? <div style={{ marginTop: '6px' }}><button type="button" onClick={() => { setAdding(NEW); setError(''); }} style={btn('#6c5ce7')}>+ Add an extra</button> <span style={small}>{box.left} left in this class</span></div>
        : <p style={{ ...small, margin: '6px 0 0' }}>You have added 3 extras in this class. That is the most.</p>)}
      {adding && (
        <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '10px 12px', marginTop: '8px' }}>
          <input dir="auto" autoFocus aria-label="Name of the extra" value={adding.title} maxLength={120} onChange={(e) => setAdding({ ...adding, title: e.target.value })} placeholder="A short name, e.g. My drawing of the letter haa" style={input} />
          {!adding.file && <input aria-label="Link" value={adding.url} maxLength={600} onChange={(e) => setAdding({ ...adding, url: e.target.value })} placeholder="Paste a link, or choose a file below" style={{ ...input, marginTop: '8px' }} />}
          {adding.file ? (
            <div style={{ ...row, marginTop: '8px' }}>
              {adding.file.isPdf ? <span style={btn('#dfe6e9', '#2d3436')}>📄 PDF</span> : <img src={preview.current} alt="The extra" style={{ width: '92px', height: '92px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #dfe6e9' }} />}
              <span style={small}>{sizeText(adding.file.blob.size)}</span>
              <button type="button" disabled={!!busy} onClick={() => setFile(null)} style={plain}>Another one</button>
            </div>
          ) : !adding.url.trim() && (
            <div style={{ ...row, marginTop: '8px' }}>
              <label style={btn('#0984e3')}>📷 Take a photo<input type="file" disabled={!!busy} accept="image/*" capture="environment" onChange={pick} style={hidden} /></label>
              <label style={btn('#6c5ce7')}>📁 Choose a photo or PDF<input type="file" disabled={!!busy} accept="image/*,application/pdf" onChange={pick} style={hidden} /></label>
            </div>
          )}
          <p style={{ ...small, margin: '8px 0' }}>Please: no whole books, and Qur'an text only from our materials. In pictures: girls in full hijab, and no student's face or name. Watch a video to the end before you add it.</p>
          <div style={row}>
            <button type="button" disabled={!!busy || !ready} onClick={add} style={{ ...btn('#00b894'), opacity: busy || !ready ? 0.5 : 1 }}>{busy === 'add' ? 'Saving...' : `Add${name ? ` for ${name}` : box.children.length > 1 ? ' for all' : ''}`}</button>
            <button type="button" disabled={busy === 'add'} onClick={close} style={btn('#dfe6e9', '#2d3436')}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
