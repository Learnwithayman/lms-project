import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

// 📚 ITEM 19 B (14 Dec 2026): one lesson's SLIDES (in class) and TEACHER GUIDE, drawn from the lesson file
// (format lwa-2.0-pilot) exactly like the approved Al-Asr pilot preview. Qur'an text uses the KFGQPC Uthmani font
// (client/public/fonts). The lesson content comes only from lessons Claude loaded after the Qur'an text check.
// 🎨 16 Dec (Ayman: "the design is very poor… it appears empty in full screen"): new slide design. Every slide
// grows its text to fill the screen (fitSlide), a header strip (lesson · level · slide number), a star pattern,
// points as coloured blocks, scholars' «quotes» stand out, discussion questions appear one by one, and a new
// "Quiz & homework" tab runs the lesson's quiz in class (nothing is saved yet: saving is phase C).
const CSS = `
@font-face { font-family:'UthmanicHafs'; src:url('/fonts/UthmanicHafs1-Ver09_2.otf') format('opentype'); font-display:swap; }
.lwa-lesson { --green:#1A4D2E; --blue:#2980B9; --orange:#D35400; --purple:#8E44AD; --teal:#16A085; --red:#C0392B;
  --green-l:#eef5f0; --blue-l:#eff6fb; --orange-l:#fcf1eb; --purple-l:#f6eff8; --teal-l:#e8f6f3; --red-l:#fbeceb;
  --gold:#C9A227; --pill:#fff3cd; --ink:#2b2b2b; --muted:#6b6b6b; color:var(--ink); line-height:1.6; font-family:'Segoe UI',Tahoma,Verdana,sans-serif; }
.lwa-lesson * { box-sizing:border-box; }
.lwa-lesson .ar { font-family:'Traditional Arabic','Amiri','Scheherazade New','Arabic Typesetting',serif; direction:rtl; unicode-bidi:isolate; }
.lwa-lesson .qr { font-family:'UthmanicHafs',serif; direction:rtl; unicode-bidi:isolate; color:var(--green); font-weight:normal; }
.lwa-lesson .rtl { direction:rtl; text-align:right; font-family:'Segoe UI',Tahoma,sans-serif; }
.lwa-lesson .rtl .en-in { direction:ltr; unicode-bidi:isolate; font-style:italic; color:#1b5e7a; }
.lwa-lesson p .qr, .lwa-lesson b .qr, .lwa-lesson .t .qr, .lwa-lesson td .qr, .lwa-lesson li .qr, .lwa-lesson .tnote .qr, .lwa-lesson .opt .qr, .lwa-lesson .qp .qr, .lwa-lesson .dq .qr { font-size:1.35em; line-height:1.3; }
.lwa-lesson .stage-wrap { background:#f4f5f2; border-radius:14px; }
.lwa-lesson .stage-wrap:fullscreen { padding:1.5vh 2vw; display:flex; flex-direction:column; }
/* the stage has a fixed height; fitSlide() picks the biggest text size that still fits it */
.lwa-lesson .stage { background:#fff; border-radius:14px; box-shadow:0 8px 28px rgba(0,0,0,.07); height:min(600px, 62vw); position:relative; display:flex; flex-direction:column; overflow:hidden; }
.lwa-lesson .stage-wrap:fullscreen .stage { flex:1 1 0; height:auto; min-height:0; }
.lwa-lesson .slide { flex:1; min-height:0; padding:.9em 2.2em 1.2em; display:flex; flex-direction:column; border-top:.55em solid var(--c); border-radius:14px; position:relative; overflow:hidden; font-size:16px;
  background:radial-gradient(ellipse at 100% 0%, var(--cl), #fff 55%); }
/* star pattern (two squares, one turned: an eight-point star), in the slide's own colour */
.lwa-lesson .slide::after { content:''; position:absolute; width:15em; height:15em; inset-inline-end:-4em; bottom:-4em; background:var(--c); opacity:.07; pointer-events:none;
  -webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cg fill='none' stroke='black' stroke-width='3'%3E%3Crect x='20' y='20' width='60' height='60'/%3E%3Crect x='20' y='20' width='60' height='60' transform='rotate(45 50 50)'/%3E%3Ccircle cx='50' cy='50' r='16'/%3E%3Ccircle cx='50' cy='50' r='46'/%3E%3C/g%3E%3C/svg%3E") center / contain no-repeat;
  mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cg fill='none' stroke='black' stroke-width='3'%3E%3Crect x='20' y='20' width='60' height='60'/%3E%3Crect x='20' y='20' width='60' height='60' transform='rotate(45 50 50)'/%3E%3Ccircle cx='50' cy='50' r='16'/%3E%3Ccircle cx='50' cy='50' r='46'/%3E%3C/g%3E%3C/svg%3E") center / contain no-repeat; }
.lwa-lesson .slide.cover::before { content:''; position:absolute; width:13em; height:13em; inset-inline-start:-4em; top:-4em; background:var(--gold); opacity:.12; pointer-events:none;
  -webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cg fill='none' stroke='black' stroke-width='3'%3E%3Crect x='20' y='20' width='60' height='60'/%3E%3Crect x='20' y='20' width='60' height='60' transform='rotate(45 50 50)'/%3E%3Ccircle cx='50' cy='50' r='16'/%3E%3C/g%3E%3C/svg%3E") center / contain no-repeat;
  mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cg fill='none' stroke='black' stroke-width='3'%3E%3Crect x='20' y='20' width='60' height='60'/%3E%3Crect x='20' y='20' width='60' height='60' transform='rotate(45 50 50)'/%3E%3Ccircle cx='50' cy='50' r='16'/%3E%3C/g%3E%3C/svg%3E") center / contain no-repeat; }
/* header strip: lesson · level on one side, stage and slide number on the other */
.lwa-lesson .sbar { display:flex; justify-content:space-between; align-items:center; gap:1em; font-size:.72em; color:var(--muted); padding-bottom:.5em; margin-bottom:.4em; border-bottom:1px solid rgba(0,0,0,.07); position:relative; z-index:1; }
.lwa-lesson .sbar .who { font-weight:600; color:var(--c); }
.lwa-lesson .sbar .num { background:var(--c); color:#fff; border-radius:1em; padding:.05em .8em; font-weight:600; white-space:nowrap; }
.lwa-lesson .sbar .tag { text-transform:uppercase; letter-spacing:.06em; margin-inline-end:.8em; }
.lwa-lesson .sbody { flex:1; min-height:0; display:flex; flex-direction:column; position:relative; z-index:1; }
.lwa-lesson .sin { margin-block:auto; }
.lwa-lesson .slide .thead { display:flex; align-items:center; gap:.5em; margin:0 0 .35em; }
.lwa-lesson .slide .icon { font-size:1.6em; line-height:1; width:1.9em; height:1.9em; min-width:1.9em; display:flex; align-items:center; justify-content:center; border-radius:50%; background:var(--cl); border:2px solid var(--c); }
.lwa-lesson .slide h2 { color:var(--c); margin:0; font-size:1.9em; line-height:1.25; }
.lwa-lesson .slide h2::after { content:''; display:block; width:2.2em; height:.12em; background:var(--gold); border-radius:1em; margin-top:.15em; }
.lwa-lesson .slide p { font-size:1.3em; margin:.35em 0; }
/* explanation points: each paragraph is a coloured block */
.lwa-lesson .pts p { background:var(--cl); border-inline-start:.28em solid var(--c); border-radius:.5em; padding:.45em .8em; margin:.45em 0; }
.lwa-lesson .qt { color:var(--c); font-weight:600; }
/* 📚 17 Dec: the sources: a small number in the text, the list at the foot of the slide */
.lwa-lesson sup.cn { font-size:.6em; color:var(--c); font-weight:700; margin-inline-start:.12em; line-height:0; }
.lwa-lesson .cites { margin-top:.7em; padding-top:.35em; border-top:1px solid rgba(0,0,0,.1); font-size:.72em; color:var(--muted); line-height:1.45; }
.lwa-lesson .cites b { color:var(--c); font-weight:700; }
.lwa-lesson .slide.cover .sin { text-align:center; }
.lwa-lesson .slide.cover h2 { font-size:2.4em; }
.lwa-lesson .slide.cover h2::after { margin:.2em auto 0; }
.lwa-lesson .slide.cover .big-ar { font-size:4em; color:var(--c); margin:.1em 0 .1em; line-height:1.5; }
.lwa-lesson .chips { display:flex; gap:.6em; justify-content:center; flex-wrap:wrap; margin-top:.8em; }
.lwa-lesson .chips span { background:#fff; border:1px solid var(--c); color:var(--c); border-radius:2em; padding:.2em .9em; font-size:.95em; }
.lwa-lesson .big-ar { font-size:2.75em; color:var(--green); text-align:center; margin:.15em 0 .3em; }
.lwa-lesson .ayahs { margin:.4em 0; }
.lwa-lesson .ayah { display:flex; flex-direction:column; align-items:center; margin:.3em 0 .5em; }
.lwa-lesson .ayah .qr { font-size:2.6em; text-align:center; line-height:1.7; }
.lwa-lesson .big-qr { font-size:2.8em; text-align:center; margin:.15em 0 .25em; line-height:1.7; background:linear-gradient(90deg,transparent,var(--cl),transparent); border-radius:.3em; }
.lwa-lesson .ayah .en { font-size:1.1em; color:var(--muted); font-style:italic; }
.lwa-lesson .grid { display:grid; gap:.75em; grid-template-columns:repeat(auto-fit,minmax(12.5em,1fr)); margin-top:.6em; }
.lwa-lesson .card { background:var(--cl); border-left:.32em solid var(--c); border-radius:0 .65em .65em 0; padding:.75em .9em; box-shadow:0 2px 8px rgba(0,0,0,.04); }
.lwa-lesson .card .ci { font-size:1.75em; }
.lwa-lesson .card .car { font-size:1.75em; color:var(--green); display:block; margin:.1em 0; }
.lwa-lesson .card b { display:block; font-size:1.12em; }
.lwa-lesson .card span.t { font-size:.95em; color:#444; }
.lwa-lesson .words .card { text-align:center; border-left:0; border-bottom:.32em solid var(--c); border-radius:.65em; }
.lwa-lesson .words .card .car { font-size:2.1em; }
.lwa-lesson .card .car.qr { font-size:1.9em; line-height:1.6; }
.lwa-lesson .words .card .car.qr { font-size:2.25em; }
/* 🃏 18 Dec (Ayman): word cards flip: the word first, a tap turns the card over to the meaning */
.lwa-lesson .flip { perspective:60em; cursor:pointer; }
.lwa-lesson .flip .fi { display:grid; height:100%; transition:transform .55s; transform-style:preserve-3d; }
.lwa-lesson .flip.f .fi { transform:rotateY(180deg); }
.lwa-lesson .flip .face { grid-area:1 / 1; display:flex; flex-direction:column; align-items:center; justify-content:center; -webkit-backface-visibility:hidden; backface-visibility:hidden; }
.lwa-lesson .flip .back { transform:rotateY(180deg); background:#fff; box-shadow:inset 0 0 0 .12em var(--c), 0 2px 8px rgba(0,0,0,.04); }
.lwa-lesson .flip .back .car, .lwa-lesson .flip .back .car.qr { font-size:1.45em; }
.lwa-lesson .flip .back b { font-size:1.3em; color:var(--c); }
.lwa-lesson .flip:hover .face:not(.back) { box-shadow:0 0 0 .12em var(--c), 0 6px 16px rgba(0,0,0,.08); }
.lwa-lesson .flip .hint { font-size:.75em; color:var(--muted); margin-top:.2em; }
.lwa-lesson .figs { display:flex; gap:.9em; flex-wrap:wrap; justify-content:center; margin:.6em 0 .25em; }
.lwa-lesson .fig { flex:1 1 18em; max-width:100%; margin:0; text-align:center; }
.lwa-lesson .fig svg, .lwa-lesson .fig img { width:100%; height:auto; display:block; border-radius:12px; }
.lwa-lesson .stage .fig img { width:auto; max-width:100%; max-height:17em; margin:0 auto; box-shadow:0 6px 18px rgba(0,0,0,.12); }
.lwa-lesson .stage .fig svg { max-height:17em; }
.lwa-lesson .fig figcaption { font-size:.88em; color:var(--muted); margin-top:.25em; }
.lwa-lesson .roots .card .ci { font-family:'Traditional Arabic','Amiri',serif; font-size:1.6em; color:var(--purple); direction:rtl; display:block; }
.lwa-lesson .grid.list { grid-template-columns:repeat(auto-fit,minmax(18.75em,1fr)); }
.lwa-lesson p .ar, .lwa-lesson b .ar, .lwa-lesson .t .ar, .lwa-lesson td .ar, .lwa-lesson li .ar, .lwa-lesson .tnote .ar, .lwa-lesson .opt .ar, .lwa-lesson .qp .ar, .lwa-lesson .dq .ar { font-size:1.45em; line-height:1.2; color:var(--green); }
.lwa-lesson .qt .ar { color:inherit; }
.lwa-lesson .list .card { display:flex; gap:.75em; align-items:flex-start; }
.lwa-lesson .list .card .ci { min-width:1.4em; text-align:center; }
.lwa-lesson .roadmap .card .ci { background:var(--c); color:#fff; border-radius:50%; width:1.9em; height:1.9em; min-width:1.9em; font-size:1.1em; line-height:1.9em; font-weight:700; }
/* discussion: questions appear one by one */
.lwa-lesson .dq { display:flex; gap:.7em; align-items:flex-start; background:var(--cl); border-radius:.65em; padding:.6em .9em; margin:.5em 0; font-size:1.2em; border-inline-start:.28em solid var(--c); }
.lwa-lesson .dq .n { background:var(--c); color:#fff; border-radius:50%; width:1.8em; height:1.8em; min-width:1.8em; display:flex; align-items:center; justify-content:center; font-weight:700; }
.lwa-lesson .dq.now { background:#fff; box-shadow:0 0 0 .14em var(--c), 0 6px 18px rgba(0,0,0,.1); }
.lwa-lesson .dq.hid { color:transparent; text-shadow:0 0 .5em rgba(0,0,0,.35); background:#f3f3f3; border-inline-start-color:#ccc; }
.lwa-lesson .dq.hid span { color:transparent; }
.lwa-lesson .dq.hid span.n { background:#bbb; color:#fff; }
.lwa-lesson .dq .tts { display:block; font-size:.7em; color:var(--muted); margin-top:.2em; }
.lwa-lesson .sbtn { display:block; margin:.5em auto 0; border:0; background:var(--c); color:#fff; padding:.45em 1.2em; border-radius:2em; font:inherit; font-size:.95em; cursor:pointer; }
.lwa-lesson .sbtn.ghost { background:#fff; color:var(--c); border:2px solid var(--c); }
/* quiz */
.lwa-lesson .qp { font-size:1.5em; font-weight:600; margin:.3em 0 .7em; line-height:1.45; }
.lwa-lesson .opts { display:grid; gap:.6em; grid-template-columns:repeat(auto-fit,minmax(14em,1fr)); }
.lwa-lesson .opt { display:flex; gap:.6em; align-items:center; text-align:start; border:2px solid var(--c); background:#fff; color:var(--ink); border-radius:.7em; padding:.6em .9em; font:inherit; font-size:1.15em; cursor:pointer; }
.lwa-lesson .opt .l { background:var(--cl); color:var(--c); border-radius:50%; width:1.7em; height:1.7em; min-width:1.7em; display:flex; align-items:center; justify-content:center; font-weight:700; }
.lwa-lesson .opt.right { background:#e8f6ec; border-color:#1e8e4e; }
.lwa-lesson .opt.right .l { background:#1e8e4e; color:#fff; }
.lwa-lesson .opt.wrong { background:#fbeceb; border-color:#C0392B; }
.lwa-lesson .opt.wrong .l { background:#C0392B; color:#fff; }
.lwa-lesson .opt[disabled] { cursor:default; }
.lwa-lesson .fb { margin-top:.7em; border-radius:.65em; padding:.6em .9em; font-size:1.05em; background:var(--pill); }
.lwa-lesson .fb b { display:block; }
.lwa-lesson .score { font-size:3.2em; color:var(--c); font-weight:700; text-align:center; line-height:1.2; }
.lwa-lesson .hw { background:var(--cl); border-radius:.8em; padding:.7em 1.1em; margin-top:.8em; }
.lwa-lesson .hw h3 { margin:.1em 0 .3em; color:var(--c); font-size:1.2em; }
.lwa-lesson .hw ol { margin:0; padding-inline-start:1.4em; font-size:1.05em; }
.lwa-lesson .nav { display:flex; align-items:center; justify-content:space-between; margin:12px 2px; gap:10px; flex-wrap:wrap; }
.lwa-lesson .btn { border:0; background:var(--green); color:#fff; padding:9px 18px; border-radius:8px; font:inherit; cursor:pointer; }
.lwa-lesson .btn:disabled { opacity:.35; cursor:default; transform:none; box-shadow:none; }
.lwa-lesson .btn.ghost { background:#fff; color:var(--green); border:1px solid var(--green); }
.lwa-lesson .tnote { background:#fff; border:1px dashed var(--teal); border-radius:10px; padding:10px 14px; font-size:15px; }
.lwa-lesson .tnote b { color:var(--teal); }
.lwa-lesson .dots { display:flex; gap:5px; flex-wrap:wrap; }
.lwa-lesson .dots i { width:9px; height:9px; border-radius:50%; background:#ccc; cursor:pointer; }
.lwa-lesson .dots i.on { background:var(--green); }
.lwa-lesson .seg { display:inline-flex; flex-wrap:wrap; max-width:100%; background:var(--green-l); border-radius:8px; padding:3px; gap:2px; }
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
.lwa-lesson .lang-ar .slide.cover .sin { text-align:center; }
.lwa-lesson .lang-ar .slide h2 { font-size:2em; }
.lwa-lesson .lang-ar .slide p { font-size:1.5em; line-height:1.8; }
.lwa-lesson .lang-ar .sbar .tag { letter-spacing:0; text-transform:none; }
.lwa-lesson .lang-ar .card { border-left:0; border-right:.32em solid var(--c); border-radius:.65em 0 0 .65em; }
.lwa-lesson .lang-ar .words .card { border-right:0; border-bottom:.32em solid var(--c); border-radius:.65em; }
.lwa-lesson .lang-ar .card b { font-size:1.25em; }
.lwa-lesson .lang-ar .card span.t { font-size:1.06em; }
.lwa-lesson .lang-ar .dq, .lwa-lesson .lang-ar .opt, .lwa-lesson .lang-ar .fb, .lwa-lesson .lang-ar .hw ol { font-size:1.35em; line-height:1.7; }
.lwa-lesson .lang-ar .qp { font-size:1.7em; }
.lwa-lesson .lang-ar .hw ol { list-style-type:arabic-indic; }
/* a picture beside its text (story slides) */
.lwa-lesson .split { display:grid; grid-template-columns:1.15fr 1fr; gap:1.4em; align-items:center; }
.lwa-lesson .split .figs { margin:0; }
.lwa-lesson .stage .split .fig img { max-height:20em; }
.lwa-lesson .split .txt p { font-size:1.45em; }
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
  .lwa-lesson .stage { height:72vh; }
  .lwa-lesson .slide { padding:.8em 1.1em 1em; }
  .lwa-lesson .page { padding:20px; }
  .lwa-lesson .split { grid-template-columns:1fr; }
}`;

