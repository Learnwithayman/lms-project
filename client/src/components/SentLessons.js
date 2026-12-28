import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

// 📤 ITEM 19 C (17 Dec 2026): lessons SENT to students.
// - SendRow: End Class → "📤 Send this lesson to the student" (ticked by default) + level + language
//   (filled in with what this student / group got last time). Only checked lessons can be sent.
// - SentWork: the teacher's class card, IN CLASS (Ayman 17 Dec: no teacher work outside class time):
//   "📝 Quiz not done" and "💬 Answers to go over" → the student's answers beside the model answers →
//   "✓ Discussed in class" (a short comment is optional). The answers open only at class time.
// - MyLessons: the student's "📚 My lessons" box → the lesson page (/my-lessons/:id).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const authConfig = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';
const small = { padding: '4px 6px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px' };
const btn = (bg, color = 'white') => ({ background: bg, color, border: 'none', borderRadius: '5px', padding: '4px 10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' });

// 🛑 End Class: the send line under a lesson row. value = { on, level, lang }; onDefault sets the first value
// (a function update, so it never undoes a button pressed meanwhile).
export const SendRow = ({ cls, lesson, value, onChange, onDefault, show }) => {
  const [info, setInfo] = useState(null);
  const lessonId = lesson?.lessonId && lesson?.ready ? lesson.lessonId : null;
  const studentId = cls?.studyParts?.studentId || '';
  const groupId = cls?.groupId || '';
  useEffect(() => {
    let alive = true;
    if (!lessonId) return undefined;
    setInfo(null);
    axios.get(`${API_URL}/api/lessons/${encodeURIComponent(lessonId)}/levels`, { ...authConfig(), params: groupId ? { group: groupId } : { student: studentId } })
      .then((res) => {
        if (!alive) return;
        const d = res.data || {};
        setInfo(d);
        const levels = d.levels || [];
        if (!d.ready || !levels.length) return;
        const level = levels.some((l) => l.key === d.last?.level) ? d.last.level : levels[0].key;
        const hasAr = levels.find((l) => l.key === level)?.hasArabic;
        onDefault({ on: true, level, lang: d.last?.lang === 'ar' && hasAr ? 'ar' : 'en' });
      })
      .catch(() => { if (alive) setInfo({ error: true }); });
    return () => { alive = false; };
  }, [lessonId, studentId, groupId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!show) return null;
  if (!lessonId || (info && !info.error && !info.ready)) {
    return <div style={{ marginTop: '8px', fontSize: '13px', color: '#636e72' }}>📤 This lesson is not checked yet, so it cannot be sent to the student.</div>;
  }
  if (!info) return <div style={{ marginTop: '8px', fontSize: '13px', color: '#636e72' }}>📤 Loading the levels…</div>;
  if (info.error) return <div style={{ marginTop: '8px', fontSize: '13px', color: '#d63031' }}>📤 Could not load the lesson levels, so it will not be sent.</div>;
  const v = value || {};
  const on = v.on !== false && !!v.level;
  const levels = info.levels || [];
  const hasAr = levels.find((l) => l.key === v.level)?.hasArabic;
  return (
    <div style={{ marginTop: '10px', padding: '8px 10px', background: '#fff', borderRadius: '8px', border: '1px solid #b8d8c2', fontSize: '13px' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'bold', cursor: 'pointer' }}>
        <input type="checkbox" checked={on} onChange={(ev) => onChange({ ...v, on: ev.target.checked })} style={{ width: 'auto', margin: 0, flexShrink: 0 }} />
        📤 Send this lesson to the {cls?.groupId ? 'students' : 'student'} (lesson page + quiz + homework)
      </label>
      {on && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '6px', paddingLeft: '22px' }}>
          <span>Level:</span>
          <select value={v.level} onChange={(ev) => { const nl = ev.target.value; const ar = levels.find((l) => l.key === nl)?.hasArabic; onChange({ ...v, level: nl, lang: ar ? v.lang : 'en' }); }} style={{ ...small, maxWidth: '100%' }}>
            {levels.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
          </select>
          <span>Language:</span>
          <select value={v.lang || 'en'} onChange={(ev) => onChange({ ...v, lang: ev.target.value })} style={small}>
            <option value="en">English</option>
            {hasAr && <option value="ar">العربية</option>}
          </select>
        </div>
      )}
    </div>
  );
};

