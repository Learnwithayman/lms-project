import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { sizeText } from '../utils/photo';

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
        <p style={{ margin: '0 0 12px', fontSize: '14px' }}>Families and teachers see nothing new. Only the test student gets the new parts.</p>
        <button disabled style={{ ...btn('#dfe6e9', '#7f8c8d'), cursor: 'not-allowed' }}>🔒 Turn on (locked until everything is ready)</button>
      </div>

      {/* 🧪 The test student */}
      <div style={box}>
        <h2 style={title}>🧪 Test student</h2>
        {page.testStudent ? (
          <>
            <p style={{ margin: '0 0 6px' }}><b>{page.testStudent.name}</b> · {page.testStudent.email}</p>
            <p style={{ ...small, margin: 0 }}>Classes with this student are never paid, and are left out of the plan / report reminders and "Send updates". Give it a teacher and subjects in User Management, as for any student. In the WhatsApp messages the password line shows the usual one, not this student's own.</p>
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
        <p style={{ ...small, marginTop: 0 }}>Only for accounts used by two children or more. The subjects, the class and the lesson stay the same for all of them. The family sees nothing yet.</p>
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
