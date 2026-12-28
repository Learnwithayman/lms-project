import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import SURAHS from './surahs';

// 🏠 ITEM 47 step 4 (25 Dec 2026): the quick HOMEWORK FORM at End Class, in place of "Open Classroom" + the tick. Only for
// students the new system is on for (the class card then has cls.homework = { children, last }).
// - HomeworkForm: one block per subject taught today; it starts from the last homework of that subject.
//   short (28 Dec 2026, Ayman: End Class was too long with many subjects): one line per subject, already filled in from last time,
//   and the choices only after "Change". lessonRow(part key) = the lesson of that subject, above its homework.
// - homeworkProblem / homeworkPayload: what is still missing / what End Class sends.
// - RecentHomework: the teacher's classes of the last 24 hours: correct a homework, or save it again. In LWA Classroom only the
//   classes of that student or group (student / group = the id); on the dashboard only what is NOT saved (onlyUnsaved).
// value = { [part key]: { none, split, items, kids: { [child id]: { none, items } } } } (a part not touched yet is not in it)
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errText = (e) => e.response?.data?.message || (e.isAxiosError ? 'No answer from the LMS. Check the internet and try again.' : e.message) || 'Something went wrong.';

const LABELS = { memorize: 'Memorize', revise: 'Revise', read: 'Read', copy: 'Copy', write: 'Write', answer: 'Answer', practice: 'Practice', other: '✍️ Write it' };
const KINDS = { verses: ['other', 'memorize', 'revise', 'read'], arabic: ['other', 'read', 'copy', 'write'], topic: ['other', 'read', 'answer', 'practice'] };
const HOW = { class: '🗣️ Say it in class', file: '📷 Photo or file', writing: '✍️ Writing' };
const USUAL = { copy: 'file', write: 'file', answer: 'writing' }; // the others: say it in class
const MAX_ITEMS = 3;
const GENERAL = { key: '', label: 'General', subject: '' };

// The same rule as the server (utils/homework.js)
const formOf = (part) => (part.subject === 'arabic' ? 'arabic' : part.subject === 'quran' && !['quran_tajweed', 'quran_meanings'].includes(part.key) ? 'verses' : 'topic');
export const homeworkParts = (options, keys) => {
  const list = (options || []).filter((p) => (keys || []).includes(p.key));
  return list.length ? list : [GENERAL];
};

const ayahsOf = (s) => (SURAHS[s - 1] ? SURAHS[s - 1][2] : 0);
// The verse after the last one (short surahs are usually learned from An-Nas upward)
const after = (p) => {
  if (p.ayah < ayahsOf(p.surah)) return { surah: p.surah, ayah: p.ayah + 1 };
  return { surah: p.surah >= 78 ? p.surah - 1 : p.surah + 1, ayah: 1 };
};
const blank = { kind: '', from: null, to: null, book: '', page: '', library: '', text: '', note: '', handIn: '', due: '' };
// How far this time: as many verses as last time (until the end of the surah), or the next page
const until = (before, from) => {
  const many = before.from?.surah === before.to.surah ? before.to.ayah - before.from.ayah : -1;
  return { surah: from.surah, ayah: many < 0 ? '' : Math.min(from.ayah + many, ayahsOf(from.surah)) };
};
const nextPage = (page) => (/^\d{1,4}$/.test(String(page || '').trim()) ? String(Number(page) + 1) : '');
const withKind = (item, kind, last) => {
  const before = last?.kinds?.[kind];
  const from = before?.to?.surah ? after(before.to) : item.from;
  return {
    ...item, kind, handIn: before?.handIn || USUAL[kind] || 'class', book: before?.book || item.book, library: before?.book ? before.library || '' : item.library,
    page: item.page || nextPage(before?.page),
    from, to: before?.to?.surah ? until(before, from) : item.to
  };
};
const firstItem = (last) => (last?.kind ? withKind(blank, last.kind, last) : blank);
const start = (last, lessonOn) => ({ none: false, items: lessonOn ? [] : [firstItem(last)] });
const blockOf = (value, part, info, lessonOn) => value[part.key] || start(info.last?.[part.key], lessonOn);

