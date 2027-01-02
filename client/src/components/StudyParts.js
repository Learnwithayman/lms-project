import React, { useEffect, useState } from 'react';
import axios from 'axios';

// 📘 ITEM 19 A0 (13 Dec 2026): study PARTS of the 3 report subjects (Qur'an / Arabic / Islamic Studies).
// - StudentPartsBox: the admin ticks the parts a student learns, each with its teacher (Users → Assign).
// - GroupPartsBox: the parts of a group (Admin → Groups).
// - TodayParts: the "📘 Today:" line on a class card (the teacher taps to change; the student only sees it).
// The list of parts comes from the server (utils/studyParts.js + names the admin adds).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const authConfig = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const SUBJECT_ICON = { quran: '📖', arabic: '🔤', islamicStudies: '🕌' };

// Loads { subjects, parts } once
export const useStudyPartList = () => {
  const [list, setList] = useState(null);
  useEffect(() => {
    let alive = true;
    axios.get(`${API_URL}/api/study-parts`, authConfig())
      .then((res) => { if (alive) setList(res.data); })
      .catch((err) => { console.error('Could not load the study parts:', err); if (alive) setList({ subjects: {}, parts: [] }); });
    return () => { alive = false; };
  }, []);
  return [list, setList];
};

// A student with no parts yet: suggest them from the last monthly report (enrolled subjects, and its per-teacher
// parts when their names match, e.g. "Fiqh"). Nothing is saved until the admin presses Save.
export const suggestFromReport = (student, partList) => {
  const reports = (student?.monthlyReports || []).slice().sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  const last = reports[reports.length - 1];
  if (!last || !partList) return [];
  const out = [];
  Object.keys(partList.subjects || {}).forEach((subject) => {
    const s = last[subject];
    if (!s || !s.enrolled) return;
    const subjectParts = (partList.parts || []).filter((p) => p.subject === subject);
    let added = false;
    (s.parts || []).forEach((rp) => {
      const match = subjectParts.find((p) => p.label.toLowerCase() === String(rp.part || '').trim().toLowerCase());
      if (match && !out.some((e) => e.part === match.key)) { out.push({ part: match.key, teacher: rp.teacher || null }); added = true; }
    });
    if (!added && subjectParts[0]) out.push({ part: subjectParts[0].key, teacher: null });
  });
  return out;
};

const box = { border: '1px solid #dfe6e9', borderRadius: '6px', padding: '10px', marginBottom: '15px' };
const subjectTitle = { fontWeight: 'bold', fontSize: '14px', color: '#2d3436', margin: '6px 0 4px' };
const small = { padding: '4px 6px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px' };

// One "+ Add a part" line for a subject (admin)
const AddPartLine = ({ subject, onAdded }) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await axios.post(`${API_URL}/api/study-parts`, { subject, label: name.trim() }, authConfig());
      onAdded(res.data);
      setName(''); setOpen(false);
    } catch (err) {
      alert(err.response?.data?.message || '❌ Could not add the part.');
    } finally { setBusy(false); }
  };
  if (!open) return <button type="button" onClick={() => setOpen(true)} style={{ background: 'none', border: 'none', color: '#0984e3', cursor: 'pointer', fontSize: '12px', padding: '2px 0' }}>+ Add a part</button>;
  return (
    <div style={{ display: 'flex', gap: '6px', margin: '4px 0' }}>
      <input style={{ ...small, flex: 1 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Part name" autoFocus />
      <button type="button" disabled={busy} onClick={add} style={{ ...small, background: '#0984e3', color: 'white', border: 'none', cursor: 'pointer' }}>{busy ? '...' : 'Add'}</button>
      <button type="button" onClick={() => { setOpen(false); setName(''); }} style={{ ...small, cursor: 'pointer' }}>✖</button>
    </div>
  );
};

// value: [{ part, teacher }] · teachers: [{ _id, name }] (the teachers ticked above)
export const StudentPartsBox = ({ partList, setPartList, value, onChange, teachers, suggested }) => {
  if (!partList) return <p style={{ fontSize: '13px', color: '#636e72' }}>Loading the study parts...</p>;
  const has = (k) => value.some((e) => e.part === k);
  const toggle = (k) => onChange(has(k) ? value.filter((e) => e.part !== k) : [...value, { part: k, teacher: teachers.length === 1 ? teachers[0]._id : null }]);
  const setTeacher = (k, t) => onChange(value.map((e) => (e.part === k ? { ...e, teacher: t || null } : e)));
  return (
    <div style={box}>
      <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>📘 Study parts</div>
      {suggested && <div style={{ fontSize: '12px', color: '#d35400', marginBottom: '6px' }}>Suggested from the last monthly report. Check, then Save.</div>}
      {Object.entries(partList.subjects || {}).map(([subject, subjectName]) => (
        <div key={subject}>
          <div style={subjectTitle}>{SUBJECT_ICON[subject]} {subjectName}</div>
          {(partList.parts || []).filter((p) => p.subject === subject).map((p) => {
            const entry = value.find((e) => e.part === p.key);
            return (
              <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 0 3px 8px', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', flex: 1, minWidth: '150px', fontSize: '14px' }}>
                  <input type="checkbox" checked={!!entry} onChange={() => toggle(p.key)} /> {p.label}
                </label>
                {entry && (
                  <select style={small} value={entry.teacher ? String(entry.teacher) : ''} onChange={(e) => setTeacher(p.key, e.target.value)}>
                    <option value="">Any assigned teacher</option>
                    {teachers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                  </select>
                )}
              </div>
            );
          })}
          <div style={{ paddingLeft: '8px' }}>
            <AddPartLine subject={subject} onAdded={(data) => setPartList({ ...partList, parts: data.parts })} />
          </div>
        </div>
      ))}
    </div>
  );
};

