// 🏅 Row 48 (24 Dec 2026): draws a certificate of appreciation.
// The background is Ayman's approved Canva design with the changing text taken out (assets/certificates/bg,
// Canva copy DAHentjxuc0 of DAHel67onps, 2438 x 1728). The server writes the name, the words, the teacher and the
// date in the same places and fonts (Cinzel / Cormorant Garamond in English, Aref Ruqaa / Amiri in Arabic).
// Pictures are JPEG (WhatsApp, Facebook and Instagram all take it); the PDF is the same picture on an A4 page.
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { PDFDocument } = require('pdf-lib');

const DIR = path.join(__dirname, '..', 'assets', 'certificates');
const W = 2438;
const H = 1728;
const GOLD = '#b0843a';
const INK = '#1a1a1a';

let fontsReady = false;
const loadFonts = () => {
  if (fontsReady) return;
  const F = (f) => path.join(DIR, 'fonts', f);
  GlobalFonts.registerFromPath(F('Cinzel-VF.ttf'), 'LWA Cinzel');
  GlobalFonts.registerFromPath(F('CormorantGaramond-VF.ttf'), 'LWA Cormorant');
  GlobalFonts.registerFromPath(F('ArefRuqaa-Regular.ttf'), 'LWA Ruqaa');
  GlobalFonts.registerFromPath(F('Amiri-Regular.ttf'), 'LWA Amiri');
  GlobalFonts.registerFromPath(F('Amiri-Bold.ttf'), 'LWA Amiri Bold');
  fontsReady = true;
};

const SUBJECTS = ['quran', 'arabic', 'islamic'];
const LANGS = ['en', 'ar'];

// The words of each certificate (Ayman's approved wording, 24 Dec), his / her filled in
const bodyText = (c, lang) => {
  const f = c.gender === 'female';
  const ach = String((lang === 'ar' ? c.achievementAr : c.achievementEn) || '').trim().replace(/[.。،,؛;:!\s]+$/u, '');
  if (lang === 'en') {
    const his = f ? 'her' : 'his';
    const him = f ? 'her' : 'him';
    if (c.subject === 'quran') return `In recognition of ${his} blessed efforts with the Holy Qur'an, and in celebration of ${ach}. We ask Allah to make the Qur'an the spring of ${his} heart and the light of ${his} path, and to make ${him} the delight of ${his} parents' eyes.`;
    if (c.subject === 'arabic') return `In recognition of ${his} dedication to learning Arabic, the language of the Holy Qur'an, and in celebration of ${ach}. May Allah bless ${his} efforts and grant ${him} a bright future crowned with lasting success.`;
    return `In recognition of ${his} blessed efforts in learning ${his} religion, and in celebration of ${ach}. We ask Allah to increase ${him} in beneficial knowledge, to help ${him} act upon it, and to make ${him} the delight of ${his} parents' eyes.`;
  }
  const g = (m, w) => (f ? w : m);
  if (c.subject === 'quran') return `تقديراً ${g('لجهوده', 'لجهودها')} المباركة مع كتاب الله، وتتويجاً ${g('لإنجازه', 'لإنجازها')}: ${ach}. سائلين الله أن يجعل القرآن ربيع ${g('قلبه', 'قلبها')} ونور ${g('دربه', 'دربها')}، وأن ${g('يجعله', 'يجعلها')} قرة عين ${g('لوالديه', 'لوالديها')}.`;
  if (c.subject === 'arabic') return `تقديراً ${g('لجهوده', 'لجهودها')} المتميزة في تعلّم اللغة العربية، لغة القرآن الكريم، وتتويجاً ${g('لإنجازه', 'لإنجازها')}: ${ach}. بارك الله في ${g('جهوده', 'جهودها')}، ونتمنى ${g('له', 'لها')} مستقبلاً مشرقاً يكلله التوفيق الدائم.`;
  return `تقديراً ${g('لجهوده', 'لجهودها')} المباركة في طلب العلم الشرعي، وتتويجاً ${g('لإنجازه', 'لإنجازها')}: ${ach}. سائلين الله أن ${g('يزيده', 'يزيدها')} علماً نافعاً وعملاً صالحاً، وأن ${g('يجعله', 'يجعلها')} قرة عين ${g('لوالديه', 'لوالديها')}.`;
};

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const toArDigits = (s) => String(s).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const dateText = (d, lang) => {
  const x = new Date(new Date(d).toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  if (lang === 'ar') return toArDigits(`${x.getDate()} ${AR_MONTHS[x.getMonth()]} ${x.getFullYear()}`).replace(/(\S+) (\S+) (\S+)/, `$1 ${AR_MONTHS[x.getMonth()]} $3`);
  return `${x.getDate()} ${EN_MONTHS[x.getMonth()]} ${x.getFullYear()}`;
};

// Word wrap (works for Arabic too: words stay in reading order, each line is drawn right to left)
const wrap = (ctx, text, width) => {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  words.forEach((w) => {
    const next = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = w; } else line = next;
  });
  if (line) lines.push(line);
  return lines;
};

// One line that must fit a width: the font gets smaller until it does
const fitLine = (ctx, text, family, size, width, min = 40) => {
  let s = size;
  ctx.font = `${s}px "${family}"`;
  while (s > min && ctx.measureText(text).width > width) { s -= 2; ctx.font = `${s}px "${family}"`; }
  return s;
};

