import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { prepareFile, sizeText } from '../utils/photo';
import { LinkAdder } from './Attach'; // 📎 2 Jan 2027

// 📥 ITEM 47 step 5 (26 Dec 2026): the student HANDS IN a homework. h = one homework from the server; onChange gets it back
// after every change. One clear button, by the way the teacher picked: a photo or file, writing, or "I practiced it"
// (say it in class: nothing to send). open = always open (the lesson page: "I finished the homework").
// 📎 2 Jan 2027 (Ayman): photos, PDF files and links go with EVERY kind of homework (writing, and "say it in class" too).
// Each photo is sent the moment it is chosen; what is typed is kept on this phone until it is sent.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = (more) => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...more } });
const MAX_FILES = 5;

const EN = {
  file: '📷 Hand in', writing: '✍️ Write it or attach it', attach: '📎 Attach my work', maybe: 'You say this in class. If you like, you can send something too.', practiced: '👍 I practiced it', practicedOn: '👍 Practiced', undo: 'Undo',
  done: 'Handed in ✓', see: 'See or change', close: 'Close', take: '📷 Take a photo', choose: '📁 Choose photos or PDF',
  only: 'Only your homework in the photo, please. Up to 5 photos or PDF files.', sending: 'Sending', saving: 'Saving...', wait: 'One moment...', saved: 'Saved ✓',
  notSaved: 'NOT saved', again: 'Try again', off: 'Take off', text: 'Write your homework here', textMore: 'Write something (optional)', note: 'A note to your teacher (optional)',
  hand: 'Hand in', change: 'Save the change', finish: '✅ I finished the homework', quiz: 'First do the quiz above. Then tap "I finished the homework".', more: 'You can add a photo or write something. You don\'t have to.',
  orPhoto: 'Or attach a photo of your writing, a PDF or a link:', pending: 'One file is not saved. Tap "Try again", or take it off.', full: 'Up to 5 photos or files for one homework.', noNet: 'No answer from the LMS. Check the internet and try again.', wrong: 'Something went wrong. Please try again.', photo: 'Photo', letters: 'letters left'
};
const AR = {
  ...EN, orPhoto: 'أو أرفق صورة لما كتبته، أو ملف PDF، أو رابطًا:', done: 'تم التسليم ✓', see: 'شاهد أو عدّل', close: 'إغلاق', take: '📷 التقط صورة', choose: '📁 اختر صورًا أو ملف PDF',
  only: 'من فضلك، الواجب فقط في الصورة. حتى ٥ صور أو ملفات PDF.', sending: 'جارٍ الإرسال', saving: 'جارٍ الحفظ...', wait: 'لحظة...', saved: 'حُفظ ✓',
  notSaved: 'لم يُحفظ', again: 'حاول مرة أخرى', off: 'احذف', textMore: 'اكتب شيئًا (اختياري)', note: 'ملاحظة لمعلمك (اختياري)',
  change: 'احفظ التعديل', finish: '✅ أنهيت الواجب', quiz: 'أجب عن الاختبار أعلاه أولًا، ثم اضغط «أنهيت الواجب».', more: 'يمكنك إضافة صورة أو كتابة شيء، وليس ذلك مطلوبًا.',
  pending: 'هناك ملف لم يُحفظ. اضغط «حاول مرة أخرى» أو احذفه.', full: 'حتى ٥ صور أو ملفات للواجب الواحد.', noNet: 'لا يوجد رد. تأكد من الإنترنت وحاول مرة أخرى.', wrong: 'حدث خطأ. حاول مرة أخرى.', photo: 'صورة', letters: 'حرفًا متبقيًا'
};

