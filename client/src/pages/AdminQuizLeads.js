import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import '../App.css';

// 🎯 ITEM 37 (17 Dec 2026): the quiz leads screen.
//
// Somebody on the website watched one of the four sample lessons on "Our courses", answered the
// three questions under it and gave their email to see the result. That is a warmer contact than a
// cold enquiry: they have already watched Ayman teach before giving us anything.
//
// Until today those results were saved and NOTHING could read them back, so the WhatsApp message to
// the admin group was the only way to see a lead. Ayman asked where they were recorded; this is the
// answer. Built in the same shape as Enrollments on purpose, so there is nothing new to learn.
//
// Nothing here sends a message. Marking "messaged" is only a note to himself, and Delete removes the
// row for good (used for a test, or when a family asks us to delete their email).

const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';

const box = { backgroundColor: 'white', borderRadius: '10px', padding: '16px', marginBottom: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', color: '#2d3436' };
const input = { padding: '8px', border: '1px solid #ccc', borderRadius: '5px', fontSize: '14px', boxSizing: 'border-box' };
const btn = (bg, color = 'white') => ({ padding: '8px 14px', backgroundColor: bg, color, border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' });

const QUIZ_COLOUR = { quran: '#00b894', tajweed: '#6c5ce7', arabic: '#0984e3', islamic: '#e17055' };

// When they took it, in the admin's own clock.
const fmtWhen = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch (e) { return String(iso); }
};

function AdminQuizLeads() {
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({ total: 0, people: 0, notContacted: 0 });
  const [quizzes, setQuizzes] = useState([]);
  const [search, setSearch] = useState('');
  const [quizId, setQuizId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = [];
      if (search.trim()) q.push(`search=${encodeURIComponent(search.trim())}`);
      if (quizId) q.push(`quizId=${encodeURIComponent(quizId)}`);
      const res = await axios.get(`${API_URL}/api/admin/quiz-results${q.length ? `?${q.join('&')}` : ''}`, auth());
      setRows(res.data.results || []);
      setCounts({ total: res.data.total || 0, people: res.data.people || 0, notContacted: res.data.notContacted || 0 });
      setQuizzes(res.data.quizzes || []);
    } catch (e) {
      setError(e.response?.data?.message || 'The quiz results could not be loaded.');
    }
    setLoading(false);
  }, [search, quizId]);

  useEffect(() => { load(); }, [load]);

  const toggleContacted = async (row) => {
    try {
      await axios.put(`${API_URL}/api/admin/quiz-results/${row._id}/contacted`, { contacted: !row.contacted }, auth());
      setRows((old) => old.map((r) => (r._id === row._id ? { ...r, contacted: !r.contacted } : r)));
      setCounts((c) => ({ ...c, notContacted: c.notContacted + (row.contacted ? 1 : -1) }));
    } catch (e) {
      alert(e.response?.data?.message || 'That could not be saved.');
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`Delete ${row.email} for good?\n\nThis cannot be undone.`)) return;
    try {
      await axios.delete(`${API_URL}/api/admin/quiz-results/${row._id}`, auth());
      load();
    } catch (e) {
      alert(e.response?.data?.message || 'That could not be deleted.');
    }
  };

  const CountBox = ({ title, value, colour }) => (
    <div style={{ ...box, marginBottom: 0, flex: '1 1 140px', borderTop: `4px solid ${colour}`, textAlign: 'center', padding: '12px' }}>
      <div style={{ fontSize: '26px', fontWeight: 'bold' }}>{value || 0}</div>
      <div style={{ fontSize: '12px', color: '#636e72', fontWeight: 'bold' }}>{title}</div>
    </div>
  );

  return (
    <div style={{ padding: '16px', maxWidth: '980px', margin: '0 auto', fontFamily: 'Segoe UI, Arial, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
        <h1 style={{ margin: 0, color: '#2d3436' }}>🎯 Quiz leads</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button onClick={load} style={btn('#3498db')}>🔄 Refresh</button>
          <button onClick={() => navigate('/admin')} style={btn('#636e72')}>⬅ Back to dashboard</button>
        </div>
      </div>
      <p style={{ marginTop: 0, color: '#636e72', fontSize: '14px' }}>
        Everyone who watched a sample lesson on the website and answered the quiz under it, newest first.
        They gave their email to see their score, so they already know what a lesson looks like.
        Nothing on this screen sends a message: <b>messaged</b> is only a note to yourself.
      </p>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <CountBox title="Quizzes taken" value={counts.total} colour="#636e72" />
        <CountBox title="Different people" value={counts.people} colour="#0984e3" />
        <CountBox title="Not messaged yet" value={counts.notContacted} colour="#e17055" />
      </div>

      <div style={{ ...box, display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          style={{ ...input, flex: '1 1 240px' }}
          placeholder="🔍 Search a name or an email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select style={input} value={quizId} onChange={(e) => setQuizId(e.target.value)}>
          <option value="">Every lesson</option>
          {quizzes.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
        </select>
      </div>

      {error && <div style={{ ...box, borderLeft: '4px solid #d63031', color: '#d63031', fontWeight: 'bold' }}>{error}</div>}
      {loading && <div style={box}>Loading…</div>}

      {!loading && !rows.length && (
        <div style={{ ...box, textAlign: 'center', color: '#636e72' }}>
          {search || quizId ? 'Nobody matches that search.' : 'Nobody has taken a quiz yet. They appear here the moment somebody does.'}
        </div>
      )}

      {rows.map((r) => {
        const colour = QUIZ_COLOUR[r.quizId] || '#636e72';
        const full = r.total > 0 && r.score === r.total;
        return (
          <div key={r._id} style={{ ...box, borderLeft: `4px solid ${colour}`, opacity: r.contacted ? 0.72 : 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ minWidth: '220px' }}>
                <div style={{ fontWeight: 'bold', fontSize: '16px' }}>
                  {r.name || '(no name given)'}
                  {r.contacted && <span style={{ marginLeft: '8px', fontSize: '12px', color: '#00b894' }}>✅ messaged</span>}
                </div>
                <div style={{ fontSize: '14px', margin: '3px 0' }}>
                  <a href={`mailto:${r.email}`} style={{ color: '#0984e3', fontWeight: 'bold' }}>{r.email}</a>
                </div>
                <div style={{ fontSize: '12px', color: '#636e72' }}>
                  {fmtWhen(r.createdAt)}{r.timezone ? ` · ${r.timezone}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right', minWidth: '170px' }}>
                <div style={{ display: 'inline-block', backgroundColor: colour, color: 'white', borderRadius: '999px', padding: '3px 11px', fontSize: '12px', fontWeight: 'bold' }}>
                  {r.quizTitle || r.quizId}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 'bold', marginTop: '6px', color: full ? '#00b894' : '#2d3436' }}>
                  {r.score} / {r.total}{full ? ' 🌟' : ''}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
              <a href={`mailto:${r.email}`} style={{ ...btn('#00b894'), textDecoration: 'none', display: 'inline-block' }}>✉️ Email them</a>
              <button onClick={() => toggleContacted(r)} style={btn(r.contacted ? '#b2bec3' : '#6c5ce7')}>
                {r.contacted ? '↩️ Not messaged' : '✅ Mark messaged'}
              </button>
              <button onClick={() => remove(r)} style={btn('#d63031')}>🗑️ Delete</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default AdminQuizLeads;
