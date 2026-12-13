import React, { useEffect, useState } from 'react';
import axios from 'axios';

// 🎙️ ITEM 19 A2 (13 Dec 2026): the Qur'an recitation list. On the student's dashboard (studentId 'me': only the
// final mark) and on the admin's student profile (both marks when the teacher changed the suggested one).
// Shows nothing until the student has a recitation.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const PARTS = { new: 'New memorization', revision: 'Revision', reading: 'Reading' };
const LABELS = { memorization: 'memorization', harakah: 'harakah', tajweed: 'tajweed', pronunciation: 'pronunciation', helped: 'teacher helped' };

const rangeText = (r) => (r.from.surah === r.to.surah
  ? `${r.from.name} ${r.from.ayah}-${r.to.ayah}`
  : `${r.from.name} ${r.from.ayah} → ${r.to.name} ${r.to.ayah}`);
const countsText = (r) => {
  const bits = Object.keys(LABELS).filter((k) => r.counts?.[k]).map((k) => `${r.counts[k]} ${k === 'memorization' && r.mode === 'mushaf' ? 'reading' : LABELS[k]}`);
  return bits.length ? bits.join(' · ') : 'no mistakes';
};

const RecitationList = ({ studentId = 'me', admin = false, boxStyle }) => {
  const [data, setData] = useState(null);
  const [limit, setLimit] = useState(10);
  useEffect(() => {
    let alive = true;
    axios.get(`${API_URL}/api/recitations/student/${studentId}?limit=${limit}`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
      .then((res) => { if (alive) setData(res.data); })
      .catch(() => { if (alive) setData({ recitations: [], more: false }); });
    return () => { alive = false; };
  }, [studentId, limit]);

  if (!data) return admin ? <p style={{ fontSize: '13px' }}>Loading the recitations...</p> : null;
  if (!data.recitations.length) return admin ? (
    <div style={boxStyle}><h3 style={{ margin: '0 0 6px 0', color: '#2d3436', fontSize: '16px' }}>🎙️ Qur'an recitation</h3><p style={{ margin: 0, fontSize: '13px', color: '#636e72' }}>No recitations yet.</p></div>
  ) : null;

  return (
    <div style={boxStyle || { backgroundColor: 'white', border: '1px solid #dfe6e9', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', color: '#2d3436' }}>
      <h3 style={{ margin: '0 0 8px 0', color: '#2d3436', fontSize: '16px' }}>🎙️ Qur'an recitation</h3>
      {data.recitations.map((r) => (
        <div key={r.id} style={{ borderTop: '1px solid #f1f2f6', padding: '8px 0', display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', fontSize: '14px' }}>
          <div style={{ flex: '1 1 260px' }}>
            <span style={{ color: '#636e72' }}>{new Date(r.classDate).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            {' · '}<strong>{PARTS[r.part]}</strong>{' · '}{rangeText(r)}{r.mode === 'mushaf' && r.part !== 'reading' ? ' (from the mushaf)' : ''}
            <div style={{ fontSize: '12px', color: '#636e72' }}>{countsText(r)}{r.teacherName ? ` · ${r.teacherName}` : ''}</div>
            {r.note && <div style={{ fontSize: '13px', marginTop: '2px' }}>💬 {r.note}</div>}
          </div>
          <div style={{ fontWeight: 'bold', fontSize: '16px', color: r.finalMark >= 8 ? '#00876a' : r.finalMark >= 5 ? '#d35400' : '#d63031', whiteSpace: 'nowrap' }}>
            {r.finalMark}/10
            {admin && r.suggestedMark !== undefined && r.suggestedMark !== r.finalMark && (
              <div style={{ fontSize: '11px', fontWeight: 'normal', color: '#636e72' }}>suggested {r.suggestedMark}/10 → teacher {r.finalMark}/10</div>
            )}
          </div>
        </div>
      ))}
      {data.more && <button onClick={() => setLimit(limit + 20)} style={{ background: 'none', border: 'none', color: '#0984e3', cursor: 'pointer', padding: '6px 0', fontSize: '13px' }}>Show more</button>}
    </div>
  );
};

export default RecitationList;
