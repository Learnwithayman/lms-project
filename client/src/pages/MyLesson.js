import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { mix, arT, quotes, toArDigits, wmTile, cn } from '../components/LessonViewer';
import HandIn from '../components/HandIn'; // 📥 Item 47 step 5

// 📤 ITEM 19 C (17 Dec 2026): the student's LESSON PAGE (/my-lessons/:id).
// Drawn by the server from the lesson file (Ayman 16 Dec: a summary of one or two papers, not the slides):
// the surah, key words, main points, lessons, action plan, summary, the discussion questions (written answers go to
// the teacher, gone over in the next class), the quiz (marked by the server, retakes, the best mark counts) and the
// homework. Ayman 17 Dec: the page can be PRINTED or saved as PDF (the quiz is left out of the print); copying stays
// blocked. Footer: WhatsApp, website, Instagram, Facebook. Light watermark: the logo + "Learn With Ayman · date".
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || e.message || 'Something went wrong.';

const CONTACTS = {
  whatsapp: { text: '+20 106 406 7519', href: 'https://wa.me/201064067519' },
  site: { text: 'learnwithayman.com', href: 'https://learnwithayman.com' },
  instagram: { text: '@learnwithayman', href: 'https://www.instagram.com/learnwithayman/' },
  facebook: { text: 'facebook.com/learnwithaymanarabic', href: 'https://www.facebook.com/learnwithaymanarabic/' }
};