const COLORS = { green: ['--green', '--green-l'], blue: ['--blue', '--blue-l'], orange: ['--orange', '--orange-l'],
  purple: ['--purple', '--purple-l'], teal: ['--teal', '--teal-l'], red: ['--red', '--red-l'] };
const STAGES = { 1: 'Stage 1 · Hook & roadmap', 2: 'Stage 2 · Core explanation', 3: 'Stage 3 · Roots & precision',
  4: 'Stage 4 · Lessons we learn', 5: 'Stage 5 · Action plan', 6: 'Stage 6 · Assessment' };
const STAGES_AR = { 1: 'المرحلة ١ · التمهيد وخريطة الدرس', 2: 'المرحلة ٢ · الشرح', 3: 'المرحلة ٣ · الجذور والدقّة',
  4: 'المرحلة ٤ · الدروس المستفادة', 5: 'المرحلة ٥ · خطة العمل', 6: 'المرحلة ٦ · التقييم' };
// 🌐 15 Dec: the Arabic copy of a version (versions.<v>.ar), laid over the English in the same order.
// The Qur'an text, the pictures and the teacher notes are shared; an Arabic diagram replaces the English one.
// 16 Dec: the quiz and the homework too (question, choices, explanation, model answer; homework title and steps).
const toArabic = (V) => ({ ...V, label: V.ar.label || V.label, slides: V.slides.map((s, i) => {
  const a = V.ar.slides[i] || {};
  return { ...s, titleEn: a.title || s.titleEn, body: a.body || s.body, cite: V.ar.slides[i] ? a.cite : s.cite,
    items: s.items && s.items.map((it, j) => ({ ...it, ...((a.items || [])[j] || {}) })),
    figures: s.figures && s.figures.map((f, j) => ({ ...f, ...((a.figures || [])[j] || {}) })) };
}), quiz: (V.quiz || []).map((q, i) => {
  const a = (V.ar.quiz || [])[i] || {};
  return { ...q, prompt: a.prompt || q.prompt, explanation: a.explanation || q.explanation, modelAnswer: a.modelAnswer || q.modelAnswer,
    options: q.options && q.options.map((o, j) => ({ ...o, text: (a.options || [])[j] || o.text })) };
}), homework: V.homework && { ...V.homework, ...(V.ar.homework || {}) } });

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
// 16 Dec: a scholar's words «…» stand out in the slide's colour
const quotes = (h) => h.replace(/«([^«»]*)»/g, (m, x) => (/[؀-ۿ]/.test(x) && !/[A-Za-z]/.test(x.replace(/<[^>]*>/g, ''))
  ? `<span class="qt" dir="rtl" style="unicode-bidi:isolate">«${x}»</span>` : `<span class="qt">«${x}»</span>`)); // an Arabic quote reads right to left

