import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { SendRow } from './SentLessons'; // 📤 Item 19 C: "Send this lesson to the student" in End Class

// 📖 ITEM 19 B3 (15 Dec 2026): the student's (or group's) LESSON PATH.
// - TodayLessons: the "📖 Lesson 12 · Al-Asr  [Open slides] [Choose another]" line on the teacher's class card,
//   plus the group's catch-up lines with a Done button.
// - EndClassLessons: the Lesson row in End Class (Passed / Repeat / Not taught today, the next lesson, who passed).
// - LessonPathBox: the admin's "Current lesson" lists (Users → Assign, Admin → Groups).
// 🔒 Item 19 B4: Open slides passes the class, so the server opens the lesson only at this class's time.
// The card data comes from the server: cls.lessons = [{ part, partLabel, course, current, choices, catchUps }].
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const authConfig = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

export const lessonName = (l) => (l ? `Lesson ${l.order}${l.title ? ` · ${l.title}` : ''}${l.lessonId && l.ready ? '' : ' (not ready yet)'}` : '');
const small = { padding: '4px 6px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px' };
const btn = (bg, color = 'white') => ({ background: bg, color, border: 'none', borderRadius: '5px', padding: '4px 10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' });

// The lessons shown for today's part(s): [{ ...entry, taught }] (taught = the lesson picked for today, else the path lesson)
export const todayLessonList = (cls, todayKeys, pick) => (cls?.lessons || [])
  .filter((e) => (todayKeys || []).includes(e.part))
  .map((e) => {
    const order = (pick || {})[e.part];
    const chosen = order ? (e.choices.find((c) => c.order === order) || e.current) : e.current;
    return { ...e, taught: chosen };
  });