const CSS = `
@font-face { font-family:'UthmanicHafs'; src:url('/fonts/UthmanicHafs1-Ver09_2.otf') format('opentype'); font-display:swap; }
.lp { --green:#1A4D2E; --gold:#C9A227; --teal:#16A085; --purple:#8E44AD; --ink:#2b2b2b; --muted:#6b6b6b; color:var(--ink);
  font-family:'Segoe UI',Tahoma,Verdana,sans-serif; line-height:1.55; background:#f4f5f2; min-height:100vh; padding:18px 12px 40px; position:relative; }
.lp * { box-sizing:border-box; }
.lp .wmark { position:fixed; inset:0; pointer-events:none; z-index:5; background-repeat:repeat; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.lp .wmark .wlogo { position:absolute; inset:0; background:url(/brand/lwa-logo-watermark.png) center / min(55%, 460px) no-repeat; opacity:.07; }
.lp .bar { max-width:820px; margin:0 auto 12px; display:flex; gap:10px; flex-wrap:wrap; align-items:center; position:relative; z-index:1; }
.lp .bar button { padding:8px 14px; border:none; border-radius:6px; cursor:pointer; font-weight:bold; font-size:14px; }
.lp .sheet { max-width:820px; margin:0 auto; background:rgba(255,255,255,.93); border-radius:14px; box-shadow:0 6px 24px rgba(0,0,0,.07); padding:26px 32px 18px; position:relative; z-index:1;
  -webkit-user-select:none; user-select:none; }
.lp textarea { -webkit-user-select:text; user-select:text; }
.lp .head { display:flex; align-items:center; gap:14px; border-bottom:3px solid var(--green); padding-bottom:10px; margin-bottom:14px; }
.lp .head img { width:64px; height:64px; object-fit:contain; }
.lp .head h1 { margin:0; font-size:1.55em; color:var(--green); line-height:1.25; }
.lp .head .sub { color:var(--muted); font-size:.9em; }
.lp .head .ttl-ar { font-family:'Traditional Arabic','Amiri',serif; font-size:1.25em; font-weight:normal; color:var(--ink); }
.lp h2 { font-size:1.12em; color:var(--green); margin:16px 0 6px; padding-bottom:3px; border-bottom:1px solid #e3e8e4; break-after:avoid; page-break-after:avoid; }
.lp h2 .ic { margin-inline-end:.35em; }
.lp p { margin:.25em 0; }
.lp ul, .lp ol { margin:.2em 0; padding-inline-start:1.4em; }
.lp li { margin:.18em 0; break-inside:avoid; }
.lp ul.items { list-style:none; padding-inline-start:.2em; }
.lp sup.cn { font-size:.68em; color:var(--green); font-weight:700; margin-inline-start:.1em; line-height:0; }
.lp .cites { font-size:.8em; color:var(--muted); border-top:1px solid #e3e3e3; margin-top:.4em; padding-top:.25em; }
.lp .cites b { color:var(--green); }
.lp ul.items .qr, .lp ul.items .ar { margin:0 .4em; }
.lp .ar { font-family:'Traditional Arabic','Amiri','Scheherazade New','Arabic Typesetting',serif; direction:rtl; unicode-bidi:isolate; font-size:1.15em; }
.lp .qr { font-family:'UthmanicHafs',serif; direction:rtl; unicode-bidi:isolate; color:var(--green); font-size:1.3em; line-height:1.5; }
.lp .en-in { direction:ltr; unicode-bidi:isolate; }
.lp .qt { color:#8a5a00; font-weight:600; }
.lp .ayahs { border:1px solid #d9e6dc; background:#f6faf7; border-radius:10px; padding:8px 14px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.lp .ayah { padding:3px 0; border-bottom:1px dashed #dfe9e1; break-inside:avoid; display:grid; grid-template-columns:1fr 1fr; gap:4px 16px; align-items:center; }
.lp .ayah:last-child { border-bottom:none; }
.lp .ayah .qr { text-align:right; font-size:1.45em; order:2; }
.lp .ayah .en { font-size:.9em; color:var(--muted); }
/* Arabic page: the verses run on like the mushaf */
.lp.rtl .ayahs { text-align:justify; line-height:2.1; }
.lp.rtl .ayah { display:inline; border:none; padding:0; }
.lp.rtl .ayah .qr { font-size:1.4em; }
.lp .bigqr { text-align:center; font-size:1.5em; margin:.2em 0; }
.lp table.words { width:100%; border-collapse:collapse; font-size:.95em; }
.lp table.words td { border-bottom:1px solid #e8ece9; padding:4px 6px; vertical-align:top; break-inside:avoid; }
.lp table.words td.w { width:22%; text-align:center; white-space:nowrap; }
.lp .dq { margin:8px 0 12px; break-inside:avoid; }
.lp .dq .q { font-weight:600; }
.lp .dq textarea { width:100%; min-height:70px; margin-top:4px; padding:8px; border:1px solid #c8d3cb; border-radius:8px; font:inherit; resize:vertical; background:#fff; }
.lp .dq .mine { white-space:pre-wrap; background:#f1f8ff; border-radius:6px; padding:6px 8px; margin-top:4px; }
.lp .dq .model { background:#eafaf1; border-radius:6px; padding:6px 8px; margin-top:4px; }
.lp .lines, .lp .printonly { display:none; }
.lp .note { font-size:.88em; color:var(--muted); }
.lp .ok { color:#1e8449; font-weight:600; }
.lp .btn { padding:8px 16px; border:none; border-radius:6px; cursor:pointer; font-weight:bold; font-size:.95em; background:var(--green); color:#fff; }
.lp .btn.ghost { background:#dfe6e9; color:#2d3436; }
.lp .btn:disabled { opacity:.6; cursor:default; }
.lp .comment { background:#fff8e1; border:1px solid #f3dc8a; border-radius:8px; padding:8px 10px; margin:6px 0 10px; }
.lp .quiz { border:2px solid var(--purple); border-radius:12px; padding:12px 16px; margin-top:18px; background:#fbf7fd; }
.lp .quiz h2 { color:var(--purple); border-bottom-color:#ead9f2; margin-top:4px; }
.lp .qp { font-weight:600; font-size:1.08em; margin:.3em 0 .6em; }
.lp .opt { display:flex; gap:10px; align-items:center; width:100%; text-align:start; padding:9px 12px; margin:6px 0; border:2px solid #e0d3e8; border-radius:10px; background:#fff; cursor:pointer; font:inherit; color:inherit; }
.lp .opt .l { background:#efe4f5; color:var(--purple); border-radius:50%; min-width:1.9em; height:1.9em; display:flex; align-items:center; justify-content:center; font-weight:700; }
.lp .opt.on { border-color:var(--purple); background:#f6eff8; }
.lp .res { border-radius:8px; padding:7px 10px; margin:6px 0; break-inside:avoid; }
.lp .res.r { background:#eafaf1; } .lp .res.w { background:#fdecea; }
.lp .score { font-size:1.8em; font-weight:800; color:var(--purple); text-align:center; margin:.2em 0; }
.lp .hw { border:1px solid #f0d9b5; background:#fff8ef; border-radius:10px; padding:8px 14px; margin-top:6px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.lp .foot { max-width:820px; margin:16px auto 0; font-size:.82em; color:var(--muted); text-align:center; border-top:1px solid #dfe6e2; padding-top:8px; position:relative; z-index:1; }
.lp .foot a { color:var(--green); text-decoration:none; font-weight:600; }
.lp .foot span { white-space:nowrap; margin:0 .45em; }
.lp .foot .ltr { direction:ltr; unicode-bidi:isolate; }
/* the footer repeats on every printed page (a table footer); on screen the table is plain blocks */
.lp .ptable, .lp .ptable > tbody, .lp .ptable > tbody > tr, .lp .ptable > tbody > tr > td { display:block; }
.lp .ptable { width:100%; border-collapse:collapse; }
.lp .ptable > tfoot { display:none; }
.lp.rtl { direction:rtl; }
.lp.rtl .sheet { font-size:1.06em; }
@media (max-width:600px) { .lp .sheet { padding:18px 16px 14px; } .lp .head img { width:48px; height:48px; } .lp .head h1 { font-size:1.3em; } }
@page { size:A4; margin:11mm 12mm 9mm; }
@media print {
  html, body { background:#fff !important; }
  .lp { background:#fff; padding:0; min-height:0; font-size:10pt; line-height:1.42; }
  .lp h2 { margin:9px 0 4px; }
  .lp .head { padding-bottom:6px; margin-bottom:6px; }
  .lp .head img { width:52px; height:52px; }
  .lp .ptable { display:table; }
  .lp .ptable > tbody { display:table-row-group; }
  .lp .ptable > tbody > tr { display:table-row; }
  .lp .ptable > tbody > tr > td { display:table-cell; padding:0; }
  .lp .ptable > tfoot { display:table-footer-group; }
  .lp .ptable > tfoot td { padding-top:6px; }
  .lp .noprint { display:none !important; }
  .lp .sheet { box-shadow:none; border-radius:0; padding:0; max-width:none; background:transparent; }
  .lp .dq textarea { display:none; }
  .lp .lines { display:block; height:3.2em; background:repeating-linear-gradient(transparent 0 1.55em, #bbb 1.55em calc(1.55em + 1px)); -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .lp .dq.has .lines { display:none; }
  .lp .printonly { display:block; }
  .lp .foot { max-width:none; margin:0; font-size:7.5pt; padding-top:4px; }
  .lp .foot a { color:var(--ink); }
}`;