// 📚 17 Dec (Ayman): no scholar names in the slide text; {1} is a small number, the sources are listed at the foot
const cn = (h, lang) => h.replace(/\{(\d+)\}/g, (m, n) => `<sup class="cn">${lang === 'ar' ? toArDigits(n) : n}</sup>`);
const citesHTML = (s, lang) => ((s.cite || []).length ? `<div class="cites">📚 ${s.cite.map((c, i) => `<b>${lang === 'ar' ? toArDigits(i + 1) : i + 1}</b> ${lang === 'ar' ? arT(c) : mix(c)}`).join(' &nbsp;·&nbsp; ')}</div>` : '');

const figsHTML = (s, imgUrl) => '<div class="figs">' + s.figures.map((f) => `<figure class="fig">${f.svg ? f.svg
  : `<img src="${esc(imgUrl(f.image))}" alt="${esc(f.alt)}">`}${f.caption ? `<figcaption>${mix(f.caption)}</figcaption>` : ''}</figure>`).join('') + '</div>';

// the header strip of a slide or a quiz screen
const barHTML = (who, left, num) => `<div class="sbar"><span><span class="tag">${left}</span></span><span><span class="who">${who}</span> &nbsp;<span class="num">${num}</span></span></div>`;

const slideHTML = (L, ver, s, imgUrl, lang, meta) => {
  const T = (x) => cn(quotes(lang === 'ar' ? arT(x) : mix(x)), lang); // Arabic slides: Arabic text, any English kept left-to-right
  const [c, cl] = COLORS[s.color] || COLORS.green;
  let h = `<section class="slide ${esc(s.layout)}" style="--c:var(${c});--cl:var(${cl})">`;
  // 16 Dec: any level whose slides have stages (Intermediate and Advanced) shows the stage tag
  const stage = s.stage ? esc((lang === 'ar' ? STAGES_AR : STAGES)[s.stage] || '') : '';
  const title = L.title ? (lang === 'ar' ? L.title.ar : (L.surah ? `Surah ${L.surah.nameEn.split(' (')[0]}` : L.title.en)) : '';
  if (s.layout !== 'cover') h += barHTML(esc(`${title} · ${meta.label}`), stage, lang === 'ar' ? `${toArDigits(meta.i + 1)} / ${toArDigits(meta.n)}` : `${meta.i + 1} / ${meta.n}`);
  h += '<div class="sbody"><div class="sin">';
  if (s.layout === 'cover') {
    h += `<div class="ar big-ar">${esc(s.titleAr)}</div><h2>${esc(s.titleEn)}</h2>`;
    (s.body || []).forEach((p) => { h += `<p>${T(p)}</p>`; });
    h += `<div class="chips"><span>${esc(meta.label)}</span>${meta.minutes ? `<span>⏱ ${lang === 'ar' ? `نحو ${toArDigits(meta.minutes)} دقيقة` : `about ${meta.minutes} min`}</span>` : ''}<span>🖥️ ${lang === 'ar' ? `${toArDigits(meta.n)} شريحة` : `${meta.n} slides`}</span>${stage ? `<span>${stage}</span>` : ''}</div>`;
    return h + '</div></div></section>';
  }
  h += `<div class="thead">${s.icon ? `<div class="icon">${esc(s.icon)}</div>` : ''}<h2>${mix(s.titleEn)}</h2></div>`;
  if (s.quran) h += `<div class="qr big-qr">${esc(s.quran)}</div>`;
  if (s.showAyahs && L.surah) {
    h += '<div class="ayahs">';
    L.surah.ayahs.forEach((a) => { h += `<div class="ayah"><div class="qr">${esc(a.qr)}&nbsp;${toArDigits(a.n)}</div>${lang === 'ar' ? '' : `<div class="en">${esc(a.en)}</div>`}</div>`; });
    h += '</div>';
  }
  const split = s.figures && s.figures.length && (s.body || []).length && !s.items && !s.quran && !s.showAyahs && s.layout !== 'discuss';
  if (split) {
    h += `<div class="split">${figsHTML(s, imgUrl)}<div class="txt">${s.body.map((p) => `<p>${T(p)}</p>`).join('')}</div></div>`;
    return h + citesHTML(s, lang) + '</div></div></section>';
  }
  if (s.figures && s.figures.length && s.figuresFirst) h += figsHTML(s, imgUrl);
  if (s.layout === 'discuss') {
    // 16 Dec: discussion questions appear one by one (Next or the button shows the next one)
    const qs = s.body || [];
    qs.forEach((p, i) => {
      const cls = i < meta.reveal ? (i === meta.reveal - 1 ? 'now' : '') : 'hid';
      h += `<div class="dq ${cls}"><span class="n">${lang === 'ar' ? toArDigits(i + 1) : i + 1}</span><span>${T(String(p).replace(/^\s*[0-9٠-٩]+\.\s*/, ''))}${i === meta.reveal - 1 ? `<span class="tts">${lang === 'ar' ? '💭 فكّر دقيقة · 🗣️ شارك جوابك' : '💭 Think for a minute · 🗣️ Share your answer'}</span>` : ''}</span></div>`;
    });
    if (meta.reveal < qs.length) h += `<button class="sbtn" data-act="reveal">${lang === 'ar' ? 'السؤال التالي' : 'Show the next question'}</button>`;
  } else {
    const pts = (s.body || []).length > 1 && ['explain', 'story'].includes(s.layout) && !(s.figures && s.figures.length);
    h += pts ? '<div class="pts">' : '';
    (s.body || []).forEach((p) => { h += `<p>${T(p)}</p>`; });
    h += pts ? '</div>' : '';
  }
  if (s.figures && s.figures.length && !s.figuresFirst) h += figsHTML(s, imgUrl);
  if (s.items) {
    const kind = s.layout === 'words' ? 'words' : s.layout === 'roots' ? 'roots' : s.layout === 'roadmap' ? 'list roadmap'
      : ['action', 'recap', 'diamonds', 'recitation'].includes(s.layout) ? 'list' : '';
    h += `<div class="grid ${kind}">`;
    s.items.forEach((it) => {
      const top = it.qr ? `<span class="car qr">${esc(it.qr)}</span>` : it.ar ? `<span class="car ar">${esc(it.ar)}</span>` : '';
      const txt = `<b>${T(it.en)}</b>${it.text ? `<span class="t">${T(it.text)}</span>` : ''}`;
      if (kind === 'words') { // 🃏 18 Dec (Ayman): a flip card: the word on the front, the meaning on the back
        h += `<div class="flip" data-act="flip"><div class="fi"><div class="card face"><span class="ci">${esc(it.icon)}</span>${top}<span class="hint">${lang === 'ar' ? '👆 اضغط لترى المعنى' : '👆 tap to see the meaning'}</span></div>`
          + `<div class="card face back">${top}${txt}</div></div></div>`;
        return;
      }
      h += kind.startsWith('list')
        ? `<div class="card"><div class="ci">${esc(it.icon)}</div><div>${top}${txt}</div></div>`
        : `<div class="card"><span class="ci">${esc(it.icon)}</span>${top}${txt}</div>`;
    });
    h += '</div>';
    if (kind === 'words') h += `<button class="sbtn ghost" data-act="flipall">${lang === 'ar' ? '🔄 اقلب الكل' : '🔄 Turn all'}</button>`;
  }
  return h + citesHTML(s, lang) + '</div></div></section>';
};