// Every list to check or send: [{ part, child, none, items, lessonOn }]
const listsOf = ({ info, parts, lessonParts, value }) => parts.flatMap((part) => {
  const lessonOn = (lessonParts || []).includes(part.key);
  const b = blockOf(value, part, info, lessonOn);
  const real = (items) => (lessonOn ? items.filter((i) => i.kind) : items); // with a lesson, an empty line is nothing
  if (!b.split) return [{ part, child: null, none: b.none, items: real(b.items), lessonOn }];
  return info.children.map((c) => ({ part, child: c, none: b.kids[c.id].none, items: real(b.kids[c.id].items), lessonOn }));
});

const itemProblem = (i, form) => {
  if (!i.kind) return 'choose what to do, or tap "No homework today"';
  if (i.kind === 'other') return i.text.trim() ? '' : 'type the homework';
  if (form === 'verses') {
    if (!i.from?.surah || !i.to?.surah || !i.to.ayah) return 'choose the surah and the verses (from and to)';
    return i.from.surah === i.to.surah && i.to.ayah < i.from.ayah ? 'the last verse is before the first one' : '';
  }
  return i.page.trim() || i.library ? '' : `type the page or ${form === 'arabic' ? 'lesson' : 'topic'}`;
};
// The homework in a few words, for the short line
const itemText = (i, form) => {
  if (i.kind === 'other') return i.text.trim();
  const book = i.book ? ` (${i.book})` : '';
  if (form !== 'verses') return `${LABELS[i.kind]} ${/^\d/.test(i.page.trim()) ? 'page ' : ''}${i.page.trim()}${book}`.replace(/\s+/g, ' ');
  const name = (s) => SURAHS[s - 1][0];
  return `${LABELS[i.kind]} ${name(i.from.surah)} ${i.from.ayah}${i.from.surah === i.to.surah ? `-${i.to.ayah}` : ` to ${name(i.to.surah)} ${i.to.ayah}`}`;
};
export const homeworkProblem = (args) => {
  for (const l of listsOf(args)) {
    const name = `${l.part.label}${l.child ? ` (${l.child.name})` : ''}`;
    if (l.none) continue;
    if (!l.items.length && !l.lessonOn) return `Homework for ${name}: choose what to do, or tap "No homework today".`;
    for (const i of l.items) {
      const p = itemProblem(i, formOf(l.part));
      if (p) return `Homework for ${name}: ${p}.`;
    }
  }
  return '';
};
export const homeworkPayload = (args) => {
  const lists = listsOf(args);
  return {
    items: lists.filter((l) => !l.none).flatMap((l) => l.items.map((i) => ({ ...i, part: l.part.key, children: l.child ? [l.child.id] : [] }))),
    none: lists.filter((l) => l.none).map((l) => ({ part: l.part.key, child: l.child?.id }))
  };
};

