import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { prepareFile } from '../utils/photo';

// 📎 2 Jan 2027 (Ayman): students ATTACH THEIR WORK FREELY: photos, PDF files and links.
// - LinkAdder: the links (used by HandIn too). What is typed but not added yet is sent as well (allLinks).
// - AttachBox: files + links of a message, a question or free work. Each file is saved the moment it is chosen; it goes to the
//   teacher only with "Send". value = { files, links, typed }, onChange gets a function (old → new), onBusy(true / false).
// - WorkShown: what was sent, for the student and the teacher.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = (more) => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...more } });
const errText = (e) => e.response?.data?.message || (e.isAxiosError ? 'No answer from the LMS. Check the internet and try again.' : e.message);
const MAX_FILES = 5;
const MAX_LINKS = 3;
export const EMPTY = { files: [], links: [], typed: '' };
export const allLinks = (v) => [...v.links, v.typed.trim()].filter(Boolean);
export const isEmpty = (v) => !v.files.length && !allLinks(v).length;

const btn = (bg, color = 'white') => ({ display: 'inline-block', background: bg, color, border: 'none', borderRadius: '8px', padding: '9px 13px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' });
const plain = { background: 'none', border: 'none', color: '#c0392b', cursor: 'pointer', fontSize: '12px', padding: '5px 2px', fontWeight: 'bold' };
const row = { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' };
const thumb = { width: '92px', height: '92px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #dfe6e9', display: 'block' };
const hidden = { position: 'absolute', width: '1px', height: '1px', opacity: 0, overflow: 'hidden' };
const Pdf = () => <span style={{ ...thumb, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f6fa', fontWeight: 'bold', color: '#2d3436', boxSizing: 'border-box' }}>📄 PDF</span>;
// The whole address is shown, so everyone sees where a link goes
const LinkText = ({ url }) => <a href={url} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere', minWidth: 0 }}>🔗 {url}</a>;

export function LinkAdder({ links, typed, onLinks, onTyped, disabled, ar = false }) {
  const add = () => { const x = typed.trim(); if (x) { onLinks([...links, x]); onTyped(''); } };
  return (
    <div style={{ marginTop: '10px' }}>
      {links.map((url, i) => (
        <div key={`${url}-${i}`} dir="ltr" style={{ ...row, flexWrap: 'nowrap', fontSize: '14px', marginBottom: '4px' }}>
          <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}>🔗 {url}</span>
          <button type="button" disabled={disabled} onClick={() => onLinks(links.filter((x, n) => n !== i))} style={{ ...plain, flex: 'none' }}>{ar ? 'احذف' : 'Take off'}</button>
        </div>
      ))}
      {links.length < MAX_LINKS && (
        <div style={{ ...row, flexWrap: 'nowrap' }}>
          <input dir="ltr" type="url" inputMode="url" aria-label={ar ? 'رابط' : 'A link'} value={typed} disabled={disabled} maxLength={600} onChange={(e) => onTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder={ar ? '🔗 ألصق رابطًا (اختياري)' : '🔗 Paste a link (optional)'} style={{ flex: '1 1 0', minWidth: 0, width: '100%', margin: 0, boxSizing: 'border-box', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', font: 'inherit', fontSize: '15px', WebkitUserSelect: 'text', userSelect: 'text' }} />
          {typed.trim() && links.length < MAX_LINKS - 1 && <button type="button" disabled={disabled} onClick={add} style={{ ...btn('#dfe6e9', '#2d3436'), flex: 'none' }}>{ar ? 'أضف رابطًا آخر' : '+ Another link'}</button>}
        </div>
      )}
    </div>
  );
}

export function AttachBox({ value, onChange, onBusy, disabled }) {
  const [queue, setQueue] = useState([]); // chosen, not saved yet: [{ key, blob, isPdf, preview, pct, error }]
  const [previews, setPreviews] = useState({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const alive = useRef(true);
  const urls = useRef([]);
  useEffect(() => { alive.current = true; const list = urls.current; return () => { alive.current = false; list.forEach((u) => URL.revokeObjectURL(u)); }; }, []);
  const waiting = busy || queue.length > 0;
  useEffect(() => { onBusy(waiting); }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  const patch = (key, x) => { if (alive.current) setQueue((q) => q.map((o) => (o.key === key ? { ...o, ...x } : o))); };
  const quietly = (id) => axios.delete(`${API_URL}/api/classroom/attach/${id}`, auth()).catch(() => {}); // not sent: the clean-up takes it anyway

  const sendAll = async (list) => {
    setBusy(true);
    for (const one of list) {
      patch(one.key, { error: '', pct: 0 });
      try {
        const { data } = await axios.post(`${API_URL}/api/classroom/attach`, one.blob, { ...auth({ 'Content-Type': one.blob.type }), timeout: 150000, onUploadProgress: (p) => patch(one.key, { pct: p.total ? Math.round((p.loaded / p.total) * 100) : 0 }) });
        if (!alive.current) { quietly(data.file.id); return; } // the form was closed meanwhile
        setPreviews((p) => ({ ...p, [data.file.id]: one.preview }));
        setQueue((q) => q.filter((x) => x.key !== one.key));
        onChange((v) => ({ ...v, files: [...v.files, data.file] }));
      } catch (err) { patch(one.key, { error: errText(err) }); }
    }
    if (alive.current) setBusy(false);
  };
  const pick = async (e) => {
    const chosen = Array.from(e.target.files || []);
    e.target.value = '';
    if (!chosen.length) return;
    const room = MAX_FILES - value.files.length - queue.length;
    setProblem(chosen.length > room ? `Up to ${MAX_FILES} photos or files.` : '');
    setBusy(true);
    const ready = [];
    for (const f of chosen.slice(0, Math.max(0, room))) {
      try {
        const x = await prepareFile(f);
        const preview = URL.createObjectURL(x.blob);
        urls.current.push(preview);
        ready.push({ ...x, preview, key: `${Date.now()}-${ready.length}`, pct: 0, error: '' });
      } catch (err) { if (alive.current) setProblem(errText(err)); }
    }
    if (!alive.current) return;
    setQueue((q) => [...q, ...ready]);
    await sendAll(ready);
  };
  const takeOff = (f) => { onChange((v) => ({ ...v, files: v.files.filter((x) => x.id !== f.id) })); quietly(f.id); };
  const choice = (label, color, extra) => <label style={{ ...btn(color), opacity: busy || disabled ? 0.5 : 1 }}>{label}<input type="file" disabled={busy || disabled} onChange={pick} style={hidden} {...extra} /></label>;
  const card = { width: '92px', fontSize: '12px', textAlign: 'center' };
  const failed = queue.find((q) => q.error);
  return (
    <div style={{ marginTop: '10px' }}>
      {(value.files.length > 0 || queue.length > 0) && (
        <div style={{ ...row, alignItems: 'flex-start', marginBottom: '10px' }}>
          {value.files.map((f) => (
            <div key={f.id} style={card}>
              {f.type === 'application/pdf' ? <Pdf /> : <img src={previews[f.id] || `${API_URL}${f.open}`} alt="Chosen" style={thumb} />}
              <button type="button" disabled={busy || disabled} onClick={() => takeOff(f)} style={plain}>Take off</button>
            </div>
          ))}
          {queue.map((q) => (
            <div key={q.key} style={card}>
              {q.isPdf ? <Pdf /> : <img src={q.preview} alt="Chosen" style={{ ...thumb, opacity: 0.6 }} />}
              {q.error ? <b style={{ color: '#c0392b' }}>NOT saved</b> : <span>{q.pct < 100 ? `Sending ${q.pct}%` : 'Saving...'}</span>}
              {q.error && <><button type="button" disabled={busy} onClick={() => sendAll([q])} style={{ ...btn('#e17055'), padding: '6px 8px', fontSize: '12px', marginTop: '4px' }}>Try again</button><button type="button" disabled={busy} onClick={() => setQueue((l) => l.filter((x) => x.key !== q.key))} style={plain}>Take off</button></>}
            </div>
          ))}
        </div>
      )}
      {(failed || problem) && <p role="alert" style={{ color: '#c0392b', margin: '0 0 8px', fontSize: '14px' }}>{failed ? failed.error : problem}</p>}
      {value.files.length + queue.length < MAX_FILES && (
        <div style={row}>
          {choice('📷 Take a photo', '#0984e3', { accept: 'image/*', capture: 'environment' })}
          {choice('📁 Choose photos or PDF', '#6c5ce7', { accept: 'image/*,application/pdf', multiple: true })}
        </div>
      )}
      <LinkAdder links={value.links} typed={value.typed} disabled={disabled} onLinks={(links) => onChange((v) => ({ ...v, links }))} onTyped={(typed) => onChange((v) => ({ ...v, typed }))} />
    </div>
  );
}
// The form was closed without sending: its files go away
export const forget = (v) => v?.files.forEach((f) => axios.delete(`${API_URL}/api/classroom/attach/${f.id}`, auth()).catch(() => {}));

export function WorkShown({ files = [], links = [] }) {
  if (!files.length && !links.length) return null;
  return (
    <div style={{ margin: '6px 0', fontSize: '14px' }}>
      {files.length > 0 && <div style={{ ...row, gap: '8px' }}>{files.map((f, i) => <a key={f.id} href={`${API_URL}${f.open}`} target="_blank" rel="noopener noreferrer" title="Open it big" style={{ textDecoration: 'none' }}>{f.type === 'application/pdf' ? <Pdf /> : <img src={`${API_URL}${f.open}`} alt={`Work ${i + 1}`} loading="lazy" style={thumb} />}</a>)}</div>}
      {links.map((url) => <div key={url} dir="ltr" style={{ marginTop: '4px' }}><LinkText url={url} /></div>)}
    </div>
  );
}
