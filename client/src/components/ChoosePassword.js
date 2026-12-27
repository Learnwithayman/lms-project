import React, { useState } from 'react';
import axios from 'axios';
import { useFreshStart, askAgain } from '../utils/freshStart';

// 🔐 ITEM 47 step 12a (27 Dec 2026): "Choose your own password", once, after the launch: students and teachers. "Later" closes it
// for this visit only (a class may start in a minute); photos of homework wait until it is chosen.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const me = () => { try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch (e) { return {}; } };
const later_ = () => `passwordLater-${me()._id || ''}`;
const input = { width: '100%', padding: '11px', borderRadius: '8px', border: '1px solid #b2bec3', boxSizing: 'border-box', fontSize: '16px', marginTop: '4px' };
const btn = (bg, color = 'white') => ({ backgroundColor: bg, color, border: 'none', borderRadius: '8px', padding: '12px 18px', fontWeight: 'bold', fontSize: '15px', cursor: 'pointer' });

export default function ChoosePassword() {
  const { choosePassword } = useFreshStart();
  const [one, setOne] = useState('');
  const [two, setTwo] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [closed, setClosed] = useState(() => sessionStorage.getItem(later_()) === '1');
  if (!choosePassword || closed) return null;

  const save = async (e) => {
    e.preventDefault();
    if (one.trim() !== two.trim()) { setError('The two passwords are not the same.'); return; }
    setBusy(true); setError('');
    try {
      await axios.put(`${API_URL}/api/passwords/mine`, { password: one }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      askAgain();
      setSaved(true);
    } catch (err) { setError(err.response?.data?.message || 'No answer from the LMS. Your password is not changed yet. Please try again.'); }
    setBusy(false);
  };
  const later = () => { sessionStorage.setItem(later_(), '1'); setClosed(true); };
  const email = me().email || '';

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 5000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px' }}>
      <div role="dialog" aria-modal="true" aria-label="Choose your own password" style={{ backgroundColor: 'white', color: '#2d3436', borderRadius: '14px', padding: '22px', width: '100%', maxWidth: '400px', maxHeight: '92vh', overflowY: 'auto', boxSizing: 'border-box', textAlign: 'left' }}>
        {saved ? (
          <>
            <h2 style={{ margin: '0 0 10px', fontSize: '21px' }}>✅ Your password is saved</h2>
            <p style={{ margin: '0 0 14px' }}>Next time, log in with this password. Please write it down in a safe place.</p>
            <button type="button" onClick={() => setClosed(true)} style={btn('#00b894')}>Continue</button>
          </>
        ) : (
          <form onSubmit={save}>
            <h2 style={{ margin: '0 0 8px', fontSize: '21px' }}>🔐 Choose your own password</h2>
            <p style={{ margin: '0 0 14px', fontSize: '15px' }}>From now on, only you know it. It keeps your homework and photos private. You do this only once.</p>
            <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '12px' }}>New password (6 letters or numbers, or more)
              <input type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={6} maxLength={72} value={one} onChange={(e) => setOne(e.target.value)} style={input} />
            </label>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '8px' }}>The same password again
              <input type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={6} maxLength={72} value={two} onChange={(e) => setTwo(e.target.value)} style={input} />
            </label>
            <label style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '15px', marginBottom: '12px', cursor: 'pointer' }}><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} style={{ width: '18px', height: '18px' }} /> Show the password</label>
            {error && <p role="alert" style={{ color: '#c0392b', margin: '0 0 12px' }}>{error}</p>}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button type="submit" disabled={busy} style={btn('#00b894')}>{busy ? 'Saving...' : 'Save my password'}</button>
              <button type="button" disabled={busy} onClick={later} style={btn('#dfe6e9', '#2d3436')}>Later</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
