import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';

// 🔤 ITEM 47 step 8 (27 Dec 2026): the PRONUNCIATION TRACKER on the class card (Qur'an and Arabic classes, at class time only):
// 29 letters + 5 sounds. One tap = needs work, two taps = correct, one more = as it was before. The marks stay from class to
// class. The teacher taps only what they notice; nothing is required. The server reads the class from the Calendar.
// MyLetters: what the student sees on "My materials".
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, timeout: 45000 });
const errText = (e) => e.response?.data?.message || (e.isAxiosError ? 'No answer from the LMS. Check the internet and try again.' : e.message);
const BEFORE = 10 * 60000;
const AFTER = 30 * 60000;

const btn = (bg, color = 'white') => ({ background: bg, color, border: 'none', borderRadius: '6px', padding: '7px 12px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' });
const small = { fontSize: '13px', color: '#636e72' };
const row = { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' };
const LOOK = { '': ['#fff', '#2d3436', '#dfe6e9'], work: ['#fff3e6', '#d35400', '#e67e22'], ok: ['#eafaf1', '#1e8449', '#27ae60'] };
const SAY = { '': 'not marked', work: 'needs work', ok: 'correct' };
const font = "'Amiri', 'Traditional Arabic', 'Noto Naskh Arabic', serif";
// '' → work → ok → '' (a letter that was already marked before this class: only work ↔ ok)
const next = (state, before) => (state === '' ? 'work' : state === 'work' ? 'ok' : before === '' ? '' : 'work');

export default function LetterTracker({ cls }) {
  const start = new Date(cls.startTime).getTime();
  const end = new Date(cls.endTime).getTime();
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(null); // { list, people }
  const [who, setWho] = useState(0);
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve()); // the taps are sent one after the other
  const waiting = useRef(0);
  const classId = cls.id || '';

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  if (now < start - BEFORE || now > end + AFTER) return null;

  const load = async () => {
    setError('');
    try {
      const res = await axios.get(`${API_URL}/api/letters/class`, { ...auth(), params: { class: classId } });
      setPage(res.data);
    } catch (e) { setError(errText(e)); }
  };
  const put = (person) => setPage((p) => ({ ...p, people: p.people.map((x) => (x.student === person.student && x.child === person.child ? person : x)) }));

  const frame = { border: '1px solid #d7c7f0', borderRadius: '10px', padding: '10px 14px', margin: '0 0 14px', background: '#fff', color: '#2d3436', textAlign: 'left' };
  const head = (
    <div style={{ ...row, justifyContent: 'space-between' }}>
      <b>🔤 Letters and sounds</b>
      <button type="button" aria-expanded={open} onClick={() => { if (!open) load(); setOpen(!open); }} style={btn(open ? '#dfe6e9' : '#6c5ce7', open ? '#2d3436' : 'white')}>{open ? 'Close' : 'Mark the letters'}</button>
    </div>
  );
  const wrong = error && <p role="alert" style={{ color: '#c0392b', fontSize: '14px', margin: '8px 0 0' }}>{error}</p>;
  if (!open || !page) return <div style={frame}>{head}{open && !error && <p style={small}>Loading…</p>}{open && wrong}</div>;

  const p = page.people[who] || page.people[0];
  const stateOf = (sound) => p.marks[sound]?.state || '';
  const tap = (sound) => {
    const state = next(stateOf(sound), p.today.find((t) => t.sound === sound)?.from ?? stateOf(sound));
    // Seen at once; the server's answer comes after the last tap
    const today = p.today.some((t) => t.sound === sound) ? p.today : [...p.today, { sound, label: sound, from: stateOf(sound), to: state }];
    put({ ...p, marks: { ...p.marks, [sound]: { ...p.marks[sound], state } }, today: today.map((t) => (t.sound === sound ? { ...t, to: state } : t)) });
    setError('');
    waiting.current += 1;
    queue.current = queue.current.then(async () => {
      try {
        const res = await axios.put(`${API_URL}/api/letters/class`, { class: classId, student: p.student, child: p.child, sound, state }, auth());
        waiting.current -= 1;
        if (!waiting.current) put(res.data.person);
      } catch (e) {
        waiting.current -= 1;
        const reason = `NOT saved: ${errText(e)}`;
        if (!waiting.current) await load(); // show what is really saved
        setError(reason);
      }
    });
  };
  const key = (sound, label, arabic) => {
    const state = stateOf(sound);
    const [bg, color, border] = LOOK[state];
    const m = p.marks[sound];
    return (
      <button key={sound} type="button" onClick={() => tap(sound)} aria-label={`${label || sound}: ${SAY[state]}`} title={m?.at && state ? `${SAY[state]}, ${new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}${m.by ? `, ${m.by}` : ''}` : ''}
        style={{ background: bg, color, border: `2px solid ${border}`, borderRadius: '10px', cursor: 'pointer', minWidth: label ? '104px' : '50px', height: '54px', padding: '2px 6px', touchAction: 'manipulation', position: 'relative', font: 'inherit' }}>
        {label ? <><b style={{ fontSize: '13px' }}>{label}</b><br /><span dir="rtl" style={{ fontFamily: font, fontSize: '14px' }}>{arabic}</span></> : <span dir="rtl" style={{ fontFamily: font, fontSize: '25px', lineHeight: 1 }}>{sound}</span>}
        {state && <span aria-hidden="true" style={{ position: 'absolute', top: '1px', right: '4px', fontSize: '12px', fontWeight: 'bold' }}>{state === 'ok' ? '✓' : '!'}</span>}
      </button>
    );
  };
  const changed = p.today.filter((t) => t.from !== t.to);
  return (
    <div style={frame}>
      {head}
      {page.people.length > 1 && (
        <div style={{ ...row, marginTop: '10px' }}>
          {page.people.map((x, i) => <button key={x.student + x.child} type="button" aria-pressed={x === p} onClick={() => setWho(i)} style={{ padding: '6px 11px', borderRadius: '14px', fontSize: '13px', cursor: 'pointer', fontWeight: x === p ? 'bold' : 'normal', border: `1px solid ${x === p ? '#6c5ce7' : '#dfe6e9'}`, backgroundColor: x === p ? '#f0ecfb' : '#fff', color: x === p ? '#6c5ce7' : '#2d3436' }}>{x.name}</button>)}
        </div>
      )}
      <div style={{ ...small, margin: '8px 0' }}>One tap: <b style={{ color: '#d35400' }}>! needs work</b>. Two taps: <b style={{ color: '#1e8449' }}>✓ correct</b>. "Correct" only when it is said correctly while reading. Tap only what you notice.</div>
      {wrong}
      <div dir="rtl" style={{ ...row, gap: '6px' }}>{page.list.hard.map((s) => key(s))}</div>
      <div dir="rtl" style={{ ...row, gap: '6px', borderTop: '1px solid #eee', marginTop: '8px', paddingTop: '8px' }}>{page.list.others.map((s) => key(s))}</div>
      <div style={{ ...row, gap: '6px', borderTop: '1px solid #eee', marginTop: '8px', paddingTop: '8px' }}>{page.list.sounds.map((s) => key(s.key, s.label, s.arabic))}</div>
      <div style={{ ...small, marginTop: '8px' }}>{changed.length ? `In this class: ${changed.map((t) => `${page.list.sounds.find((s) => s.key === t.sound)?.label || t.sound} ${SAY[t.to]}`).join(' · ')}` : 'Nothing changed in this class yet.'}</div>
    </div>
  );
}

// letters = { work: [], ok: [] }
export const MyLetters = ({ letters, title = 'My letters' }) => {
  if (!letters || (!letters.work.length && !letters.ok.length)) return null;
  const line = (title, list, state) => list.length > 0 && (
    <div style={{ marginTop: '6px' }}>
      <div style={small}>{title}</div>
      <div style={{ ...row, gap: '6px', marginTop: '3px' }}>{list.map((x) => <span key={x} style={{ background: LOOK[state][0], color: LOOK[state][1], border: `1px solid ${LOOK[state][2]}`, borderRadius: '8px', padding: '3px 9px', fontWeight: 'bold', ...(x.length > 1 ? { fontSize: '13px' } : { fontFamily: font, fontSize: '20px' }) }}>{x}</span>)}</div>
    </div>
  );
  return (
    <div style={{ marginTop: '12px' }}>
      <b>{title}</b>
      {line('Working on', letters.work, 'work')}
      {line('Correct now', letters.ok, 'ok')}
    </div>
  );
};
