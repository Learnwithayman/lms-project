import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate, useSearchParams } from 'react-router-dom';

// 🔗 Row 60 (31 Dec 2026): a one-click login link from the academy (forgot password).
// The person opens it, chooses a new password, and goes straight into their account. It works once, for 48 hours.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const input = { width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #b2bec3', boxSizing: 'border-box', fontSize: '16px', marginTop: '4px' };

export default function LoginLink() {
  const [params] = useSearchParams();
  const t = params.get('t') || '';
  const navigate = useNavigate();
  const [who, setWho] = useState(null); // { name, email } | { error }
  const [one, setOne] = useState('');
  const [two, setTwo] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    axios.get(`${API_URL}/api/passwords/link/check`, { params: { t } })
      .then(({ data }) => setWho(data))
      .catch((err) => setWho({ error: err.response?.data?.message || 'No answer from the LMS. Please refresh the page.' }));
  }, [t]);

  const save = async (e) => {
    e.preventDefault();
    if (one.trim() !== two.trim()) { setError('The two passwords are not the same.'); return; }
    setBusy(true); setError('');
    try {
      const { data } = await axios.post(`${API_URL}/api/passwords/link/use`, { t, password: one });
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data));
      navigate(data.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'No answer from the LMS. Your password is not changed yet. Please try again.');
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f5f6fa', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', fontFamily: 'sans-serif' }}>
      <div style={{ backgroundColor: 'white', borderRadius: '14px', padding: '24px', width: '100%', maxWidth: '420px', boxShadow: '0 4px 18px rgba(0,0,0,0.08)', color: '#2d3436' }}>
        <h2 style={{ marginTop: 0 }}>🔗 Learn With Ayman LMS</h2>
        {!who && <p>Opening your link...</p>}
        {who?.error && (
          <>
            <p style={{ color: '#d63031' }}>{who.error}</p>
            <button type="button" onClick={() => navigate('/')} style={{ padding: '10px 16px', borderRadius: '8px', border: 'none', backgroundColor: '#0984e3', color: 'white', fontWeight: 'bold', cursor: 'pointer' }}>Go to the login page</button>
          </>
        )}
        {who?.name && (
          <form onSubmit={save}>
            <p style={{ fontSize: '17px' }}>Assalamu Alaikum <strong>{who.name}</strong> 🌿</p>
            <p>Choose your new password. Then you go straight into your account.</p>
            <p style={{ fontSize: '13px', color: '#636e72' }}>Your email for the next time: <strong>{who.email}</strong></p>
            <label style={{ fontWeight: 'bold' }}>New password
              <input type={show ? 'text' : 'password'} autoComplete="new-password" value={one} onChange={(e) => setOne(e.target.value)} required minLength={6} style={input} />
            </label>
            <label style={{ fontWeight: 'bold', display: 'block', marginTop: '10px' }}>The same password again
              <input type={show ? 'text' : 'password'} autoComplete="new-password" value={two} onChange={(e) => setTwo(e.target.value)} required minLength={6} style={input} />
            </label>
            <label style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '8px', fontSize: '14px' }}>
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show the password
            </label>
            {error && <p style={{ color: '#d63031' }}>{error}</p>}
            <button type="submit" disabled={busy} style={{ width: '100%', marginTop: '14px', padding: '13px', borderRadius: '8px', border: 'none', backgroundColor: busy ? '#b2bec3' : '#00b894', color: 'white', fontWeight: 'bold', fontSize: '16px', cursor: busy ? 'not-allowed' : 'pointer' }}>
              {busy ? 'Saving...' : '✅ Save my password and go in'}
            </button>
            <p style={{ fontSize: '12px', color: '#636e72', marginTop: '10px' }}>At least 6 letters or numbers. Only you will know it.</p>
          </form>
        )}
      </div>
    </div>
  );
}
