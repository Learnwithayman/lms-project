import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { sizeText } from '../utils/photo';
import { askAgain } from '../utils/freshStart';

// 🌱 ITEM 47 step 2 (24 Dec 2026): FRESH START (/fresh-start), admin only: the hidden part of the new materials + homework
// system. The launch (locked OFF until everything is built), the one made-up test student, and the names of the children
// who share one account. Families and teachers see nothing of this before the launch.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';

const box = { backgroundColor: '#fff', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)', padding: '18px 22px', marginBottom: '18px', color: '#2d3436' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '6px', padding: '9px 16px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' });
const input = { width: '100%', padding: '9px', borderRadius: '6px', border: '1px solid #ccc', boxSizing: 'border-box', fontSize: '14px', marginBottom: 0 };
const small = { fontSize: '13px', color: '#636e72' };
const title = { marginTop: 0, fontSize: '20px' };
const emptyTest = { name: '', email: '', password: '', group: '' };
// "Adam & Selim" → Adam, Selim: a first guess from the account's name, for the admin to check before Save (one name → none)
const splitNames = (name) => {
  const parts = String(name || '').split(/\s*,\s*and\s+|\s*[&+,،/]\s*|\s+and\s+/i).map((x) => x.trim()).filter(Boolean);
  return parts.length > 1 ? parts.slice(0, 8) : [];
};