// value: [keys]
export const GroupPartsBox = ({ partList, value, onChange }) => {
  if (!partList) return null;
  const toggle = (k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px' }}>
      {(partList.parts || []).map((p) => (
        <label key={p.key} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '13px', cursor: 'pointer' }}>
          <input type="checkbox" checked={value.includes(p.key)} onChange={() => toggle(p.key)} />
          {SUBJECT_ICON[p.subject]} {p.label}
        </label>
      ))}
    </div>
  );
};

// 📘 2 Jan 2027 (Ayman): the teacher chooses the subjects of the student (or group) of this class: "+ Add a subject" and ✖ on
// their own ones. It works at once; the server asks the Calendar whether this is their class and tells the admin.
const SubjectsEditor = ({ cls, chosen, onChange, onSaved }) => {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = cls.studyParts?.options || [];
  const show = async () => {
    setOpen(true); setError('');
    if (list) return;
    try { setList((await axios.get(`${API_URL}/api/study-parts`, authConfig())).data); } catch (err) { setError('❌ The list of subjects did not open. Please try again.'); }
  };
  const save = async (key, on) => {
    setBusy(true); setError('');
    try {
      await axios.put(`${API_URL}/api/study-parts/class`, { class: cls.id, part: key, on }, authConfig());
      await onSaved();
      const kept = chosen.filter((k) => k !== key && !(on && key.startsWith('islamic_fiqh_') && k === 'islamic_fiqh'));
      onChange(on ? [...kept, key] : (kept.length ? kept : undefined));
      setPart(''); if (on) setOpen(false);
    } catch (err) { setError(`❌ ${err.response?.data?.message || 'Not saved. Please try again.'}`); } finally { setBusy(false); }
  };
  const takeAway = (p) => { if (window.confirm(`Take "${p.label}" away from this ${cls.groupId ? 'group' : 'student'}? The lessons, homework and marks already done stay saved.`)) save(p.key, false); };
  const own = options.filter((p) => p.own);
  if (!open) return <button type="button" onClick={show} style={{ background: 'none', border: '1px dashed #0984e3', borderRadius: '14px', color: '#0984e3', cursor: 'pointer', fontSize: '13px', padding: '4px 10px' }}>+ Add a subject</button>;
  return (
    <div style={{ flexBasis: '100%', border: '1px solid #dfe6e9', borderRadius: '8px', padding: '10px', backgroundColor: '#fff', color: '#2d3436' }}>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        <select aria-label="Subject to add" style={{ ...small, flex: '1 1 200px', minWidth: 0, width: 'auto' }} value={part} disabled={busy || !list} onChange={(e) => setPart(e.target.value)}>
          <option value="">{list || error ? 'Choose a subject' : 'Loading...'}</option>
          {Object.entries(list?.subjects || {}).map(([subject, name]) => (
            <optgroup key={subject} label={name}>
              {(list.parts || []).filter((p) => p.subject === subject && p.key !== 'islamic_fiqh' && !options.some((o) => o.key === p.key)).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </optgroup>
          ))}
        </select>
        <button type="button" disabled={busy || !part} onClick={() => save(part, true)} style={{ ...small, background: part && !busy ? '#0984e3' : '#b2bec3', color: 'white', border: 'none', cursor: 'pointer', padding: '6px 14px' }}>{busy ? 'Saving...' : 'Add'}</button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} style={{ ...small, cursor: 'pointer', padding: '6px 10px' }}>Close</button>
      </div>
      {own.length > 0 && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '8px', fontSize: '13px' }}>
          <span>{cls.groupId ? 'The group:' : 'Yours:'}</span>
          {own.map((p) => <span key={p.key} style={{ border: '1px solid #dfe6e9', borderRadius: '14px', padding: '3px 4px 3px 10px' }}>{p.label} <button type="button" disabled={busy} onClick={() => takeAway(p)} aria-label={`Take away ${p.label}`} style={{ background: 'none', border: 'none', color: '#d63031', cursor: 'pointer', padding: '2px 6px' }}>✖</button></span>)}
        </div>
      )}
      {error && <div style={{ fontSize: '13px', color: '#d63031', marginTop: '6px' }}>{error}</div>}
    </div>
  );
};

