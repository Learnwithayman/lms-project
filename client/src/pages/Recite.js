import React, { useEffect, useState } from 'react';
import axios from 'axios';
import SURAHS from '../components/surahs';

// 🎙️ ITEM 19 A (13 Dec 2026): the Qur'an recitation counter. Opened from a teacher's class card in its own tab
// (/recite?student=..&name=..&event=..&date=..&group=..&m=id~name|id~name) so it can sit on a phone or a second
// window and the student never sees it on the shared screen. Each round is saved at once.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';

const PARTS = { new: 'New memorization', revision: 'Revision', reading: 'Reading' };
const MODES = { heart: 'By heart (tasmi\')', mushaf: 'From the mushaf' };
const BUTTONS = [
  { key: 'memorization', label: 'Memorization', mushafLabel: 'Reading mistake', hint: 'forgot / skipped / wrong word', color: '#d63031' },
  { key: 'harakah', label: 'Harakah', hint: 'wrong vowel', color: '#e17055' },
  { key: 'tajweed', label: 'Tajweed', hint: 'ghunnah, madd, qalqalah...', color: '#0984e3' },
  { key: 'pronunciation', label: 'Pronunciation', hint: 'makharij (wrong letter sound)', color: '#6c5ce7' }
];
const ZERO = { memorization: 0, harakah: 0, tajweed: 0, pronunciation: 0, helped: 0 };
const suggestMark = (c) => Math.max(0, 10 - (c.memorization + c.harakah + c.pronunciation) - 0.5 * (c.tajweed + c.helped));
const ayahsOf = (s) => (SURAHS[s - 1] ? SURAHS[s - 1][2] : 1);
const surahName = (s) => (SURAHS[s - 1] ? `${s}. ${SURAHS[s - 1][0]} (${SURAHS[s - 1][1]})` : '');
const rangeText = (r) => (r.from.surah === r.to.surah
  ? `${SURAHS[r.from.surah - 1][0]} ${r.from.ayah}-${r.to.ayah}`
  : `${SURAHS[r.from.surah - 1][0]} ${r.from.ayah} → ${SURAHS[r.to.surah - 1][0]} ${r.to.ayah}`);
const countsText = (c, mode) => {
  const bits = BUTTONS.filter((b) => c[b.key]).map((b) => `${c[b.key]} × ${mode === 'mushaf' && b.mushafLabel ? b.mushafLabel : b.label}`);
  if (c.helped) bits.push(`${c.helped} × Teacher helped`);
  return bits.length ? bits.join(' · ') : 'no mistakes';
};

// Pre-fill: New memorization starts at the ayah after the last new round; Revision / Reading repeat the last range
const prefill = (last, part) => {
  const l = last[part];
  if (!l) return null;
  if (part !== 'new') return { from: { ...l.from }, to: { ...l.to }, mode: l.mode };
  let { surah, ayah } = l.to;
  if (ayah < ayahsOf(surah)) ayah += 1;
  else {
    // the surah is finished: go on in the same direction (short surahs are usually learned from An-Nas upward)
    const backwards = l.from.surah > l.to.surah || (l.from.surah === l.to.surah && surah >= 78);
    surah = backwards ? Math.max(1, surah - 1) : Math.min(114, surah + 1);
    ayah = 1;
  }
  return { from: { surah, ayah }, to: { surah, ayah }, mode: l.mode };
};

const page = { maxWidth: '720px', margin: '0 auto', padding: '16px', fontFamily: 'inherit', color: '#2d3436' };
const card = { backgroundColor: 'white', borderRadius: '12px', padding: '16px', marginBottom: '14px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' };
const sel = { padding: '8px', border: '1px solid #ccc', borderRadius: '6px', fontSize: '15px', maxWidth: '100%' };
const pill = (on) => ({ padding: '8px 14px', borderRadius: '20px', border: on ? '2px solid #00b894' : '1px solid #dfe6e9', backgroundColor: on ? '#e6fff8' : 'white', color: on ? '#00876a' : '#636e72', fontWeight: on ? 'bold' : 'normal', cursor: 'pointer', fontSize: '14px' });
const btn = (bg, color = 'white') => ({ padding: '12px 18px', backgroundColor: bg, color, border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '15px' });