// 📝 16 Dec: the quiz, one question per screen, then the score and the homework. In class only: nothing is saved.
const quizHTML = (L, V, qi, answers, shown, lang, label) => {
  const T = (x) => quotes(lang === 'ar' ? arT(x) : mix(x));
  const Q = V.quiz || [];
  const AR = lang === 'ar';
  const d = (x) => (AR ? toArDigits(x) : x);
  const title = L.title ? (AR ? L.title.ar : (L.surah ? `Surah ${L.surah.nameEn.split(' (')[0]}` : L.title.en)) : '';
  const auto = Q.filter((q) => q.type !== 'short_answer');
  let h = '<section class="slide quiz" style="--c:var(--purple);--cl:var(--purple-l)">';
  if (qi >= Q.length) {
    const right = auto.filter((q) => answers[q.id] !== undefined && answers[q.id] === q.correct).length;
    h += barHTML(esc(`${title} · ${label}`), AR ? 'الاختبار' : 'Quiz', AR ? 'النتيجة' : 'Result');
    h += `<div class="sbody"><div class="sin"><div class="thead"><div class="icon">🏆</div><h2>${AR ? 'النتيجة والواجب' : 'Your result and homework'}</h2></div>`;
    h += `<div class="score">${d(right)} / ${d(auto.length)}</div><p style="text-align:center">${AR ? 'الأسئلة المقالية يصحّحها المعلم.' : 'The written answers are checked by the teacher.'}</p>`;
    const W = V.homework;
    if (W) h += `<div class="hw"><h3>📌 ${AR ? 'الواجب' : 'Homework'}: ${T(W.title)}${W.estimatedMinutes ? ` · ⏱ ${AR ? `${d(W.estimatedMinutes)} دقيقة` : `${W.estimatedMinutes} min`}` : ''}</h3><ol>${(W.steps || []).map((x) => `<li>${T(x)}</li>`).join('')}</ol>${W.parentNote ? `<p style="font-size:.95em">👪 ${T(W.parentNote)}</p>` : ''}</div>`;
    h += `<button class="sbtn ghost" data-act="restart">${AR ? '↺ أعد الاختبار' : '↺ Start the quiz again'}</button>`;
    return h + '</div></div></section>';
  }
  const q = Q[qi];
  h += barHTML(esc(`${title} · ${label}`), AR ? 'الاختبار' : 'Quiz', AR ? `السؤال ${d(qi + 1)} من ${d(Q.length)}` : `Question ${qi + 1} of ${Q.length}`);
  h += `<div class="sbody"><div class="sin"><p class="qp">${T(q.prompt)}</p>`;
  if (q.type === 'short_answer') {
    h += `<p>✍️ ${AR ? 'أجب شفهيًا أو في دفترك، ثم اضغط «أظهر الإجابة النموذجية».' : 'Answer aloud or in your notebook, then press "Show the model answer".'}</p>`;
    if (shown[q.id]) h += `<div class="fb"><b>${AR ? 'الإجابة النموذجية' : 'Model answer'}</b>${T(q.modelAnswer)}</div>`;
    else h += `<button class="sbtn" data-act="model">${AR ? 'أظهر الإجابة النموذجية' : 'Show the model answer'}</button>`;
    return h + '</div></div></section>';
  }
  const opts = q.type === 'true_false'
    ? [{ id: true, text: AR ? 'صح' : 'True' }, { id: false, text: AR ? 'خطأ' : 'False' }]
    : (q.options || []);
  const picked = answers[q.id];
  const done = picked !== undefined;
  h += '<div class="opts">';
  opts.forEach((o, i) => {
    const cls = done ? (o.id === q.correct ? 'right' : o.id === picked ? 'wrong' : '') : '';
    const letter = q.type === 'true_false' ? (o.id ? '✓' : '✗') : (AR ? 'أبجد'[i] || i + 1 : o.id);
    h += `<button class="opt ${cls}" data-act="ans" data-v="${esc(String(o.id))}"${done ? ' disabled' : ''}><span class="l">${esc(letter)}</span><span>${T(o.text)}</span></button>`;
  });
  h += '</div>';
  if (done) h += `<div class="fb"><b>${picked === q.correct ? (AR ? '✅ أحسنت!' : '✅ Well done!') : (AR ? '❌ ليس تمامًا' : '❌ Not quite')}</b>${T(q.explanation)}</div>`;
  return h + '</div></div></section>';
};

