import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { prepareFile, sizeText } from '../utils/photo';

// 📎 ITEM 47 step 3 (25 Dec 2026): TRY A FILE (/file-test): the admin and the test student send a photo or a PDF, open it and
// delete it, to be sure it works on real phones before the homework is built on it. Everyone else gets "Not found".
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = (more) => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...more } });
const errText = (e) => e.response?.data?.message || (e.isAxiosError ? 'No answer from the LMS. Check the internet and try again.' : e.message) || 'Something went wrong.';

const box = { backgroundColor: '#fff', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)', padding: '18px', marginBottom: '16px', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ display: 'inline-block', backgroundColor: bg, color, border: 'none', borderRadius: '8px', padding: '12px 16px', fontWeight: 'bold', fontSize: '15px', cursor: 'pointer', textDecoration: 'none' });
const small = { fontSize: '13px', color: '#636e72' };
const hidden = { position: 'absolute', width: '1px', height: '1px', opacity: 0, overflow: 'hidden' };

export default function FileTest() {
  const navigate = useNavigate();
  const [page, setPage] = useState(null); // { isAdmin, files }
  const [blocked, setBlocked] = useState('');
  const [picked, setPicked] = useState(null); // { blob, isPdf, before, preview }
  const [sent, setSent] = useState(null); // null = not sending, else per cent
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }

  const load = useCallback(() => axios.get(`${API_URL}/api/files`, auth()).then((r) => setPage(r.data)), []);
  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    load().catch((e) => setBlocked(errText(e)));
  }, [navigate, load]);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.preview); }, [picked]);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // the same file can be chosen again
    if (!file) return;
    setMessage(null);
    setBusy(true);
    try {
      const ready = await prepareFile(file);
      setPicked({ ...ready, before: file.size, preview: URL.createObjectURL(ready.blob) });
    } catch (err) {
      setMessage({ ok: false, text: errText(err) });
    }
    setBusy(false);
  };

  const send = async () => {
    setMessage(null);
    setBusy(true);
    setSent(0);
    try {
      await axios.post(`${API_URL}/api/files`, picked.blob, {
        ...auth({ 'Content-Type': picked.blob.type }),
        timeout: 150000,
        onUploadProgress: (p) => setSent(p.total ? Math.round((p.loaded / p.total) * 100) : 0)
      });
      setPicked(null);
      setMessage({ ok: true, text: '✅ Saved.' });
    } catch (err) { // the photo stays on the screen
      setMessage({ ok: false, text: errText(err) });
    }
    await load().catch(() => {});
    setSent(null);
    setBusy(false);
  };

  const remove = async (f) => {
    if (!window.confirm('Delete this file?')) return;
    setMessage(null);
    setBusy(true);
    try {
      await axios.delete(`${API_URL}/api/files/${f.id}`, auth());
      setMessage({ ok: true, text: 'Deleted.' });
    } catch (err) {
      setMessage({ ok: false, text: errText(err) });
    }
    await load().catch(() => {});
    setBusy(false);
  };

  const wrap = { maxWidth: '640px', margin: '0 auto', padding: '20px 14px 60px' };
  if (blocked) return <div style={wrap}><p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {blocked}</p><button onClick={() => navigate('/dashboard')} style={btn('#dfe6e9', '#2d3436')}>← Back</button></div>;
  if (!page) return <div style={wrap}>Loading...</div>;

  const choice = (label, color, extra) => (
    <label style={{ ...btn(color), opacity: busy ? 0.5 : 1 }}>
      {label}
      <input type="file" disabled={busy} onChange={pick} style={hidden} {...extra} />
    </label>
  );

  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <button onClick={() => navigate(page.isAdmin ? '/fresh-start' : '/dashboard')} style={btn('#dfe6e9', '#2d3436')}>← Back</button>
        <h1 style={{ margin: 0, fontSize: '24px' }}>📎 Try a file</h1>
      </div>
      {message && <p role="status" style={{ ...box, padding: '12px 16px', backgroundColor: message.ok ? '#f1f8f4' : '#fdecea', color: message.ok ? '#1e8449' : '#c0392b' }}>{message.text}</p>}

      <div style={box}>
        {picked ? (
          <>
            {picked.isPdf
              ? <p style={{ marginTop: 0 }}>📄 PDF, {sizeText(picked.blob.size)}</p>
              : <><img src={picked.preview} alt="Chosen to send" style={{ display: 'block', maxWidth: '100%', maxHeight: '55vh', borderRadius: '8px', marginBottom: '8px' }} /><p style={{ ...small, marginTop: 0 }}>{sizeText(picked.before)} → {sizeText(picked.blob.size)}</p></>}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button disabled={busy} onClick={send} style={btn('#00b894')}>{sent === null ? (message && !message.ok ? 'Try again' : 'Send') : sent < 100 ? `Sending... ${sent}%` : 'Saving...'}</button>
              <button disabled={busy} onClick={() => { setPicked(null); setMessage(null); }} style={btn('#dfe6e9', '#2d3436')}>Choose another</button>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {choice('📷 Take a photo', '#0984e3', { accept: 'image/*', capture: 'environment' })}
              {choice('📁 Choose a photo or PDF', '#6c5ce7', { accept: 'image/*,application/pdf' })}
            </div>
            <p style={{ ...small, margin: '10px 0 0' }}>{busy ? 'One moment...' : 'Photos and PDF only, up to 10 MB.'}</p>
          </>
        )}
      </div>

      <div style={box}>
        <h2 style={{ marginTop: 0, fontSize: '18px' }}>Saved files</h2>
        {!page.files.length && <p style={{ ...small, margin: 0 }}>Nothing yet.</p>}
        {page.files.map((f) => (
          <div key={f.id} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '10px 0', borderTop: '1px solid #eee' }}>
            <span style={{ marginRight: 'auto' }}>
              {f.type === 'application/pdf' ? '📄 PDF' : '🖼️ Photo'}, {sizeText(f.size)}
              <br /><span style={small}>{page.isAdmin && `${f.whose} · `}{new Date(f.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            </span>
            <a href={`${API_URL}${f.open}`} target="_blank" rel="noopener noreferrer" style={{ ...btn('#0984e3'), padding: '8px 14px' }}>Open</a>
            <button disabled={busy} onClick={() => remove(f)} style={{ ...btn('#dfe6e9', '#c0392b'), padding: '8px 14px' }}>Delete</button>
          </div>
        ))}
      </div>
    </div>
  );
}
