import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { SUBJECTS } from '../components/Certificates';

// 🏅 ROW 48 (24 Dec 2026): the admin's certificates list. Every certificate a teacher issued, newest first.
// Ayman checks the pictures and the words, then "📤 Post to Facebook + Instagram" (first name only on the public
// copy), or "Don't post" (e.g. a family that said no to public posts).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const authConfig = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';
const TABS = [['waiting', '⏳ To post'], ['posted', '✅ Posted'], ['skipped', '🚫 Not posted'], ['failed', '⚠️ Failed'], ['', 'All']];
const STATUS = { waiting: '⏳ To post', posted: '✅ Posted', skipped: '🚫 Not posted', failed: '⚠️ Failed' };
const subjectName = (k) => SUBJECTS.find((s) => s.key === k)?.en || k;
const btn = (bg, color = 'white') => ({ background: bg, color, border: bg === 'white' ? '1px solid #ccc' : 'none', borderRadius: '6px', padding: '8px 14px', fontWeight: 'bold', cursor: 'pointer' });

const Row = ({ c, metaReady, onChange }) => {
  const [caption, setCaption] = useState(c.post?.caption || '');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const act = async (what) => {
    setBusy(what); setMsg('');
    try {
      const res = what === 'post'
        ? await axios.post(`${API_URL}/api/certificates/${c.id}/post`, { caption }, authConfig())
        : await axios.put(`${API_URL}/api/certificates/${c.id}/skip`, { undo: what === 'undo' }, authConfig());
      onChange(res.data.certificate);
    } catch (e) {
      setMsg(errText(e));
      if (e.response?.data?.certificate) onChange(e.response.data.certificate);
    } finally { setBusy(''); }
  };
  const st = c.post?.status;
  return (
    <div style={{ background: 'white', border: '1px solid #dfe6e9', borderRadius: '10px', padding: '14px', marginBottom: '14px', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', gap: '8px', flex: '0 0 auto' }}>
        <a href={c.links.postEn} target="_blank" rel="noreferrer"><img src={c.links.postEn} alt="English" style={{ width: '200px', borderRadius: '4px' }} loading="lazy" /></a>
        <a href={c.links.postAr} target="_blank" rel="noreferrer"><img src={c.links.postAr} alt="Arabic" style={{ width: '200px', borderRadius: '4px' }} loading="lazy" /></a>
      </div>
      <div style={{ flex: '1 1 320px' }}>
        <div style={{ fontWeight: 'bold', fontSize: '16px' }}>{c.studentName} <span style={{ fontWeight: 'normal', color: '#636e72' }}>· {subjectName(c.subject)}</span></div>
        <div style={{ fontSize: '13px', color: '#2d3436', margin: '3px 0' }}>{c.achievementEn} · <span dir="rtl">{c.achievementAr}</span></div>
        <div style={{ fontSize: '12px', color: '#636e72' }}>
          {new Date(c.issuedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · by {c.teacherName || '—'} · family: {c.familySentAt ? 'sent ✓' : 'NOT sent'} · <strong>{STATUS[st] || st}</strong>
        </div>
        <div style={{ fontSize: '12px', color: '#636e72', marginTop: '3px' }}>The pictures shown are the public copies (first name only). The family got the full name: <a href={c.links.en} target="_blank" rel="noreferrer">EN</a> · <a href={c.links.ar} target="_blank" rel="noreferrer">AR</a></div>
        {st !== 'posted' && st !== 'skipped' && (
          <>
            <textarea value={caption} onChange={(ev) => setCaption(ev.target.value)} rows={6} style={{ width: '100%', boxSizing: 'border-box', marginTop: '8px', padding: '8px', border: '1px solid #ccc', borderRadius: '6px', fontSize: '13px' }} />
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
              <button disabled={!!busy || !metaReady} onClick={() => act('post')} style={btn(metaReady ? '#1877f2' : '#b2bec3')}>{busy === 'post' ? 'Posting…' : '📤 Post to Facebook + Instagram'}</button>
              <button disabled={!!busy} onClick={() => act('skip')} style={btn('white', '#2d3436')}>🚫 Don't post</button>
            </div>
            {!metaReady && <div style={{ fontSize: '12px', color: '#d35400', marginTop: '6px' }}>Connect Facebook + Instagram at the top of this page first.</div>}
          </>
        )}
        {st === 'skipped' && <button disabled={!!busy} onClick={() => act('undo')} style={{ ...btn('white', '#2d3436'), marginTop: '8px' }}>↩️ Undo (back to "To post")</button>}
        {st === 'posted' && <div style={{ fontSize: '13px', color: '#00b894', marginTop: '8px' }}>Posted {c.post.at ? new Date(c.post.at).toLocaleString() : ''}</div>}
        {c.post?.error && st === 'failed' && <div style={{ fontSize: '13px', color: '#d63031', marginTop: '6px' }}>{c.post.error}</div>}
        {msg && <div style={{ fontSize: '13px', color: '#d63031', marginTop: '6px' }}>{msg}</div>}
      </div>
    </div>
  );
};

// 🔌 Connect Facebook + Instagram (once). Facebook asks Ayman to approve, then sends him back here.
const ConnectBox = ({ onChange }) => {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const back = new URLSearchParams(window.location.search);
  const load = () => axios.get(`${API_URL}/api/certificates/meta/status`, authConfig())
    .then((res) => { setSt(res.data); onChange(!!res.data.connected); }).catch(() => setSt({ error: true }));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const connect = async () => {
    setBusy(true); setMsg('');
    try {
      const res = await axios.get(`${API_URL}/api/certificates/meta/connect`, authConfig());
      window.location.href = res.data.url;
    } catch (e) { setMsg(errText(e)); setBusy(false); }
  };
  if (!st) return null;
  // the server could not be reached (e.g. Render restarting): say so, not "not connected"
  if (st.error) return (
    <div style={{ background: '#f1f2f6', border: '1px solid #b2bec3', borderRadius: '10px', padding: '12px 15px', marginBottom: '14px' }}>
      Could not check the Facebook + Instagram connection just now. Please refresh the page in a minute.
    </div>
  );
  const said = back.get('meta');
  return (
    <div style={{ background: st.connected ? '#e8f8f0' : '#fff8e6', border: `1px solid ${st.connected ? '#00b894' : '#fdcb6e'}`, borderRadius: '10px', padding: '12px 15px', marginBottom: '14px' }}>
      {said === 'ok' && <div style={{ fontWeight: 'bold', color: '#00b894', marginBottom: '6px' }}>✅ Connected! You can post now.</div>}
      {said === 'cancelled' && <div style={{ fontWeight: 'bold', color: '#d35400', marginBottom: '6px' }}>Facebook was closed before approving. Press Connect again.</div>}
      {said === 'error' && <div style={{ fontWeight: 'bold', color: '#d63031', marginBottom: '6px' }}>Could not connect: {back.get('why') || 'unknown error'}</div>}
      {st.connected ? (
        <div>📘 Facebook: <strong>{st.pageName || 'connected'}</strong> · 📸 Instagram: <strong>{st.igUsername ? '@' + st.igUsername : (st.hasInstagram ? 'connected' : 'not linked to the Page')}</strong>
          {st.canConnect && <button onClick={connect} disabled={busy} style={{ ...btn('white', '#2d3436'), marginLeft: '12px', padding: '5px 10px' }}>Connect again</button>}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span>Facebook + Instagram are not connected yet.</span>
          <button onClick={connect} disabled={busy || !st.canConnect} style={btn(st.canConnect ? '#1877f2' : '#b2bec3')}>{busy ? 'Opening Facebook…' : '🔌 Connect Facebook + Instagram'}</button>
          {!st.canConnect && <span style={{ fontSize: '12px', color: '#d35400' }}>First the Meta App Secret must be added on Render (META_APP_SECRET).</span>}
        </div>
      )}
      {msg && <div style={{ color: '#d63031', marginTop: '6px' }}>{msg}</div>}
    </div>
  );
};

const AdminCertificates = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState('waiting');
  const [rows, setRows] = useState(null);
  const [metaReady, setMetaReady] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    setRows(null); setErr('');
    axios.get(`${API_URL}/api/certificates/issued`, { ...authConfig(), params: tab ? { status: tab } : {} })
      .then((res) => { if (alive) { setRows(res.data.certificates || []); setMetaReady(!!res.data.metaReady); } })
      .catch((e) => { if (alive) { setErr(errText(e)); setRows([]); } });
    return () => { alive = false; };
  }, [tab]);
  const replace = (c) => setRows((list) => list.map((x) => (x.id === c.id ? c : x)));
  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <h1 style={{ margin: 0 }}>🏅 Certificates</h1>
        <button onClick={() => navigate('/admin')} style={btn('white', '#2d3436')}>← Back</button>
      </div>
      <p style={{ color: '#636e72' }}>Every certificate a teacher issued. Check it, then post it (first name only) or choose "Don't post".</p>
      <ConnectBox onChange={setMetaReady} />
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {TABS.map(([k, t]) => <button key={k || 'all'} onClick={() => setTab(k)} style={btn(tab === k ? '#b0843a' : 'white', tab === k ? 'white' : '#2d3436')}>{t}</button>)}
      </div>
      {err && <div style={{ color: '#d63031' }}>{err}</div>}
      {!rows && <div>Loading…</div>}
      {rows && !rows.length && !err && <div style={{ color: '#636e72' }}>Nothing here.</div>}
      {rows && rows.map((c) => <Row key={c.id} c={c} metaReady={metaReady} onChange={replace} />)}
    </div>
  );
};

export default AdminCertificates;