const guideHTML = (L, ver, guideLen, status) => {
  const V = L.versions[ver]; const G = V.teacherGuide || {};
  const steps = (guideLen === 30 ? G.steps30Min : G.steps60Min) || [];
  const sum = steps.reduce((a, s) => a + (s.minutes || 0), 0);
  const shortQs = (V.quiz || []).filter((q) => q.type === 'short_answer');
  // 16 Dec: written questions now live on discussion slides (answers = model answers, for the teacher's comment)
  const discussQs = V.slides.filter((x) => x.layout === 'discuss' && x.answers).flatMap((x) => (x.body || []).map((q, i) => ({ q, a: x.answers[i] }))).filter((x) => x.a);
  return `<p><b>الهدف:</b> ${arT(G.goal)}</p>
    <table class="rtl"><tr><th>#</th><th>الجزء</th><th>الدقائق</th></tr>${steps.map((s, i) => `<tr><td>${i + 1}</td><td>${arT(s.phase)}</td><td>${esc(s.minutes)}</td></tr>`).join('')}<tr><td></td><td><b>المجموع</b></td><td><b>${sum}</b></td></tr></table>
    ${(G.commonMistakes || []).length ? `<h3>أخطاء شائعة</h3><table class="rtl"><tr><th>الخطأ</th><th>كيف نصحّحه</th></tr>${G.commonMistakes.map((m) => `<tr><td>${arT(m.mistake)}</td><td>${arT(m.fix)}</td></tr>`).join('')}</table>` : ''}
    ${G.ages9to12 ? `<h3>للأعمار 9-12</h3><p>${arT(G.ages9to12)}</p>` : ''}
    <h3>ملاحظات المعلم شريحةً شريحة</h3><table class="rtl"><tr><th>الشريحة</th><th>الملاحظة</th></tr>${V.slides.map((s, i) => `<tr><td>${i + 1}. <span class="en-in">${esc(s.titleEn)}</span></td><td>${arT(s.teacherNote)}</td></tr>`).join('')}</table>
    ${shortQs.length ? `<h3>الإجابات النموذجية للأسئلة المقالية (للمعلم عند التصحيح)</h3><table class="rtl"><tr><th>السؤال</th><th>الإجابة النموذجية</th></tr>${shortQs.map((q) => `<tr><td dir="ltr" style="text-align:left">${mix(q.prompt)}</td><td dir="ltr" style="text-align:left">${mix(q.modelAnswer)}</td></tr>`).join('')}</table>` : ''}
    ${discussQs.length ? `<h3>الإجابات النموذجية لأسئلة النقاش (للمعلم عند التعليق، بلا درجة)</h3><table class="rtl"><tr><th>السؤال</th><th>الإجابة النموذجية</th></tr>${discussQs.map((x) => `<tr><td dir="ltr" style="text-align:left">${mix(x.q)}</td><td dir="ltr" style="text-align:left">${mix(x.a)}</td></tr>`).join('')}</table>` : ''}
    ${G.tipsEnglishSpeakers ? `<h3>نصائح لتدريس الطلاب الناطقين بالإنجليزية (اختيارية)</h3><ul>${G.tipsEnglishSpeakers.map((x) => `<li>${arT(x)}</li>`).join('')}</ul>` : ''}
    ${(L.reviewChecklist || []).length ? `<h3>قبل نشر الدرس: قائمة المراجعة (أيمن)</h3><ul class="check">${L.reviewChecklist.map((c) => `<li>☐ ${arT(c)}</li>`).join('')}</ul>` : ''}
    <p style="color:var(--muted);font-size:14px">الحالة: ${status === 'checked' ? 'تمت المراجعة ✅' : 'مسودة (يراها المدير فقط)'}</p>`;
};

