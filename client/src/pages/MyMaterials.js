import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import HandIn, { Checked } from '../components/HandIn'; // 📥 step 5
import { WorkShown } from '../components/Attach'; // 📎 2 Jan 2027: links
import OpenMaterial, { kindText } from '../components/OpenMaterial'; // 📎 step 7
import { MyLetters } from '../components/LetterTracker'; // 🔤 step 8
import { RecentHomework } from '../components/HomeworkForm'; // ✏️ the teacher's correction
import { Announcements, AskBox, Messages, TeacherQuestions } from '../components/ClassroomPosts'; // 📢❓ 28 Dec
import ChoosePassword from '../components/ChoosePassword'; // 🔐 step 12a

// 🏫 27 Dec 2026 (Ayman): the page is called LWA CLASSROOM, the button that opens it "Open class" (/classroom; /my-materials
// still works). The teacher opens the same page from the class card (/classroom?class=) or, any day, from the list of their
// students (/classrooms → ?student= / ?group=): only to look, and to correct the homework of the last 24 hours.
// 🛡️ 28 Dec: the admin opens every classroom the same way, only to look; "Supervised by..." is always there, for everybody.
// 🏠 ITEM 47 step 4 (25 Dec 2026): the student's page: the homework to do, then one box per
// subject. HomeworkBox is the small box at the top of the dashboard. Both show nothing to students the new system is not
// on for (the server answers "Not found").
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const HOW = { class: '🗣️ Say it in class', file: '📷 Photo or file', writing: '✍️ Writing' };
const ICONS = { quran: '📖', arabic: '🔤', islamicStudies: '🕌' };
const box = { backgroundColor: 'white', border: '1px solid #dfe6e9', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, padding: '9px 14px', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' });
const small = { fontSize: '13px', color: '#636e72' };
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const forWhen = (h) => (h.due ? `For ${new Date(`${h.due}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}` : 'For your next class');

// 🏫 The top of the page
export const Banner = ({ name, children }) => (
  <div style={{ background: 'linear-gradient(135deg, #1A4D2E, #2e7d4f)', color: 'white', borderRadius: '12px', padding: '18px 20px', marginBottom: '16px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
      <span style={{ background: 'white', borderRadius: '10px', padding: '4px', display: 'flex', flex: 'none' }}><img src="/logo192.png" alt="" style={{ width: '48px', height: '48px', objectFit: 'contain' }} /></span>
      <div style={{ minWidth: 0 }}>
        <h1 style={{ margin: 0, fontSize: '25px', color: 'white' }}>LWA Classroom</h1>
        <div style={{ fontSize: '14px', opacity: 0.9 }}>{name || 'Learn With Ayman'}</div>
      </div>
    </div>
    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>{children}</div>
  </div>
);

const Supervised = () => <div style={{ backgroundColor: '#eaf4ee', border: '1px solid #b8d8c4', color: '#1A4D2E', borderRadius: '10px', padding: '9px 14px', marginBottom: '16px', fontWeight: 'bold', fontSize: '14px', textAlign: 'center' }}>🛡️ Supervised by the Learn With Ayman team</div>;

// 🏫 One homework as the teacher sees it: where it is, and what the student sent
const STATE = (h) => (h.checked?.result === 'done' ? ['Done ✓', '#1e8449'] : h.handedAt ? [`Handed in ✓ ${date(h.handedAt)}`, '#0b66b3'] : h.checked?.result === 'again' ? ['Do it again', '#b9770e'] : h.practicedAt ? ['Practiced 👍', '#0b66b3'] : ['Not handed in yet', '#b9770e']);
const TeacherLine = ({ h, label, material, questions, admin }) => (
  <div style={{ borderTop: '1px solid #f1f2f6', padding: '9px 0' }}>
    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 200px' }}>
        <div style={{ fontWeight: 'bold' }}>{h.lesson ? `Lesson: ${h.what}` : h.what}</div>
        <div style={small}>{[label, `Given ${date(h.at)}`, h.due ? forWhen(h) : 'For the next class', h.lesson ? (h.quizDone ? 'Quiz done' : 'Quiz not done yet') : HOW[h.handIn]].filter(Boolean).join(' · ')}</div>
      </div>
      <b style={{ color: STATE(h)[1], fontSize: '14px' }}>{STATE(h)[0]}</b>
      {material && <OpenMaterial m={material} />}
    </div>
    {h.note && <div style={{ fontSize: '14px', marginTop: '2px' }}>💬 {h.note}</div>}
    {h.text && <div dir="auto" style={{ background: '#f8f9fa', borderRadius: '8px', padding: '8px 10px', marginTop: '6px', fontSize: '14px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{h.text}</div>}
    {h.files.length > 0 && <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>{h.files.map((f, i) => <OpenMaterial key={f.id} m={f} label={f.type === 'application/pdf' ? `📄 PDF ${i + 1}` : `📷 Photo ${i + 1}`} />)}</div>}
    <WorkShown links={h.links} />
    {h.toTeacher && <div dir="auto" style={{ ...small, marginTop: '4px' }}>The student says: {h.toTeacher}</div>}
    <Checked h={h} />
    <AskBox h={h} list={questions.filter((q) => admin || !q.open)} />
  </div>
);
const quizText = (q) => (!q || !q.total ? '' : q.tries ? `Quiz: ${q.best ?? 0} of ${q.total}${q.tries > 1 ? ` (${q.tries} tries)` : ''}` : 'Quiz not taken yet');

const Line = ({ h, label, material, navigate, onChange, questions, onQuestions }) => (
  <div style={{ borderTop: '1px solid #f1f2f6', padding: '9px 0', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
    <div style={{ flex: '1 1 200px' }}>
      <div style={{ fontWeight: 'bold' }}>{h.lesson ? `Lesson: ${h.what}` : h.what}</div>
      <div style={small}>{[label, h.checked?.result === 'done' ? '' : forWhen(h), h.checked?.result === 'done' ? '' : h.lesson ? `Read it, do its homework, take the quiz, then tap "I finished the homework"` : HOW[h.handIn]].filter(Boolean).join(' · ')}</div>
      {h.note && <div style={{ fontSize: '14px', marginTop: '2px' }}>💬 {h.note}</div>}
      <Checked h={h} />
    </div>
    {material && <OpenMaterial m={material} label={material.youtube ? '▶ Play the video' : '📖 Open it'} />}
    {h.lesson
      ? <span>{h.handedAt && <b style={{ color: '#1e8449', fontSize: '14px' }}>Handed in ✓ {date(h.handedAt)} </b>}<button onClick={() => navigate(`/my-lessons/${h.lesson}${h.child ? `?child=${h.child}` : ''}`)} style={btn('#1A4D2E')}>Open the lesson</button></span>
      : <HandIn h={h} onChange={onChange} />}
    <AskBox h={h} list={questions} onList={onQuestions} />
  </div>
);

// 📎 Step 7: the material of the library a homework points to
const materialOf = (page, h) => h.library && (page.materials || []).find((m) => m.library === h.library && (!m.child || !h.child || m.child === h.child));
// A subject's materials / extras: the newest 5, then "Show more"
const Materials = ({ title, list, extra, teacher }) => {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  return (
    <div style={{ marginTop: '12px' }}>
      <b>{title}</b>
      {(all ? list : list.slice(0, 5)).map((m) => (
        <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '7px 0', borderTop: '1px solid #f1f2f6' }}>
          <span dir="auto" style={{ marginRight: 'auto' }}>{m.title} <span style={small}>· {kindText(m)} · {date(m.at)}{extra ? ` · From ${teacher ? m.teacherName : 'your teacher'}` : ''}</span></span>
          <OpenMaterial m={m} />
        </div>
      ))}
      {list.length > 5 && !all && <button onClick={() => setAll(true)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '6px 12px', fontSize: '13px' }}>Show more ({list.length - 5})</button>}
    </div>
  );
};

// 🖼️ Step 11: the first and the last piece of every 90 days, side by side; the newest period first
const ThenAndNow = ({ list, title = 'My work, then and now' }) => {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const piece = (x, name) => (
    <a href={`${API_URL}${x.open}`} target="_blank" rel="noopener noreferrer" style={{ flex: '1 1 0', minWidth: 0, color: '#2d3436', textDecoration: 'none' }}>
      <div style={{ ...small, fontWeight: 'bold' }}>{name} · {date(x.at)}</div>
      {x.type === 'application/pdf' ? <div style={{ border: '1px solid #dfe6e9', borderRadius: '8px', padding: '30px 8px', textAlign: 'center' }}>📄 Open the PDF</div> : <img src={`${API_URL}${x.open}`} alt={`${name}: ${x.what}`} loading="lazy" style={{ width: '100%', height: '170px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #dfe6e9', display: 'block' }} />}
      <div style={small}>{x.what}</div>
    </a>
  );
  return (
    <div style={{ marginTop: '12px' }}>
      <b>{title}</b>
      {(all ? list : list.slice(0, 1)).map((s) => <div key={s.first.id} style={{ display: 'flex', gap: '12px', padding: '6px 0' }}>{piece(s.first, 'First')}{piece(s.last, 'Last')}</div>)}
      {list.length > 1 && !all && <button onClick={() => setAll(true)} style={{ ...btn('#dfe6e9', '#2d3436'), padding: '6px 12px', fontSize: '13px' }}>Show earlier ({list.length - 1})</button>}
    </div>
  );
};

// To do on top, then "Handed in". ONE list, so a homework that moves keeps its open form (e.g. a photo is being replaced)
const Lines = ({ todo, done, page, navigate, change, questions, teacher, admin }) => (teacher ? [
  ...todo.map((h) => <TeacherLine key={h.id} h={h} admin={admin} questions={page.questions || []} label={partLabel(page, h)} material={materialOf(page, h)} />),
  done.length > 0 && <div key="handed-in" style={{ margin: '14px 0 6px', fontWeight: 'bold', color: '#1e8449' }}>Handed in and done</div>,
  ...done.map((h) => <TeacherLine key={h.id} h={h} admin={admin} questions={page.questions || []} label={partLabel(page, h)} material={materialOf(page, h)} />)
] : [
  ...todo.map((h) => <Line key={h.id} h={h} questions={page.questions || []} onQuestions={questions} label={partLabel(page, h)} material={materialOf(page, h)} navigate={navigate} onChange={change} />),
  done.length > 0 && <div key="handed-in" style={{ margin: '14px 0 6px', fontWeight: 'bold', color: '#1e8449' }}>Handed in and done</div>,
  ...done.map((h) => <Line key={h.id} h={h} questions={page.questions || []} onQuestions={questions} label={partLabel(page, h)} material={materialOf(page, h)} navigate={navigate} onChange={change} />)
]);

const load = () => axios.get(`${API_URL}/api/homework/mine`, auth()).then((r) => r.data);
// 📥 Step 5: a homework changed (handed in, a photo added...): it goes to the right list, without loading the page again
const put = (page, h) => {
  const out = (list) => (list || []).filter((x) => x.id !== h.id);
  const same = (list) => (list || []).map((x) => (x.id === h.id ? h : x));
  const isDone = (page.done || []).some((x) => x.id === h.id);
  if (h.handedAt || h.checked?.result === 'done') return isDone ? { ...page, done: same(page.done) } : { ...page, todo: out(page.todo), done: [h, ...(page.done || [])] };
  return isDone ? { ...page, done: out(page.done), todo: [h, ...page.todo] } : { ...page, todo: same(page.todo) };
};
const partLabel = (page, h) => page.boxes.find((b) => b.key === h.part)?.label || '';

// The top of the dashboard
export const HomeworkBox = () => {
  const navigate = useNavigate();
  const [page, setPage] = useState(null);
  useEffect(() => {
    let alive = true;
    load().then((d) => { if (alive) setPage(d); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!page) return null;
  const fresh = (page.done || []).filter((h) => Date.now() - new Date(h.handedAt || h.checked?.at) < (h.handedAt ? 1 : 3) * 86400000); // handed in today or checked in the last 3 days: still shown here
  const groups = page.children.length ? page.children.map((c) => ({ ...c, todo: page.todo.filter((h) => !h.child || h.child === c.id) })) : [{ id: '', name: '', todo: page.todo }];
  return (
    <div style={{ ...box, border: '2px solid #0984e3' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
        <strong style={{ fontSize: '17px' }}>🏠 Homework to do</strong>
        <button onClick={() => navigate('/classroom')} style={btn('#1A4D2E')}>🏫 Open class</button>
      </div>
      {groups.map((g) => (
        <div key={g.id}>
          {g.name && <div style={{ fontWeight: 'bold', color: '#0984e3', marginTop: '6px' }}>{g.name}</div>}
          {!g.todo.length && <p style={{ ...small, margin: '4px 0' }}>No homework now.</p>}
          <Lines todo={g.todo.slice(0, 4)} done={fresh.filter((h) => !g.id || !h.child || h.child === g.id)} page={page} navigate={navigate} change={(x) => setPage((p) => put(p, x))} questions={(list) => setPage((p) => ({ ...p, questions: list }))} />
          {g.todo.length > 4 && <div style={small}>and {g.todo.length - 4} more: press Open class</div>}
        </div>
      ))}
    </div>
  );
};

export default function MyMaterials() {
  const navigate = useNavigate();
  const params = useSearchParams()[0];
  const cls = params.get('class') || ''; // 🏫 the teacher, from the class card
  const oneStudent = params.get('student') || ''; // 🏫 the teacher, from the list of their students
  const oneGroup = params.get('group') || '';
  const teacher = !!(cls || oneStudent || oneGroup);
  const [again, setAgain] = useState(0); // a homework was corrected: read the page again
  const [students, setStudents] = useState([]); // (teacher) the students of this class
  const [admin, setAdmin] = useState(false); // 🛡️ only to look
  const [who, setWho] = useState('');
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [child, setChild] = useState('');
  const room = cls ? { class: cls } : oneGroup ? { group: oneGroup } : { student: oneStudent };
  const seen = useRef(''); // the student stays open when the page is read again
  const show = (id, p) => { seen.current = id; setWho(id); setPage(p); setChild((c) => (p.children.some((x) => x.id === c) ? c : p.children[0]?.id || '')); };
  useEffect(() => { const old = document.title; document.title = 'LWA Classroom'; return () => { document.title = old; }; }, []);
  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    (teacher ? axios.get(`${API_URL}/api/homework/classroom`, { ...auth(), params: cls ? { class: cls } : oneGroup ? { group: oneGroup } : { student: oneStudent } }).then(({ data }) => {
      setStudents(data.students); setAdmin(!!data.admin);
      const one = data.students.find((s) => s.id === seen.current) || data.students[0];
      if (one) show(one.id, one.page); else setError('There is no student in this class yet.');
    }) : load().then((d) => show('', d)))
      .catch((e) => setError(e.response?.data?.message || 'No answer from the LMS. Check the internet and open the page again.'));
  }, [navigate, teacher, cls, oneStudent, oneGroup, again]);

  const wrap = { maxWidth: '760px', margin: '0 auto', padding: '20px 14px 60px' };
  const back = <button onClick={() => (cls ? window.close() : navigate(teacher ? '/classrooms' : '/dashboard'))} style={btn('#dfe6e9', '#2d3436')}>{cls ? 'Close' : teacher ? (admin ? '← All classrooms' : '← My students') : '← My dashboard'}</button>;
  if (error) return <div style={wrap}><p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {error}</p>{back}</div>;
  if (!page) return <div style={wrap}>Loading...</div>;
  const mineOnly = (h) => !page.children.length || !h.child || h.child === child;
  const todo = page.todo.filter(mineOnly);
  const done = (page.done || []).filter(mineOnly);
  const change = (x) => setPage((p) => put(p, x));
  // 📢 one classroom = the same announcements for every student of it
  const setPosts = (list) => { setPage((p) => ({ ...p, announcements: list })); setStudents((old) => old.map((s) => ({ ...s, page: { ...s.page, announcements: list } }))); };
  const setQuestions = (list) => setPage((p) => ({ ...p, questions: list }));

  return (
    <div style={wrap}>
      {!teacher && <ChoosePassword />}
      <Banner name={students.find((s) => s.id === who)?.name}>
        {back}
        <button onClick={() => (cls ? window.open(`/class-history?class=${encodeURIComponent(cls)}`, '_blank') : navigate(oneGroup ? `/class-history?myGroup=${oneGroup}` : oneStudent ? `/class-history?myStudent=${oneStudent}` : '/class-history'))} style={btn('#6c5ce7')}>🕰 Class history</button>
      </Banner>
      <Supervised />
      {students.length > 1 && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {students.map((s) => <button key={s.id} aria-pressed={who === s.id} onClick={() => show(s.id, s.page)} style={btn(who === s.id ? '#1A4D2E' : '#dfe6e9', who === s.id ? 'white' : '#2d3436')}>{s.name}</button>)}
        </div>
      )}
      <Announcements list={page.announcements || []} room={teacher && !admin ? room : null} admin={admin} onList={setPosts} />
      {teacher && !admin && <TeacherQuestions room={room} onAnswer={() => setAgain((n) => n + 1)} />}
      {page.children.length > 0 && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {page.children.map((c) => <button key={c.id} aria-pressed={child === c.id} onClick={() => setChild(c.id)} style={{ ...btn(child === c.id ? '#0984e3' : '#dfe6e9', child === c.id ? 'white' : '#2d3436'), fontSize: '16px', padding: '10px 18px' }}>{c.name}</button>)}
        </div>
      )}
      <Messages list={page.questions || []} options={page.writeTo} child={child} onList={teacher ? null : setQuestions} admin={admin} />

      <div style={{ ...box, border: '2px solid #0984e3' }}>
        <h2 style={{ margin: '0 0 6px', fontSize: '19px' }}>{teacher ? '🏠 Homework' : '🏠 Homework to do'}</h2>
        {teacher && <p style={{ ...small, margin: '0 0 6px' }}>{admin ? 'You see what the teacher sees, only to look.' : 'Mark homework and give materials on the class card; give new homework in End Class.'}</p>}
        {!todo.length && <p style={{ ...small, margin: 0 }}>{teacher ? 'No homework waiting.' : 'No homework now.'}</p>}
        <Lines todo={todo} done={done} page={page} navigate={navigate} change={change} questions={setQuestions} teacher={teacher} admin={admin} />
      </div>
      {teacher && !admin && (oneGroup || who) && <RecentHomework key={oneGroup || who} student={oneGroup ? '' : who} group={oneGroup} onSaved={() => setAgain((n) => n + 1)} />}

      {page.boxes.map((b) => {
        const mine = todo.filter((h) => h.part === b.key).length;
        const materials = (page.materials || []).filter((m) => m.part === b.key && (!m.child || !page.children.length || m.child === child)); // 📎 step 7
        return (
          <div key={b.key || 'general'} style={box}>
            <h2 style={{ margin: 0, fontSize: '18px' }}>{ICONS[b.subject] || '📘'} {b.label}</h2>
            <div style={small}>{[b.teacherName, mine ? `${mine} homework to do` : ''].filter(Boolean).join(' · ')}</div>
            {b.at[child] && <p style={{ margin: '10px 0 0' }}><b>{teacher ? 'Now at:' : 'You are at:'}</b> {b.at[child]}</p>}
            <MyLetters letters={b.letters?.[child]} title={teacher ? 'Letters' : 'My letters'} />
            <Materials title="Materials" list={materials.filter((m) => m.source === 'library')} />
            <Materials title="Extras" list={materials.filter((m) => m.source === 'extra')} extra teacher={teacher} />
            <ThenAndNow list={(b.samples || []).filter((s) => !s.child || !page.children.length || s.child === child)} title={teacher ? 'Work, then and now' : undefined} />
            {b.lessons.length > 0 && (
              <div style={{ marginTop: '12px' }}>
                <b>Last lessons</b>
                {b.lessons.map((l) => (
                  <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '7px 0', borderTop: '1px solid #f1f2f6' }}>
                    <span style={{ marginRight: 'auto' }}>{l.title} <span style={small}>{['', l.level, date(l.at), quizText(l.quiz?.[child])].filter((x, i) => !i || x).join(' · ')}</span></span>
                    {(cls || !teacher) && <button onClick={() => (cls ? window.open(`/lessons/${l.lessonId}?class=${encodeURIComponent(cls)}`, '_blank') : navigate(`/my-lessons/${l.id}`))} style={{ ...btn('#1A4D2E'), padding: '6px 12px', fontSize: '13px' }}>{cls ? 'Open slides' : 'Open'}</button>}
                  </div>
                ))}
              </div>
            )}
            {b.marks.length > 0 && (
              <div style={{ marginTop: '12px' }}>
                <b>Last recitations</b>
                {b.marks.map((m) => <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '6px 0', borderTop: '1px solid #f1f2f6' }}><span>{m.what} <span style={small}>· {date(m.at)}</span></span><b>{m.mark}/10</b></div>)}
              </div>
            )}
            {!b.at[child] && !b.letters?.[child]?.work.length && !b.letters?.[child]?.ok.length && !materials.length && !b.lessons.length && !b.marks.length && <p style={{ ...small, margin: '8px 0 0' }}>{teacher ? 'Nothing here yet.' : 'Nothing here yet. It fills in after your classes.'}</p>}
          </div>
        );
      })}
    </div>
  );
}
