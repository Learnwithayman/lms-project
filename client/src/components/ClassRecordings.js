import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { sizeText } from '../utils/photo';

// 🎥 ITEM 47 step 12e (27 Dec 2026): the teacher adds the recording of a GROUP class (for a week after it). The video goes
// straight from this computer to the academy's Google Drive, in pieces: if the internet stops for a moment, it goes on.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const PIECE = 16 * 1024 * 1024; // Google wants a multiple of 256 KB
const TRIES = 12;
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '6px', padding: '8px 14px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', display: 'inline-block' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// One piece → { status, range (how much Google has), body }
const put = (url, blob, range, job, onSent) => new Promise((resolve, reject) => {
  const x = new XMLHttpRequest();
  job.current.xhr = x;
  x.open('PUT', url);
  x.setRequestHeader('Content-Range', range);
  x.upload.onprogress = (e) => onSent(e.loaded);
  x.onload = () => resolve({ status: x.status, range: x.getResponseHeader('Range'), body: x.responseText });
  x.onerror = () => reject(new Error('internet'));
  x.onabort = () => reject(new Error('stopped'));
  x.send(blob);
});

// The whole file → its id in Drive
export const sendVideo = async (url, file, job, onProgress) => {
  let at = 0;
  let failed = 0;
  let most = 0; // how far it ever came: tries count again only when it moves on
  let ask = false; // after a break: first ask Google how much it has
  while (true) {
    if (job.current.stopped) throw new Error('stopped');
    try {
      const end = Math.min(at + PIECE, file.size);
      const from = at;
      const res = ask ? await put(url, null, `bytes */${file.size}`, job, () => {}) : await put(url, file.slice(at, end), `bytes ${at}-${end - 1}/${file.size}`, job, (n) => onProgress((from + n) / file.size));
      if (res.status === 200 || res.status === 201) return JSON.parse(res.body).id;
      if (res.status === 308) {
        at = res.range ? Number(res.range.split('-')[1]) + 1 : ask ? 0 : end; // no answer to read after a piece: it was taken (the end is checked by the LMS)
        ask = false;
        if (at > most) { most = at; failed = 0; } else { failed += 1; if (failed > TRIES) throw new Error('google'); }
        onProgress(at / file.size);
      } else if (res.status >= 500 || res.status === 429) throw new Error('google');
      else throw new Error('refused');
    } catch (err) {
      if (err.message === 'stopped' || err.message === 'refused') throw err;
      failed += 1;
      if (failed > TRIES) throw err;
      await wait(Math.min(30000, 1000 * 2 ** failed));
      ask = true;
    }
  }
};

export default function ClassRecordings({ refresh }) {
  const [list, setList] = useState([]);
  const [sending, setSending] = useState(null); // { id, share, size }
  const [message, setMessage] = useState(null); // { id, ok, text }
  const job = useRef({}); // { xhr, stopped }
  const load = useCallback(() => axios.get(`${API_URL}/api/recordings/waiting`, auth()).then((r) => setList(r.data.classes)).catch(() => {}), []);
  useEffect(() => { load(); }, [load, refresh]);
  useEffect(() => {
    if (!sending) return undefined;
    const stay = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [sending]);
  if (!list.length) return null;

  const add = async (c, file) => {
    if (!file) return;
    if (c.has && !window.confirm('This class already has a recording. Put this one in its place?')) return;
    setMessage(null);
    job.current = {};
    setSending({ id: c.id, share: 0, size: file.size });
    let text = 'The recording is saved. The students can watch it for 30 days.';
    let ok = true;
    try {
      const { data } = await axios.post(`${API_URL}/api/recordings/start`, { session: c.id, type: file.type, size: file.size }, auth());
      const driveId = await sendVideo(data.url, file, job, (share) => setSending({ id: c.id, share, size: file.size }));
      for (let i = 0; ; i += 1) {
        try { await axios.post(`${API_URL}/api/recordings/finish`, { token: data.token, driveId }, auth()); break; } catch (err) { // eslint-disable-line no-await-in-loop
          if (i >= 3 || (err.response && err.response.status < 500)) throw err;
          await wait(3000 * (i + 1));
        }
      }
    } catch (err) {
      ok = false;
      text = err.response?.data?.message || (err.message === 'stopped' ? 'Stopped. The recording is not saved.' : 'The video did not arrive. Check the internet and send it again.');
    }
    setSending(null);
    setMessage({ id: c.id, ok, text });
    load();
  };

  return (
    <div style={{ backgroundColor: 'white', border: '1px solid #dfe6e9', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', color: '#2d3436' }}>
      <strong style={{ fontSize: '17px' }}>🎥 Recordings of your group classes</strong>
      <div style={{ fontSize: '13px', color: '#636e72' }}>Choose the video file that Zoom saved on your computer. Keep this page open until it is finished.</div>
      {list.map((c) => {
        const now = sending?.id === c.id ? sending : null;
        return (
          <div key={c.id} style={{ borderTop: '1px solid #f1f2f6', padding: '10px 0', marginTop: '8px' }}>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 200px' }}><b>{c.name}</b> · {new Date(c.at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}{c.has && <span style={{ color: '#1e8449', fontWeight: 'bold' }}> · ✓ Added</span>}</span>
              {now ? <button type="button" onClick={() => { job.current.stopped = true; job.current.xhr?.abort(); }} style={btn('#dfe6e9', '#2d3436')}>Stop</button> : (
                <label style={{ ...btn(c.has ? '#dfe6e9' : '#6c5ce7', c.has ? '#2d3436' : 'white'), opacity: sending ? 0.5 : 1 }}>{c.has ? 'Change it' : 'Add the recording'}
                  <input type="file" accept="video/mp4,video/webm,video/quicktime" disabled={!!sending} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; add(c, f); }} style={{ position: 'absolute', width: '1px', height: '1px', opacity: 0 }} />
                </label>
              )}
            </div>
            {now && (
              <div style={{ marginTop: '8px' }}>
                <div role="progressbar" aria-valuenow={Math.round(now.share * 100)} aria-valuemin={0} aria-valuemax={100} style={{ backgroundColor: '#dfe6e9', borderRadius: '6px', height: '12px', overflow: 'hidden' }}><div style={{ width: `${now.share * 100}%`, height: '100%', backgroundColor: '#6c5ce7' }} /></div>
                <div style={{ fontSize: '13px' }}>{Math.round(now.share * 100)}% of {sizeText(now.size)}</div>
              </div>
            )}
            {message?.id === c.id && <p role="status" style={{ margin: '6px 0 0', fontSize: '14px', color: message.ok ? '#1e8449' : '#c0392b' }}>{message.text}</p>}
          </div>
        );
      })}
    </div>
  );
}
