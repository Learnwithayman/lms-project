import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { WorkShown } from './Attach'; // 📎 2 Jan 2027: links

// ✅ ITEM 47 step 6 (27 Dec 2026): the teacher GOES OVER THE HOMEWORK IN CLASS (Ayman: no teacher work outside class time).
// - On the class card, from 10 minutes before the class: "Homework to check", one line per homework (a group class: one line
//   per homework, opened to see each student). See it → photos, PDF or writing. One tap: Done / Do again / Close it.
//   Then a comment (optional, the student sees it) and Undo, until the class ends.
// - inEndClass: the short list in the End Class window: only what waits for Done / Do again. It never stops End Class.
// The server reads the class from the Calendar for every tap, so this page only hides and shows.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, timeout: 45000 });
const errText = (e) => e.response?.data?.message || (e.isAxiosError ? 'No answer from the LMS. Check the internet and try again.' : e.message);
const BEFORE = 10 * 60000;
const AFTER = 30 * 60000;
const CHANGED = 'homework-checked'; // the card and the End Class window show the same list

const btn = (bg, color = 'white') => ({ background: bg, color, border: 'none', borderRadius: '6px', padding: '7px 12px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' });
const plain = { background: 'none', border: 'none', color: '#636e72', textDecoration: 'underline', cursor: 'pointer', fontSize: '13px', padding: '4px' };
const day = (d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const RESULT = { done: ['Done ✓', '#1e8449'], again: ['Do again: it is back on the student\'s list', '#d35400'], closed: ['Closed: counted as not done', '#636e72'] };
const resultText = (c) => (c.shown ? 'Done, shown in class ✓' : RESULT[c.result][0]); // 📚 step 7: shown = done, but nothing was sent
const waits = (r) => !r.checked && (!!r.handedAt || r.handIn === 'class'); // Done / Do again is possible

const stateOf = (r) => {
  if (r.handedAt) return `Handed in ${day(r.handedAt)}`;
  if (r.handIn === 'class') return `Say it in class${r.practicedAt ? ' (practiced)' : ''}`;
  return `Not handed in${r.quizDone === false ? ' · Quiz not done' : ''}`;
};

export default function HomeworkCheck({ cls, inEndClass = false }) {
  const start = new Date(cls.startTime).getTime();
  const end = new Date(cls.endTime).getTime();
  const [now, setNow] = useState(Date.now());
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(null); // { row, work } | { row, error }
  const [comment, setComment] = useState(null); // { id, text }
  const [shown, setShown] = useState({}); // group class: the homework that is opened
  const [look, setLook] = useState(false); // End Class window: one line until the teacher opens it (28 Dec)
  const waited = useRef(null); // End Class window: what was waiting when it opened
  const classId = cls.id || '';
  const isOpen = now >= start - BEFORE && now <= end + AFTER;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/api/homework/check`, { ...auth(), params: { class: classId } });
      setRows(res.data.rows); setError('');
    } catch (err) { setError(errText(err)); }
  }, [classId]);
  useEffect(() => {
    if (!isOpen) return undefined;
    load();
    const again = () => load();
    window.addEventListener(CHANGED, again);
    return () => window.removeEventListener(CHANGED, again);
  }, [isOpen, load]);

  if (!isOpen) return null;
  if (rows && !waited.current) waited.current = new Set(rows.filter(waits).map((r) => r.id));
  const list = (rows || []).filter((r) => !inEndClass || waited.current.has(r.id));
  if (!list.length && !error) return null;

  const act = async (r, result, text = '') => {
    setBusy(r.id); setError('');
    try {
      const res = await axios.put(`${API_URL}/api/homework/${r.id}/check`, { class: classId, result, comment: text }, auth());
      setRows((old) => old.map((x) => (x.id === r.id ? res.data.row : x)));
      setOpen(null); setComment(null);
      window.dispatchEvent(new Event(CHANGED));
    } catch (err) { setError(errText(err)); }
    setBusy('');
  };
  const allDone = async (item) => {
    setBusy(item); setError('');
    try {
      const res = await axios.put(`${API_URL}/api/homework/check-all`, { class: classId, item }, auth());
      setRows(res.data.rows);
      window.dispatchEvent(new Event(CHANGED));
    } catch (err) { setError(errText(err)); }
    setBusy('');
  };
  const see = async (r) => {
    setOpen({ row: r }); setComment({ id: r.id, text: r.checked?.comment || '' });
    try {
      const res = await axios.get(`${API_URL}/api/homework/${r.id}/work`, { ...auth(), params: { class: classId } });
      setOpen((o) => (o?.row.id === r.id ? { row: r, work: res.data.work } : o));
    } catch (err) { setOpen((o) => (o?.row.id === r.id ? { row: r, error: errText(err) } : o)); }
  };

  // ⭐ Step 11: a special piece of work: its photos are not deleted after 90 days
  const keepIt = async (on) => {
    setBusy(open.row.id); setError('');
    try {
      await axios.put(`${API_URL}/api/homework/${open.row.id}/keep`, { class: classId, on }, auth());
      setOpen((o) => o && { ...o, work: { ...o.work, keep: on } });
    } catch (err) { setError(errText(err)); }
    setBusy('');
  };

  const two = (r, text) => (
    <>
      <button type="button" disabled={!!busy} onClick={() => act(r, 'done', text)} style={btn('#00b894')}>✓ Done</button>
      <button type="button" disabled={!!busy} onClick={() => act(r, 'again', text)} style={btn('#e17055')}>↺ Do again</button>
    </>
  );
  const line = (r, title) => (
    <div key={r.id} style={{ borderTop: '1px solid #e3e8e4', padding: '8px 0' }}>
      <div><b>{title}</b></div>
      <div style={{ fontSize: '13px', color: r.handedAt ? '#1e8449' : '#636e72' }}>{[r.partLabel, r.checked ? '' : stateOf(r)].filter(Boolean).join(' · ')}</div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '6px' }}>
        {r.hasWork && <button type="button" onClick={() => see(r)} style={btn('#0984e3')}>👁 See it</button>}
        {r.checked ? (
          <>
            <span style={{ fontWeight: 'bold', fontSize: '14px', color: RESULT[r.checked.result][1] }}>{resultText(r.checked)}</span>
            {r.checked.result !== 'closed' && !(comment?.id === r.id && !open) && <button type="button" onClick={() => setComment({ id: r.id, text: r.checked.comment })} style={plain}>{r.checked.comment ? 'Change the comment' : 'Add a comment'}</button>}
            <button type="button" disabled={!!busy} onClick={() => act(r, 'undo')} style={plain}>Undo</button>
          </>
        ) : waits(r) ? two(r) : <button type="button" disabled={!!busy} onClick={() => act(r, 'shown')} title="The student did it but did not send it, and showed it to you now." style={btn('#00b894')}>✓ Done, shown in class</button>}
        {!r.checked && !r.handedAt && <button type="button" disabled={!!busy} onClick={() => act(r, 'closed')} title="It leaves the student's list and is counted as not done. If you do nothing, it stays for next time." style={plain}>Close it</button>}
      </div>
      {r.checked && r.checked.comment && comment?.id !== r.id && <div style={{ fontSize: '14px', marginTop: '4px' }}>💬 {r.checked.comment}</div>}
      {r.checked && comment?.id === r.id && !open && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
          <input dir="auto" autoFocus aria-label="Comment for the student" value={comment.text} maxLength={500} onChange={(e) => setComment({ id: r.id, text: e.target.value })} placeholder="Short comment (the student sees it)" style={{ flex: '1 1 180px', padding: '7px', border: '1px solid #ccc', borderRadius: '6px', font: 'inherit', fontSize: '14px' }} />
          <button type="button" disabled={!!busy} onClick={() => act(r, 'comment', comment.text)} style={btn('#0984e3')}>Save</button>
        </div>
      )}
    </div>
  );

  if (inEndClass && !look && !error) {
    const n = list.filter(waits).length;
    return (
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', border: '1px solid #b8d8c2', borderRadius: '10px', padding: '8px 14px', margin: '10px 0 0', background: '#fff', color: '#2d3436', fontSize: '14px' }}>
        <span>🏠 {n ? `${n} homework not checked yet` : 'Homework checked ✓'}</span>
        <button type="button" onClick={() => setLook(true)} style={btn('#dfe6e9', '#2d3436')}>{n ? 'Check now' : 'See it'}</button>
      </div>
    );
  }
  const items = [...new Set(list.map((r) => r.item))].map((id) => list.filter((r) => r.item === id));
  const W = open?.work;
  return (
    <div style={{ border: '2px solid #00b894', borderRadius: '10px', padding: '10px 14px', margin: inEndClass ? '18px 0 0' : '0 0 14px', background: '#fff', color: '#2d3436', textAlign: 'left' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <b>🏠 {inEndClass ? 'Homework not checked yet' : 'Homework to check'}</b>
        {!inEndClass && <button type="button" onClick={load} style={plain}>Refresh</button>}
      </div>
      {inEndClass && <div style={{ fontSize: '13px', color: '#636e72' }}>You can skip this. It waits for the next class.</div>}
      {error && <p role="alert" style={{ color: '#c0392b', fontSize: '14px', margin: '6px 0' }}>{error}</p>}
      {items.map((copies) => {
        if (!cls.groupId) return copies.map((r) => line(r, r.who ? `${r.who}: ${r.what}` : r.what));
        const { item, what } = copies[0];
        const handed = copies.filter((r) => r.handedAt && !r.checked).length;
        const over = copies.filter((r) => r.checked).length;
        return (
          <div key={item} style={{ borderTop: '1px solid #e3e8e4', padding: '8px 0' }}>
            <div><b>{what}</b></div>
            <div style={{ fontSize: '13px', color: '#636e72' }}>{[copies[0].partLabel, `${copies.length} students`, copies[0].handIn === 'class' ? 'Say it in class' : `${handed} handed in, waiting`, over ? `${over} gone over` : ''].filter(Boolean).join(' · ')}</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
              <button type="button" onClick={() => setShown({ ...shown, [item]: !shown[item] })} style={btn('#dfe6e9', '#2d3436')}>{shown[item] ? 'Hide the students' : 'Show each student'}</button>
              {handed > 0 && <button type="button" disabled={!!busy} onClick={() => allDone(item)} style={btn('#00b894')}>✓ Done for all who handed in ({handed})</button>}
            </div>
            {shown[item] && <div style={{ paddingLeft: '12px' }}>{copies.map((r) => line(r, r.who))}</div>}
          </div>
        );
      })}

      {open && (
        <div onClick={() => { if (!busy) { setOpen(null); setComment(null); } }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px' }}>
          <div role="dialog" aria-label="The student's homework" onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: '12px', maxWidth: '760px', width: '100%', maxHeight: '92vh', overflowY: 'auto', padding: '18px 20px', boxSizing: 'border-box' }}>
            <h3 style={{ margin: '0 0 4px' }}>{open.row.who ? `${open.row.who}: ` : ''}{open.row.what}</h3>
            <div style={{ fontSize: '13px', color: '#636e72', marginBottom: '10px' }}>{stateOf(open.row)}</div>
            {!W && !open.error && <p>Loading…</p>}
            {open.error && <p style={{ color: '#c0392b' }}>{open.error}</p>}
            {W && (
              <>
                {W.toTeacher && <p dir="auto" style={{ background: '#fff8e1', borderRadius: '8px', padding: '8px 10px', margin: '0 0 10px' }}>💬 {W.toTeacher}</p>}
                {W.text && <div dir="auto" style={{ background: '#f1f8ff', borderRadius: '8px', padding: '10px 12px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginBottom: '10px', fontSize: '16px' }}>{W.text}</div>}
                <WorkShown links={W.links} />
                {W.files.map((f, i) => (
                  <a key={f.id} href={`${API_URL}${f.open}`} target="_blank" rel="noopener noreferrer" title="Open it big" style={{ display: 'block', marginBottom: '10px' }}>
                    {f.type === 'application/pdf' ? <span style={{ ...btn('#dfe6e9', '#2d3436'), display: 'inline-block' }}>📄 Open the PDF</span> : <img src={`${API_URL}${f.open}`} alt={`Homework ${i + 1}`} style={{ maxWidth: '100%', borderRadius: '8px', border: '1px solid #dfe6e9', display: 'block' }} />}
                  </a>
                ))}
              </>
            )}
            {(waits(open.row) || (open.row.checked && open.row.checked.result !== 'closed')) && (
              <textarea dir="auto" aria-label="Comment for the student" value={comment?.text || ''} maxLength={500} rows={2} onChange={(e) => setComment({ id: open.row.id, text: e.target.value })} placeholder="Short comment (optional, the student sees it)" style={{ width: '100%', boxSizing: 'border-box', padding: '8px', border: '1px solid #ccc', borderRadius: '6px', font: 'inherit', fontSize: '14px' }} />
            )}
            {error && <p role="alert" style={{ color: '#c0392b', fontSize: '14px', margin: '6px 0' }}>{error}</p>}
            <div style={{ display: 'flex', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
              {waits(open.row) && two(open.row, comment?.text)}
              {open.row.checked && open.row.checked.result !== 'closed' && <button type="button" disabled={!!busy} onClick={() => act(open.row, 'comment', comment?.text)} style={btn('#0984e3')}>Save the comment</button>}
              <button type="button" disabled={!!busy} onClick={() => { setOpen(null); setComment(null); }} style={btn('#dfe6e9', '#2d3436')}>Close</button>
              {W?.files.length > 0 && <button type="button" disabled={!!busy} onClick={() => keepIt(!W.keep)} title="Photos are deleted after 90 days. A special piece of work can stay." style={{ ...plain, marginLeft: 'auto' }}>{W.keep ? '⭐ Kept. Undo' : '☆ Keep this work'}</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
