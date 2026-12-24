import React, { useEffect, useState } from 'react';
import axios from 'axios';

// 🏅 ROW 48 (24 Dec 2026): certificates of appreciation.
// - IssueCertificateCard: the teacher's card at the top of the dashboard → pick one of my students, the subject,
//   write the achievement (English + Arabic) → both certificates are made and sent to the family's WhatsApp group.
// - MyCertificates: the student's "🏅 My certificates" box (pictures + PDF to print).
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const authConfig = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';
const input = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: '1px solid #ccc', borderRadius: '6px', fontSize: '14px' };
const label = { display: 'block', fontWeight: 'bold', fontSize: '13px', margin: '12px 0 4px' };
const arFont = { fontFamily: "'Amiri','Traditional Arabic',serif", fontSize: '16px' };
export const SUBJECTS = [
  { key: 'quran', en: "Qur'an", ar: 'القرآن الكريم' },
  { key: 'arabic', en: 'Arabic', ar: 'اللغة العربية' },
  { key: 'islamic', en: 'Islamic Studies', ar: 'الدراسات الإسلامية' }
];
const subjectName = (k) => SUBJECTS.find((s) => s.key === k)?.en || k;

export const IssueCertificateCard = () => {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [f, setF] = useState({ studentId: '', subject: '', achievementEn: '', achievementAr: '', studentNameAr: '', teacherNameAr: '', gender: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [done, setDone] = useState(null);

  const start = () => {
    setOpen(true); setMsg(null); setDone(null);
    axios.get(`${API_URL}/api/certificates/students`, authConfig())
      .then((res) => { setData(res.data); setF((v) => ({ ...v, teacherNameAr: v.teacherNameAr || res.data.me?.nameAr || '' })); })
      .catch((e) => setMsg({ bad: true, text: errText(e) }));
  };
  const student = data?.students?.find((s) => s.id === f.studentId);
  const pick = (id) => {
    const s = data.students.find((x) => x.id === id);
    setF((v) => ({ ...v, studentId: id, studentNameAr: s?.nameAr || '', gender: s?.gender || '' }));
  };
  const set = (k) => (ev) => setF((v) => ({ ...v, [k]: ev.target.value }));
  const ready = f.studentId && f.subject && f.achievementEn.trim() && f.achievementAr.trim() && f.studentNameAr.trim() && f.teacherNameAr.trim() && (student?.gender || f.gender);

  const issue = async () => {
    setBusy(true); setMsg(null);
    try {
      const res = await axios.post(`${API_URL}/api/certificates`, f, authConfig());
      setDone(res.data);
      setF((v) => ({ ...v, studentId: '', subject: '', achievementEn: '', achievementAr: '', studentNameAr: '', gender: '' }));
    } catch (e) {
      setMsg({ bad: true, text: errText(e) });
    } finally { setBusy(false); }
  };

  return (
    <div style={{ background: 'linear-gradient(135deg,#fffaf0,#f7ecd6)', border: '1px solid #e2c98f', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <div>
          <strong style={{ fontSize: '16px' }}>🏅 Did a student make a great achievement?</strong>
          <div style={{ ...arFont, color: '#7a5c1e', marginTop: '2px' }} dir="rtl">هل حقق أحد طلابك إنجازاً رائعاً؟ امنحه شهادة شكر وتقدير</div>
        </div>
        {!open && <button onClick={start} style={{ background: '#b0843a', color: 'white', padding: '9px 16px', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>🏅 Issue a certificate</button>}
      </div>

      {open && (
        <div style={{ marginTop: '10px', background: 'white', borderRadius: '8px', padding: '12px 15px', border: '1px solid #eadbb8' }}>
          {done && (
            <div style={{ background: '#e8f8f0', border: '1px solid #00b894', borderRadius: '6px', padding: '10px', marginBottom: '10px', fontSize: '14px' }}>
              ✅ The certificate is made.{' '}
              {done.familySent ? 'It was sent to the family\'s WhatsApp group.' : done.familyMissing ? 'This student has no WhatsApp group in the LMS, so the admin will send it.' : 'It is waiting in the WhatsApp queue.'}
              <div style={{ marginTop: '6px' }}>
                <a href={done.certificate.links.en} target="_blank" rel="noreferrer">See the English one</a> · <a href={done.certificate.links.ar} target="_blank" rel="noreferrer">See the Arabic one</a>
              </div>
            </div>
          )}
          {!data && !msg && <div style={{ color: '#636e72' }}>Loading your students…</div>}
          {data && (
            <>
              {!data.students.length && <div style={{ color: '#d35400' }}>No students are linked to you yet.</div>}
              <label style={label}>Student</label>
              <select value={f.studentId} onChange={(ev) => pick(ev.target.value)} style={input}>
                <option value="">Choose the student…</option>
                {data.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {student && !student.gender && (
                <>
                  <label style={label}>Boy or girl? <span style={{ fontWeight: 'normal', color: '#636e72' }}>(for "his / her"; asked only once)</span></label>
                  <div style={{ display: 'flex', gap: '16px' }}>
                    <label><input type="radio" name="g" checked={f.gender === 'male'} onChange={() => setF((v) => ({ ...v, gender: 'male' }))} /> Boy</label>
                    <label><input type="radio" name="g" checked={f.gender === 'female'} onChange={() => setF((v) => ({ ...v, gender: 'female' }))} /> Girl</label>
                  </div>
                </>
              )}
              {student && (
                <>
                  <label style={label}>The student's name in Arabic letters <span style={{ fontWeight: 'normal', color: '#636e72' }}>(remembered for next time)</span></label>
                  <input dir="rtl" value={f.studentNameAr} onChange={set('studentNameAr')} placeholder="مثال: فاطمة يوسف" style={{ ...input, ...arFont }} maxLength={60} />
                </>
              )}
              <label style={label}>Subject</label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {SUBJECTS.map((s) => (
                  <button key={s.key} type="button" onClick={() => setF((v) => ({ ...v, subject: s.key }))}
                    style={{ padding: '7px 14px', borderRadius: '20px', cursor: 'pointer', fontWeight: 'bold', border: f.subject === s.key ? '2px solid #b0843a' : '1px solid #ccc', background: f.subject === s.key ? '#fdf3df' : 'white' }}>
                    {s.en} · <span style={arFont}>{s.ar}</span>
                  </button>
                ))}
              </div>
              <label style={label}>The achievement in English <span style={{ fontWeight: 'normal', color: '#636e72' }}>(it follows "in celebration of …")</span></label>
              <input value={f.achievementEn} onChange={set('achievementEn')} placeholder="e.g. memorising Juz' 'Amma in full" style={input} maxLength={160} />
              <label style={label}>The achievement in Arabic <span style={{ fontWeight: 'normal', color: '#636e72' }}>(it follows "وتتويجاً لإنجازه: …")</span></label>
              <input dir="rtl" value={f.achievementAr} onChange={set('achievementAr')} placeholder="مثال: حفظ جزء عمّ كاملاً" style={{ ...input, ...arFont }} maxLength={160} />
              <label style={label}>Your name in Arabic letters <span style={{ fontWeight: 'normal', color: '#636e72' }}>(remembered)</span></label>
              <input dir="rtl" value={f.teacherNameAr} onChange={set('teacherNameAr')} style={{ ...input, ...arFont }} maxLength={60} />
              <div style={{ fontSize: '12px', color: '#636e72', marginTop: '10px' }}>Both the English and the Arabic certificate are made. The family gets them in their WhatsApp group straight away.</div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                <button onClick={issue} disabled={!ready || busy} style={{ background: ready && !busy ? '#b0843a' : '#ccc', color: 'white', padding: '9px 16px', border: 'none', borderRadius: '6px', cursor: ready && !busy ? 'pointer' : 'default', fontWeight: 'bold' }}>
                  {busy ? 'Making it…' : '🏅 Issue the certificate'}
                </button>
                <button onClick={() => setOpen(false)} style={{ background: 'white', border: '1px solid #ccc', padding: '9px 16px', borderRadius: '6px', cursor: 'pointer' }}>Close</button>
              </div>
            </>
          )}
          {msg && <div style={{ marginTop: '10px', color: msg.bad ? '#d63031' : '#00b894', fontWeight: 'bold' }}>{msg.text}</div>}
        </div>
      )}
    </div>
  );
};

// 🏅 The student's dashboard: "My certificates"
export const MyCertificates = () => {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    axios.get(`${API_URL}/api/certificates/mine`, authConfig())
      .then((res) => { if (alive) setRows(res.data || []); })
      .catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, []);
  if (!rows || !rows.length) return null;
  return (
    <div style={{ background: 'linear-gradient(135deg,#fffaf0,#f7ecd6)', border: '1px solid #e2c98f', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px' }}>
      <strong style={{ fontSize: '16px' }}>🏅 My certificates</strong>
      <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '10px' }}>
        {rows.map((c) => (
          <div key={c.id} style={{ background: 'white', borderRadius: '8px', border: '1px solid #eadbb8', padding: '10px', width: '260px' }}>
            <a href={c.links.en} target="_blank" rel="noreferrer"><img src={c.links.en} alt="Certificate" style={{ width: '100%', borderRadius: '4px' }} loading="lazy" /></a>
            <div style={{ fontWeight: 'bold', marginTop: '6px' }}>{subjectName(c.subject)}</div>
            <div style={{ fontSize: '13px', color: '#2d3436' }}>{c.achievementEn}</div>
            <div style={{ fontSize: '12px', color: '#636e72' }}>{new Date(c.issuedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}{c.teacherName ? ` · ${c.teacherName}` : ''}</div>
            <div style={{ fontSize: '13px', marginTop: '6px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <a href={c.links.en} target="_blank" rel="noreferrer">English</a>
              <a href={c.links.ar} target="_blank" rel="noreferrer">العربية</a>
              <a href={c.links.enPdf} target="_blank" rel="noreferrer">📄 PDF (EN)</a>
              <a href={c.links.arPdf} target="_blank" rel="noreferrer">📄 PDF (AR)</a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
