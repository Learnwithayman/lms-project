import React, { useEffect, useRef, useState } from 'react';

// 📚 ITEM 19 B (14 Dec 2026): one lesson's SLIDES (in class) and TEACHER GUIDE, drawn from the lesson file
// (format lwa-2.0-pilot) exactly like the approved Al-Asr pilot preview. Qur'an text uses the KFGQPC Uthmani font
// (client/public/fonts). The lesson content comes only from lessons Claude loaded after the Qur'an text check.
const CSS = `
@font-face { font-family:'UthmanicHafs'; src:url('/fonts/UthmanicHafs1-Ver09_2.otf') format('opentype'); font-display:swap; }
.lwa-lesson { --green:#1A4D2E; --blue:#2980B9; --orange:#D35400; --purple:#8E44AD; --teal:#16A085; --red:#C0392B;
  --green-l:#eef5f0; --blue-l:#eff6fb; --orange-l:#fcf1eb; --purple-l:#f6eff8; --teal-l:#e8f6f3; --red-l:#fbeceb;
  --pill:#fff3cd; --ink:#2b2b2b; --muted:#6b6b6b; color:var(--ink); line-height:1.6; font-family:'Segoe UI',Tahoma,Verdana,sans-serif; }
.lwa-lesson * { box-sizing:border-box; }
.lwa-lesson .ar { font-family:'Traditional Arabic','Amiri','Scheherazade New','Arabic Typesetting',serif; direction:rtl; unicode-bidi:isolate; }
.lwa-lesson .qr { font-family:'UthmanicHafs',serif; direction:rtl; unicode-bidi:isolate; color:var(--green); font-weight:normal; }
.lwa-lesson .rtl { direction:rtl; text-align:right; font-family:'Segoe UI',Tahoma,sans-serif; }
.lwa-lesson .rtl .en-in { direction:ltr; unicode-bidi:isolate; font-style:italic; color:#1b5e7a; }
.lwa-lesson p .qr, .lwa-lesson b .qr, .lwa-lesson .t .qr, .lwa-lesson td .qr, .lwa-lesson li .qr, .lwa-lesson .tnote .qr { font-size:1.35em; line-height:1.3; }
.lwa-lesson .stage-wrap { background:#f4f5f2; border-radius:14px; }
.lwa-lesson .stage-wrap:fullscreen { padding:2vh 3vw; overflow:auto; display:flex; flex-direction:column; justify-content:center; }
.lwa-lesson .stage { background:#fff; border-radius:14px; box-shadow:0 8px 28px rgba(0,0,0,.07); min-height:min(560px, 56vw); position:relative; display:flex; flex-direction:column; }
.lwa-lesson .stage-wrap:fullscreen .stage { min-height:82vh; }
.lwa-lesson .slide { flex:1; padding:34px 46px 26px; display:flex; flex-direction:column; border-top:10px solid var(--c); border-radius:14px; }
.lwa-lesson .slide h2 { color:var(--c); margin:0 0 6px; font-size:30px; }
.lwa-lesson .slide .tag { font-size:12px; letter-spacing:.06em; text-transform:uppercase; color:var(--muted); margin-bottom:4px; }
.lwa-lesson .slide p { font-size:21px; margin:8px 0; }
.lwa-lesson .slide.cover { justify-content:center; align-items:center; text-align:center; background:linear-gradient(160deg,var(--cl),#fff 70%); }
.lwa-lesson .slide.cover h2 { font-size:38px; }
.lwa-lesson .slide.cover .big-ar { font-size:64px; color:var(--c); margin:6px 0 10px; }
.lwa-lesson .slide .icon { font-size:46px; line-height:1; margin-bottom:6px; }
.lwa-lesson .big-ar { font-size:44px; color:var(--green); text-align:center; margin:6px 0 12px; }
.lwa-lesson .ayahs { margin:10px 0; }
.lwa-lesson .ayah { display:flex; flex-direction:column; align-items:center; margin:10px 0 14px; }
.lwa-lesson .ayah .qr { font-size:44px; text-align:center; line-height:1.7; }
.lwa-lesson .big-qr { font-size:46px; text-align:center; margin:6px 0 12px; line-height:1.7; }
.lwa-lesson .ayah .en { font-size:18px; color:var(--muted); font-style:italic; }
.lwa-lesson .grid { display:grid; gap:12px; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); margin-top:10px; }
.lwa-lesson .card { background:var(--cl); border-left:5px solid var(--c); border-radius:0 10px 10px 0; padding:12px 14px; }
.lwa-lesson .card .ci { font-size:28px; }
.lwa-lesson .card .car { font-size:28px; color:var(--green); display:block; margin:2px 0; }
.lwa-lesson .card b { display:block; font-size:18px; }
.lwa-lesson .card span.t { font-size:15px; color:#444; }
.lwa-lesson .words .card { text-align:center; border-left:0; border-bottom:5px solid var(--c); border-radius:10px; }
.lwa-lesson .words .card .car { font-size:34px; }
.lwa-lesson .card .car.qr { font-size:30px; line-height:1.6; }
.lwa-lesson .words .card .car.qr { font-size:36px; }
.lwa-lesson .figs { display:flex; gap:14px; flex-wrap:wrap; justify-content:center; margin:10px 0 4px; }
.lwa-lesson .fig { flex:1 1 300px; max-width:100%; margin:0; text-align:center; }
.lwa-lesson .fig svg, .lwa-lesson .fig img { width:100%; height:auto; display:block; border-radius:12px; }
.lwa-lesson .stage .fig img { width:auto; max-width:100%; max-height:48vh; margin:0 auto; }
.lwa-lesson .fig figcaption { font-size:14px; color:var(--muted); margin-top:4px; }
.lwa-lesson .roots .card .ci { font-family:'Traditional Arabic','Amiri',serif; font-size:26px; color:var(--purple); direction:rtl; display:block; }
.lwa-lesson .grid.list { grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); }
.lwa-lesson p .ar, .lwa-lesson b .ar, .lwa-lesson .t .ar, .lwa-lesson td .ar, .lwa-lesson li .ar, .lwa-lesson .tnote .ar { font-size:1.45em; line-height:1.2; color:var(--green); }
.lwa-lesson .list .card { display:flex; gap:12px; align-items:flex-start; }
.lwa-lesson .list .card .ci { min-width:38px; text-align:center; }
.lwa-lesson .roadmap .card .ci { background:var(--c); color:#fff; border-radius:50%; width:34px; height:34px; min-width:34px; font-size:16px; line-height:34px; font-weight:700; }
.lwa-lesson .nav { display:flex; align-items:center; justify-content:space-between; margin:12px 2px; gap:10px; flex-wrap:wrap; }
.lwa-lesson .btn { border:0; background:var(--green); color:#fff; padding:9px 18px; border-radius:8px; font:inherit; cursor:pointer; }
.lwa-lesson .btn:disabled { opacity:.35; cursor:default; transform:none; box-shadow:none; }
.lwa-lesson .btn.ghost { background:#fff; color:var(--green); border:1px solid var(--green); }
.lwa-lesson .tnote { background:#fff; border:1px dashed var(--teal); border-radius:10px; padding:10px 14px; font-size:15px; }
.lwa-lesson .tnote b { color:var(--teal); }
.lwa-lesson .dots { display:flex; gap:5px; flex-wrap:wrap; }
.lwa-lesson .dots i { width:9px; height:9px; border-radius:50%; background:#ccc; cursor:pointer; }
.lwa-lesson .dots i.on { background:var(--green); }
.lwa-lesson .seg { display:inline-flex; background:var(--green-l); border-radius:8px; padding:3px; gap:2px; }
.lwa-lesson .seg button { border:0; background:transparent; color:var(--green); padding:6px 12px; border-radius:6px; font:inherit; font-size:14px; }
.lwa-lesson .seg button.on { background:var(--green); color:#fff; font-weight:600; }
.lwa-lesson .page { background:#fff; border-radius:14px; box-shadow:0 8px 28px rgba(0,0,0,.06); padding:30px 38px; }
.lwa-lesson table { border-collapse:collapse; width:100%; margin:8px 0 16px; border-radius:0; box-shadow:none; overflow:visible; }
.lwa-lesson td, .lwa-lesson th { border-bottom:1px solid #e6e6e6; text-align:left; padding:8px; vertical-align:top; background:none; color:inherit; }
.lwa-lesson th { color:var(--muted); font-weight:600; font-size:14px; }
.lwa-lesson tr:hover { background:none; }
.lwa-lesson .g h3 { color:var(--green); margin-top:22px; }
.lwa-lesson .rtl td, .lwa-lesson .rtl th { text-align:right; }
.lwa-lesson .g.rtl ul { padding-right:22px; padding-left:0; }
.lwa-lesson .check li { margin:6px 0; }
.lwa-lesson .lang-ar .slide { font-family:'Segoe UI',Tahoma,'Traditional Arabic',sans-serif; text-align:right; }
.lwa-lesson .lang-ar .slide.cover { text-align:center; }
.lwa-lesson .lang-ar .slide h2 { font-size:32px; }
.lwa-lesson .lang-ar .slide p { font-size:24px; line-height:1.8; }
.lwa-lesson .lang-ar .slide .tag { letter-spacing:0; font-size:14px; }
.lwa-lesson .lang-ar .card { border-left:0; border-right:5px solid var(--c); border-radius:10px 0 0 10px; }
.lwa-lesson .lang-ar .words .card { border-right:0; border-bottom:5px solid var(--c); border-radius:10px; }
.lwa-lesson .lang-ar .card b { font-size:20px; }
.lwa-lesson .lang-ar .card span.t { font-size:17px; }
/* 🔒 Item 19 B4: protection: watermark, copyright line, no select / save / print */
.lwa-lesson { -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; }
.lwa-lesson img, .lwa-lesson svg { -webkit-user-drag:none; user-select:none; }
.lwa-lesson img { pointer-events:none; }
.lwa-lesson .stage-wrap, .lwa-lesson .page { position:relative; }
.lwa-lesson .wm { position:absolute; inset:0; pointer-events:none; z-index:20; border-radius:14px; overflow:hidden; }
.lwa-lesson .wm .logo { position:absolute; inset:0; background:url(/brand/lwa-logo-watermark.png) center / min(48%, 420px) no-repeat; opacity:.09; }
.lwa-lesson .wm .names { position:absolute; inset:0; background-repeat:repeat; }
.lwa-lesson .copyright { text-align:center; font-size:12px; color:var(--muted); padding:4px 0 0; direction:ltr; }
@media print { body { display:none !important; } }
@media (max-width:700px) {
  .lwa-lesson .stage { min-height:70vh; }
  .lwa-lesson .slide { padding:24px 20px; }
  .lwa-lesson .page { padding:20px; }
}`;