const stopCopy = (e) => { if (e.target?.tagName !== 'TEXTAREA') e.preventDefault(); };
const Html = ({ h, as: Tag = 'span', ...rest }) => <Tag {...rest} dangerouslySetInnerHTML={{ __html: h }} />;

// One part of the lesson (verse, words, points, lists)
const Section = ({ sec, page, T }) => {
  const ar = page.lang === 'ar';
  const body = sec.body || [];
  const items = sec.items || [];
  const wordy = ['words', 'roots'].includes(sec.layout);
  return (
    <section>
      <h2>{sec.icon && <span className="ic">{sec.icon}</span>}<Html h={T(sec.title)} /></h2>
      {sec.showAyahs && page.surah && (
        <div className="ayahs">
          {page.surah.ayahs.map((a) => (
            <div className="ayah" key={a.n}>
              <span className="qr">{a.qr}&nbsp;{toArDigits(a.n)}</span>
              {!ar && a.en && <div className="en">{a.n}. {a.en}</div>}
            </div>
          ))}
        </div>
      )}
      {sec.quran && <div className="qr bigqr">{sec.quran}</div>}
      {body.length > 1 && sec.layout === 'explain'
        ? <ul>{body.map((p, i) => <Html key={i} as="li" h={T(p)} />)}</ul>
        : body.map((p, i) => <Html key={i} as="p" h={T(p)} />)}
      {items.length > 0 && (wordy ? (
        <table className="words"><tbody>
          {items.map((it, i) => (
            <tr key={i}>
              <td className="w">{it.qr ? <span className="qr">{it.qr}</span> : it.ar ? <span className="ar">{it.ar}</span> : it.icon}</td>
              <td><Html as="b" h={T(it.en)} />{it.text && <>: <Html h={T(it.text)} /></>}</td>
            </tr>
          ))}
        </tbody></table>
      ) : (
        <ul className="items">
          {items.map((it, i) => (
            <li key={i}>{it.icon && <span>{it.icon} </span>}{it.qr && <span className="qr">{it.qr}</span>}{it.ar && <span className="ar">{it.ar}</span>}
              {it.text ? <><Html as="b" h={T(it.en)} />: <Html h={T(it.text)} /></> : <Html h={T(it.en)} />}</li>
          ))}
        </ul>
      ))}
      {(sec.cite || []).length > 0 && (
        <div className="cites">📚 {sec.cite.map((c, i) => <span key={i}>{i > 0 && ' · '}<b>{ar ? toArDigits(i + 1) : i + 1}</b> <Html h={ar ? arT(c) : mix(c)} /></span>)}</div>
      )}
    </section>
  );
};