export default function FreshStart() {
  const navigate = useNavigate();
  const [page, setPage] = useState(null);
  const [files, setFiles] = useState(null); // 📎 step 3: { connected, files, bytes } or 'error'
  const [error, setError] = useState('');
  const [test, setTest] = useState(emptyTest);
  const [word, setWord] = useState(''); // 🚀 step 12d: typed by hand: LAUNCH / UNDO
  const [chosen, setChosen] = useState(''); // the shared account being filled in
  const [names, setNames] = useState([]); // [{ id?, name }]
  const [guessed, setGuessed] = useState(false); // the names were filled in from the account's name, not saved yet
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }

  const load = useCallback(() => axios.get(`${API_URL}/api/fresh-start`, auth()).then((r) => setPage(r.data)).catch((e) => setError(errText(e))), []);
  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    load();
    axios.get(`${API_URL}/api/files/status`, auth()).then((r) => setFiles(r.data)).catch(() => setFiles('error'));
  }, [navigate, load]);

  const act = async (fn) => {
    setBusy(true);
    setMessage(null);
    try { setMessage({ ok: true, text: await fn() }); } catch (e) { setMessage({ ok: false, text: errText(e) }); }
    setBusy(false);
  };
  // 🚀 Step 12d: the launch, and back
  const launch = (on) => {
    if (!window.confirm(on ? 'Launch now? Every family and every teacher sees the new system from this moment, and Google Classroom disappears from the LMS.\n\nThe launch message goes by itself on WhatsApp to all teachers and all students (also paused ones), with the login details. The first one goes at ' + (page.messages?.starts || '4:00 PM') + ' Cairo time.' : 'Undo the launch? Families and teachers go back to Google Classroom and the old pages. Homework already given is kept, but they do not see it.\n\nLaunch messages that did not go out yet are stopped.')) return;
    act(async () => {
      const { data } = await axios.post(`${API_URL}/api/fresh-start/launch`, { on, word }, auth());
      const m = data.messages;
      setWord('');
      askAgain();
      await load();
      const sent = m?.problem ? ' But there was a problem with the messages: look at the Bot Message Log.' : m && on ? ` The message is planned for ${m.teachers} teachers and ${m.students} students: the first goes at ${m.starts} Cairo time, then one every 30 seconds.` : m?.stopped ? ` ${m.stopped} messages were stopped.` : '';
      return (on ? 'Launched. Everyone has the new system now.' : 'The launch is undone. Everything is as before.') + sent;
    });
  };
  const makeTest = (e) => {
    e.preventDefault();
    act(async () => {
      const { data } = await axios.post(`${API_URL}/api/fresh-start/test-student`, test, auth());
      setTest(emptyTest);
      await load();
      return `The test student ${data.testStudent.name} is ready.`;
    });
  };
  const choose = (id) => {
    const student = page.students.find((s) => s.id === id);
    const kids = student?.children || [];
    const guess = splitNames(student?.name).map((name) => ({ name }));
    setChosen(id);
    setGuessed(!kids.length && guess.length > 0);
    setNames(kids.length ? kids : guess.length ? guess : [{ name: '' }, { name: '' }]);
    setMessage(null);
  };
  const saveNames = () => act(async () => {
    const { data } = await axios.put(`${API_URL}/api/fresh-start/children/${chosen}`, { children: names }, auth());
    await load();
    setChosen('');
    return data.student.children.length ? `Saved for ${data.student.name}: ${data.student.children.map((c) => c.name).join(', ')}.` : `${data.student.name} has no children's names now.`;
  });

  const wrap = { maxWidth: '800px', margin: '0 auto', padding: '24px 16px 60px' };
  if (error) {
    return (
      <div style={wrap}>
        <p style={{ color: '#d63031', fontSize: '17px' }}>🔒 {error}</p>
        <button onClick={() => navigate('/dashboard')} style={btn('#dfe6e9', '#2d3436')}>← Back</button>
      </div>
    );
  }
  if (!page) return <div style={wrap}>Loading...</div>;

  const shared = page.students.filter((s) => s.children.length);
  const field = (key, label, extra) => (
    <label style={{ display: 'block', marginBottom: '10px', fontSize: '14px', fontWeight: 'bold' }}>
      {label}
      <input required value={test[key]} onChange={(e) => setTest({ ...test, [key]: e.target.value })} style={{ ...input, marginTop: '4px' }} {...extra} />
    </label>
  );

  return (
    <div style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px', flexWrap: 'wrap' }}>
        <button onClick={() => navigate('/admin')} style={btn('#dfe6e9', '#2d3436')}>← Back</button>
        <h1 style={{ margin: 0, fontSize: '26px' }}>🌱 Fresh start</h1>
      </div>
      {message && <p role="status" style={{ ...box, position: 'sticky', top: '8px', zIndex: 10, padding: '12px 18px', backgroundColor: message.ok ? '#f1f8f4' : '#fdecea', color: message.ok ? '#1e8449' : '#c0392b' }}>{message.text}</p>}

      {/* 🚀 The launch */}
      <div style={{ ...box, borderLeft: `6px solid ${page.launched ? '#00b894' : '#b2bec3'}` }}>
        <h2 style={title}>🚀 Launch: {page.launched ? 'ON' : 'OFF'}</h2>
        <p style={{ margin: '0 0 12px', fontSize: '14px' }}>{page.launched ? `Everyone has the new system${page.launchedAt ? ` since ${new Date(page.launchedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}. Google Classroom is no longer shown.` : 'Families and teachers see nothing new. Only the test student gets the new parts.'}</p>
        {!page.launched && (
          <div style={{ fontSize: '14px', marginBottom: '12px' }}>
            <b>Look at this first:</b>
            {[
              [page.ready.noSubjects.length === 0, page.ready.noSubjects.length ? `${page.ready.noSubjects.length} of ${page.ready.active} active students have no subjects yet: ${page.ready.noSubjects.join(', ')}` : `All ${page.ready.active} active students have their subjects`],
              [page.ready.noNames.length === 0, page.ready.noNames.length ? `Shared accounts without the children's names: ${page.ready.noNames.join(', ')}` : 'Shared accounts have the children\'s names'],
              [page.ready.lessons > 0, page.ready.lessons ? `${page.ready.lessons} checked lessons are open to teachers` : 'No lesson is checked yet: teachers have no lessons to open'],
              [page.ready.library > 0, page.ready.library ? `${page.ready.library} materials in the library` : 'The library is empty'],
              [files?.connected === true, files?.connected ? 'Google Drive is connected' : 'Google Drive does not answer']
            ].map(([ok, say]) => <div key={say} style={{ padding: '4px 0' }}>{ok ? '✅' : '⚠️'} {say}</div>)}
            <div style={{ ...small, marginTop: '4px' }}>Only you can check: a full try on a real phone, the videos, the announcement, the privacy policy.</div>
          </div>
        )}
        {page.messages && (page.launched ? page.messages.waiting > 0 && <p style={{ margin: '0 0 12px', fontSize: '14px' }}>📣 The launch message: {page.messages.waiting} still waiting to go out (they start at 4 PM Cairo time).</p> : (
          <div style={{ fontSize: '14px', marginBottom: '12px' }}>
            📣 <b>LAUNCH also sends the message by itself</b> to {page.messages.teachers} teachers (Arabic) and {page.messages.students} students (English and Arabic, also paused ones, each with their login details). The first goes at <b>{page.messages.starts} Cairo time</b>, then one every 30 seconds, about {page.messages.minutes} minutes.{page.messages.noGroup.length ? ` No WhatsApp group, so no message: ${page.messages.noGroup.join(', ')}.` : ''}
            <details style={{ marginTop: '6px' }}><summary style={{ cursor: 'pointer', color: '#0984e3', fontWeight: 'bold' }}>Read the two messages</summary>
              {[page.messages.teacherText, page.messages.familyText].map((t) => <div key={t.slice(0, 20)} dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', backgroundColor: '#f8f9fa', borderRadius: '8px', padding: '10px 14px', marginTop: '8px' }}>{t}</div>)}
            </details>
          </div>
        ))}
        <label style={{ ...small, display: 'block' }}>Type {page.launched ? 'UNDO' : 'LAUNCH'} to open the button
          <input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" style={{ ...input, maxWidth: '220px', display: 'block', margin: '4px 0 10px' }} />
        </label>
        <button disabled={busy || word.trim().toUpperCase() !== (page.launched ? 'UNDO' : 'LAUNCH')} onClick={() => launch(!page.launched)} style={{ ...btn(page.launched ? '#d63031' : '#00b894'), opacity: word.trim().toUpperCase() === (page.launched ? 'UNDO' : 'LAUNCH') ? 1 : 0.4 }}>{page.launched ? 'Undo the launch' : '🚀 Launch for everyone'}</button>
        {page.notChosen.length > 0 && <p style={{ ...small, margin: '12px 0 0' }}>🔐 Not chosen their own password yet ({page.notChosen.length}): {page.notChosen.join(', ')}</p>}
      </div>

      {/* 🧪 The test student */}
      <div style={box}>
        <h2 style={title}>🧪 Test student</h2>
        {page.testStudent ? (
          <>
            <p style={{ margin: '0 0 6px' }}><b>{page.testStudent.name}</b> · {page.testStudent.email}</p>
            <p style={{ ...small, margin: 0 }}>Classes with this student are never paid, and are left out of the plan / report reminders and "Send updates". Give it a teacher and subjects in User Management, as for any student.</p>
          </>
        ) : (
          <form onSubmit={makeTest}>
            <p style={{ ...small, marginTop: 0 }}>A made-up student for your tries and for the videos. Use a name nobody has, and a new WhatsApp group of your own: the class messages really go there.</p>
            {field('name', 'Name (first and last)', { maxLength: 60, autoComplete: 'off' })}
            {field('email', 'Login email (it does not have to be a real one)', { type: 'email', autoComplete: 'off' })}
            {field('password', 'Password (8 letters or more, only for you)', { type: 'password', minLength: 8, autoComplete: 'new-password' })}
            {field('group', 'Invite link of your test WhatsApp group', { placeholder: 'https://chat.whatsapp.com/...', autoComplete: 'off' })}
            <button disabled={busy} type="submit" style={btn('#00b894')}>Make the test student</button>
          </form>
        )}
      </div>

      {/* 📎 Step 3: files in Google Drive */}
      <div style={box}>
        <h2 style={title}>📎 Files (Google Drive)</h2>
        <p style={{ margin: '0 0 6px' }}>{!files ? 'Checking...' : files === 'error' ? '⚠️ Could not check. Open the page again.' : files.connected ? '✅ Connected to "LMS files"' : '❌ Google Drive does not answer. Files cannot be saved now.'}</p>
        {files?.bytes >= 0 && <p style={{ ...small, marginTop: 0 }}>{files.files} {files.files === 1 ? 'file' : 'files'}, {files.files ? sizeText(files.bytes) : '0 KB'} used by the LMS.</p>}
        <button onClick={() => navigate('/file-test')} style={btn('#0984e3')}>Try a file</button>{' '}
        <button onClick={() => navigate('/file-cleanup')} style={btn('#dfe6e9', '#2d3436')}>🧹 Clean-up (90 days)</button>
        <p style={{ ...small, margin: '10px 0 0' }}>On a phone: log in as the test student, then open {window.location.origin}/file-test</p>
      </div>

      {/* 📚 Step 7: the library */}
      <div style={box}>
        <h2 style={title}>📚 Library</h2>
        <p style={{ margin: '0 0 10px' }}>The materials teachers pick from in class, and the extras they add themselves.</p>
        <button onClick={() => navigate('/library')} style={btn('#0984e3')}>Open the library</button>
      </div>

      {/* 🕰 Step 9: the class history of any student ("Keep" on a recording is there) */}
      <div style={box}>
        <h2 style={title}>🕰 Class history</h2>
        <p style={{ ...small, marginTop: 0 }}>What each class had: attendance, notes, lesson, homework, extras, recording. Only you can open it here.</p>
        <select aria-label="Open the class history of" value="" onChange={(e) => navigate(`/class-history?student=${e.target.value}`)} style={input}>
          <option value="">Choose a student...</option>
          {page.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>

      {/* 👪 Children who share one account */}
      <div style={box}>
        <h2 style={title}>👪 Children who share one account</h2>
        <p style={{ ...small, marginTop: 0 }}>Only for accounts used by two children or more. The subjects, the class and the lesson stay the same for all of them.{page.launched ? '' : ' The family sees nothing yet.'}</p>
        {shared.map((s) => (
          <div key={s.id} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '10px 0', borderTop: '1px solid #eee' }}>
            <span style={{ marginRight: 'auto' }}><b>{s.name}</b>: {s.children.map((c) => c.name).join(', ')}</span>
            <button disabled={busy} onClick={() => choose(s.id)} style={{ ...btn('#0984e3'), padding: '6px 12px', fontSize: '13px' }}>Edit</button>
          </div>
        ))}
        <select aria-label="Choose a shared account" value={chosen} onChange={(e) => choose(e.target.value)} style={{ ...input, margin: '10px 0' }}>
          <option value="">Choose an account...</option>
          {page.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {chosen && (
          <div style={{ backgroundColor: '#f8f9fa', borderRadius: '8px', padding: '12px' }}>
            {guessed && <p style={{ ...small, margin: '0 0 8px' }}>Filled in from the account's name, not saved yet. Check the names, then press Save.</p>}
            {names.map((c, i) => (
              <div key={c.id || `new${i}`} style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                <input aria-label={`Child ${i + 1}`} placeholder={`Child ${i + 1}: name`} maxLength={60} value={c.name} onChange={(e) => setNames(names.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} style={input} />
                <button onClick={() => setNames(names.filter((x, n) => n !== i))} title="Take this name off" style={{ ...btn('#dfe6e9', '#2d3436'), padding: '6px 12px' }}>✕</button>
              </div>
            ))}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button disabled={names.length >= 8} onClick={() => setNames([...names, { name: '' }])} style={btn('#dfe6e9', '#2d3436')}>+ Add a child</button>
              <button disabled={busy} onClick={saveNames} style={btn('#00b894')}>Save</button>
              <button onClick={() => setChosen('')} style={btn('#dfe6e9', '#2d3436')}>Cancel</button>
            </div>
            <p style={{ ...small, margin: '8px 0 0' }}>A name taken off is only hidden: its work is kept.</p>
          </div>
        )}
      </div>
    </div>
  );
}