const PointPicker = ({ label, value, onChange }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
    <strong style={{ width: '45px' }}>{label}</strong>
    <select style={{ ...sel, flex: '1 1 220px', width: 'auto', minWidth: 0 }} value={value.surah} onChange={(e) => onChange({ surah: Number(e.target.value), ayah: 1 })}>
      {SURAHS.map((s, i) => <option key={i} value={i + 1}>{surahName(i + 1)}</option>)}
    </select>
    <span>ayah</span>
    <select style={{ ...sel, width: '80px', flex: '0 0 80px' }} value={value.ayah} onChange={(e) => onChange({ ...value, ayah: Number(e.target.value) })}>
      {Array.from({ length: ayahsOf(value.surah) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
    </select>
  </div>
);

function Recite() {
  const q = new URLSearchParams(window.location.search);
  const members = (q.get('m') || '').split('|').filter(Boolean).map((x) => { const [id, ...n] = x.split('~'); return { id, name: n.join('~') }; });
  const [student, setStudent] = useState(q.get('student') ? { id: q.get('student'), name: q.get('name') || 'Student' } : (members.length === 1 ? members[0] : null));
  const [last, setLast] = useState({});
  const [stage, setStage] = useState('setup'); // setup | counting | summary
  const [mode, setMode] = useState('heart');
  const [part, setPart] = useState('new');
  const [from, setFrom] = useState({ surah: 114, ayah: 1 });
  const [to, setTo] = useState({ surah: 114, ayah: 6 });
  const [counts, setCounts] = useState(ZERO);
  const [taps, setTaps] = useState([]); // for Undo
  const [mark, setMark] = useState(10);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState([]); // rounds saved in this page (can be fixed / deleted)

  // the last rounds of this student → pre-fill
  useEffect(() => {
    if (!student) return;
    axios.get(`${API_URL}/api/recitations/last/${student.id}`, auth())
      .then((res) => {
        setLast(res.data || {});
        const p = prefill(res.data || {}, 'new') || prefill(res.data || {}, 'revision') || prefill(res.data || {}, 'reading');
        const firstPart = res.data?.new ? 'new' : res.data?.revision ? 'revision' : res.data?.reading ? 'reading' : 'new';
        setPart(firstPart);
        if (p) { setFrom(p.from); setTo(p.to); setMode(p.mode || 'heart'); }
      })
      .catch(() => setLast({}));
  }, [student]);

  const choosePart = (p) => {
    setPart(p);
    const f = prefill(last, p);
    if (f) { setFrom(f.from); setTo(f.to); setMode(f.mode || mode); }
    if (p === 'reading') setMode('mushaf');
  };

  const tap = (key) => { setCounts((c) => ({ ...c, [key]: c[key] + 1 })); setTaps((t) => [...t, key]); };
  const undo = () => {
    if (!taps.length) return;
    const key = taps[taps.length - 1];
    setCounts((c) => ({ ...c, [key]: Math.max(0, c[key] - 1) }));
    setTaps((t) => t.slice(0, -1));
  };
  const start = () => { setCounts(ZERO); setTaps([]); setNote(''); setStage('counting'); };
  const finish = () => { setMark(suggestMark(counts)); setStage('summary'); };

  const save = async () => {
    setBusy(true);
    try {
      const res = await axios.post(`${API_URL}/api/recitations`, {
        studentId: student.id, groupId: q.get('group') || undefined, eventId: q.get('event') || undefined, classDate: q.get('date') || undefined,
        mode, part, from, to, counts, finalMark: mark, note
      }, auth());
      setSaved((s) => [{ ...res.data.recitation, studentName: student.name }, ...s]);
      // the next round of the same part starts after this one
      setLast((l) => ({ ...l, [part]: { mode, from, to } }));
      setStage('setup');
      const f = prefill({ ...last, [part]: { mode, from, to } }, part);
      if (f && part === 'new') { setFrom(f.from); setTo(f.to); }
    } catch (e) {
      alert(`❌ ${errText(e)}`);
    }
    setBusy(false);
  };

  const changeMark = async (r, value) => {
    try {
      const res = await axios.put(`${API_URL}/api/recitations/${r.id}`, { finalMark: value }, auth());
      setSaved((s) => s.map((x) => (x.id === r.id ? { ...x, ...res.data.recitation } : x)));
    } catch (e) { alert(`❌ ${errText(e)}`); }
  };
  const remove = async (r) => {
    if (!window.confirm(`Delete this recitation (${rangeText(r)})?`)) return;
    try {
      await axios.delete(`${API_URL}/api/recitations/${r.id}`, auth());
      setSaved((s) => s.filter((x) => x.id !== r.id));
    } catch (e) { alert(`❌ ${errText(e)}`); }
  };

  if (!localStorage.getItem('token')) return <div style={page}><p>Please log in first, then open the counter again from your class card.</p></div>;

  const markOptions = Array.from({ length: 21 }, (_, i) => i / 2);
  const range = rangeText({ from, to });

  return (
    <div style={{ backgroundColor: '#f5f6fa', minHeight: '100vh' }}>
      <div style={page}>
        <h2 style={{ margin: '0 0 4px' }}>🎙️ Recitation counter</h2>
        <div style={{ color: '#636e72', marginBottom: '14px' }}>{student ? <strong style={{ color: '#2d3436' }}>{student.name}</strong> : 'Choose who is reciting'}{q.get('date') ? ` · ${new Date(q.get('date')).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}` : ''}</div>

        {/* 👥 group class: who is reciting */}
        {members.length > 1 && stage === 'setup' && (
          <div style={card}>
            <strong>👥 Who is reciting?</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
              {members.map((m) => <button key={m.id} style={pill(student?.id === m.id)} onClick={() => setStudent(m)}>{m.name}</button>)}
            </div>
          </div>
        )}

        {student && stage === 'setup' && (
          <div style={card}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
              {Object.entries(PARTS).map(([k, v]) => <button key={k} style={pill(part === k)} onClick={() => choosePart(k)}>{v}</button>)}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
              {Object.entries(MODES).map(([k, v]) => <button key={k} style={pill(mode === k)} onClick={() => setMode(k)}>{v}</button>)}
            </div>
            <PointPicker label="From" value={from} onChange={(v) => { setFrom(v); if (v.surah !== to.surah) setTo({ surah: v.surah, ayah: ayahsOf(v.surah) }); }} />
            <PointPicker label="To" value={to} onChange={setTo} />
            {last[part] && <div style={{ fontSize: '12px', color: '#636e72', margin: '4px 0 10px' }}>Last time ({PARTS[part]}): {rangeText(last[part])}</div>}
            <button style={{ ...btn('#00b894'), width: '100%' }} onClick={start}>▶️ Start recitation</button>
          </div>
        )}

        {stage === 'counting' && (
          <div style={card}>
            <div style={{ fontWeight: 'bold', marginBottom: '10px' }}>{PARTS[part]} · {MODES[mode]} · {range}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              {BUTTONS.map((b) => (
                <button key={b.key} onClick={() => tap(b.key)} style={{ padding: '22px 8px', borderRadius: '12px', border: 'none', backgroundColor: b.color, color: 'white', cursor: 'pointer', userSelect: 'none' }}>
                  <div style={{ fontSize: '34px', fontWeight: 'bold', lineHeight: 1 }}>{counts[b.key]}</div>
                  <div style={{ fontSize: '17px', fontWeight: 'bold', marginTop: '6px' }}>{mode === 'mushaf' && b.mushafLabel ? b.mushafLabel : b.label}</div>
                  <div style={{ fontSize: '11px', opacity: 0.85 }}>{b.hint}</div>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
              <button onClick={() => tap('helped')} style={{ ...btn('#fdcb6e', '#2d3436'), flex: 1 }}>🤝 Teacher helped ({counts.helped})</button>
              <button onClick={undo} disabled={!taps.length} style={{ ...btn(taps.length ? '#b2bec3' : '#dfe6e9', '#2d3436'), flex: 1 }}>↩️ Undo</button>
            </div>
            <button onClick={finish} style={{ ...btn('#2d3436'), width: '100%', marginTop: '14px' }}>⏹️ End recitation</button>
          </div>
        )}

        {stage === 'summary' && (
          <div style={card}>
            <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{PARTS[part]} · {range}</div>
            <div style={{ marginBottom: '10px' }}>{countsText(counts, mode)}</div>
            <div style={{ marginBottom: '10px' }}>Suggested mark: <strong>{suggestMark(counts)}/10</strong></div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
              <strong>Mark</strong>
              <select style={{ ...sel, width: '100px' }} value={mark} onChange={(e) => setMark(Number(e.target.value))}>
                {markOptions.map((m) => <option key={m} value={m}>{m}/10</option>)}
              </select>
              {mark !== suggestMark(counts) && <span style={{ fontSize: '12px', color: '#d35400' }}>changed by you</span>}
            </label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Short note for the family (optional)" rows={2} style={{ width: '100%', boxSizing: 'border-box', padding: '8px', borderRadius: '6px', border: '1px solid #ccc', fontSize: '14px', marginBottom: '10px' }} />
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => setStage('counting')} style={{ ...btn('#dfe6e9', '#2d3436'), flex: 1 }}>← Back to counting</button>
              <button onClick={save} disabled={busy} style={{ ...btn(busy ? '#95a5a6' : '#00b894'), flex: 2 }}>{busy ? 'Saving...' : '💾 Save'}</button>
            </div>
          </div>
        )}

        {saved.length > 0 && (
          <div style={card}>
            <strong>✅ Saved in this class</strong>
            {saved.map((r) => (
              <div key={r.id} style={{ borderTop: '1px solid #f1f2f6', padding: '8px 0', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ fontSize: '14px' }}>
                  {members.length > 1 && <strong>{r.studentName}: </strong>}{PARTS[r.part]} · {rangeText(r)}<br />
                  <span style={{ color: '#636e72', fontSize: '12px' }}>{countsText(r.counts, r.mode)}</span>
                </div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <select style={{ ...sel, fontSize: '13px', padding: '4px', width: '85px' }} value={r.finalMark} onChange={(e) => changeMark(r, Number(e.target.value))}>
                    {markOptions.map((m) => <option key={m} value={m}>{m}/10</option>)}
                  </select>
                  <button onClick={() => remove(r)} style={{ ...btn('#fdecea', '#d63031'), padding: '6px 10px', fontSize: '13px' }}>Delete</button>
                </div>
              </div>
            ))}
            <div style={{ fontSize: '12px', color: '#636e72', marginTop: '6px' }}>You can change or delete a recitation until tomorrow. The family sees it on their dashboard.</div>
          </div>
        )}
      </div>
    </div>
  );
}

export default Recite;