// 📝 The quiz: one question per screen, then the server marks it (retakes allowed, the best mark counts)
const Quiz = ({ id, page, work, setWork, T, ar, child }) => {
  const Q = page.quiz || [];
  const [step, setStep] = useState(-1); // -1 = start, Q.length = send
  const [picked, setPicked] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!Q.length) return null;
  const d = (x) => (ar ? toArDigits(x) : x);
  const L = ar ? { title: 'الاختبار', start: 'ابدأ الاختبار', again: '↺ أعد الاختبار', next: 'التالي', back: 'السابق', send: 'أرسل إجاباتي', tries: 'المحاولات', best: 'أفضل نتيجة', q: (i) => `السؤال ${d(i + 1)} من ${d(Q.length)}`, t: 'صح', f: 'خطأ', right: '✅ صحيح', wrong: '❌ ليس تمامًا', note: 'يمكنك إعادة الاختبار، وتُحسب أفضل نتيجة.' }
    : { title: 'Quiz', start: 'Start the quiz', again: '↺ Take the quiz again', next: 'Next', back: 'Back', send: 'Send my answers', tries: 'Tries', best: 'Best mark', q: (i) => `Question ${i + 1} of ${Q.length}`, t: 'True', f: 'False', right: '✅ Right', wrong: '❌ Not quite', note: 'You can take it again; your best mark counts.' };
  const optsOf = (q) => (q.type === 'true_false' ? [{ id: true, text: L.t }, { id: false, text: L.f }] : q.options);
  const letter = (q, o, i) => (q.type === 'true_false' ? (o.id ? '✓' : '✗') : (ar ? 'أبجدهوز'[i] || i + 1 : o.id));
  const begin = () => { setPicked([]); setResult(null); setStep(0); };
  const send = async () => {
    setBusy(true);
    try {
      const res = await axios.post(`${API_URL}/api/lessons/mine/${id}/quiz`, { answers: picked, child }, auth());
      setResult(res.data);
      setWork({ ...work, quiz: { ...work.quiz, tries: res.data.tries, best: res.data.best, total: res.data.total } });
    } catch (err) { alert(errText(err)); }
    setBusy(false);
  };
  const textOf = (q, v) => (v === null || v === undefined ? '-' : (optsOf(q).find((o) => o.id === v) || {}).text || String(v));
  return (
    <div className="quiz noprint">
      <h2>📝 {L.title}</h2>
      {result ? (
        <>
          <div className="score">{d(result.score)} / {d(result.total)}</div>
          <p style={{ textAlign: 'center' }} className="note">{L.best}: {d(result.best)} / {d(result.total)} · {L.tries}: {d(result.tries)}</p>
          {Q.map((q, i) => {
            const r = result.results[i] || {};
            return (
              <div key={q.id} className={`res ${r.ok ? 'r' : 'w'}`}>
                <div><b>{d(i + 1)}.</b> <Html h={T(q.prompt)} /></div>
                <div>{r.ok ? L.right : L.wrong}: <Html as="b" h={T(textOf(q, r.picked))} />{!r.ok && <> → <Html as="b" h={T(textOf(q, r.right))} /></>}</div>
                {r.explanation && <Html as="div" className="note" h={T(r.explanation)} />}
              </div>
            );
          })}
          <div style={{ textAlign: 'center', marginTop: '10px' }}><button className="btn ghost" onClick={begin}>{L.again}</button></div>
        </>
      ) : step < 0 ? (
        <>
          {work.quiz.tries > 0 && <p className="ok">{L.best}: {d(work.quiz.best)} / {d(work.quiz.total)} · {L.tries}: {d(work.quiz.tries)}</p>}
          <p className="note">{L.note}</p>
          <button className="btn" onClick={begin}>{work.quiz.tries > 0 ? L.again : L.start}</button>
        </>
      ) : (
        <>
          <div className="note">{L.q(step)}</div>
          <Html as="p" className="qp" h={T(Q[step].prompt)} />
          {optsOf(Q[step]).map((o, i) => (
            <button key={String(o.id)} type="button" className={`opt ${picked[step] === o.id ? 'on' : ''}`} onClick={() => { const n = [...picked]; n[step] = o.id; setPicked(n); }}>
              <span className="l">{letter(Q[step], o, i)}</span><Html h={T(o.text)} />
            </button>
          ))}
          <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
            {step > 0 && <button className="btn ghost" onClick={() => setStep(step - 1)}>{L.back}</button>}
            {step < Q.length - 1
              ? <button className="btn" disabled={picked[step] === undefined} onClick={() => setStep(step + 1)}>{L.next}</button>
              : <button className="btn" disabled={busy || Q.some((q, i) => picked[i] === undefined)} onClick={send}>{busy ? '…' : L.send}</button>}
          </div>
        </>
      )}
    </div>
  );
};

