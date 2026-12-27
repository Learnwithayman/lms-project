import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { prepareFile, sizeText } from '../utils/photo';
import OpenMaterial, { kindText } from '../components/OpenMaterial';
import { AllPosts } from '../components/ClassroomPosts'; // 📢❓ LWA Classroom

// 📚 ITEM 47 step 7 (27 Dec 2026): THE LIBRARY (/library), admin only: our own files and links, by subject, that teachers pick
// from in class; and "Extras from teachers": everything the teachers added themselves (open, remove, add to the library).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = (more) => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...more } });
const errText = (e) => e.response?.data?.message || (e.isAxiosError ? 'No answer from the LMS. Check the internet and try again.' : e.message) || 'Something went wrong.';

const LEVELS = [['', 'All levels'], ['young', 'Young'], ['junior', 'Junior'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']];
const LANGS = [['', 'English + Arabic'], ['en', 'English'], ['ar', 'Arabic']];
const box = { backgroundColor: '#fff', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)', padding: '18px 22px', marginBottom: '18px', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ display: 'inline-block', backgroundColor: bg, color, border: 'none', borderRadius: '6px', padding: '8px 14px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' });
const input = { width: '100%', padding: '9px', borderRadius: '6px', border: '1px solid #ccc', boxSizing: 'border-box', fontSize: '14px', margin: 0 };
const small = { fontSize: '13px', color: '#636e72' };
const row = { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' };
const hidden = { position: 'absolute', width: '1px', height: '1px', opacity: 0, overflow: 'hidden' };
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const EMPTY = { title: '', part: '', level: '', lang: '', url: '' };

const Fields = ({ value, parts, onChange, link }) => {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
  const select = (key, label, list) => <select aria-label={label} value={value[key]} onChange={set(key)} style={{ ...input, flex: '1 1 150px', width: 'auto' }}>{list.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  return (
    <>
      <input dir="auto" aria-label="Name" value={value.title} maxLength={120} onChange={set('title')} placeholder="Name, e.g. Fiqh lesson 4: how to make wudu" style={{ ...input, marginBottom: '8px' }} />
      <div style={{ ...row, marginBottom: '8px' }}>
        {select('part', 'Subject', [['', 'Choose the subject...'], ...parts.map((p) => [p.key, p.label])])}
        {select('level', 'Level', LEVELS)}
        {select('lang', 'Language', LANGS)}
      </div>
      {link && <input aria-label="Link" value={value.url} maxLength={600} onChange={set('url')} placeholder={link} style={{ ...input, marginBottom: '8px' }} />}
    </>
  );
};

export default function Library() {
  const navigate = useNavigate();
  const [page, setPage] = useState(null); // { parts, items }
  const [extras, setExtras] = useState([]);
  const [blocked, setBlocked] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null); // { blob, isPdf, name }
  const [edit, setEdit] = useState(null); // { id, ...fields } an item, or { give, ...fields } an extra on its way to the library
  const [show, setShow] = useState(''); // subject
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([axios.get(`${API_URL}/api/library`, auth()), axios.get(`${API_URL}/api/library/extras`, auth())]);
    setPage(a.data); setExtras(b.data.extras);
  }, []);
  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    load().catch((e) => setBlocked(errText(e)));
  }, [navigate, load]);

  const act = async (job) => {
    setBusy(true); setMessage(null);
    try { const text = await job(); await load(); setMessage({ ok: true, text }); } catch (e) { setMessage({ ok: false, text: errText(e) }); }
    setBusy(false);
  };
  const choose = async (e, then) => {
    const chosen = e.target.files?.[0];
    e.target.value = ''; // the same file can be chosen again
    if (!chosen) return;
    setBusy(true); setMessage(null);
    try { then({ ...(await prepareFile(chosen)), name: chosen.name }); } catch (err) { setMessage({ ok: false, text: errText(err) }); }
    setBusy(false);
  };
  const picker = (label, color, then) => <label style={{ ...btn(color, color === '#dfe6e9' ? '#2d3436' : 'white'), opacity: busy ? 0.5 : 1 }}>{label}<input type="file" disabled={busy} accept="image/*,application/pdf" onChange={(e) => choose(e, then)} style={hidden} /></label>;
  const sendFile = (method, url, f, params) => axios({ method, url: `${API_URL}/api/library${url}`, data: f.blob, params, ...auth({ 'Content-Type': f.blob.type }), timeout: 150000 });

  const add = () => act(async () => {
    const { url, ...fields } = form;
    if (file) await sendFile('post', '', file, fields);
    else await axios.post(`${API_URL}/api/library/link`, form, auth());
    setForm({ ...EMPTY, part: form.part, level: form.level, lang: form.lang }); setFile(null);
    return `"${form.title}" is in the library.`;
  });
  const save = (m, more = {}) => act(async () => {
    await axios.put(`${API_URL}/api/library/${m.id}`, { title: m.title, part: m.part, level: m.level, lang: m.lang, hidden: m.hidden, url: m.url, ...more }, auth());
    setEdit(null);
    return 'Saved.';
  });
  const replace = (m, f) => act(async () => { await sendFile('put', `/${m.id}/file`, f); return `"${m.title}" has the new file now. Everyone who has it opens the new one.`; });
  const removeExtra = (x) => { if (window.confirm(`Remove "${x.title}"? ${x.who.join(', ')} will not see it any more.`)) act(async () => { await axios.delete(`${API_URL}/api/library/extras/${x.id}`, auth()); return 'Removed.'; }); };
  const toLibrary = () => act(async () => {
    await axios.post(`${API_URL}/api/library/extras/${edit.give}/library`, edit, auth());
    setEdit(null);
    return `"${edit.title}" is in the library.`;
  });

  const wrap = { maxWidth: '860px', margin: '0 auto', padding: '24px 16px 60px' };
  if (blocked) return <div style={wrap}><p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {blocked}</p><button onClick={() => navigate('/dashboard')} style={btn('#dfe6e9', '#2d3436')}>← Back</button></div>;
  if (!page) return <div style={wrap}>Loading...</div>;

  const label = (key) => page.parts.find((p) => p.key === key)?.label || 'Another subject';
  const name = (list, key) => (key ? list.find(([k]) => k === key)?.[1] : '');
  const used = [...new Set(page.items.map((m) => m.part))];
  const items = page.items.filter((m) => !show || m.part === show);
  const canAdd = form.title.trim() && form.part && (file || form.url.trim());

  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px', flexWrap: 'wrap' }}>
        <button onClick={() => navigate('/fresh-start')} style={btn('#dfe6e9', '#2d3436')}>← Back</button>
        <h1 style={{ margin: 0, fontSize: '26px' }}>📚 Library</h1>
      </div>
      {message && <p role="status" style={{ ...box, position: 'sticky', top: '8px', zIndex: 10, padding: '12px 18px', backgroundColor: message.ok ? '#f1f8f4' : '#fdecea', color: message.ok ? '#1e8449' : '#c0392b' }}>{message.text}</p>}

      <div style={box}>
        <h2 style={{ marginTop: 0, fontSize: '20px' }}>Add a material</h2>
        <p style={{ ...small, marginTop: 0 }}>Our own files only: a photo or a PDF up to 10 MB, or a link. Teachers find it in class, under its subject.</p>
        <Fields value={form} parts={page.parts} onChange={setForm} link={file ? '' : 'Paste a link, or choose a file below'} />
        <div style={row}>
          {file ? <span style={small}>{file.isPdf ? '📄' : '🖼️'} {file.name} · {sizeText(file.blob.size)} <button type="button" onClick={() => setFile(null)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '4px 10px', fontSize: '13px' }}>Another one</button></span> : !form.url.trim() && picker('📁 Choose a photo or PDF', '#6c5ce7', setFile)}
          <button type="button" disabled={busy || !canAdd} onClick={add} style={{ ...btn('#00b894'), opacity: busy || !canAdd ? 0.5 : 1 }}>{busy ? 'One moment...' : 'Add to the library'}</button>
        </div>
      </div>

      <div style={box}>
        <h2 style={{ marginTop: 0, fontSize: '20px' }}>In the library ({page.items.length})</h2>
        {used.length > 1 && <select aria-label="Show one subject" value={show} onChange={(e) => setShow(e.target.value)} style={{ ...input, marginBottom: '8px' }}><option value="">All subjects</option>{used.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select>}
        {!page.items.length && <p style={small}>Nothing yet.</p>}
        {items.map((m) => (
          <div key={m.id} style={{ borderTop: '1px solid #eee', padding: '10px 0', opacity: m.hidden ? 0.65 : 1 }}>
            {edit?.id === m.id ? (
              <>
                <Fields value={edit} parts={page.parts} onChange={setEdit} link={m.type === 'link' ? 'The link' : ''} />
                <div style={row}><button type="button" disabled={busy} onClick={() => save(edit)} style={btn('#00b894')}>Save</button><button type="button" onClick={() => setEdit(null)} style={btn('#dfe6e9', '#2d3436')}>Cancel</button></div>
              </>
            ) : (
              <>
                <div dir="auto"><b>{m.title}</b>{m.hidden && ' (hidden)'}</div>
                <div style={small}>{[label(m.part), name(LEVELS, m.level), name(LANGS, m.lang), kindText(m), m.students ? `${m.students} ${m.students === 1 ? 'student has' : 'students have'} it` : ''].filter(Boolean).join(' · ')}</div>
                <div style={{ ...row, marginTop: '6px' }}>
                  <OpenMaterial m={m} />
                  <button type="button" disabled={busy} onClick={() => setEdit({ ...m, url: m.url || '' })} style={btn('#dfe6e9', '#2d3436')}>Change</button>
                  {m.type !== 'link' && picker('Replace the file', '#dfe6e9', (f) => replace(m, f))}
                  <button type="button" disabled={busy} onClick={() => save(m, { hidden: !m.hidden })} title="Teachers do not see a hidden material. The students who have it keep it." style={btn('#dfe6e9', '#2d3436')}>{m.hidden ? 'Show again' : 'Hide'}</button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      <div style={box}>
        <h2 style={{ marginTop: 0, fontSize: '20px' }}>Extras from teachers ({extras.length})</h2>
        {!extras.length && <p style={small}>Nothing yet. Everything a teacher adds in class is listed here.</p>}
        {extras.map((x) => (
          <div key={x.id} style={{ borderTop: '1px solid #eee', padding: '10px 0' }}>
            <div dir="auto"><b>{x.title}</b></div>
            <div style={small}>{[x.teacherName, date(x.at), x.partLabel, kindText(x)].filter(Boolean).join(' · ')}</div>
            <div style={small}>For: {x.who.join(', ')}</div>
            {edit?.give === x.id ? (
              <div style={{ marginTop: '8px' }}>
                <Fields value={edit} parts={page.parts} onChange={setEdit} />
                <div style={row}><button type="button" disabled={busy} onClick={toLibrary} style={btn('#00b894')}>Add to the library</button><button type="button" onClick={() => setEdit(null)} style={btn('#dfe6e9', '#2d3436')}>Cancel</button></div>
              </div>
            ) : (
              <div style={{ ...row, marginTop: '6px' }}>
                <OpenMaterial m={x} />
                {x.inLibrary ? <span style={{ ...small, color: '#1e8449', fontWeight: 'bold' }}>In the library ✓</span> : x.type !== 'missing' && <button type="button" disabled={busy} onClick={() => setEdit({ ...EMPTY, give: x.id, title: x.title, part: x.part })} style={btn('#dfe6e9', '#2d3436')}>Add to the library</button>}
                <button type="button" disabled={busy} onClick={() => removeExtra(x)} style={btn('#fdecea', '#c0392b')}>Remove</button>
              </div>
            )}
          </div>
        ))}
      </div>

      <AllPosts style={box} />
    </div>
  );
}