// A paragraph in a box: the font gets smaller until all lines fit the height
const paragraph = (ctx, { text, family, size, lineHeight, left, top, width, maxHeight, min = 28 }) => {
  let s = size;
  let lines;
  for (;;) {
    ctx.font = `${s}px "${family}"`;
    lines = wrap(ctx, text, width);
    if (lines.length * s * lineHeight <= maxHeight || s <= min) break;
    s -= 2;
  }
  const lh = s * lineHeight;
  lines.forEach((l, i) => ctx.fillText(l, left + width / 2, top + lh * i + lh / 2));
};

const bgCache = {};
const background = async (subject, lang) => {
  const key = `${subject}-${lang}`;
  if (!bgCache[key]) bgCache[key] = await loadImage(path.join(DIR, 'bg', `${key}.jpg`));
  return bgCache[key];
};

// 🖼️ The certificate as a JPEG. publicCopy = the Facebook / Instagram copy: the FIRST name only (Ayman 24 Dec).
const drawCertificate = async (c, lang, { publicCopy = false } = {}) => {
  if (!LANGS.includes(lang)) throw new Error('Unknown language');
  if (!SUBJECTS.includes(c.subject)) throw new Error('Unknown subject');
  loadFonts();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(await background(c.subject, lang), 0, 0, W, H);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const first = (s) => String(s || '').trim().split(/\s+/)[0] || '';
  const ar = lang === 'ar';
  const name = publicCopy ? first(ar ? c.studentNameAr : c.studentName) : String((ar ? c.studentNameAr : c.studentName) || '').trim();
  const f = c.gender === 'female';

  if (ar) {
    ctx.direction = 'rtl';
    ctx.fillStyle = INK;
    fitLine(ctx, `تُمنح هذه الشهادة ${f ? 'للطالبة النجيبة' : 'للطالب النجيب'}:`, 'LWA Amiri', 54, 1240);
    ctx.fillText(`تُمنح هذه الشهادة ${f ? 'للطالبة النجيبة' : 'للطالب النجيب'}:`, 600 + 620, 455 + 38);
    ctx.fillStyle = GOLD;
    fitLine(ctx, name, 'LWA Ruqaa', 120, 1040);
    ctx.fillText(name, 700 + 520, 540 + 80);
    ctx.fillStyle = INK;
    paragraph(ctx, { text: bodyText(c, 'ar'), family: 'LWA Amiri', size: 44, lineHeight: 1.6, left: 540, top: 735, width: 1360, maxHeight: 250 });
    // teacher + date (right-aligned, like the design)
    ctx.textAlign = 'right';
    const who = c.teacherGender === 'female' ? 'المعلمة' : 'المعلم';
    fitLine(ctx, `${who}: ${c.teacherNameAr || c.teacherName}`, 'LWA Amiri', 42, 620, 28);
    ctx.fillText(`${who}: ${c.teacherNameAr || c.teacherName}`, 1730, 1440 + 32);
    ctx.font = '42px "LWA Amiri"';
    ctx.fillText(`التاريخ: ${dateText(c.issuedAt, 'ar')}`, 1730, 1440 + 32 + 63);
  } else {
    ctx.direction = 'ltr';
    ctx.fillStyle = GOLD;
    fitLine(ctx, name, 'LWA Cinzel', 130, 1075);
    ctx.fillText(name, 709 + 537, 544 + 84);
    ctx.fillStyle = INK;
    paragraph(ctx, { text: bodyText(c, 'en'), family: 'LWA Cormorant', size: 44, lineHeight: 1.35, left: 540, top: 728, width: 1360, maxHeight: 255 });
    ctx.textAlign = 'left';
    fitLine(ctx, `Teacher: ${c.teacherName}`, 'LWA Cormorant', 40, 620, 26);
    ctx.fillText(`Teacher: ${c.teacherName}`, 1110, 1440 + 30);
    ctx.font = '40px "LWA Cormorant"';
    ctx.fillText(`Date: ${dateText(c.issuedAt, 'en')}`, 1110, 1440 + 30 + 60);
  }
  // ✍️ Ayman's title under his signed name (the name itself is in the design; centred under it)
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  if (lang === 'ar') { ctx.font = '34px "LWA Amiri Bold"'; ctx.fillText('المؤسس والمدير', 460, 1544); }
  else { ctx.font = '600 34px "LWA Cormorant"'; ctx.fillText('Founder & Director', 458, 1542); }
  return canvas.encode('jpeg', 90);
};

// 📄 The PDF: the picture on one A4 landscape page (to print)
const certificatePdf = async (c, lang) => {
  const jpg = await drawCertificate(c, lang);
  const doc = await PDFDocument.create();
  doc.setTitle(lang === 'ar' ? 'شهادة شكر وتقدير' : 'Certificate of Appreciation');
  doc.setAuthor('Learn With Ayman');
  const img = await doc.embedJpg(jpg);
  const pw = 841.89;
  const ph = 595.28;
  const page = doc.addPage([pw, ph]);
  const scale = Math.min(pw / W, ph / H);
  const w = W * scale;
  const h = H * scale;
  page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  return Buffer.from(await doc.save());
};

module.exports = { drawCertificate, certificatePdf, bodyText, dateText, SUBJECTS, LANGS };
