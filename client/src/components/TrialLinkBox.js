import React, { useEffect, useState } from 'react';
import axios from 'axios';

// 🎁 ITEM 23 (11 Dec 2026): make a free-trial link (Enrollments). On a family's card (`lead`) the phone, email and time
// zone are copied from that card; without a card the admin types the parent's WhatsApp number. Nothing is sent: the
// admin copies the link and sends it.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const input = { padding: '8px', border: '1px solid #ccc', borderRadius: '5px', fontSize: '14px', boxSizing: 'border-box', width: '100%' };
const label = { display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#636e72', marginBottom: '2px' };
const btn = (bg, color = 'white') => ({ padding: '8px 14px', backgroundColor: bg, color, border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px', width: 'auto' });

export default function TrialLinkBox({ lead = null, onClose }) {
  const [childName, setChildName] = useState(lead && !lead.trialBooked ? lead.fullName : '');
  const [phone, setPhone] = useState('');
  const [choice, setChoice] = useState(''); // 'female' | 'male' | a teacher's id
  const [teachers, setTeachers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [made, setMade] = useState(null);
  const [copied, setCopied] = useState(false);

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
  const errText = (e) => (e && e.response && e.response.data && e.response.data.message) || 'Something went wrong. Please try again.';

  useEffect(() => {
    axios.get(`${API_URL}/api/admin/leads/trial-teachers`, auth())
      .then((res) => setTeachers(res.data.teachers || []))
      .catch((e) => setError(`The teacher list could not be read: ${errText(e)}`));
  }, []);

  const make = async () => {
    if (!childName.trim()) return setError('Type the child\'s name.');
    if (!lead && !/^(\+|00)/.test(phone.trim())) return setError('Type the parent\'s WhatsApp number, starting with + and the country code.');
    if (!choice) return setError('Choose the teacher.');
    setBusy(true);
    setError('');
    try {
      const byGender = choice === 'female' || choice === 'male';
      const res = await axios.post(`${API_URL}/api/trial-links`, {
        leadId: lead ? lead._id : undefined, childName: childName.trim(), whatsappNumber: lead ? undefined : phone.trim(),
        kind: byGender ? choice : 'teacher', teacherId: byGender ? undefined : choice
      }, auth());
      setMade(res.data);
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(made.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      window.prompt('Copy this link:', made.url);
    }
  };

  return (
    <div style={{ background: '#effaf6', border: '1px solid #b8e6cc', borderRadius: '8px', padding: '14px', marginTop: '12px', marginBottom: '12px', color: '#2d3436' }}>
      <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>🎁 Free-trial link{lead ? ` (from ${lead.fullName}'s card)` : ''}</div>

      {!made ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
            <div>
              <span style={label}>CHILD'S NAME</span>
              <input style={input} value={childName} onChange={(e) => { setChildName(e.target.value); setError(''); }} placeholder="Who is the trial for?" disabled={busy} />
            </div>
            {!lead && (
              <div>
                <span style={label}>PARENT'S WHATSAPP</span>
                <input style={input} value={phone} onChange={(e) => { setPhone(e.target.value); setError(''); }} placeholder="+1 ... (with the country code)" disabled={busy} />
              </div>
            )}
            <div>
              <span style={label}>TEACHER</span>
              <select style={input} value={choice} onChange={(e) => { setChoice(e.target.value); setError(''); }} disabled={busy}>
                <option value="">Choose...</option>
                <option value="female">👩 Any female teacher</option>
                <option value="male">👨 Any male teacher</option>
                {teachers.map((t) => <option key={t.id} value={t.id} disabled={!t.hasGroup}>{t.name}{t.hasGroup ? '' : ' (no group link!)'}</option>)}
              </select>
            </div>
          </div>
          <div style={{ fontSize: '12px', color: '#636e72', marginTop: '8px' }}>
            {lead ? 'For a brother or sister, type their name: the phone, email and time zone are copied from this card into a new card. ' : 'The child gets a new card here. '}
            Nothing is sent: you copy the link and send it. When the parent books, the usual WhatsApp messages go out.
          </div>
        </>
      ) : (
        <>
          <div style={{ marginBottom: '6px' }}>✅ The link for <b>{made.childName}</b> is ready. It works for {made.days} days, for one booking.</div>
          <input readOnly value={made.url} onFocus={(e) => e.target.select()} style={input} />
          {made.warning && <div style={{ color: '#d35400', fontWeight: 'bold', fontSize: '13px', marginTop: '8px' }}>⚠️ {made.warning}</div>}
        </>
      )}

      {error && <div style={{ color: '#c0392b', fontWeight: 'bold', fontSize: '13px', marginTop: '8px' }}>⚠️ {error}</div>}
      <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
        {!made
          ? <button onClick={make} disabled={busy} style={btn(busy ? '#b2bec3' : '#00b894')}>{busy ? 'Making...' : '🎁 Make the link'}</button>
          : <button onClick={copy} style={btn('#00b894')}>{copied ? '✅ Copied' : '📋 Copy the link'}</button>}
        <button onClick={onClose} style={btn('#dfe6e9', '#2d3436')}>Close</button>
      </div>
    </div>
  );
}