// 📖 The card line (teacher)
export const TodayLessons = ({ cls, todayKeys, pick, onPick, onCatchUpDone }) => {
  const list = todayLessonList(cls, todayKeys, pick);
  if (!list.length) return null;
  return (
    <div style={{ margin: '-6px 0 12px', fontSize: '14px' }}>
      {list.map((e) => {
        const changed = e.taught.order !== e.current.order;
        const ready = e.choices.filter((c) => c.lessonId && c.ready && c.order !== e.taught.order);
        return (
          <div key={e.part} style={{ marginBottom: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span>📖 <strong>{lessonName(e.taught)}</strong>{changed && <span style={{ color: '#d35400', fontSize: '12px' }}> (chosen for today; path: Lesson {e.current.order})</span>}</span>
              {e.taught.lessonId && e.taught.ready && (
                <button type="button" onClick={() => window.open(`/lessons/${e.taught.lessonId}?class=${encodeURIComponent(cls.id || '')}`, '_blank')} style={btn('#1A4D2E')}>Open slides</button>
              )}
              {(ready.length > 0 || changed) && (
                <select value="" onChange={(ev) => ev.target.value && onPick(e.part, Number(ev.target.value))} style={{ ...small, width: 'auto', maxWidth: '100%' }}>
                  <option value="">Choose another lesson…</option>
                  {changed && <option value={e.current.order}>↩ Back to the path: {lessonName(e.current)}</option>}
                  {ready.filter((c) => !(changed && c.order === e.current.order)).map((c) => <option key={c.order} value={c.order}>{lessonName(c)}</option>)}
                </select>
              )}
            </div>
            {(e.catchUps || []).map((c) => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '4px 0 0 18px', fontSize: '13px', color: '#d35400' }}>
                ⏳ Catch-up: <strong>{c.name}</strong> · Lesson {c.order}{c.title ? ` · ${c.title}` : ''}
                {c.lessonId && <button type="button" onClick={() => window.open(`/lessons/${c.lessonId}?class=${encodeURIComponent(cls.id || '')}`, '_blank')} style={btn('#636e72')}>Slides</button>}
                <button type="button" onClick={() => onCatchUpDone(c)} style={btn('#00b894')}>✔ Done</button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
};

// What End Class sends: [{ part, taught, result, next, catchUp: [studentIds] }] (Not taught today = left out)
// 📤 Item 19 C: + send: { on, level, lang } (the lesson page goes to the student; only checked lessons)
// value = { [part]: { result, next, passed: { [studentId]: true / false } } }; presence = { [studentId]: false when absent }
export const lessonPayload = (cls, todayKeys, pick, value, presence) => todayLessonList(cls, todayKeys, pick)
  .map((e) => {
    const v = (value || {})[e.part] || {};
    if (!['passed', 'repeat'].includes(v.result)) return null;
    const next = v.next || (v.result === 'passed' ? e.taught.order + 1 : e.taught.order);
    const members = cls?.group?.members || [];
    const catchUp = v.result === 'passed'
      ? members.filter((m) => !(v.passed && m.studentId in v.passed ? v.passed[m.studentId] : (presence || {})[m.studentId] !== false)).map((m) => m.studentId)
      : [];
    const send = v.send && v.send.level ? { on: v.send.on !== false, level: v.send.level, lang: v.send.lang === 'ar' ? 'ar' : 'en' } : undefined;
    return { part: e.part, taught: e.taught.order, result: v.result, next, catchUp, send };
  })
  .filter(Boolean);

// 🛑 The Lesson row(s) in End Class. only = one part, short: the next lesson and what is sent show after "Change" (28 Dec, LWA Classroom)
export const EndClassLessons = ({ cls, todayKeys, pick, value, onChange, presence, only }) => {
  const [open, setOpen] = useState(false);
  const list = todayLessonList(cls, todayKeys, pick).filter((e) => !only || e.part === only);
  if (!list.length) return null;
  const set = (part, patch) => onChange({ ...(value || {}), [part]: { ...((value || {})[part] || {}), ...patch } });
  const members = cls?.group?.members || [];
  return (
    <div style={only ? { marginBottom: '8px' } : { marginTop: '10px', padding: '15px', background: '#eef6f0', borderRadius: '10px', border: '1px solid #b8d8c2' }}>
      {list.map((e) => {
        const v = (value || {})[e.part] || {};
        const result = v.result || 'none';
        const next = v.next || (result === 'passed' ? e.taught.order + 1 : e.taught.order);
        const isPassed = (id) => (v.passed && id in v.passed ? v.passed[id] : (presence || {})[id] !== false);
        return (
          <div key={e.part} style={{ marginBottom: '8px' }}>
            <div style={{ fontWeight: 'bold', fontSize: '14px' }}>📖 {only ? '' : `${e.partLabel}: `}{lessonName(e.taught)}</div>
            <div style={{ display: 'flex', gap: '6px', margin: '8px 0', flexWrap: 'wrap' }}>
              {[['passed', '✅ Passed', '#00b894'], ['repeat', '🔁 Repeat', '#e17055'], ['none', 'Not taught today', '#636e72']].map(([k, label, color]) => (
                <button key={k} type="button" onClick={() => set(e.part, { result: k, next: undefined })}
                  style={{ ...btn(result === k ? color : '#dfe6e9', result === k ? 'white' : '#2d3436'), padding: '7px 12px', fontSize: '13px' }}>{label}</button>
              ))}
            </div>
            {only && result !== 'none' && !open && (
              <div style={{ fontSize: '13px', color: '#636e72' }}>
                {[`Next: ${lessonName(e.choices.find((c) => c.order === next) || { order: next })}`, v.send?.level && v.send.on !== false ? 'the lesson goes to the student' : '', result === 'passed' && members.filter((m) => !isPassed(m.studentId)).length ? `${members.filter((m) => !isPassed(m.studentId)).length} get a catch-up` : ''].filter(Boolean).join(' · ')}
                {' '}<button type="button" onClick={() => setOpen(true)} style={{ background: 'none', border: 'none', color: '#0984e3', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold', padding: '2px 0' }}>Change</button>
              </div>
            )}
            <div style={{ display: only && !open ? 'none' : 'block' }}>
            {result !== 'none' && (
              <>
                <label style={{ fontSize: '13px', fontWeight: 'bold' }}>Next lesson: </label>
                <select value={next} onChange={(ev) => set(e.part, { next: Number(ev.target.value) })} style={{ ...small, maxWidth: '100%' }}>
                  {e.choices.map((c) => <option key={c.order} value={c.order}>{lessonName(c)}</option>)}
                </select>
              </>
            )}
            {result === 'passed' && members.length > 0 && (
              <div style={{ marginTop: '8px', fontSize: '13px' }}>
                <div style={{ color: '#636e72' }}>Untick a student who did not pass: they get a catch-up.</div>
                {members.map((m) => (
                  <label key={m.studentId} style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={isPassed(m.studentId)} onChange={(ev) => set(e.part, { passed: { ...(v.passed || {}), [m.studentId]: ev.target.checked } })} />
                    {m.name} {isPassed(m.studentId) ? <span style={{ color: '#00b894' }}>(passed)</span> : <span style={{ color: '#d35400', fontWeight: 'bold' }}>(catch-up{(presence || {})[m.studentId] === false ? ', absent' : ''})</span>}
                  </label>
                ))}
              </div>
            )}
            {/* 📤 Item 19 C: the first level / language come in after loading (a function update keeps any button pressed meanwhile) */}
            <SendRow cls={cls} lesson={e.taught} value={v.send} show={result !== 'none'} onChange={(sv) => set(e.part, { send: sv })}
              onDefault={(sv) => onChange((prev) => ((prev || {})[e.part]?.send ? prev : { ...(prev || {}), [e.part]: { ...((prev || {})[e.part] || {}), send: sv } }))} />
            </div>
          </div>
        );
      })}
    </div>
  );
};

// 📋 A part ticked but not saved yet: its line, made from the lesson library (the same shape as the server's line)
export const newPathItem = (library, part, path, picked) => {
  const first = library.lessons.find((l) => l.part === part && l.course?.key);
  if (!first) return null; // no course for this part
  const lessons = {};
  library.lessons.forEach((l) => { if (l.course?.key === first.course.key) lessons[l.order] = { lessonId: l.lessonId, title: l.title?.en || l.lessonId, ready: l.status === 'checked' }; });
  const at = (order) => ({ order, ...(lessons[order] || { lessonId: null, title: '', ready: false }) });
  const current = picked || (path || []).find((p) => p.part === part && p.course === first.course.key)?.lesson || 1;
  const last = Math.max(current, ...Object.keys(lessons).map(Number)) + 1;
  return {
    part, partLabel: library.parts.find((p) => p.key === part)?.label || part, course: first.course, isNew: true,
    current: at(current), choices: Array.from({ length: last }, (_, i) => at(i + 1))
  };
};

// 🗂️ Admin: "Current lesson" for each part with a course (saved when changed). kind = 'student' | 'group'
// 28 Dec: with ticked = [part keys], the lines follow the ticks at once. A part not saved yet is kept in newLessons
// ({ [part]: lesson }) and saved by the window's own Save button. path = the student's saved lessonPath.
export const LessonPathBox = ({ kind, id, ticked, path, newLessons, onNewLesson }) => {
  const [items, setItems] = useState(null);
  const [library, setLibrary] = useState(null); // loaded only when a part is ticked that is not saved yet
  const [note, setNote] = useState('');
  useEffect(() => {
    let alive = true;
    if (!id) return undefined;
    axios.get(`${API_URL}/api/lessons/path/${kind}/${id}`, authConfig())
      .then((res) => { if (alive) setItems(res.data.items || []); })
      .catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [kind, id]);
  const needsLibrary = !!(items && (ticked || []).some((k) => !items.some((it) => it.part === k)));
  useEffect(() => {
    let alive = true;
    if (!needsLibrary || library) return undefined;
    axios.get(`${API_URL}/api/lessons`, authConfig())
      .then((res) => { if (alive) setLibrary({ parts: res.data.parts || [], lessons: res.data.lessons || [] }); })
      .catch(() => { if (alive) setLibrary({ parts: [], lessons: [] }); });
    return () => { alive = false; };
  }, [needsLibrary, library]);
  if (!id || !items) return null;
  let rows = items;
  if (ticked) {
    rows = items.filter((it) => ticked.includes(it.part));
    if (needsLibrary && library) {
      const place = (it) => library.parts.findIndex((p) => p.key === it.part);
      rows = [...rows, ...ticked.filter((k) => !items.some((it) => it.part === k)).map((k) => newPathItem(library, k, path, (newLessons || {})[k])).filter(Boolean)]
        .sort((a, b) => place(a) - place(b));
    }
  }
  if (!rows.length) return null;
  const save = async (part, lesson) => {
    setNote('Saving...');
    try {
      const res = await axios.put(`${API_URL}/api/lessons/path/${kind}/${id}`, { part, lesson }, authConfig());
      setItems(res.data.items || []);
      setNote('✅ Saved');
    } catch (err) {
      setNote(err.response?.data?.message || '❌ Could not save.');
    }
  };
  return (
    <div style={{ border: '1px solid #dfe6e9', borderRadius: '6px', padding: '10px', marginBottom: '15px' }}>
      <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>📖 Current lesson {note && <span style={{ fontWeight: 'normal', fontSize: '12px', color: '#636e72' }}>{note}</span>}</div>
      {rows.map((it) => (
        <div key={it.part} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 0', flexWrap: 'wrap', fontSize: '14px' }}>
          <span style={{ flex: 1, minWidth: '150px' }}>{it.partLabel} <span style={{ color: '#636e72', fontSize: '12px' }}>({it.course.title})</span>{it.isNew && <span style={{ color: '#d35400', fontSize: '12px' }}> · saved when you press Save Assignments</span>}</span>
          <select value={it.current.order} onChange={(e) => (it.isNew ? onNewLesson(it.part, Number(e.target.value)) : save(it.part, Number(e.target.value)))} style={{ ...small, maxWidth: '100%' }}>
            {it.choices.map((c) => <option key={c.order} value={c.order}>{lessonName(c)}</option>)}
          </select>
        </div>
      ))}
      <div style={{ fontSize: '12px', color: '#636e72', marginTop: '4px' }}>{rows.some((it) => !it.isNew) && 'Saved as soon as you change it. '}Passed in End Class moves it by itself.</div>
    </div>
  );
};
