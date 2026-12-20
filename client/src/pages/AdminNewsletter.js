import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import '../App.css';

// 📧 ITEM 38 (17 Dec 2026): the Newsletter emails page.
//
// Ayman wants to send a newsletter, so he needs the families' REAL emails (Gmail, Yahoo...), not the
// login emails the LMS makes for the students. This page lists every real email we have, one row per
// email, read fresh from: students' Personal email, the free-trial form, the website quizzes and PayPal
// payers (email + name only, never amounts). Copy all / Download give the list for Gmail or Mailchimp.
// "Remove" keeps an email off the list (a family asked us to stop); "Put back" returns it.
// Nothing here sends an email.
//
// 📧 ITEM 39 (18 Dec 2026): the website now asks "do you want our newsletter?", so every email is
// Subscribed, Not subscribed, or Not asked. COPY ALL AND DOWNLOAD GIVE THE SUBSCRIBED ONES ONLY —
// that is the point: a newsletter can never reach somebody who said no. The others are still on the
// page so Ayman can see them. Everything collected before the question existed counts as subscribed
// (his decision), and every newsletter must carry an unsubscribe line at the bottom.

const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';

const box = { backgroundColor: 'white', borderRadius: '10px', padding: '16px', marginBottom: '16px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', color: '#2d3436' };
const input = { padding: '8px', border: '1px solid #ccc', borderRadius: '5px', fontSize: '14px', boxSizing: 'border-box', width: 'auto' };
const btn = (bg, color = 'white') => ({ padding: '8px 14px', backgroundColor: bg, color, border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' });

const SOURCE_COLOUR = { Student: '#0984e3', 'Free-trial form': '#e17055', 'Website quiz': '#fdcb6e', PayPal: '#003087' };
const STATUS_COLOUR = { Subscribed: '#00b894', 'Not subscribed': '#d63031', 'Not asked': '#b2bec3' };
const SUBSCRIBED = 'Subscribed';

const fmtDay = (iso) => {
  if (!iso) return '';
  try { return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { return ''; }
};

// A CSV cell: quotes around it, inner quotes doubled
const cell = (v) => `"${String(v || '').replace(/"/g, '""')}"`;

function AdminNewsletter() {
  const [data, setData] = useState({ emails: [], active: 0, removed: 0, bySource: {}, sources: [], byStatus: {}, statuses: [] });
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  // 📥 Item 38 (20 Dec): bringing old addresses in from a file
  const [imp, setImp] = useState(null);
  const navigate = useNavigate();

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API_URL}/api/admin/newsletter-emails`, auth());
      setData(res.data);
    } catch (e) {
      setError(e.response?.data?.message || 'The emails could not be loaded.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (data.emails || []).filter((r) =>
      (showRemoved ? r.removed : !r.removed)
      && (!source || r.sources.includes(source))
      && (!status || r.status === status)
      && (!s || r.email.includes(s) || String(r.name || '').toLowerCase().includes(s)));
  }, [data, search, source, status, showRemoved]);

  // Copy all / Download follow the search and the filters, never include a removed email, and
  // never include anybody who is not Subscribed — somebody who said no must not receive a newsletter.
  const ready = showRemoved ? [] : rows.filter((r) => r.status === SUBSCRIBED);
  const heldBack = showRemoved ? 0 : rows.length - ready.length;

  const copyAll = async () => {
    const text = ready.map((r) => r.email).join(', ');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`✅ ${ready.length} subscribed email(s) copied. Paste them in Bcc (never in To) or in Mailchimp.`);
    } catch (e) {
      window.prompt('Copy these emails:', text);
    }
  };

  const download = () => {
    const lines = ['Email,Name,Source,Asked us for it'].concat(ready.map((r) => [cell(r.email), cell(r.name), cell(r.sources.join(' + ')), cell(r.saidYesThemselves ? 'yes, ticked the box' : 'was on the list before we asked')].join(',')));
    const blob = new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `newsletter-emails-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const setRemoved = async (row, remove) => {
    if (remove && !window.confirm(`Take ${row.email} off the newsletter list?\n\nIt stays everywhere else; you can put it back later.`)) return;
    try {
      await axios.post(`${API_URL}/api/admin/newsletter-emails/${remove ? 'remove' : 'restore'}`, { email: row.email }, auth());
      load();
    } catch (e) {
      alert(e.response?.data?.message || 'That could not be saved.');
    }
  };

  // Reads a CSV here in the browser, so the file itself never leaves this computer. The email
  // column is found by looking at the rows rather than trusting the heading, so a PayPal export,
  // a spreadsheet or anything else works without being told which column is which.
  const parseCsv = (text) => {
    const rows = [];
    let row = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cur += '"'; i += 1; } else if (c === '"') quoted = false; else cur += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => String(x).trim()));
  };

  const readFile = async (file) => {
    if (!file) return;
    const rows = parseCsv(await file.text());
    if (!rows.length) { alert('That file has nothing in it.'); return; }
    const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());
    const width = Math.max.apply(null, rows.map((r) => r.length));
    // the email column is simply the one holding the most real email addresses
    let emailCol = -1;
    let best = 0;
    for (let c = 0; c < width; c += 1) {
      const hits = rows.filter((r) => isEmail(r[c])).length;
      if (hits > best) { best = hits; emailCol = c; }
    }
    if (emailCol < 0) { alert('I could not find a column of email addresses in that file.'); return; }
    // the name column: the first other column that mostly holds words
    let nameCol = -1;
    for (let c = 0; c < width; c += 1) {
      if (c === emailCol) continue;
      const words = rows.filter((r) => /[a-z]{2,}/i.test(String(r[c] || '')) && !isEmail(r[c])).length;
      if (words > rows.length / 3) { nameCol = c; break; }
    }
    const out = rows.filter((r) => isEmail(r[emailCol]))
      .map((r) => ({ email: String(r[emailCol]).trim(), name: nameCol > -1 ? String(r[nameCol] || '').trim() : '' }));
    setImp({ fileName: file.name, rows: out, note: `From ${file.name}`, counts: null, yes: true, busy: true });
    try {
      const res = await axios.post(`${API_URL}/api/admin/newsletter-emails/import`, { rows: out, dryRun: true }, auth());
      setImp((s) => (s ? { ...s, counts: res.data, busy: false } : s));
    } catch (e) {
      alert(e.response?.data?.message || 'That file could not be read.');
      setImp(null);
    }
  };

  const doImport = async () => {
    if (!imp) return;
    setImp((s) => ({ ...s, busy: true }));
    try {
      const res = await axios.post(`${API_URL}/api/admin/newsletter-emails/import`, { rows: imp.rows, note: imp.note, countsAsSubscribed: imp.yes }, auth());
      setImp(null);
      alert(res.data.message);
      load();
    } catch (e) {
      alert(e.response?.data?.message || 'That could not be saved.');
      setImp((s) => (s ? { ...s, busy: false } : s));
    }
  };

  const CountBox = ({ title, value, colour }) => (
    <div style={{ ...box, marginBottom: 0, flex: '1 1 130px', borderTop: `4px solid ${colour}`, textAlign: 'center', padding: '12px' }}>
      <div style={{ fontSize: '26px', fontWeight: 'bold' }}>{value || 0}</div>
      <div style={{ fontSize: '12px', color: '#636e72', fontWeight: 'bold' }}>{title}</div>
    </div>
  );

  return (
    <div style={{ padding: '16px', maxWidth: '980px', margin: '0 auto', fontFamily: 'Segoe UI, Arial, sans-serif' }}>
      {imp && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: '16px' }}>
          <div style={{ background: 'white', borderRadius: '10px', padding: '20px', maxWidth: '460px', width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>📥 Import old emails</h3>
            <p style={{ fontSize: '14px', color: '#636e72', margin: '0 0 12px' }}><b>{imp.fileName}</b></p>
            {!imp.counts && <p style={{ fontSize: '14px' }}>Reading the file…</p>}
            {imp.counts && (
              <div style={{ fontSize: '14px', lineHeight: 1.8, marginBottom: '14px' }}>
                <div>{imp.counts.rowsRead} addresses found</div>
                <div style={{ color: '#636e72' }}>{imp.counts.alreadyThere} already on your list</div>
                <div style={{ color: '#00b894', fontWeight: 'bold' }}>{imp.counts.added} new</div>
                {imp.counts.notAnEmail > 0 && <div style={{ color: '#d63031' }}>{imp.counts.notAnEmail} skipped — not an email address</div>}
              </div>
            )}
            <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '13px', marginBottom: '16px', cursor: 'pointer' }}>
              <input type="checkbox" checked={imp.yes} onChange={(e) => setImp({ ...imp, yes: e.target.checked })} />
              <span><b>Count these as subscribed.</b> These people never saw the tick box on the website. Untick this if you are not sure where the list came from.</span>
            </label>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button onClick={() => setImp(null)} style={btn('#636e72')}>Cancel</button>
              <button onClick={doImport} disabled={imp.busy || !imp.counts || !imp.counts.added} style={btn(imp.counts && imp.counts.added ? '#00b894' : '#b2bec3')}>
                {imp.busy && imp.counts ? 'Working…' : `Import ${imp.counts ? imp.counts.added : 0}`}
              </button>
            </div>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
        <h1 style={{ margin: 0, color: '#2d3436' }}>📧 Newsletter emails</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <label style={{ ...btn('#e17055'), cursor: 'pointer', display: 'inline-block' }}>
            📥 Import old emails
            <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={(e) => { readFile(e.target.files[0]); e.target.value = ''; }} />
          </label>
          <button onClick={load} style={btn('#3498db')}>🔄 Refresh</button>
          <button onClick={() => navigate('/admin')} style={btn('#636e72')}>⬅ Back to dashboard</button>
        </div>
      </div>
      <p style={{ marginTop: 0, color: '#636e72', fontSize: '14px' }}>
        Every real email we have, once each: students' <b>Personal email</b> (Manage Users → Edit), the free-trial form,
        the quizzes on the website, PayPal payers and any old addresses you imported. The LMS login emails are not here. Nothing on this page sends an email.
      </p>
      <p style={{ marginTop: '-8px', color: '#636e72', fontSize: '14px' }}>
        <b>Copy all and Download give you the Subscribed ones only.</b> The website asks every family whether they want
        the newsletter; anyone who said no is kept here but left out of the list you send. Please keep an
        <b> unsubscribe line at the bottom of every newsletter</b>, and press 🚫 Remove here when somebody uses it.
      </p>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <CountBox title="On the list" value={data.active} colour="#00b894" />
        {(data.statuses || []).map((s) => <CountBox key={s} title={s} value={(data.byStatus || {})[s]} colour={STATUS_COLOUR[s] || '#636e72'} />)}
        <CountBox title="Removed" value={data.removed} colour="#b2bec3" />
      </div>

      <div style={{ ...box, display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input style={{ ...input, flex: '1 1 220px' }} placeholder="🔍 Search a name or an email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select style={input} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Every source</option>
          {(data.sources || []).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select style={input} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Every category</option>
          {(data.statuses || []).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
          <input type="checkbox" checked={showRemoved} onChange={(e) => setShowRemoved(e.target.checked)} style={{ width: 'auto', margin: 0 }} />
          Show removed
        </label>
      </div>

      {!showRemoved && (
        <div style={{ ...box, display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button onClick={copyAll} disabled={!ready.length} style={btn(ready.length ? '#00b894' : '#b2bec3')}>📋 Copy subscribed ({ready.length})</button>
          <button onClick={download} disabled={!ready.length} style={btn(ready.length ? '#6c5ce7' : '#b2bec3')}>⬇️ Download (CSV for Mailchimp / Gmail)</button>
          {heldBack > 0 && (
            <span style={{ fontSize: '13px', color: '#636e72' }}>
              {heldBack} more shown below {heldBack === 1 ? 'is' : 'are'} not subscribed, so {heldBack === 1 ? 'it is' : 'they are'} left out.
            </span>
          )}
          {copied && <span style={{ fontSize: '13px', color: '#00b894', fontWeight: 'bold' }}>{copied}</span>}
        </div>
      )}

      {error && <div style={{ ...box, borderLeft: '4px solid #d63031', color: '#d63031', fontWeight: 'bold' }}>{error}</div>}
      {loading && <div style={box}>Loading…</div>}
      {!loading && !rows.length && (
        <div style={{ ...box, textAlign: 'center', color: '#636e72' }}>
          {search || source || status ? 'Nobody matches that search.' : showRemoved ? 'No removed emails.' : 'No emails yet.'}
        </div>
      )}

      {!loading && rows.length > 0 && (
        <div style={{ ...box, padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
            <thead>
              <tr style={{ backgroundColor: '#f5f6fa', textAlign: 'left' }}>
                <th style={{ padding: '10px' }}>Email</th>
                <th style={{ padding: '10px' }}>Name</th>
                <th style={{ padding: '10px' }}>Newsletter</th>
                <th style={{ padding: '10px' }}>Where from</th>
                <th style={{ padding: '10px' }}>Last seen</th>
                <th style={{ padding: '10px' }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.email} style={{ borderTop: '1px solid #eee' }}>
                  <td style={{ padding: '10px', fontWeight: 'bold', wordBreak: 'break-all' }}>{r.email}</td>
                  <td style={{ padding: '10px' }}>{r.name || <span style={{ color: '#b2bec3' }}>—</span>}</td>
                  <td style={{ padding: '10px', whiteSpace: 'nowrap' }}>
                    <span style={{ display: 'inline-block', backgroundColor: STATUS_COLOUR[r.status] || '#636e72', color: 'white', borderRadius: '999px', padding: '2px 9px', fontSize: '11px', fontWeight: 'bold' }}>{r.status}</span>
                    {r.status === SUBSCRIBED && !r.saidYesThemselves && (
                      <div style={{ fontSize: '10px', color: '#b2bec3', marginTop: '3px' }}>was on the list before we asked</div>
                    )}
                  </td>
                  <td style={{ padding: '10px' }}>
                    {r.sources.map((s) => (
                      <span key={s} style={{ display: 'inline-block', margin: '2px 4px 2px 0', backgroundColor: SOURCE_COLOUR[s] || '#636e72', color: s === 'Website quiz' ? '#333' : 'white', borderRadius: '999px', padding: '2px 9px', fontSize: '11px', fontWeight: 'bold' }}>{s}</span>
                    ))}
                  </td>
                  <td style={{ padding: '10px', color: '#636e72', whiteSpace: 'nowrap' }}>{fmtDay(r.lastAt)}</td>
                  <td style={{ padding: '10px', textAlign: 'right' }}>
                    {r.removed
                      ? <button onClick={() => setRemoved(r, false)} style={btn('#00b894')}>↩️ Put back</button>
                      : <button onClick={() => setRemoved(r, true)} style={btn('#d63031')}>🚫 Remove</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AdminNewsletter;