// 🎨 16 Dec: the biggest text size (12 to 36 px) at which the slide still fits the stage
const fitSlide = (stage) => {
  const sec = stage && stage.querySelector('.slide');
  const body = sec && sec.querySelector('.sbody');
  const inner = body && body.querySelector('.sin');
  if (!inner) return;
  const fits = (px) => { sec.style.fontSize = px + 'px'; return inner.offsetHeight <= body.clientHeight + 1 && body.scrollWidth <= body.clientWidth + 1; };
  let lo = 12; let hi = 36;
  body.style.overflowY = 'hidden';
  if (!fits(lo)) { body.style.overflowY = 'auto'; return; } // very long slide: smallest size, and it scrolls
  for (let k = 0; k < 7; k += 1) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  fits(Math.floor(lo * 2) / 2);
};

// 🔒 Item 19 B4: the watermark: the logo (faint) + "Learn With Ayman · date" repeated across the slide
// (16 Dec, Ayman: no person's name in it, only the logo and the date)
const wmTile = () => {
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const text = esc(`Learn With Ayman · ${date}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240"><text x="210" y="125" text-anchor="middle" transform="rotate(-22 210 120)" font-family="Segoe UI, Tahoma, sans-serif" font-size="17" fill="#1A4D2E" fill-opacity="0.17">${text}</text></svg>`;
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
};
const Watermark = () => (
  <div className="wm" aria-hidden="true">
    <div className="logo" />
    <div className="names" style={{ backgroundImage: wmTile() }} />
  </div>
);
const stopCopy = (e) => e.preventDefault();
// 📤 Item 19 C (17 Dec): the student's lesson page uses the same text helpers and the same watermark
export { esc, mix, arT, quotes, toArDigits, wmTile, cn };

export default function LessonViewer({ lesson, imgUrl, watermark }) {
  const L = lesson.data;
  const verKeys = Object.keys(L.versions || {});
  const [ver, setVer] = useState(verKeys[0]);
  const [view, setView] = useState('slides');
  const [idx, setIdx] = useState(0);
  const [showNote, setShowNote] = useState(true);
  const [guideLen, setGuideLen] = useState(30);
  const [lang, setLang] = useState('en'); // 🌐 15 Dec: English / العربية (lessons that have an Arabic copy)
  const [reveal, setReveal] = useState(1); // 16 Dec: discussion questions shown so far
  const [qi, setQi] = useState(0); // 16 Dec: quiz question
  const [answers, setAnswers] = useState({});
  const [shown, setShown] = useState({});
  const wrapRef = useRef(null);
  const stageRef = useRef(null);
  const anyAr = verKeys.some((k) => L.versions[k].ar);
  const ar = lang === 'ar' && !!L.versions[ver].ar;
  const V = ar ? toArabic(L.versions[ver]) : L.versions[ver];
  const n = V.slides.length;
  const s = V.slides[Math.min(idx, n - 1)];
  const qn = (V.quiz || []).length;
  const inQuiz = view === 'quiz';
  const pos = inQuiz ? qi : idx;
  const count = inQuiz ? qn + 1 : n; // the quiz ends with a result + homework screen
  const discussLeft = !inQuiz && s.layout === 'discuss' && reveal < (s.body || []).length;

  useEffect(() => { setReveal(1); }, [idx, ver, lang]);
  useEffect(() => { setQi(0); setAnswers({}); setShown({}); }, [ver]);

  const go = (d) => {
    if (d > 0 && discussLeft) { setReveal((r) => r + 1); return; } // show the next question before moving on
    if (inQuiz) setQi((i) => Math.min(Math.max(i + d, 0), qn));
    else setIdx((i) => Math.min(Math.max(i + d, 0), n - 1));
  };

  useEffect(() => {
    const onKey = (e) => {
      // 🔒 Item 19 B4: no save / print / copy shortcuts on a lesson page
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'c', 'x', 'a', 'u'].includes(String(e.key).toLowerCase())) { e.preventDefault(); return; }
      if (view === 'guide') return;
      const fwd = ar ? 'ArrowLeft' : 'ArrowRight'; // Arabic slides read right to left
      if (e.key === fwd) go(1);
      if (e.key === (ar ? 'ArrowRight' : 'ArrowLeft')) go(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // 🎨 fit the text after every change, on resize / full screen, and when a picture or the Qur'an font arrives
  useLayoutEffect(() => { fitSlide(stageRef.current); });
  useEffect(() => {
    const again = () => fitSlide(stageRef.current);
    window.addEventListener('resize', again);
    document.addEventListener('fullscreenchange', again);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
    const st = stageRef.current;
    if (st) st.addEventListener('load', again, true);
    return () => { window.removeEventListener('resize', again); document.removeEventListener('fullscreenchange', again); if (st) st.removeEventListener('load', again, true); };
  }, [view]);

  const onStageClick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.getAttribute('data-act');
    const q = (V.quiz || [])[qi];
    if (act === 'reveal') setReveal((r) => r + 1);
    // 🃏 18 Dec: the cards turn in the page only (no saved state), so every visit to the slide starts with them closed
    if (act === 'flip') b.classList.toggle('f');
    if (act === 'flipall') {
      const cards = [...stageRef.current.querySelectorAll('.flip')];
      const open = cards.every((c) => c.classList.contains('f'));
      cards.forEach((c) => c.classList.toggle('f', !open));
    }
    if (act === 'restart') { setQi(0); setAnswers({}); setShown({}); }
    if (act === 'model' && q) setShown((m) => ({ ...m, [q.id]: true }));
    if (act === 'ans' && q && answers[q.id] === undefined) {
      const raw = b.getAttribute('data-v');
      setAnswers((m) => ({ ...m, [q.id]: q.type === 'true_false' ? raw === 'true' : raw }));
    }
  };

  const fullScreen = () => {
    const el = wrapRef.current;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el && el.requestFullscreen) el.requestFullscreen();
  };

  const meta = { label: V.label, minutes: V.estimatedMinutes, i: idx, n, reveal };
  const html = inQuiz ? quizHTML(L, V, qi, answers, shown, ar ? 'ar' : 'en', V.label) : slideHTML(L, ver, s, imgUrl, ar ? 'ar' : 'en', meta);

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
          {qn > 0 && <button className={view === 'quiz' ? 'on' : ''} onClick={() => setView('quiz')}>📝 Quiz &amp; homework</button>}
          <button className={view === 'guide' ? 'on' : ''} onClick={() => setView('guide')}>📋 Teacher guide</button>
        </div>
        {V.estimatedMinutes ? <span style={{ color: 'var(--muted)', fontSize: '14px' }}>about {V.estimatedMinutes} min</span> : null}
      </div>

      {view !== 'guide' ? (
        <>
          {lang === 'ar' && !ar && <p style={{ color: '#d35400', fontSize: '14px', margin: '0 0 8px' }}>This version has no Arabic copy yet: showing English.</p>}
          {inQuiz && <p style={{ color: 'var(--muted)', fontSize: '13px', margin: '0 0 8px' }}>Quiz in class: the student answers, the screen shows right or wrong. Nothing is saved yet.</p>}
          <div ref={wrapRef} className={'stage-wrap' + (ar ? ' lang-ar' : '')} dir={ar ? 'rtl' : 'ltr'}>
            <div ref={stageRef} className="stage" onClick={onStageClick} dangerouslySetInnerHTML={{ __html: html }} />
            <Watermark />
            <div className="copyright">© Learn With Ayman · for our students only</div>
            <div className="nav">
              <button className="btn" disabled={pos === 0} onClick={() => go(-1)}>{ar ? '→ السابق' : '◀ Back'}</button>
              <div className="dots">{Array.from({ length: count }, (_, i) => <i key={i} className={i === pos ? 'on' : ''} onClick={() => (inQuiz ? setQi(i) : setIdx(i))} />)}</div>
              <span>{ar ? `${toArDigits(pos + 1)} من ${toArDigits(count)}` : `${pos + 1} / ${count}`}</span>
              <button className="btn ghost" onClick={fullScreen}>{ar ? '⛶ ملء الشاشة' : '⛶ Full screen'}</button>
              <button className="btn" disabled={pos === count - 1 && !discussLeft} onClick={() => go(1)}>{ar ? 'التالي ←' : 'Next ▶'}</button>
            </div>
          </div>
          {!inQuiz && (
            <div style={{ marginTop: '6px' }}>
              <button className="btn ghost" onClick={() => setShowNote(!showNote)}>{showNote ? '🙈 Hide teacher notes' : '👁️ Show teacher notes'}</button>
              <span style={{ color: 'var(--muted)', fontSize: '13px', marginLeft: '10px' }}>Tip: share only the slides window, or use Full screen, so the student never sees your notes.</span>
            </div>
          )}
          {!inQuiz && showNote && s.teacherNote && (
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
          <Watermark />
          <div className="copyright">© Learn With Ayman · for our students only</div>
        </div>
      )}
    </div>
  );
}