// 📌 The teacher's class card: the sent lessons that need this class
export const SentWork = ({ cls }) => {
  const [done, setDone] = useState({});
  const [open, setOpen] = useState(null); // { id, work } | { id, error }
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const keyOf = (w) => `${w.id}-${w.child || ''}`; // 👪 Item 47 step 5: in a shared account, one line per child
  const list = (cls?.sentWork || []).filter((w) => !done[keyOf(w)]);
  if (!list.length) return null;
  const quizLate = {};
  list.filter((w) => !w.quizDone && !w.inHomework).forEach((w) => { (quizLate[w.title] = quizLate[w.title] || []).push(w.studentName); });
  const waiting = list.filter((w) => w.answersWaiting);
  if (!waiting.length && !Object.keys(quizLate).length) return null; // ✅ Item 47 step 6: inHomework = it is in "Homework to check"
  const show = async (w) => {
    setComment('');
    const who = { id: w.id, child: w.child };
    setOpen({ ...who, loading: true });
    try {
      const res = await axios.get(`${API_URL}/api/lessons/sent/${w.id}`, { ...authConfig(), params: { class: cls.id || '', child: w.child } });
      setOpen({ ...who, work: res.data.work });
    } catch (err) {
      setOpen({ ...who, error: errText(err) });
    }
  };
  const discussed = async () => {
    setBusy(true);
    try {
      await axios.put(`${API_URL}/api/lessons/sent/${open.id}/discussed`, { class: cls.id || '', comment, child: open.child }, authConfig());
      setDone((d) => ({ ...d, [keyOf(open)]: true }));
      setOpen(null);
    } catch (err) {
      alert(errText(err));
    }
    setBusy(false);
  };
  const W = open?.work;
  const ar = W?.lang === 'ar';
  return (
    <div style={{ margin: '-6px 0 12px', fontSize: '14px' }}>
      {Object.keys(quizLate).map((t) => (
        <div key={t} style={{ marginBottom: '6px', color: '#8e44ad' }}>
          📝 <strong>Quiz not done</strong> · {t}: {quizLate[t].join(', ')} <span style={{ color: '#636e72', fontSize: '12px' }}>(they can do it now, in class, from "My lessons" on their dashboard)</span>
        </div>
      ))}
      {waiting.map((w) => (
        <div key={keyOf(w)} style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '6px', color: '#16a085' }}>
          💬 <strong>Answers to go over</strong> · {w.title} · {w.studentName}
          <button type="button" onClick={() => show(w)} style={btn('#16a085')}>Open</button>
        </div>
      ))}
      {open && (
        <div onClick={() => !busy && setOpen(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: '12px', maxWidth: '760px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '20px 22px', color: '#2d3436' }}>
            {open.loading && <p>Loading…</p>}
            {open.error && (<><p style={{ color: '#d63031' }}>🔒 {open.error}</p><button type="button" onClick={() => setOpen(null)} style={{ padding: '8px 16px' }}>Close</button></>)}
            {W && (
              <>
                <h3 style={{ margin: '0 0 4px' }}>💬 {W.studentName}: {W.title?.en || W.lessonId}</h3>
                <div style={{ fontSize: '13px', color: '#636e72', marginBottom: '12px' }}>{W.levelLabel} · Go over the answers together now, then tap "Discussed in class". No mark.</div>
                {W.questions.map((q, i) => (
                  <div key={i} dir={ar ? 'rtl' : 'ltr'} style={{ border: '1px solid #dfe6e9', borderRadius: '8px', padding: '10px 12px', marginBottom: '10px', textAlign: ar ? 'right' : 'left' }}>
                    <div style={{ fontWeight: 'bold', marginBottom: '6px' }}>{i + 1}. {q}</div>
                    <div style={{ background: '#f1f8ff', borderRadius: '6px', padding: '8px', whiteSpace: 'pre-wrap' }}>
                      <span style={{ fontSize: '12px', color: '#0984e3', fontWeight: 'bold' }}>{ar ? 'جواب الطالب: ' : 'Student: '}</span>{(W.answers[i] || '').trim() || <em style={{ color: '#b2bec3' }}>{ar ? '(لم يكتب)' : '(no answer)'}</em>}
                    </div>
                    {W.modelAnswers[i] && (
                      <div style={{ background: '#eafaf1', borderRadius: '6px', padding: '8px', marginTop: '6px' }}>
                        <span style={{ fontSize: '12px', color: '#1e8449', fontWeight: 'bold' }}>{ar ? 'الإجابة النموذجية: ' : 'Model answer: '}</span>{W.modelAnswers[i]}
                      </div>
                    )}
                  </div>
                ))}
                <label style={{ fontSize: '13px', fontWeight: 'bold' }}>Short comment (optional, the student sees it):</label>
                <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={2} style={{ width: '100%', boxSizing: 'border-box', marginTop: '4px', padding: '8px', borderRadius: '6px', border: '1px solid #ccc', fontSize: '14px' }} />
                <div style={{ display: 'flex', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
                  <button type="button" disabled={busy} onClick={discussed} style={{ ...btn('#00b894'), padding: '9px 16px', fontSize: '14px' }}>{busy ? 'Saving…' : '✓ Discussed in class'}</button>
                  <button type="button" disabled={busy} onClick={() => setOpen(null)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '9px 16px', fontSize: '14px' }}>Close</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// 📚 The student's dashboard: "My lessons"
export const MyLessons = () => {
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    axios.get(`${API_URL}/api/lessons/mine`, authConfig())
      .then((res) => { if (alive) setRows(res.data.lessons || []); })
      .catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, []);
  if (!rows || !rows.length) return null;
  const quizText = (q) => (!q.total ? '' : q.tries ? `Quiz: best ${q.best} of ${q.total}` : 'Quiz: not done yet');
  const discText = { none: 'Discussion: not answered yet', sent: 'Discussion: sent to your teacher', discussed: 'Discussion: gone over in class ✓' };
  return (
    <div style={{ backgroundColor: 'white', border: '1px solid #dfe6e9', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px' }}>
      <strong style={{ fontSize: '16px' }}>📚 My lessons</strong>
      <div style={{ fontSize: '13px', color: '#636e72', margin: '2px 0 10px' }}>Read the lesson, take the quiz, answer the discussion questions and do the homework.</div>
      {rows.map((r) => {
        const kids = r.kids; // 👪 Item 47 step 5: a shared account: each child's own quiz and answers
        const quizLate = r.quiz.total && !r.quiz.tries;
        return (
          <div key={r.id} onClick={() => navigate(`/my-lessons/${r.id}`)} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '9px 10px', borderTop: '1px solid #f1f2f6', cursor: 'pointer' }}>
            <div style={{ flex: '1 1 220px' }}>
              <div style={{ fontWeight: 'bold' }}>{r.title?.en || r.lessonId} {r.lang === 'ar' && r.title?.ar ? <span style={{ fontFamily: "'Traditional Arabic','Amiri',serif", fontWeight: 'normal' }}>· {r.title.ar}</span> : null}</div>
              <div style={{ fontSize: '12px', color: '#636e72' }}>{r.levelLabel} · sent {new Date(r.sentAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{r.teacherName ? ` by ${r.teacherName}` : ''}</div>
            </div>
            <div style={{ fontSize: '12px', textAlign: 'right' }}>
              {kids && kids.map((k) => <div key={k.name} style={{ color: k.quiz.total && !k.quiz.tries ? '#d35400' : '#00b894' }}><b>{k.name}</b>: {[quizText(k.quiz), discText[k.discussion]].filter(Boolean).join(' · ')}</div>)}
              {(!kids || r.quiz.tries > 0) && quizText(r.quiz) && <div style={{ color: quizLate ? '#d35400' : '#00b894', fontWeight: 'bold' }}>{kids ? 'Together, before: ' : ''}{quizText(r.quiz)}</div>}
              {!kids && <div style={{ color: r.discussion === 'none' ? '#d35400' : '#636e72' }}>{discText[r.discussion]}</div>}
            </div>
            <span style={{ ...btn('#1A4D2E'), padding: '6px 12px' }}>Open</span>
          </div>
        );
      })}
    </div>
  );
};