const input = { padding: '7px', borderRadius: '6px', border: '1px solid #ccc', fontSize: '14px', boxSizing: 'border-box', margin: 0, width: 'auto', maxWidth: '100%' };
const wide = { ...input, width: '100%' };
const label = { fontSize: '13px', color: '#636e72', margin: '10px 0 4px' };
const row = { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' };
const link = { background: 'none', border: 'none', color: '#0984e3', cursor: 'pointer', fontSize: '13px', padding: '4px 0', fontWeight: 'bold' };
const Chip = ({ on, onClick, children }) => (
  <button type="button" aria-pressed={on} onClick={onClick} style={{ padding: '6px 11px', borderRadius: '14px', fontSize: '13px', cursor: 'pointer', fontWeight: on ? 'bold' : 'normal', border: `1px solid ${on ? '#0984e3' : '#dfe6e9'}`, backgroundColor: on ? '#e8f4fd' : '#fff', color: on ? '#0984e3' : '#2d3436' }}>{children}</button>
);

const Verse = ({ name, value, onChange, whole }) => (
  <div style={{ ...row, marginBottom: '6px' }}>
    <span style={{ fontSize: '13px', minWidth: '34px' }}>{name}</span>
    <select aria-label={`${name}: surah`} value={value?.surah || ''} onChange={(e) => { const s = Number(e.target.value); onChange(s ? { surah: s, ayah: whole ? ayahsOf(s) : 1 } : null); }} style={{ ...input, flex: '1 1 120px', minWidth: 0 }}>
      <option value="">Surah...</option>
      {SURAHS.map((s, i) => <option key={s[0]} value={i + 1}>{i + 1}. {s[0]} ({s[1]})</option>)}
    </select>
    <select aria-label={`${name}: verse`} value={value?.ayah || ''} disabled={!value?.surah} onChange={(e) => onChange({ ...value, ayah: Number(e.target.value) || '' })} style={input}>
      <option value="">Verse...</option>
      {Array.from({ length: ayahsOf(value?.surah) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
    </select>
  </div>
);

// 📚 Step 7: the book is a material of the library: the student opens it from the homework with one tap
const LibraryPick = ({ classId, part, onPick }) => {
  const [list, setList] = useState(null); // null = not opened, 'wait', or the materials of this subject
  const [problem, setProblem] = useState('');
  const open = async () => {
    setList('wait'); setProblem('');
    try {
      const res = await axios.get(`${API_URL}/api/library/class`, { ...auth(), params: { class: classId } });
      setList(res.data.items.filter((m) => m.part === part));
    } catch (e) { setList(null); setProblem(errText(e)); }
  };
  if (Array.isArray(list) && list.length) {
    return (
      <select autoFocus aria-label="From the library" value="" onChange={(e) => onPick(list.find((m) => m.id === e.target.value))} style={{ ...input, flex: '1 1 100%' }}>
        <option value="">Choose from the library...</option>
        {list.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
      </select>
    );
  }
  return <span style={{ fontSize: '13px' }}>{list ? (list === 'wait' ? 'Loading...' : 'Nothing in the library for this subject yet.') : <button type="button" onClick={open} style={link}>📚 From the library</button>}{problem && <span role="alert" style={{ color: '#c0392b' }}> {problem}</span>}</span>;
};

const dayText = (due) => (due ? `For ${new Date(`${due}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Next class');
const Item = ({ item, form, last, onChange, onRemove, classId, part }) => {
  const set = (patch) => onChange({ ...item, ...patch });
  const [more, setMore] = useState(!!item.note);
  const [choices, setChoices] = useState(!!(item.note || item.due)); // how, for when, note: usually right already
  const today = new Date().toLocaleDateString('en-CA');
  return (
    <div style={{ borderTop: '1px solid #dfe6e9', padding: '10px 0' }}>
      <div style={row}>
        {KINDS[form].map((k) => <Chip key={k} on={item.kind === k} onClick={() => onChange(withKind(item, k, last))}>{LABELS[k]}</Chip>)}
        {onRemove && <button type="button" onClick={onRemove} title="Take this homework off" style={{ ...link, color: '#c0392b', marginLeft: 'auto' }}>✕ Take off</button>}
      </div>
      {item.kind && (
        <>
          {item.kind === 'other' && <textarea aria-label="The homework" value={item.text} maxLength={300} rows={2} onChange={(e) => set({ text: e.target.value })} placeholder="Type the homework" style={{ ...wide, marginTop: '10px' }} />}
          {item.kind !== 'other' && form === 'verses' && (
            <div style={{ marginTop: '10px' }}>
              <Verse name="From" value={item.from} onChange={(from) => set({ from, to: from && from.surah !== item.from?.surah ? { surah: from.surah, ayah: ayahsOf(from.surah) } : from ? item.to : null })} />
              <Verse name="To" value={item.to} whole onChange={(to) => set({ to })} />
            </div>
          )}
          {item.kind !== 'other' && form !== 'verses' && (
            <div style={{ ...row, marginTop: '10px' }}>
              <input aria-label="Page" value={item.page} maxLength={100} onChange={(e) => set({ page: e.target.value })} placeholder={`Page or ${form === 'arabic' ? 'lesson' : 'topic'}${last?.kinds?.[item.kind]?.page ? ` (last time: ${last.kinds[item.kind].page})` : ''}`} style={{ ...input, flex: '1 1 160px' }} />
              {item.library
                ? <span style={{ fontSize: '14px' }}>📚 <b dir="auto">{item.book}</b> <button type="button" onClick={() => set({ library: '', book: '' })} title="Not this one" style={{ ...link, color: '#c0392b' }}>✕</button></span>
                : <input aria-label="Book (optional)" value={item.book} maxLength={80} onChange={(e) => set({ book: e.target.value })} placeholder="Book (optional)" style={{ ...input, flex: '1 1 120px' }} />}
              {classId && !item.library && <LibraryPick classId={classId} part={part} onPick={(m) => m && set({ library: m.id, book: m.title })} />}
            </div>
          )}
          {!choices && <div style={{ ...row, marginTop: '8px', fontSize: '13px', color: '#636e72' }}>{HOW[item.handIn]} · {dayText(item.due)} <button type="button" onClick={() => setChoices(true)} style={link}>Change how or when, add a note</button></div>}
          {choices && <>
          <div style={label}>How to hand it in</div>
          <div style={row}>{Object.keys(HOW).map((k) => <Chip key={k} on={item.handIn === k} onClick={() => set({ handIn: k })}>{HOW[k]}</Chip>)}</div>
          <div style={label}>For</div>
          <div style={row}>
            <Chip on={!item.due} onClick={() => set({ due: '' })}>Next class</Chip>
            <input aria-label="Another date" type="date" min={today} value={item.due} onChange={(e) => set({ due: e.target.value })} style={{ ...input, borderColor: item.due ? '#0984e3' : '#ccc' }} />
          </div>
          {more
            ? <input aria-label="Note" value={item.note} maxLength={500} onChange={(e) => set({ note: e.target.value })} placeholder="A note for the student (optional)" style={{ ...wide, marginTop: '10px' }} />
            : <button type="button" onClick={() => setMore(true)} style={{ ...link, marginTop: '6px' }}>+ Add a note</button>}
          </>}
        </>
      )}
    </div>
  );
};

const Items = ({ list, form, last, lessonOn, onChange, classId, part }) => {
  if (list.none) {
    return <div style={{ ...row, paddingTop: '8px' }}><Chip on onClick={() => onChange({ none: false, items: list.items.length || lessonOn ? list.items : [blank] })}>✓ No homework today</Chip><span style={{ fontSize: '12px', color: '#636e72' }}>Tap to change</span></div>;
  }
  const items = list.items;
  return (
    <>
      {items.map((item, n) => (
        <Item key={item.item || n} item={item} form={form} last={last} classId={classId} part={part} onChange={(x) => onChange({ ...list, items: items.map((y, i) => (i === n ? x : y)) })}
          onRemove={items.length > 1 || lessonOn ? () => onChange({ ...list, items: items.filter((y, i) => i !== n) }) : null} />
      ))}
      <div style={{ ...row, gap: '14px' }}>
        {items.length < MAX_ITEMS && <button type="button" onClick={() => onChange({ ...list, items: [...items, blank] })} style={link}>+ Add another</button>}
        {!lessonOn && <Chip on={false} onClick={() => onChange({ ...list, none: true })}>No homework today</Chip>}
      </div>
    </>
  );
};

// The short line of one subject: what the homework is, or that it is not chosen yet
const small2 = (bg, color = '#2d3436') => ({ background: bg, color, border: 'none', borderRadius: '6px', padding: '6px 11px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' });
const ShortLine = ({ lists, form, fresh, onOpen, onWrite, onNone }) => {
  const missing = lists.some((l) => !l.none && ((!l.items.length && !l.lessonOn) || l.items.some((i) => itemProblem(i, form))));
  const none = lists.every((l) => l.none);
  const text = (l) => (l.none ? 'No homework' : [l.lessonOn ? 'From the lesson ✓' : '', ...l.items.map((i) => `${itemText(i, form)} · ${HOW[i.handIn]} · ${dayText(i.due)}`)].filter(Boolean).join(' + '));
  const free = lists.every((l) => l.lessonOn); // the lesson is the homework: "No homework" is not needed
  return (
    <div>
      {missing
        ? <div style={{ fontSize: '14px', color: '#c0561a', fontWeight: 'bold' }}>🏠 Homework: not chosen yet</div>
        : lists.map((l) => <div key={l.child?.id || ''} dir="auto" style={{ fontSize: '14px', overflowWrap: 'anywhere' }}>🏠 {l.child ? <b>{l.child.name}: </b> : ''}{text(l)}</div>)}
      {!missing && fresh && !none && !free && <div style={{ fontSize: '12px', color: '#636e72' }}>Filled in from last time. Is it right?</div>}
      <div style={{ ...row, marginTop: '6px' }}>
        {missing && <button type="button" onClick={onWrite} style={small2('#0984e3', 'white')}>✍️ Write it</button>}
        <button type="button" onClick={onOpen} style={small2('#dfe6e9')}>{missing ? 'Choose' : free ? '+ Add more' : 'Change'}</button>
        {!none && !free && <button type="button" onClick={onNone} style={small2('#dfe6e9')}>No homework</button>}
      </div>
    </div>
  );
};

export const HomeworkForm = ({ info, parts, lessonParts, value, onChange, classId, short = false, lessonRow }) => {
  const [open, setOpen] = useState({}); // (short) the subjects whose choices are shown
  const args = { info, lessonParts, value };
  const noneOf = (part) => { const b = blockOf(value, part, info, (lessonParts || []).includes(part.key)); return b.split ? { ...b, kids: Object.fromEntries(Object.entries(b.kids).map(([id, k]) => [id, { ...k, none: true }])) } : { ...b, none: true }; };
  const left = short ? parts.filter((p) => homeworkProblem({ ...args, parts: [p] })) : [];
  return (
  <div style={{ marginTop: short ? '10px' : '20px', padding: short ? '10px 12px 12px' : '15px', background: '#f5f6fa', borderRadius: '10px', border: '1px solid #dfe6e9', color: '#2d3436' }}>
    {!short && <span style={{ fontWeight: 'bold' }}>🏠 Homework</span>}
    {parts.map((part) => {
      const lessonOn = (lessonParts || []).includes(part.key);
      const b = blockOf(value, part, info, lessonOn);
      const last = info.last?.[part.key];
      const set = (next) => onChange({ ...value, [part.key]: next });
      const form = formOf(part);
      const box = { background: '#fff', borderRadius: '8px', border: '1px solid #dfe6e9', padding: '10px 12px', marginTop: short ? '8px' : '10px' };
      const title = <div style={{ fontWeight: 'bold', fontSize: short ? '15px' : '14px', marginBottom: '6px' }}>{part.label}</div>;
      const lesson = lessonRow ? lessonRow(part.key) : null;
      if (short && !open[part.key]) {
        const show = () => setOpen({ ...open, [part.key]: true });
        return (
          <div key={part.key} style={box}>
            {title}{lesson}
            <ShortLine lists={listsOf({ ...args, parts: [part] })} form={form} fresh={!value[part.key]} onOpen={() => { if (b.none && !b.split) set({ ...b, none: false }); show(); }}
              onWrite={() => { if (!b.split) set({ ...b, none: false, items: [...b.items.filter((i) => !itemProblem(i, form)), { ...blank, kind: 'other', handIn: 'class' }] }); show(); }} onNone={() => set(noneOf(part))} />
          </div>
        );
      }
      return (
        <div key={part.key} style={box}>
          {title}{lesson}
          {lessonOn && <div style={{ fontSize: '13px', color: '#1e8449', marginBottom: '4px' }}>✓ Homework: from the lesson. Nothing more is needed.</div>}
          {!b.split && <Items list={b} form={form} last={last} lessonOn={lessonOn} classId={classId} part={part.key} onChange={(x) => set({ ...b, ...x })} />}
          {b.split && info.children.map((c) => (
            <div key={c.id} style={{ marginTop: '8px', borderLeft: '3px solid #0984e3', paddingLeft: '10px' }}>
              <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#0984e3' }}>{c.name}</div>
              <Items list={b.kids[c.id]} form={form} last={last} lessonOn={lessonOn} classId={classId} part={part.key} onChange={(x) => set({ ...b, kids: { ...b.kids, [c.id]: x } })} />
            </div>
          ))}
          {info.children.length > 1 && (b.split || !lessonOn || b.items.length > 0) && (
            <button type="button" style={{ ...link, display: 'block', marginTop: '6px' }}
              onClick={() => set(b.split ? { split: false, ...b.kids[info.children[0].id] } : { ...b, split: true, kids: Object.fromEntries(info.children.map((c) => [c.id, { none: b.none, items: b.items }])) })}>
              {b.split ? '↩ The same for all' : `👪 The same for ${info.children.map((c) => c.name).join(', ')}. Tap to make it different`}
            </button>
          )}
          {short && <div style={{ textAlign: 'right' }}><button type="button" onClick={() => setOpen({ ...open, [part.key]: false })} style={small2('#0984e3', 'white')}>OK</button></div>}
        </div>
      );
    })}
    {left.length > 1 && <button type="button" onClick={() => onChange({ ...value, ...Object.fromEntries(left.map((p) => [p.key, noneOf(p)])) })} style={{ ...small2('#dfe6e9'), marginTop: '10px' }}>No homework for the rest ({left.length})</button>}
  </div>
  );
};

// A saved class → the form's value
const valueOf = (cls) => Object.fromEntries(homeworkParts(cls.parts, cls.parts.map((p) => p.key)).map((part) => {
  const items = cls.items.filter((i) => i.part === part.key);
  const split = cls.children.length > 1 && (items.some((i) => cls.children.some((c) => !i.children.includes(c.id))));
  const list = (mine) => ({ none: !mine.length && !!cls.words && !cls.lessonParts.includes(part.key), items: mine });
  if (split) return [part.key, { split: true, items: [], none: false, kids: Object.fromEntries(cls.children.map((c) => [c.id, list(items.filter((i) => i.children.includes(c.id)))])) }];
  return [part.key, items.length || cls.words ? list(items) : undefined];
}).filter(([, v]) => v));

// unsaved = { sessionId, value, text } when End Class could not save the homework: the form opens again, still filled in
// onSaved(session id): the cards are loaded again, so the next form starts from this homework
export const RecentHomework = ({ refresh, unsaved, onSaved, onlyUnsaved = false, student = '', group = '' }) => {
  const [classes, setClasses] = useState([]);
  const [open, setOpen] = useState(null); // { cls, value }
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const shown = useRef(null); // the unsaved homework opens by itself once, not at every refresh
  const load = useCallback(async () => {
    const res = await axios.get(`${API_URL}/api/homework/recent`, auth()).catch(() => null);
    setClasses(res?.data?.classes || []);
    return res?.data?.classes || [];
  }, []);
  useEffect(() => {
    let alive = true;
    load().then((list) => {
      const cls = unsaved && alive && shown.current !== unsaved && list.find((c) => c.sessionId === unsaved.sessionId);
      if (cls) { shown.current = unsaved; setOpen({ cls, value: unsaved.value }); setProblem(`The class is ended, but the homework is NOT saved. ${unsaved.text}`); }
    });
    return () => { alive = false; };
  }, [load, refresh, unsaved]);

  const close = () => { setOpen(null); setProblem(''); };
  const args = open && { info: open.cls, parts: homeworkParts(open.cls.parts, open.cls.parts.map((p) => p.key)), lessonParts: open.cls.lessonParts, value: open.value };
  const save = async () => {
    const missing = homeworkProblem(args);
    if (missing) { setProblem(missing); return; }
    setBusy(true);
    setProblem('');
    try {
      await axios.put(`${API_URL}/api/homework/session/${open.cls.sessionId}`, homeworkPayload(args), auth());
      close();
      onSaved(open.cls.sessionId);
      await load();
    } catch (e) { setProblem(`NOT saved. ${errText(e)}`); }
    setBusy(false);
  };
  const list = classes.filter((c) => (onlyUnsaved ? !c.words || unsaved?.sessionId === c.sessionId || open?.cls.sessionId === c.sessionId : group ? c.group === group : c.student === student));
  if (!list.length) return null;
  return (
    <div style={{ backgroundColor: 'white', border: '1px solid #dfe6e9', padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', color: '#2d3436' }}>
      <strong>{onlyUnsaved ? '⚠️ Homework that is not saved' : '✏️ Correct the homework of your last class'}</strong>
      <div style={{ fontSize: '13px', color: '#636e72', marginTop: '2px' }}>{onlyUnsaved ? 'Please save it again. The student does not see it yet.' : 'You can correct a mistake for 24 hours after the class.'}</div>
      {list.map((c) => (
        <div key={c.sessionId} style={{ ...row, borderTop: '1px solid #f1f2f6', padding: '8px 0', marginTop: '6px', fontSize: '14px' }}>
          <span style={{ flex: '1 1 200px' }}><b>{c.title}</b>: {c.words || <b style={{ color: '#c0392b' }}>⚠️ not saved yet</b>}</span>
          <button type="button" onClick={() => { setProblem(''); setOpen({ cls: c, value: unsaved?.sessionId === c.sessionId ? unsaved.value : valueOf(c) }); }} style={{ background: c.words ? '#dfe6e9' : '#e17055', color: c.words ? '#2d3436' : 'white', border: 'none', borderRadius: '6px', padding: '7px 12px', fontWeight: 'bold', cursor: 'pointer' }}>{c.words ? 'Correct' : 'Save the homework'}</button>
        </div>
      ))}
      {open && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div role="dialog" aria-label="Homework" style={{ backgroundColor: 'white', padding: '22px', borderRadius: '15px', width: '520px', maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
            <h2 style={{ margin: 0, fontSize: '20px' }}>{open.cls.title}</h2>
            {problem && <p role="alert" style={{ background: '#fdecea', color: '#c0392b', borderRadius: '8px', padding: '10px 12px', margin: '12px 0 0' }}>{problem}</p>}
            <HomeworkForm {...args} onChange={(value) => setOpen({ ...open, value })} />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '18px' }}>
              <button type="button" disabled={busy} onClick={close} style={{ padding: '10px 15px', cursor: 'pointer', border: '1px solid #b2bec3', borderRadius: '6px', backgroundColor: 'transparent', fontWeight: 'bold', color: '#636e72' }}>Close</button>
              <button type="button" disabled={busy} onClick={save} style={{ padding: '10px 15px', cursor: 'pointer', backgroundColor: '#00b894', color: 'white', border: 'none', borderRadius: '6px', fontWeight: 'bold' }}>{busy ? 'Saving...' : 'Save the homework'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
