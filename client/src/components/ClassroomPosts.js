import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import OpenMaterial from './OpenMaterial';
import { prepareFile, sizeText } from '../utils/photo';
import { AttachBox, EMPTY, WorkShown, allLinks, forget, isEmpty } from './Attach'; // 📎 2 Jan 2027

// 📢❓ LWA CLASSROOM (28 Dec 2026, Ayman): official, not a chat.
// - Announcements: the teacher posts, the student reads; nobody can reply.
// - AskBox: "Ask about this homework": one question, one answer, then it is closed.
// - Messages: "Write to your teacher": one waiting message for each subject; the teacher reads or answers it, then it is closed.
//   📎 2 Jan 2027: "Attach my work" there too: classwork or writing, with photos, PDF files and links, homework or not.
// - TeacherQuestions: the questions and messages that wait, on the class card and in the classroom: "Answered in class", or a short answer.
// - AllPosts: what the admin sees (page Library).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = (more = {}) => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...more }, timeout: 45000 });
const errText = (e) => e.response?.data?.message || (e.isAxiosError ? 'No answer from the LMS. Check the internet and try again.' : e.message);
const btn = (bg, color = 'white') => ({ background: bg, color, border: 'none', borderRadius: '6px', padding: '8px 13px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' });
const plain = { background: 'none', border: 'none', color: '#636e72', textDecoration: 'underline', cursor: 'pointer', fontSize: '13px', padding: '4px' };
const input = { width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', font: 'inherit', fontSize: '15px' };
const small = { fontSize: '13px', color: '#636e72' };
const row = { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' };
const words = { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' };
const date = (d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const Wrong = ({ children }) => (children ? <p role="alert" style={{ color: '#c0392b', fontSize: '14px', margin: '6px 0' }}>{children}</p> : null);

// room = { class } | { student } | { group } for the teacher (they can post); nothing for the student (only to read)
// admin = only to look, and to remove one
export function Announcements({ list, room, onList, admin }) {
  const [form, setForm] = useState(null); // { id, text, url, file, attached }
  const [asking, setAsking] = useState(''); // "Remove it?"
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [told, setTold] = useState('');
  const url = `${API_URL}/api/classroom/announcements`;
  if (!room && !admin && !list.length) return null;

  const run = async (fn) => { setBusy(true); setError(''); setTold(''); try { await fn(); } catch (e) { setError(errText(e)); } setBusy(false); };
  const pick = async (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    if (chosen) await run(async () => { const file = await prepareFile(chosen); setForm((f) => f && { ...f, file, url: '' }); });
  };
  const save = () => run(async () => {
    const body = { ...room, text: form.text, url: form.file ? '' : form.url, noFile: !form.attached };
    let res = form.id ? await axios.put(`${url}/${form.id}`, body, auth()) : await axios.post(url, body, auth());
    const id = form.id || res.data.id;
    const message = form.id ? 'Saved.' : res.data.messaged ? 'Posted. A short WhatsApp message is on its way.' : 'Posted. The WhatsApp message could not be sent.';
    onList(res.data.announcements);
    if (form.file) {
      setForm((f) => f && { ...f, id }); // it is posted already: "Save" tries only the file again
      res = await axios.put(`${url}/${id}/file`, form.file.blob, { ...auth({ 'Content-Type': form.file.blob.type }), timeout: 150000, params: room });
      onList(res.data.announcements);
    }
    setForm(null); setTold(message);
  });
  const remove = (a) => run(async () => {
    if (admin) { await axios.delete(`${API_URL}/api/classroom/all/${a.id}`, auth()); onList(list.filter((x) => x.id !== a.id)); } else onList((await axios.delete(`${url}/${a.id}`, { ...auth(), params: room })).data.announcements);
    setAsking('');
  });
  const open = (a) => { setError(''); setTold(''); setForm(a ? { id: a.id, text: a.text, url: a.url, file: null, attached: a.attached && !a.url ? a.attached : null } : { id: '', text: '', url: '', file: null, attached: null }); };

  const editor = form && (
    <div style={{ background: '#fffaf0', borderRadius: '8px', padding: '12px', margin: '8px 0' }}>
      <textarea dir="auto" autoFocus aria-label="Announcement" rows={4} maxLength={1000} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Write the announcement" style={{ ...input, resize: 'vertical' }} />
      {form.file || form.attached ? (
        <div style={{ ...row, marginTop: '8px' }}><span style={small}>📎 {form.file ? `${form.file.isPdf ? 'PDF' : 'Photo'}, ${sizeText(form.file.blob.size)}` : 'The file that is there now'}</span><button type="button" disabled={busy} onClick={() => setForm({ ...form, file: null, attached: null })} style={plain}>Take it off</button></div>
      ) : (
        <div style={{ ...row, marginTop: '8px' }}>
          <input aria-label="Link" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="A link (if you need one)" style={{ ...input, width: 'auto', flex: '1 1 200px' }} />
          <label style={{ ...btn('#dfe6e9', '#2d3436'), display: 'inline-block' }}>📎 Add a photo or PDF<input type="file" accept="image/*,application/pdf" disabled={busy} onChange={pick} style={{ display: 'none' }} /></label>
        </div>
      )}
      <Wrong>{error}</Wrong>
      <div style={{ ...row, marginTop: '10px' }}>
        <button type="button" disabled={busy || !form.text.trim()} onClick={save} style={{ ...btn('#1A4D2E'), opacity: busy || !form.text.trim() ? 0.6 : 1 }}>{busy ? 'Please wait…' : form.id ? 'Save' : 'Post it'}</button>
        <button type="button" disabled={busy} onClick={() => { setForm(null); setError(''); }} style={btn('#dfe6e9', '#2d3436')}>Cancel</button>
      </div>
    </div>
  );
  return (
    <div style={{ backgroundColor: 'white', border: '2px solid #e1a730', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', color: '#2d3436' }}>
      <div style={{ ...row, justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: '19px' }}>📢 Announcements</h2>
        {room && !form && <button type="button" onClick={() => open(null)} style={btn('#1A4D2E')}>New announcement</button>}
      </div>
      {form && !form.id && editor}
      {!form && <Wrong>{error}</Wrong>}
      {told && <p role="status" style={{ color: '#1e8449', fontSize: '14px', margin: '6px 0' }}>{told}</p>}
      {!list.length && !form && <p style={{ ...small, margin: '6px 0 0' }}>No announcements yet. {admin ? 'The teacher can write one here.' : 'The student sees them here, and cannot reply.'}</p>}
      {(all ? list : list.slice(0, 3)).map((a) => (form?.id === a.id ? <div key={a.id}>{editor}</div> : (
        <div key={a.id} style={{ borderTop: '1px solid #f1f2f6', padding: '10px 0', marginTop: '8px' }}>
          <div style={small}><b style={{ color: '#2d3436' }}>{a.teacherName}</b> · {date(a.at)}{a.group ? ' · To the whole group' : ''}{a.edited ? ' · Changed' : ''}</div>
          <div dir="auto" style={{ ...words, fontSize: '16px', margin: '4px 0' }}>{a.text}</div>
          <div style={row}>
            {a.attached && <OpenMaterial m={{ title: 'Announcement', ...a.attached }} label={a.attached.type === 'application/pdf' ? '📄 Open the PDF' : a.attached.type !== 'link' ? '🖼️ Open the photo' : undefined} />}
            {((room && a.mine) || admin) && !form && (asking === a.id
              ? <><span style={small}>Remove it for the student too?</span><button type="button" disabled={busy} onClick={() => remove(a)} style={btn('#d63031')}>Yes, remove</button><button type="button" disabled={busy} onClick={() => setAsking('')} style={plain}>No</button></>
              : <>{!admin && <button type="button" onClick={() => open(a)} style={plain}>Change</button>}<button type="button" onClick={() => setAsking(a.id)} style={plain}>Remove</button></>)}
          </div>
        </div>
      )))}
      {list.length > 3 && !all && <button type="button" onClick={() => setAll(true)} style={{ ...btn('#dfe6e9', '#2d3436'), marginTop: '8px' }}>Show older ({list.length - 3})</button>}
    </div>
  );
}

// ❓ Under one homework. list = its questions, newest first; onList = none: only to read (the teacher, the admin)
export function AskBox({ h, list, onList }) {
  const [text, setText] = useState(null);
  const [att, setAtt] = useState(EMPTY);
  const [loading, setLoading] = useState(false); // a file is on its way
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mine = list.filter((q) => q.homework === h.id);
  const waits = mine.some((q) => q.open);
  const canAsk = onList && !waits && h.checked?.result !== 'done';
  if (!mine.length && !canAsk) return null;
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(errText(e)); } setBusy(false); };
  const send = () => run(async () => { const { data } = await axios.post(`${API_URL}/api/classroom/homework/${h.id}/question`, { text, files: att.files.map((f) => f.id), links: allLinks(att) }, auth()); onList([data.question, ...list]); setText(null); setAtt(EMPTY); setMore(false); });
  const back = (q) => run(async () => { await axios.delete(`${API_URL}/api/classroom/questions/${q.id}`, auth()); onList(list.filter((x) => x.id !== q.id)); });
  return (
    <div style={{ flex: '1 1 100%' }}>
      {[...mine].reverse().map((q) => (
        <div key={q.id} style={{ background: '#f4f0ff', borderRadius: '8px', padding: '8px 12px', marginTop: '6px', fontSize: '14px' }}>
          <div dir="auto" style={words}>❓ {q.text}</div>
          <WorkShown files={q.files} links={q.links} />
          {q.open
            ? <div style={{ ...small, marginTop: '4px' }}>{onList ? 'Your teacher will answer by your next class.' : 'Waiting for the teacher.'}{onList && <button type="button" disabled={busy} onClick={() => back(q)} style={plain}>Take it back</button>}</div>
            : q.answer
              ? <div dir="auto" style={{ ...words, marginTop: '6px', color: '#1e8449' }}><b>{q.answeredName}:</b> {q.answer}</div>
              : <div style={{ marginTop: '4px', color: '#1e8449' }}><b>Answered in class ✓</b></div>}
        </div>
      ))}
      {canAsk && text === null && <button type="button" onClick={() => setText('')} style={{ ...plain, color: '#6c5ce7' }}>❓ Ask about this homework</button>}
      {canAsk && text !== null && (
        <div style={{ marginTop: '6px' }}>
          <textarea dir="auto" autoFocus aria-label="Your question about this homework" rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your question" style={{ ...input, resize: 'vertical' }} />
          {more ? <AttachBox value={att} onChange={setAtt} onBusy={setLoading} disabled={busy} /> : <button type="button" onClick={() => setMore(true)} style={{ ...plain, color: '#6c5ce7' }}>📎 Attach a photo, PDF or link</button>}
          <div style={{ ...row, marginTop: '6px' }}>
            <button type="button" disabled={busy || loading || !text.trim()} onClick={send} style={{ ...btn('#6c5ce7'), opacity: busy || loading || !text.trim() ? 0.6 : 1 }}>{busy ? 'Please wait…' : 'Send the question'}</button>
            <button type="button" disabled={busy} onClick={() => { forget(att); setAtt(EMPTY); setMore(false); setLoading(false); setText(null); setError(''); }} style={plain}>Cancel</button>
          </div>
        </div>
      )}
      <Wrong>{error}</Wrong>
    </div>
  );
}

// ✏️ Write to your teacher. list = the questions of the page (only its messages are shown here); options = whom the student can
// write to; onList = none: only to read (the teacher sees what is closed, the admin everything)
const doneText = (q) => (q.answer ? '' : q.read ? (q.work ? 'Seen ✓' : 'Read ✓') : 'Answered in class ✓');
export function Messages({ list, options = [], child = '', onList, admin }) {
  const [form, setForm] = useState(null); // { to, text, work, att } (work: undefined = a message, '' = free work, to choose)
  const [loading, setLoading] = useState(false); // a file is on its way
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mine = list.filter((q) => (q.post || q.work) && (onList || admin || !q.open) && (!child || !q.child || q.child === child));
  if (!mine.length && !(onList && options.length)) return null;
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(errText(e)); } setBusy(false); };
  const send = () => run(async () => { const { data } = await axios.post(`${API_URL}/api/classroom/${form.work === undefined ? 'messages' : 'work'}`, { to: form.to, text: form.text, work: form.work, child, files: form.att.files.map((f) => f.id), links: allLinks(form.att) }, auth()); onList([data.question, ...list]); setForm(null); });
  const back = (q) => run(async () => { await axios.delete(`${API_URL}/api/classroom/questions/${q.id}`, auth()); onList(list.filter((x) => x.id !== q.id)); });
  const to = options.find((o) => o.to === form?.to);
  const start = (work) => { setError(''); setLoading(false); setForm({ to: options.length === 1 ? options[0].to : '', text: '', work, att: EMPTY }); };
  const free = form && form.work !== undefined;
  const ready = form && to && !busy && !loading && (!free || form.work) && (form.text.trim() || !isEmpty(form.att));
  return (
    <div style={{ backgroundColor: 'white', border: '1px solid #cfc6f5', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', color: '#2d3436' }}>
      <div style={{ ...row, justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: '19px' }}>✉️ {onList ? 'My messages and work' : 'Messages and work'}</h2>
        {onList && !form && options.length > 0 && <div style={row}><button type="button" onClick={() => start('')} style={btn('#00b894')}>📎 Attach my work</button><button type="button" onClick={() => start(undefined)} style={btn('#6c5ce7')}>✏️ Write to your teacher</button></div>}
      </div>
      {form && (
        <div style={{ background: '#f4f0ff', borderRadius: '8px', padding: '12px', margin: '8px 0' }}>
          {free && <div style={{ ...row, marginBottom: '10px' }}><span style={small}>What is it?</span>{[['classwork', '📒 Classwork'], ['writing', '✍️ Writing']].map(([k, label]) => <button key={k} type="button" aria-pressed={form.work === k} onClick={() => setForm((f) => ({ ...f, work: k }))} style={{ ...btn(form.work === k ? '#00b894' : 'white', form.work === k ? 'white' : '#2d3436'), border: '1px solid #b8e6d8' }}>{label}</button>)}</div>}
          <div style={{ ...small, marginBottom: '6px' }}>{free ? 'Which subject? Choose one:' : 'What is it about? Choose one:'}</div>
          <div style={row}>{options.map((o) => <button key={o.to} type="button" aria-pressed={form.to === o.to} onClick={() => setForm((f) => ({ ...f, to: o.to }))} style={{ ...btn(form.to === o.to ? '#6c5ce7' : 'white', form.to === o.to ? 'white' : '#2d3436'), border: '1px solid #cfc6f5' }}>{o.label}</button>)}</div>
          {to && <div style={{ ...small, margin: '10px 0 4px' }}>To <b>{to.teacherName}</b></div>}
          {free && <AttachBox value={form.att} onChange={(fn) => setForm((f) => f && { ...f, att: fn(f.att) })} onBusy={setLoading} disabled={busy} />}
          <textarea dir="auto" aria-label="Your message" rows={3} maxLength={free ? 3000 : 500} value={form.text} onChange={(e) => { const text = e.target.value; setForm((f) => ({ ...f, text })); }} placeholder={free ? (form.work === 'writing' ? 'Or write here (optional)' : 'A few words (optional)') : 'Write your message'} style={{ ...input, resize: 'vertical', marginTop: '6px' }} />
          {!free && <AttachBox value={form.att} onChange={(fn) => setForm((f) => f && { ...f, att: fn(f.att) })} onBusy={setLoading} disabled={busy} />}
          <div style={{ ...small, marginTop: '4px' }}>{free ? 'Only your work in the photo, please. Your teacher opens it in your next class.' : 'A question about one homework? Use "Ask about this homework" under it.'}</div>
          <div style={{ ...row, marginTop: '8px' }}>
            <button type="button" disabled={!ready} onClick={send} style={{ ...btn(free ? '#00b894' : '#6c5ce7'), opacity: ready ? 1 : 0.6 }}>{busy ? 'Please wait…' : 'Send'}</button>
            <button type="button" disabled={busy} onClick={() => { forget(form.att); setForm(null); setError(''); }} style={plain}>Cancel</button>
          </div>
        </div>
      )}
      <Wrong>{error}</Wrong>
      {(all ? mine : mine.slice(0, 3)).map((q) => (
        <div key={q.id} style={{ borderTop: '1px solid #f1f2f6', padding: '8px 0', marginTop: '6px' }}>
          <div style={small}>{q.what.replace('Message about ', '')} · {date(q.at)}</div>
          {q.text && <div dir="auto" style={words}>{q.text}</div>}
          <WorkShown files={q.files} links={q.links} />
          {q.open
            ? <div style={small}>{onList ? 'Your teacher will see it by your next class.' : 'Waiting for the teacher.'}{onList && <button type="button" disabled={busy} onClick={() => back(q)} style={plain}>Take it back</button>}</div>
            : <div dir="auto" style={{ ...words, color: '#1e8449', marginTop: '4px' }}><b>{q.answeredName}:</b> {q.answer || doneText(q)}</div>}
        </div>
      ))}
      {mine.length > 3 && !all && <button type="button" onClick={() => setAll(true)} style={{ ...btn('#dfe6e9', '#2d3436'), marginTop: '8px' }}>Show older ({mine.length - 3})</button>}
    </div>
  );
}

// ❓✉️ The questions and messages that wait for the teacher. cls = the class card (10 minutes before the class → 30 minutes after it)
export function TeacherQuestions({ room, cls, onAnswer }) {
  const [now, setNow] = useState(Date.now());
  const [list, setList] = useState([]);
  const [writing, setWriting] = useState(null); // { id, text }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = JSON.stringify(cls ? { class: cls.id || '' } : room);
  const isOpen = !cls || (now >= new Date(cls.startTime).getTime() - 600000 && now <= new Date(cls.endTime).getTime() + 1800000);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const load = useCallback(() => axios.get(`${API_URL}/api/classroom/questions`, { ...auth(), params: JSON.parse(key) }).then((r) => { setList(r.data.questions); setError(''); }).catch((e) => setError(errText(e))), [key]);
  const first = useRef('');
  useEffect(() => { if (isOpen && first.current !== key) { first.current = key; load(); } }, [isOpen, key, load]);
  if (!isOpen || (!list.length && !error)) return null;
  const answer = async (q, body) => {
    setBusy(true); setError('');
    try {
      const { data } = await axios.put(`${API_URL}/api/classroom/questions/${q.id}`, { ...JSON.parse(key), ...body }, auth());
      setList((old) => old.map((x) => (x.id === q.id ? { ...data.question, who: x.who } : x)));
      setWriting(null);
      if (onAnswer) onAnswer(data.question);
    } catch (e) { setError(errText(e)); }
    setBusy(false);
  };
  return (
    <div style={{ border: '2px solid #6c5ce7', borderRadius: '10px', padding: '10px 14px', margin: cls ? '0 0 14px' : '0 0 20px', background: '#fff', color: '#2d3436', textAlign: 'left' }}>
      <b>✉️ Questions, messages and work</b>
      <Wrong>{error}</Wrong>
      {list.map((q) => (
        <div key={q.id} style={{ borderTop: '1px solid #e3e8e4', padding: '8px 0', marginTop: '6px' }}>
          <div style={small}>{[q.who, q.what, date(q.at)].filter(Boolean).join(' · ')}</div>
          {q.text && <div dir="auto" style={{ ...words, fontSize: '16px', margin: '4px 0' }}>{q.text}</div>}
          <WorkShown files={q.files} links={q.links} />
          {q.files?.length > 0 && <button type="button" disabled={busy} onClick={() => answer(q, { keep: !q.keep })} title="Files are deleted after 90 days. A special piece of work can stay." style={{ ...plain, paddingLeft: 0 }}>{q.keep ? '⭐ Kept. Undo' : '☆ Keep this work'}</button>}
          {!q.open && <div style={{ ...row, color: '#1e8449', fontSize: '14px' }}><b dir="auto" style={words}>{q.answer ? `Your answer: ${q.answer}` : doneText(q)}</b><button type="button" disabled={busy} onClick={() => answer(q, { undo: true })} style={plain}>Undo</button></div>}
          {q.open && writing?.id !== q.id && (
            <div style={row}>
              {(q.post || q.work) && <button type="button" disabled={busy} onClick={() => answer(q, { read: true })} style={btn('#0984e3')}>{q.work ? '✓ Seen' : '✓ Read'}</button>}
              {!q.work && <button type="button" disabled={busy} onClick={() => answer(q, { inClass: true })} style={btn('#00b894')}>✓ Answered in class</button>}
              <button type="button" disabled={busy} onClick={() => setWriting({ id: q.id, text: '' })} style={btn('#dfe6e9', '#2d3436')}>Write an answer</button>
            </div>
          )}
          {q.open && writing?.id === q.id && (
            <>
              <textarea dir="auto" autoFocus aria-label="Your answer" rows={2} maxLength={1000} value={writing.text} onChange={(e) => setWriting({ id: q.id, text: e.target.value })} placeholder="A short answer (the student sees it)" style={{ ...input, resize: 'vertical' }} />
              <div style={{ ...row, marginTop: '6px' }}>
                <button type="button" disabled={busy || !writing.text.trim()} onClick={() => answer(q, { answer: writing.text })} style={{ ...btn('#6c5ce7'), opacity: busy || !writing.text.trim() ? 0.6 : 1 }}>Send the answer</button>
                <button type="button" disabled={busy} onClick={() => setWriting(null)} style={plain}>Cancel</button>
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

// 🗂️ The admin: the newest 50 of each
export function AllPosts({ style }) {
  const [data, setData] = useState(null);
  const [asking, setAsking] = useState('');
  const [error, setError] = useState('');
  const load = () => axios.get(`${API_URL}/api/classroom/all`, auth()).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  const remove = (a) => axios.delete(`${API_URL}/api/classroom/all/${a.id}`, auth()).then(() => { setAsking(''); return load(); }).catch((e) => setError(errText(e)));
  const line = { borderTop: '1px solid #f1f2f6', padding: '8px 0' };
  return (
    <div style={style}>
      <h2 style={{ marginTop: 0, fontSize: '20px' }}>LWA Classroom: announcements and questions</h2>
      <Wrong>{error}</Wrong>
      {data && !data.announcements.length && !data.questions.length && <p style={small}>Nothing yet.</p>}
      {data?.announcements.length > 0 && <b>📢 Announcements</b>}
      {data?.announcements.map((a) => (
        <div key={a.id} style={line}>
          <div style={small}>{a.teacherName} → {a.to} · {date(a.at)}</div>
          <div dir="auto" style={words}>{a.text}</div>
          <div style={row}>{a.attached && <OpenMaterial m={{ title: 'Announcement', ...a.attached }} />}{asking === a.id ? <><button type="button" onClick={() => remove(a)} style={btn('#d63031')}>Yes, remove</button><button type="button" onClick={() => setAsking('')} style={plain}>No</button></> : <button type="button" onClick={() => setAsking(a.id)} style={plain}>Remove</button>}</div>
        </div>
      ))}
      {data?.questions.length > 0 && <div style={{ marginTop: '12px' }}><b>✉️ Questions and messages from students</b></div>}
      {data?.questions.map((q) => (
        <div key={q.id} style={line}>
          <div style={small}>{q.from} → {q.teacherName} · {q.what} · {date(q.at)}</div>
          {q.text && <div dir="auto" style={words}>{q.text}</div>}
          <WorkShown files={q.files} links={q.links} />
          <div dir="auto" style={{ ...words, fontSize: '14px', color: q.open ? '#b9770e' : '#1e8449' }}>{q.open ? 'Waiting for the teacher' : q.answer ? `${q.answeredName}: ${q.answer}` : `${doneText(q)} (${q.answeredName})`}</div>
        </div>
      ))}
    </div>
  );
}