const btn = (bg, color = 'white') => ({ display: 'inline-block', backgroundColor: bg, color, border: 'none', borderRadius: '8px', padding: '10px 14px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' });
const small = { fontSize: '13px', color: '#636e72' };
const hidden = { position: 'absolute', width: '1px', height: '1px', opacity: 0, overflow: 'hidden' };
const field = { width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '8px', border: '1px solid #ccc', font: 'inherit', margin: '10px 0 0', WebkitUserSelect: 'text', userSelect: 'text' }; // (the lesson page blocks selecting: an iPhone could not type)
const row = { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' };

// What is typed, kept on this phone until it is sent (a phone that does not allow it: simply not kept)
const draftKey = (id) => `homework-draft-${id}`;
const readDraft = (id) => { try { return JSON.parse(localStorage.getItem(draftKey(id))) || null; } catch (e) { return null; } };
const keepDraft = (id, d) => { try { if (d) localStorage.setItem(draftKey(id), JSON.stringify(d)); else localStorage.removeItem(draftKey(id)); } catch (e) { /* not kept */ } };

// ✅ Step 6: what the teacher said after going over it: "Done" or "Do again", and the comment
export const Checked = ({ h, ar = false }) => {
  if (!h.checked) return null;
  const again = h.checked.result === 'again';
  return (
    <div dir={ar ? 'rtl' : 'ltr'} style={{ background: again ? '#fff3e6' : '#eafaf1', borderRadius: '8px', padding: '7px 10px', fontSize: '14px', margin: '6px 0' }}>
      <b style={{ color: again ? '#d35400' : '#1e8449' }}>{again ? (ar ? '↺ أعد الواجب' : '↺ Do again') : (ar ? 'تم ✓' : 'Done ✓')}</b>
      {h.checked.comment && <div dir="auto" style={{ overflowWrap: 'anywhere' }}>💬 {h.checked.comment}</div>}
    </div>
  );
};

export default function HandIn({ h, onChange, open: always = false, quizDone, ar = false }) {
  const S = ar ? AR : EN;
  const url = `${API_URL}/api/homework/${h.id}`;
  const errText = (e) => e.response?.data?.message || (e.isAxiosError ? S.noNet : e.message) || S.wrong;
  const draft = readDraft(h.id);
  const [open, setOpen] = useState(always);
  const [text, setText] = useState(draft?.text ?? h.text);
  const [note, setNote] = useState(draft?.note ?? h.toTeacher);
  const [links, setLinks] = useState(draft?.links ?? h.links ?? []);
  const [typed, setTyped] = useState('');
  const [queue, setQueue] = useState([]); // chosen, not saved yet: [{ key, blob, isPdf, preview, pct, error }]
  const [previews, setPreviews] = useState({}); // saved file id → the picture that is still on this phone
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const alive = useRef(true);
  const urls = useRef([]);
  useEffect(() => {
    alive.current = true;
    const list = urls.current;
    return () => { alive.current = false; list.forEach((u) => URL.revokeObjectURL(u)); };
  }, []);

  const type = (patch) => {
    const next = { text, note, links, ...patch };
    setText(next.text); setNote(next.note); setLinks(next.links); setProblem('');
    keepDraft(h.id, next);
  };
  const patchOne = (key, patch) => { if (alive.current) setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...patch } : x))); };

  // One after the other: a weak connection finishes one photo before the next. A file refused by the server says why
  const sendAll = async (list) => {
    setBusy(true);
    for (const one of list) {
      patchOne(one.key, { error: '', pct: 0 });
      try {
        const res = await axios.post(`${url}/files`, one.blob, {
          ...auth({ 'Content-Type': one.blob.type }), timeout: 150000,
          onUploadProgress: (p) => patchOne(one.key, { pct: p.total ? Math.round((p.loaded / p.total) * 100) : 0 })
        });
        const saved = res.data.homework.files;
        if (alive.current) {
          setPreviews((p) => ({ ...p, [saved[saved.length - 1]?.id]: one.preview }));
          setQueue((q) => q.filter((x) => x.key !== one.key));
        }
        onChange(res.data.homework);
      } catch (err) { patchOne(one.key, { error: errText(err) }); }
    }
    if (alive.current) setBusy(false);
  };

  const pick = async (e) => {
    const chosen = Array.from(e.target.files || []);
    e.target.value = ''; // the same photo can be chosen again
    if (!chosen.length) return;
    const room = MAX_FILES - h.files.length - queue.length;
    setProblem(chosen.length > room ? S.full : '');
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

  const act = async (job) => {
    setBusy(true); setProblem('');
    try {
      const res = await job();
      onChange(res.data.homework);
      if (alive.current) setBusy(false);
      return true;
    } catch (err) {
      if (alive.current) { setProblem(errText(err)); setBusy(false); }
      return false;
    }
  };
  const takeOff = (f) => act(() => axios.delete(`${url}/files/${f.id}`, auth()));
  const handIn = async () => {
    if (queue.length) { setProblem(S.pending); return; }
    const all = [...links, typed.trim()].filter(Boolean);
    if (await act(() => axios.put(`${url}/hand-in`, { text, note, links: all }, { ...auth(), timeout: 60000 }))) {
      keepDraft(h.id, null);
      if (alive.current) { setLinks(all); setTyped(''); }
      if (alive.current && !always) setOpen(false);
    }
  };
  const practiced = (on) => act(() => axios.put(`${url}/practiced`, { on }, auth()));

  if (h.checked?.result === 'done') return always ? <Checked h={h} ar={ar} /> : null; // gone over: nothing to change any more
  const wrong = problem && <p role="alert" style={{ color: '#c0392b', margin: '8px 0 0', fontSize: '14px' }}>{problem}</p>;
  if (h.handIn === 'class' && !open && !h.handedAt) {
    return (
      <div>
        {h.practicedAt
          ? <span style={{ color: '#1e8449', fontWeight: 'bold', fontSize: '14px' }}>{S.practicedOn} <button type="button" disabled={busy} onClick={() => practiced(false)} style={{ background: 'none', border: 'none', color: '#636e72', textDecoration: 'underline', cursor: 'pointer', fontSize: '13px', padding: '4px' }}>{S.undo}</button></span>
          : <button type="button" disabled={busy} onClick={() => practiced(true)} style={btn('#dfe6e9', '#2d3436')}>{S.practiced}</button>}
        {' '}<button type="button" onClick={() => setOpen(true)} style={btn('#dfe6e9', '#2d3436')}>{S.attach}</button>
        {wrong}
      </div>
    );
  }

  const handed = h.handedAt && <span style={{ color: '#1e8449', fontWeight: 'bold', fontSize: '14px' }}>{S.done} {new Date(h.handedAt).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>;
  if (!open) {
    return handed
      ? <div style={row}>{handed}<button type="button" onClick={() => setOpen(true)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '7px 12px' }}>{S.see}</button></div>
      : <button type="button" onClick={() => setOpen(true)} style={btn('#00b894')}>{S[h.handIn] || S.hand}</button>;
  }

  const lesson = h.handIn === 'lesson';
  const writes = h.handIn === 'writing' || lesson;
  const thumb = { width: '92px', height: '92px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #dfe6e9', display: 'block' };
  const card = { width: '92px', fontSize: '12px', textAlign: 'center' };
  const pdf = <span style={{ ...thumb, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f6fa', fontWeight: 'bold', color: '#2d3436', boxSizing: 'border-box' }}>📄 PDF</span>;
  const plain = { background: 'none', border: 'none', color: '#c0392b', cursor: 'pointer', fontSize: '12px', padding: '5px 2px', fontWeight: 'bold' };
  const choice = (label, color, extra) => (
    <label style={{ ...btn(color), opacity: busy ? 0.5 : 1 }}>{label}<input type="file" disabled={busy} onChange={pick} style={hidden} {...extra} /></label>
  );
  const notYet = lesson && !quizDone;
  const empty = lesson ? notYet : !h.files.length && !links.length && !typed.trim() && !(writes && text.trim());
  const writing = writes && (
    <>
      <textarea dir="auto" aria-label={lesson ? S.textMore : S.text} value={text} maxLength={3000} rows={lesson ? 3 : 7} onChange={(e) => type({ text: e.target.value })} placeholder={lesson ? S.textMore : S.text} style={field} />
      {text.length > 2700 && <span style={small}>{3000 - text.length} {S.letters}</span>}
    </>
  );
  return (
    <div dir={ar ? 'rtl' : 'ltr'} style={{ border: '2px solid #00b894', borderRadius: '10px', padding: '12px 14px', background: '#fff', width: '100%', boxSizing: 'border-box' }}>
      {always && <Checked h={h} ar={ar} />}
      {handed && <div style={{ marginBottom: '8px' }}>{handed}</div>}
      {lesson && <p style={{ ...small, margin: '0 0 8px' }}>{notYet ? S.quiz : S.more}</p>}
      {h.handIn === 'class' && <p style={{ ...small, margin: '0 0 8px' }}>{S.maybe}</p>}
      {!lesson && writing}
      {!lesson && writes && <p style={{ ...small, margin: '10px 0 8px' }}>{S.orPhoto}</p>}
      {(
        <>
          {(h.files.length > 0 || queue.length > 0) && (
            <div style={{ ...row, alignItems: 'flex-start', marginBottom: '10px' }}>
              {h.files.map((f) => (
                <div key={f.id} style={card}>
                  <a href={`${API_URL}${f.open}`} target="_blank" rel="noopener noreferrer">{f.type === 'application/pdf' ? pdf : <img src={previews[f.id] || `${API_URL}${f.open}`} alt={S.photo} style={thumb} />}</a>
                  <span style={{ color: '#1e8449' }}>{S.saved}</span>
                  <br /><button type="button" disabled={busy} onClick={() => takeOff(f)} style={plain}>{S.off}</button>
                </div>
              ))}
              {queue.map((q) => (
                <div key={q.key} style={card}>
                  {q.isPdf ? pdf : <img src={q.preview} alt={S.photo} style={{ ...thumb, opacity: 0.6 }} />}
                  {q.error ? <b style={{ color: '#c0392b' }}>{S.notSaved}</b> : <span>{q.pct < 100 ? `${S.sending} ${q.pct}%` : S.saving}</span>}
                  {q.error && (
                    <>
                      <button type="button" disabled={busy} onClick={() => sendAll([q])} style={{ ...btn('#e17055'), padding: '6px 8px', fontSize: '12px', marginTop: '4px' }}>{S.again}</button>
                      <button type="button" disabled={busy} onClick={() => setQueue((l) => l.filter((x) => x.key !== q.key))} style={plain}>{S.off}</button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
          {queue.some((q) => q.error) && <p role="alert" style={{ color: '#c0392b', margin: '0 0 8px', fontSize: '14px' }}>{queue.find((q) => q.error).error}</p>}
          {h.files.length + queue.length < MAX_FILES && (
            <div style={row}>
              {choice(S.take, '#0984e3', { accept: 'image/*', capture: 'environment' })}
              {choice(S.choose, '#6c5ce7', { accept: 'image/*,application/pdf', multiple: true })}
            </div>
          )}
          <p style={{ ...small, margin: '8px 0 0' }}>{busy && !queue.length ? S.wait : S.only}{h.files.length > 0 && ` (${sizeText(h.files.reduce((n, f) => n + f.size, 0))})`}</p>
          <LinkAdder links={links} typed={typed} disabled={busy} ar={ar} onLinks={(l) => type({ links: l })} onTyped={(t) => { setTyped(t); setProblem(''); }} />
        </>
      )}
      {lesson && writing}
      <input dir="auto" aria-label={S.note} value={note} maxLength={500} onChange={(e) => type({ note: e.target.value })} placeholder={S.note} style={field} />
      {wrong}
      <div style={{ ...row, marginTop: '12px' }}>
        <button type="button" disabled={busy || empty} onClick={handIn} style={{ ...btn('#00b894'), opacity: busy || empty ? 0.5 : 1, fontSize: '16px' }}>{h.handedAt ? S.change : lesson ? S.finish : S.hand}</button>
        {!always && <button type="button" onClick={() => setOpen(false)} style={btn('#dfe6e9', '#2d3436')}>{S.close}</button>}
      </div>
    </div>
  );
}