// The contacts (Ayman 17 Dec): on screen under the page, in print at the foot of every page
const Footer = ({ L }) => (
  <footer className="foot">
    <span>📞 {L.wa}: <a className="ltr" href={CONTACTS.whatsapp.href} target="_blank" rel="noreferrer">{CONTACTS.whatsapp.text}</a></span>
    <span>🌐 {L.site}: <a className="ltr" href={CONTACTS.site.href} target="_blank" rel="noreferrer">{CONTACTS.site.text}</a></span>
    <span>📷 {L.ig}: <a className="ltr" href={CONTACTS.instagram.href} target="_blank" rel="noreferrer">{CONTACTS.instagram.text}</a></span>
    <span>👍 {L.fb}: <a className="ltr" href={CONTACTS.facebook.href} target="_blank" rel="noreferrer">{CONTACTS.facebook.text}</a></span>
    <span>© Learn With Ayman</span>
  </footer>
);

export default function MyLesson() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const asked = params.get('child') || ''; // 👪 Item 47 step 5: which child of a shared account
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    if (!localStorage.getItem('token')) { navigate('/'); return; }
    let alive = true;
    setData(null); setSaved('');
    axios.get(`${API_URL}/api/lessons/mine/${encodeURIComponent(id)}`, { ...auth(), params: asked ? { child: asked } : {} })
      .then((r) => { if (alive) { setData(r.data); setAnswers(r.data.work?.answers || []); } })
      .catch((e) => { if (alive) setError(errText(e)); });
    return () => { alive = false; };
  }, [id, asked, navigate]);

  if (error) {
    return (
      <div style={{ maxWidth: '820px', margin: '0 auto', padding: '24px 16px' }}>
        <p style={{ color: '#d63031', fontSize: '17px' }}>{error}</p>
        <button onClick={() => navigate('/dashboard')} style={{ padding: '8px 16px' }}>← Back</button>
      </div>
    );
  }
  if (!data) return <div style={{ padding: '24px 16px' }}>Loading the lesson…</div>;

  // 👪 Item 47 step 5: brothers and sisters in one account: the name first, because each child has their own quiz and answers
  if (!data.page) {
    return (
      <div style={{ maxWidth: '560px', margin: '0 auto', padding: '40px 16px', textAlign: 'center' }}>
        <h1 style={{ fontSize: '24px', color: '#1A4D2E' }}>{data.title?.en}</h1>
        <p style={{ fontSize: '19px' }}>Who is reading? Tap your name.</p>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center', marginBottom: '26px' }}>
          {data.children.map((c) => <button key={c.id} onClick={() => setParams({ child: c.id }, { replace: true })} style={{ background: '#1A4D2E', color: '#fff', border: 'none', borderRadius: '10px', padding: '16px 30px', fontSize: '19px', fontWeight: 'bold', cursor: 'pointer' }}>{c.name}</button>)}
        </div>
        <button onClick={() => navigate('/dashboard')} style={{ padding: '8px 16px' }}>← My dashboard</button>
      </div>
    );
  }

  const { page, work, child } = data;
  const me = (data.children || []).length > 1 && data.children.find((c) => c.id === child);
  const setWork = (w) => setData((old) => ({ ...old, work: w }));
  const ar = page.lang === 'ar';
  const T = (x) => cn(quotes(ar ? arT(x) : mix(x)), ar ? 'ar' : 'en');
  const d = (x) => (ar ? toArDigits(x) : x);
  const sentOn = new Date(work.sentAt).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const discussed = !!work.discussedAt;
  const L = ar
    ? { back: '→ لوحتي', print: '🖨️ اطبع / احفظ PDF', level: 'المستوى', sent: 'أُرسل في', discuss: 'أسئلة النقاش', dnote: 'اكتب إجابتك بأسلوبك. سيناقشها معك معلمك في الحصة القادمة.', send: 'أرسل إلى معلمي', update: 'حدّث إجاباتي', sentOk: 'أُرسلت إلى معلمك ✓', discussedOk: 'ناقشها معك معلمك في الحصة ✓', comment: 'تعليق المعلم', model: 'الإجابة النموذجية', yours: 'إجابتك', hw: 'الواجب', min: 'دقيقة', wa: 'واتساب', site: 'الموقع', ig: 'إنستغرام', fb: 'فيسبوك' }
    : { back: '← My dashboard', print: '🖨️ Print / Save as PDF', level: 'Level', sent: 'Sent on', discuss: 'Discussion questions', dnote: 'Write your answer in your own words. Your teacher will go over it with you in the next class.', send: 'Send to my teacher', update: 'Update my answers', sentOk: 'Sent to your teacher ✓', discussedOk: 'Your teacher went over it with you in class ✓', comment: "Teacher's comment", model: 'Model answer', yours: 'Your answer', hw: 'Homework', min: 'min', wa: 'WhatsApp', site: 'Website', ig: 'Instagram', fb: 'Facebook' };

  const saveAnswers = async () => {
    setSaving(true); setSaved('');
    try {
      const res = await axios.put(`${API_URL}/api/lessons/mine/${id}/answers`, { answers, child }, auth());
      setWork({ ...work, ...res.data.work });
      setSaved(L.sentOk);
    } catch (err) { setSaved(errText(err)); }
    setSaving(false);
  };
  const W = page.homework;
  const titleMain = ar ? (page.title.ar || page.title.en) : page.title.en;

  return (
    <div className={`lp ${ar ? 'rtl' : ''}`} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'} onCopy={stopCopy} onCut={stopCopy} onContextMenu={stopCopy} onDragStart={stopCopy}>
      <style>{CSS}</style>
      <div className="wmark" aria-hidden="true" style={{ backgroundImage: wmTile() }}><div className="wlogo" /></div>
      <div className="bar noprint">
        <button onClick={() => navigate('/dashboard')} style={{ background: '#dfe6e9', color: '#2d3436' }}>{L.back}</button>
        {me && <button onClick={() => setParams({}, { replace: true })} style={{ background: '#fff', color: '#1A4D2E', border: '1px solid #1A4D2E' }}>👤 {me.name} · {ar ? 'تغيير' : 'change'}</button>}
        <button onClick={() => window.print()} style={{ background: '#1A4D2E', color: '#fff', marginInlineStart: 'auto' }}>{L.print}</button>
      </div>
      <table className="ptable"><tbody><tr><td>
      <article className="sheet">
        <div className="head">
          <img src="/brand/lwa-logo-watermark.png" alt="Learn With Ayman" draggable="false" />
          <div>
            <h1>{titleMain} {!ar && page.title.ar && <span className="ttl-ar">· {page.title.ar}</span>}</h1>
            <div className="sub">{L.level}: {page.levelLabel} · {L.sent} {sentOn}{work.teacherName ? ` · ${work.teacherName}` : ''}</div>
          </div>
        </div>

        {page.sections.map((sec, i) => <Section key={i} sec={sec} page={page} T={T} />)}

        {page.discuss.length > 0 && (
          <section>
            <h2><span className="ic">💬</span>{L.discuss}</h2>
            <p className="note noprint">{discussed ? L.discussedOk : L.dnote}</p>
            {discussed && work.comment && <div className="comment"><b>{L.comment}:</b> {work.comment}</div>}
            {page.discuss.map((q, i) => {
              const mine = (answers[i] || '').trim();
              return (
                <div key={i} className={`dq ${mine ? 'has' : ''}`}>
                  <Html as="div" className="q" h={`${d(i + 1)}. ${T(q)}`} />
                  {discussed
                    ? <div className="mine"><b>{L.yours}:</b> {mine || '-'}</div>
                    : <textarea className="noprint" value={answers[i] || ''} maxLength={3000} onChange={(e) => { const n = [...answers]; n[i] = e.target.value; setAnswers(n); setSaved(''); }} />}
                  {!discussed && mine && <div className="mine printonly">{mine}</div>}
                  <div className="lines" />
                  {discussed && work.modelAnswers[i] && <div className="model"><b>{L.model}:</b> <Html h={T(work.modelAnswers[i])} /></div>}
                </div>
              );
            })}
            {!discussed && (
              <div className="noprint" style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <button className="btn" disabled={saving || !answers.some((a) => (a || '').trim())} onClick={saveAnswers}>{saving ? '…' : work.answeredAt ? L.update : L.send}</button>
                {(saved || (work.answeredAt && L.sentOk)) && <span className={saved && saved !== L.sentOk ? '' : 'ok'} style={saved && saved !== L.sentOk ? { color: '#d63031' } : {}}>{saved || L.sentOk}</span>}
              </div>
            )}
          </section>
        )}

        {W && (
          <section>
            <h2><span className="ic">📌</span>{L.hw}</h2>
            <div className="hw">
              <Html as="b" h={T(W.title)} />{W.estimatedMinutes ? <span className="note"> · ⏱ {d(W.estimatedMinutes)} {L.min}</span> : null}
              <ol>{W.steps.map((x, i) => <Html key={i} as="li" h={T(x)} />)}</ol>
              {W.parentNote && <Html as="p" className="note" h={`👪 ${T(W.parentNote)}`} />}
            </div>
          </section>
        )}

        <Quiz id={id} page={page} work={work} setWork={setWork} T={T} ar={ar} child={child} />
        {/* 📥 Item 47 step 5: hand in the homework of this lesson (only when the new system is on) */}
        {data.homework && (
          <section className="noprint">
            <h2><span className="ic">📥</span>{ar ? 'سلّم الواجب' : 'Hand in your homework'}</h2>
            <HandIn h={data.homework} onChange={(x) => setData((old) => ({ ...old, homework: x }))} open ar={ar} quizDone={!page.quiz.length || work.quiz.tries > 0} />
          </section>
        )}
      </article>
      </td></tr></tbody>
        <tfoot><tr><td><Footer L={L} /></td></tr></tfoot>
      </table>
      <div className="noprint"><Footer L={L} /></div>
    </div>
  );
}