// The "📘 Today:" line on a class card. cls.studyParts = { options: [{ key, label, subject, own }], guess: [keys] }
// value = the teacher's choice for this card (undefined = the guess) · onSaved = loads the cards again after a change of subjects
export const TodayParts = ({ cls, isTeacher, value, onChange, onSaved }) => {
  // the subjects change only at class time (the server checks it too); a free trial has no student account yet
  const editor = isTeacher && onSaved && cls?.homework && Date.now() > new Date(cls.startTime).getTime() - 600000 && Date.now() < new Date(cls.endTime).getTime() + 1800000 && !/^\s*🎁\s*Free trial/i.test(cls.title || '')
    ? <SubjectsEditor cls={cls} chosen={value || cls.studyParts?.guess || []} onChange={onChange} onSaved={onSaved} /> : null;
  const sp = cls?.studyParts;
  if (!sp || !(sp.options || []).length) {
    if (editor) return <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', margin: '-8px 0 12px', fontSize: '13px', color: '#636e72' }}>📘 No subject yet {editor}</div>;
    return isTeacher ? <div style={{ fontSize: '12px', color: '#b2bec3', margin: '-8px 0 12px' }}>📘 Study part not set (ask the admin)</div> : null;
  }
  const chosen = value || sp.guess || [];
  if (!isTeacher) {
    const names = sp.options.filter((p) => chosen.includes(p.key)).map((p) => p.label);
    return names.length ? <div style={{ fontSize: '14px', color: '#2d3436', margin: '-8px 0 12px' }}>📘 <strong>Today:</strong> {names.join(' + ')}</div> : null;
  }
  const toggle = (k) => {
    const next = chosen.includes(k) ? chosen.filter((x) => x !== k) : [...chosen, k];
    onChange(next.length ? next : chosen); // at least one part stays chosen
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', margin: '-8px 0 12px' }}>
      <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#2d3436' }}>📘 Today:</span>
      {sp.options.map((p) => {
        const on = chosen.includes(p.key);
        return (
          <button key={p.key} type="button" onClick={() => toggle(p.key)} title={on ? 'Taught today (tap to remove)' : 'Tap to add'}
            style={{ padding: '4px 10px', borderRadius: '14px', fontSize: '13px', cursor: 'pointer', fontWeight: on ? 'bold' : 'normal', border: on ? '1px solid #0984e3' : '1px solid #dfe6e9', backgroundColor: on ? '#e8f4fd' : '#fff', color: on ? '#0984e3' : '#636e72' }}>
            {SUBJECT_ICON[p.subject]} {p.label}
          </button>
        );
      })}
      {editor}
    </div>
  );
};

// "📘 My subjects" on the student's dashboard (shown only when the admin has set the student's parts)
export const MyStudyParts = () => {
  const [mine, setMine] = useState(null);
  useEffect(() => {
    let alive = true;
    axios.get(`${API_URL}/api/study-parts/mine`, authConfig())
      .then((res) => { if (alive) setMine(res.data); })
      .catch(() => { if (alive) setMine(null); });
    return () => { alive = false; };
  }, []);
  if (!mine || !(mine.parts || []).length) return null;
  return (
    <div style={{ backgroundColor: 'white', border: '1px solid #dfe6e9', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', color: '#2d3436' }}>
      <strong>📘 My subjects</strong>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', marginTop: '8px', fontSize: '14px' }}>
        {Object.entries(mine.subjects || {}).map(([subject, name]) => {
          const parts = mine.parts.filter((p) => p.subject === subject);
          if (!parts.length) return null;
          return (
            <div key={subject}>
              {SUBJECT_ICON[subject]} <strong>{name}:</strong> {parts.map((p) => p.label + (p.teacherName ? ` (${p.teacherName})` : '')).join(' · ')}
            </div>
          );
        })}
      </div>
    </div>
  );
};
