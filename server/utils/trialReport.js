// 🎁 ITEM 22 (10 Dec 2026): the FREE TRIAL report from the teacher's End Class form.
// Ayman's decisions: a free trial shows trial questions instead of plain notes (B: his 5 + 3 more), and the report goes
// to the ADMIN GROUP ONLY (never the teacher group, never the family): the teacher may write something that needs
// editing, so Ayman edits it and sends it to the parent himself. Ending the trial turns the family card in
// Enrollments to "Trial Done" (A).

const LEVELS = ['Beginner', 'Elementary', 'Intermediate', 'Advanced'];
const LENGTHS = [30, 45, 60, 90, 120];

const clean = (v, max = 1000) => String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max);

// The teacher's answers, tidied. Missing answers stay '' (the page asks for them; the server never refuses an End class).
const cleanAnswers = (input = {}) => {
  const a = input && typeof input === 'object' ? input : {};
  const perWeek = Number(a.perWeek);
  const minutes = Number(a.minutes);
  return {
    level: LEVELS.includes(a.level) ? a.level : '',
    canDo: clean(a.canDo),
    strengths: clean(a.strengths),
    workOn: clean(a.workOn),
    syllabus: clean(a.syllabus),
    roadmap: clean(a.roadmap, 1500),
    howClasses: clean(a.howClasses, 1500),
    perWeek: perWeek >= 1 && perWeek <= 7 && Number.isInteger(perWeek) ? perWeek : null,
    minutes: LENGTHS.includes(minutes) ? minutes : null,
    extra: clean(a.extra, 1500)
  };
};

// The report itself (also saved as the class notes, so "Resend notes" sends the same text)
const reportBody = (ans) => {
  const or = (v) => v || '—';
  const rec = ans.perWeek ? `${ans.perWeek} class${ans.perWeek === 1 ? '' : 'es'} a week${ans.minutes ? ` × ${ans.minutes} min` : ''}` : (ans.minutes ? `${ans.minutes} min classes` : '—');
  return [
    `📊 *Level today:* ${or(ans.level)}`,
    ans.canDo ? `✏️ *What they can do:* ${ans.canDo}` : null,
    `💪 *Strengths:* ${or(ans.strengths)}`,
    `🎯 *What to work on:* ${or(ans.workOn)}`,
    `📚 *Syllabus / book:* ${or(ans.syllabus)}`,
    `🗺️ *Roadmap (first 3 months):*\n${or(ans.roadmap)}`,
    `🧑‍🏫 *How the classes will work:*\n${or(ans.howClasses)}`,
    `📅 *Recommended:* ${rec}`,
    ans.extra ? `💬 *For the parent:* ${ans.extra}` : null
  ].filter((l) => l !== null).join('\n');
};

const adminMessage = ({ child, teacherName, parentPhone, body, resent = false }) =>
  `🎁 *Free trial report${resent ? ' (Resent)' : ''}* (for the admin team: check / edit, then send it to the parent)\n` +
  `👤 *Child:* ${child || 'Trial student'}\n` +
  `👩‍🏫 *Teacher:* ${teacherName || 'Teacher'}\n` +
  (parentPhone ? `📞 *Parent WhatsApp:* ${parentPhone}\n` : '') +
  `\n${body}`;

// A free trial class: its calendar description says so (FreeTrialFor:), or its title starts with "🎁 Free trial"
const isTrialClass = (description, title) => /FreeTrialFor\s*:/i.test(String(description || '')) || /^\s*🎁\s*Free trial/i.test(String(title || ''));
const leadIdOf = (description) => {
  const m = String(description || '').match(/LeadId\s*:\s*([a-f0-9]{24})/i);
  return m ? m[1] : null;
};

module.exports = { LEVELS, LENGTHS, cleanAnswers, reportBody, adminMessage, isTrialClass, leadIdOf };