const COLORS = { green: ['--green', '--green-l'], blue: ['--blue', '--blue-l'], orange: ['--orange', '--orange-l'],
  purple: ['--purple', '--purple-l'], teal: ['--teal', '--teal-l'], red: ['--red', '--red-l'] };
const STAGES = { 1: 'Stage 1 · Hook & roadmap', 2: 'Stage 2 · Core explanation', 3: 'Stage 3 · Roots & precision',
  4: 'Stage 4 · Lessons we learn', 5: 'Stage 5 · Action plan', 6: 'Stage 6 · Assessment' };
const STAGES_AR = { 1: 'المرحلة ١ · التمهيد وخريطة الدرس', 2: 'المرحلة ٢ · الشرح', 3: 'المرحلة ٣ · الجذور والدقّة',
  4: 'المرحلة ٤ · الدروس المستفادة', 5: 'المرحلة ٥ · خطة العمل', 6: 'المرحلة ٦ · التقييم' };
// 🌐 15 Dec: the Arabic copy of a version (versions.<v>.ar), laid over the English in the same order.
// The Qur'an text, the pictures and the teacher notes are shared; an Arabic diagram replaces the English one.
const toArabic = (V) => ({ ...V, label: V.ar.label || V.label, slides: V.slides.map((s, i) => {
  const a = V.ar.slides[i] || {};
  return { ...s, titleEn: a.title || s.titleEn, body: a.body || s.body,
    items: s.items && s.items.map((it, j) => ({ ...it, ...((a.items || [])[j] || {}) })),
    figures: s.figures && s.figures.map((f, j) => ({ ...f, ...((a.figures || [])[j] || {}) })) };
}) });

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// wrap Arabic runs inside English text so they get the Arabic font and direction
const mixPlain = (s) => esc(s).replace(/([؀-ۿً-ْٰـ][؀-ۿً-ْٰـ\s·-]*[؀-ۿً-ْٰـ]|[؀-ۿ])/g, '<span class="ar">$1</span>');
const QSPLIT = /(﴿[^﴾]*﴾)/;
const mix = (s) => String(s == null ? '' : s).split(QSPLIT).map((p) => (p.startsWith('﴿') ? `<span class="qr">${esc(p)}</span>` : mixPlain(p))).join('');
// Arabic text for teachers: English phrases inside are kept left-to-right
const EN_RUN = /([A-Za-z][A-Za-z0-9 ,'’!?.·\-✋()/=]*[A-Za-z0-9!?.)]|[A-Za-z])/;
const arT = (s) => String(s == null ? '' : s).split(QSPLIT).map((p) => (p.startsWith('﴿') ? `<span class="qr">${esc(p)}</span>`
  : p.split(EN_RUN).map((x, i) => (i % 2 ? `<span class="en-in">${esc(x)}</span>` : esc(x))).join(''))).join('');
const toArDigits = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

const figsHTML = (s, imgUrl) => '<div class="figs">' + s.figures.map((f) => `<figure class="fig">${f.svg ? f.svg
  : `<img src="${esc(imgUrl(f.image))}" alt="${esc(f.alt)}">`}${f.caption ? `<figcaption>${mix(f.caption)}</figcaption>` : ''}</figure>`).join('') + '</div>';

const slideHTML = (L, ver, s, imgUrl, lang) => {
  const T = lang === 'ar' ? arT : mix; // Arabic slides: Arabic text, any English kept left-to-right
  const [c, cl] = COLORS[s.color] || COLORS.green;
  let h = `<section class="slide ${esc(s.layout)}" style="--c:var(${c});--cl:var(${cl})">`;
  // 16 Dec: any level whose slides have stages (Intermediate and Advanced) shows the stage tag
  if (s.stage) h += `<div class="tag">${(lang === 'ar' ? STAGES_AR : STAGES)[s.stage] || ''}</div>`;
  if (s.icon && s.layout !== 'cover') h += `<div class="icon">${esc(s.icon)}</div>`;
  if (s.layout === 'cover') {
    h += `<div class="ar big-ar">${esc(s.titleAr)}</div><h2>${esc(s.titleEn)}</h2>`;
    (s.body || []).forEach((p) => { h += `<p>${T(p)}</p>`; });
    return h + '</section>';
  }
  h += `<h2>${esc(s.titleEn)}</h2>`;
  if (s.quran) h += `<div class="qr big-qr">${esc(s.quran)}</div>`;
  if (s.showAyahs && L.surah) {
    h += '<div class="ayahs">';
    L.surah.ayahs.forEach((a) => { h += `<div class="ayah"><div class="qr">${esc(a.qr)}&nbsp;${toArDigits(a.n)}</div>${lang === 'ar' ? '' : `<div class="en">${esc(a.en)}</div>`}</div>`; });
    h += '</div>';
  }
  if (s.figures && s.figures.length && s.figuresFirst) h += figsHTML(s, imgUrl);
  (s.body || []).forEach((p) => { h += `<p>${T(p)}</p>`; });
  if (s.figures && s.figures.length && !s.figuresFirst) h += figsHTML(s, imgUrl);
  if (s.items) {
    const kind = s.layout === 'words' ? 'words' : s.layout === 'roots' ? 'roots' : s.layout === 'roadmap' ? 'list roadmap'
      : ['action', 'recap', 'diamonds', 'recitation'].includes(s.layout) ? 'list' : '';
    h += `<div class="grid ${kind}">`;
    s.items.forEach((it) => {
      const top = it.qr ? `<span class="car qr">${esc(it.qr)}</span>` : it.ar ? `<span class="car ar">${esc(it.ar)}</span>` : '';
      const txt = `<b>${T(it.en)}</b>${it.text ? `<span class="t">${T(it.text)}</span>` : ''}`;
      h += kind.startsWith('list')
        ? `<div class="card"><div class="ci">${esc(it.icon)}</div><div>${top}${txt}</div></div>`
        : `<div class="card"><span class="ci">${esc(it.icon)}</span>${top}${txt}</div>`;
    });
    h += '</div>';
  }
  return h + '</section>';
};

const guideHTML = (L, ver, guideLen, status) => {
  const V = L.versions[ver]; const G = V.teacherGuide || {};
  const steps = (guideLen === 30 ? G.steps30Min : G.steps60Min) || [];
  const sum = steps.reduce((a, s) => a + (s.minutes || 0), 0);
  const shortQs = (V.quiz || []).filter((q) => q.type === 'short_answer');
  return `<p><b>الهدف:</b> ${arT(G.goal)}</p>
    <table class="rtl"><tr><th>#</th><th>الجزء</th><th>الدقائق</th></tr>${steps.map((s, i) => `<tr><td>${i + 1}</td><td>${arT(s.phase)}</td><td>${esc(s.minutes)}</td></tr>`).join('')}<tr><td></td><td><b>المجموع</b></td><td><b>${sum}</b></td></tr></table>
    ${(G.commonMistakes || []).length ? `<h3>أخطاء شائعة</h3><table class="rtl"><tr><th>الخطأ</th><th>كيف نصحّحه</th></tr>${G.commonMistakes.map((m) => `<tr><td>${arT(m.mistake)}</td><td>${arT(m.fix)}</td></tr>`).join('')}</table>` : ''}
    ${G.ages9to12 ? `<h3>للأعمار 9-12</h3><p>${arT(G.ages9to12)}</p>` : ''}
    <h3>ملاحظات المعلم شريحةً شريحة</h3><table class="rtl"><tr><th>الشريحة</th><th>الملاحظة</th></tr>${V.slides.map((s, i) => `<tr><td>${i + 1}. <span class="en-in">${esc(s.titleEn)}</span></td><td>${arT(s.teacherNote)}</td></tr>`).join('')}</table>
    ${shortQs.length ? `<h3>الإجابات النموذجية للأسئلة المقالية (للمعلم عند التصحيح)</h3><table class="rtl"><tr><th>السؤال</th><th>الإجابة النموذجية</th></tr>${shortQs.map((q) => `<tr><td dir="ltr" style="text-align:left">${mix(q.prompt)}</td><td dir="ltr" style="text-align:left">${mix(q.modelAnswer)}</td></tr>`).join('')}</table>` : ''}
    ${G.tipsEnglishSpeakers ? `<h3>نصائح لتدريس الطلاب الناطقين بالإنجليزية (اختيارية)</h3><ul>${G.tipsEnglishSpeakers.map((x) => `<li>${arT(x)}</li>`).join('')}</ul>` : ''}
    ${(L.reviewChecklist || []).length ? `<h3>قبل نشر الدرس: قائمة المراجعة (أيمن)</h3><ul class="check">${L.reviewChecklist.map((c) => `<li>☐ ${arT(c)}</li>`).join('')}</ul>` : ''}
    <p style="color:var(--muted);font-size:14px">الحالة: ${status === 'checked' ? 'تمت المراجعة ✅' : 'مسودة (يراها المدير فقط)'}</p>`;
};

// 🔒 Item 19 B4: the watermark: the logo (faint) + "name · date · Learn With Ayman" repeated across the slide
const wmTile = (name) => {
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const text = esc(`${name || 'Learn With Ayman'} · ${date} · Learn With Ayman`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240"><text x="210" y="125" text-anchor="middle" transform="rotate(-22 210 120)" font-family="Segoe UI, Tahoma, sans-serif" font-size="17" fill="#1A4D2E" fill-opacity="0.17">${text}</text></svg>`;
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
};
const Watermark = ({ name }) => (
  <div className="wm" aria-hidden="true">
    <div className="logo" />
    <div className="names" style={{ backgroundImage: wmTile(name) }} />
  </div>
);
const stopCopy = (e) => e.preventDefault();

export default function LessonViewer({ lesson, imgUrl, watermark }) {
  const L = lesson.data;
  const verKeys = Object.keys(L.versions || {});
  const [ver, setVer] = useState(verKeys[0]);
  const [view, setView] = useState('slides');
  const [idx, setIdx] = useState(0);
  const [showNote, setShowNote] = useState(true);
  const [guideLen, setGuideLen] = useState(30);
  const [lang, setLang] = useState('en'); // 🌐 15 Dec: English / العربية (lessons that have an Arabic copy)
  const wrapRef = useRef(null);
  const anyAr = verKeys.some((k) => L.versions[k].ar);
  const ar = lang === 'ar' && !!L.versions[ver].ar;
  const V = ar ? toArabic(L.versions[ver]) : L.versions[ver];
  const n = V.slides.length;
  const s = V.slides[Math.min(idx, n - 1)];

  useEffect(() => {
    const onKey = (e) => {
      // 🔒 Item 19 B4: no save / print / copy shortcuts on a lesson page
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'c', 'x', 'a', 'u'].includes(String(e.key).toLowerCase())) { e.preventDefault(); return; }
      if (view !== 'slides') return;
      const fwd = ar ? 'ArrowLeft' : 'ArrowRight'; // Arabic slides read right to left
      if (e.key === fwd) setIdx((i) => Math.min(i + 1, n - 1));
      if (e.key === (ar ? 'ArrowRight' : 'ArrowLeft')) setIdx((i) => Math.max(i - 1, 0));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [view, n, ar]);

  const fullScreen = () => {
    const el = wrapRef.current;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el && el.requestFullscreen) el.requestFullscreen();
  };

  return (
    <div className="lwa-lesson" onContextMenu={stopCopy} onCopy={stopCopy} onCut={stopCopy} onDragStart={stopCopy}>
      <style>{CSS}</style>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 16px', alignItems: 'center', marginBottom: '14px' }}>
        <div className="seg">
          {verKeys.map((k) => <button key={k} className={k === ver ? 'on' : ''} onClick={() => { setVer(k); setIdx(0); }}>{L.versions[k].label}</button>)}
        </div>
        {anyAr && (
          <div className="seg">
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button>
            <button className={lang === 'ar' ? 'on' : ''} onClick={() => setLang('ar')} style={{ fontFamily: "'Segoe UI',Tahoma,sans-serif" }}>العربية</button>
          </div>
        )}
        <div className="seg">
          <button className={view === 'slides' ? 'on' : ''} onClick={() => setView('slides')}>🖥️ Slides</button>
          <button className={view === 'guide' ? 'on' : ''} onClick={() => setView('guide')}>📋 Teacher guide</button>
        </div>
        {V.estimatedMinutes ? <span style={{ color: 'var(--muted)', fontSize: '14px' }}>about {V.estimatedMinutes} min</span> : null}
      </div>

      {view === 'slides' ? (
        <>
          {lang === 'ar' && !ar && <p style={{ color: '#d35400', fontSize: '14px', margin: '0 0 8px' }}>This version has no Arabic copy yet: showing English.</p>}
          <div ref={wrapRef} className={'stage-wrap' + (ar ? ' lang-ar' : '')} dir={ar ? 'rtl' : 'ltr'}>
            <div className="stage" dangerouslySetInnerHTML={{ __html: slideHTML(L, ver, s, imgUrl, ar ? 'ar' : 'en') }} />
            <Watermark name={watermark} />
            <div className="copyright">© Learn With Ayman · for our students only</div>
            <div className="nav">
              <button className="btn" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>{ar ? '→ السابق' : '◀ Back'}</button>
              <div className="dots">{V.slides.map((_, i) => <i key={i} className={i === idx ? 'on' : ''} onClick={() => setIdx(i)} />)}</div>
              <span>{ar ? `${toArDigits(idx + 1)} من ${toArDigits(n)}` : `${idx + 1} / ${n}`}</span>
              <button className="btn ghost" onClick={fullScreen}>{ar ? '⛶ ملء الشاشة' : '⛶ Full screen'}</button>
              <button className="btn" disabled={idx === n - 1} onClick={() => setIdx(idx + 1)}>{ar ? 'التالي ←' : 'Next ▶'}</button>
            </div>
          </div>
          <div style={{ marginTop: '6px' }}>
            <button className="btn ghost" onClick={() => setShowNote(!showNote)}>{showNote ? '🙈 Hide teacher notes' : '👁️ Show teacher notes'}</button>
            <span style={{ color: 'var(--muted)', fontSize: '13px', marginLeft: '10px' }}>Tip: share only the slides window, or use Full screen, so the student never sees your notes.</span>
          </div>
          {showNote && s.teacherNote && (
            <div className="tnote rtl" style={{ marginTop: '10px' }} dangerouslySetInnerHTML={{ __html: `<b>ملاحظة للمعلم (يراها المعلم فقط):</b> ${arT(s.teacherNote)}` }} />
          )}
        </>
      ) : (
        <div className="page g rtl">
          <h2 style={{ color: 'var(--green)', marginTop: 0 }}>دليل المعلم · <span className="en-in">{L.versions[ver].label}</span></h2>
          <div className="seg" style={{ marginBottom: '6px' }}>
            <button className={guideLen === 30 ? 'on' : ''} onClick={() => setGuideLen(30)}>30 دقيقة</button>
            <button className={guideLen === 60 ? 'on' : ''} onClick={() => setGuideLen(60)}>60 دقيقة</button>
          </div>
          <div dangerouslySetInnerHTML={{ __html: guideHTML(L, ver, guideLen, lesson.status) }} />
          <Watermark name={watermark} />
          <div className="copyright">© Learn With Ayman · for our students only</div>
        </div>
      )}
    </div>
  );
}
