// 🏅 Row 48 (24 Dec 2026): certificates of appreciation.
// - A teacher (or the admin) issues one to one of their students: subject (Qur'an / Arabic / Islamic Studies), the
//   achievement in English and in Arabic, the student's name in Arabic letters (remembered on the account), and
//   his / her only when the account does not say yet (then saved on the account).
// - Both languages are always made. The family sees them under "My certificates" and gets both links in their
//   WhatsApp group straight away. The admin group gets a short heads-up.
// - The admin list: Ayman checks each one and presses "Post to Facebook + Instagram" (first name only), or
//   "Don't post" (e.g. a family that said no to public posts).
const crypto = require('crypto');
const mongoose = require('mongoose');
const Certificate = require('../models/Certificate');
const User = require('../models/User');
const Group = require('../models/Group');
const W = require('../utils/whatsappBot');
const { drawCertificate, certificatePdf } = require('../utils/certificateImage');
const Meta = require('../utils/metaPost');

const ADMIN_GROUP = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';
const apiBase = () => (process.env.PUBLIC_API_URL || 'https://lms-backend-02zs.onrender.com').replace(/\/+$/, '');
const LMS = 'https://lms.learnwithayman.com';
const SUBJECTS = { quran: { en: 'Qur\'an', ar: 'القرآن الكريم' }, arabic: { en: 'Arabic', ar: 'اللغة العربية' }, islamic: { en: 'Islamic Studies', ar: 'الدراسات الإسلامية' } };
const MAX_ACH = 160;
const MAX_NAME = 60;

const clean = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
const hasArabic = (s) => /[\u0600-\u06FF]/.test(s);
const isAdmin = (u) => u && u.role === 'admin';
const oid = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));
const f2 = (g, m, f) => (g === 'female' ? f : m); // his / her word
const first = (s) => String(s || '').trim().split(/\s+/)[0] || '';

// The students a teacher teaches: assigned, a study part with this teacher, or a member of one of their groups
const studentsOf = async (teacherId) => {
  const groups = await Group.find({ teacher: teacherId }, 'members').lean();
  const fromGroups = groups.flatMap((g) => (g.members || []).filter((m) => !m.leftAt).map((m) => m.student));
  return User.find({
    role: 'student',
    $or: [{ assignedTeacher: teacherId }, { assignedTeachers: teacherId }, { 'studyParts.teacher': teacherId }, { _id: { $in: fromGroups } }]
  }, 'name nameAr gender').sort({ name: 1 }).lean();
};

const links = (c) => {
  const b = `${apiBase()}/api/certificates/file/${c.token}`;
  // 🔗 24 Dec (Ayman): `page` = ONE link for the family message (both certificates + the PDFs on one page). Many links
  // in one message made the phone leave it as an unsent draft.
  return { page: `${apiBase()}/api/certificates/view/${c.token}`, en: `${b}/en.jpg`, ar: `${b}/ar.jpg`, enPdf: `${b}/en.pdf`, arPdf: `${b}/ar.pdf`, postEn: `${b}/post-en.jpg`, postAr: `${b}/post-ar.jpg` };
};

const shape = (c, { admin = false } = {}) => ({
  id: String(c._id),
  studentId: String(c.student),
  studentName: c.studentName,
  studentNameAr: c.studentNameAr,
  gender: c.gender,
  subject: c.subject,
  subjectLabel: SUBJECTS[c.subject],
  achievementEn: c.achievementEn,
  achievementAr: c.achievementAr,
  teacherName: c.teacherName,
  teacherNameAr: c.teacherNameAr,
  issuedAt: c.issuedAt,
  links: links(c),
  ...(admin ? { post: c.post, familySentAt: c.familySentAt } : {})
});

// The suggested words of the public post (Ayman can change them before posting)
const defaultCaption = (c) => {
  const s = SUBJECTS[c.subject];
  const f = c.gender === 'female';
  return [
    `🏅 MashaAllah! Congratulations to our student ${first(c.studentName)} on ${c.achievementEn.replace(/[.\s]+$/, '')}! May Allah bless ${f ? 'her' : 'him'} and ${f ? 'her' : 'his'} family.`,
    `Certificate of Appreciation · ${s.en}`,
    '',
    `🏅 ما شاء الله! ${f ? 'نبارك لطالبتنا' : 'نبارك لطالبنا'} ${first(c.studentNameAr)}: ${c.achievementAr.replace(/[.\s]+$/, '')}. بارك الله ${f ? 'فيها' : 'فيه'} وفي ${f ? 'أهلها' : 'أهله'}.`,
    `شهادة شكر وتقدير · ${s.ar}`,
    '',
    '#LearnWithAyman #تعلم_مع_أيمن'
  ].join('\n');
};

// GET /api/certificates/students: the people this teacher can give a certificate to (the admin: every student)
const myStudents = async (req, res) => {
  try {
    const list = isAdmin(req.user)
      ? await User.find({ role: 'student' }, 'name nameAr gender').sort({ name: 1 }).lean()
      : await studentsOf(req.user._id);
    const me = await User.findById(req.user._id, 'name nameAr').lean();
    res.json({
      students: list.map((s) => ({ id: String(s._id), name: s.name, nameAr: s.nameAr || '', gender: s.gender || '' })),
      me: { name: me?.name || '', nameAr: me?.nameAr || '' }
    });
  } catch (err) {
    console.error('🏅 Certificate students error:', err.message);
    res.status(500).json({ message: 'Could not load your students. Please try again.' });
  }
};

// POST /api/certificates: issue one
const issue = async (req, res) => {
  try {
    const b = req.body || {};
    const subject = String(b.subject || '');
    if (!SUBJECTS[subject]) return res.status(400).json({ message: 'Please choose the subject.' });
    if (!oid(b.studentId)) return res.status(400).json({ message: 'Please choose the student.' });
    const achievementEn = clean(b.achievementEn, MAX_ACH);
    const achievementAr = clean(b.achievementAr, MAX_ACH);
    const studentNameAr = clean(b.studentNameAr, MAX_NAME);
    const teacherNameAr = clean(b.teacherNameAr, MAX_NAME);
    if (achievementEn.length < 3) return res.status(400).json({ message: 'Please write the achievement in English.' });
    if (achievementAr.length < 3 || !hasArabic(achievementAr)) return res.status(400).json({ message: 'Please write the achievement in Arabic.' });
    if (!studentNameAr || !hasArabic(studentNameAr)) return res.status(400).json({ message: 'Please write the student\'s name in Arabic letters.' });
    if (!teacherNameAr || !hasArabic(teacherNameAr)) return res.status(400).json({ message: 'Please write your name in Arabic letters.' });

    const student = await User.findById(b.studentId);
    if (!student || student.role !== 'student') return res.status(404).json({ message: 'Student not found.' });
    if (!isAdmin(req.user)) {
      const mine = await studentsOf(req.user._id);
      if (!mine.some((s) => String(s._id) === String(student._id))) return res.status(403).json({ message: 'You can only give a certificate to your own students.' });
    }
    const gender = student.gender || (['male', 'female'].includes(b.gender) ? b.gender : '');
    if (!gender) return res.status(400).json({ message: 'Please choose boy or girl.' });

    const teacher = await User.findById(req.user._id);
    // remember the Arabic names (and his / her) on the accounts for next time
    let changed = false;
    if (!student.gender) { student.gender = gender; changed = true; }
    if (student.nameAr !== studentNameAr) { student.nameAr = studentNameAr; changed = true; }
    if (changed) await student.save();
    if (teacher && teacher.nameAr !== teacherNameAr) { teacher.nameAr = teacherNameAr; await teacher.save(); }

    const cert = await Certificate.create({
      student: student._id,
      studentName: clean(student.name, MAX_NAME),
      studentNameAr,
      gender,
      subject,
      achievementEn,
      achievementAr,
      teacher: teacher?._id || null,
      teacherName: teacher?.name || '',
      teacherNameAr,
      teacherGender: teacher?.gender || '',
      token: crypto.randomBytes(18).toString('hex'),
      post: { status: 'waiting', caption: '' }
    });
    cert.post.caption = defaultCaption(cert);
    await cert.save();

    // 📲 the family's WhatsApp group: both pictures straight away
    const L = links(cert);
    const family = student.studentGroupId || student.whatsappNumber || '';
    const s = SUBJECTS[subject];
    if (family) {
      const msg = `🏅 *Certificate of Appreciation / شهادة شكر وتقدير*\n\nالسلام عليكم / Assalamu Alaikum,\n\nMashaAllah! ${cert.teacherName || 'The teacher'} has given *${cert.studentName}* a certificate of appreciation in *${s.en}* for ${achievementEn.replace(/[.\s]+$/, '')}. 🌟\n\nما شاء الله! ${f2(gender, 'حصل', 'حصلت')} *${studentNameAr}* على شهادة شكر وتقدير في *${s.ar}*: ${achievementAr.replace(/[.\s]+$/, '')}.\n\n🔗 See the certificate (English + Arabic, picture + PDF) / شاهد الشهادة:\n${L.page}\n\nThe certificates are also in the student account under "My certificates".\n\n*Learn With Ayman Team*`;
      const ok = await W.sendMessage(family, msg);
      if (ok) { cert.familySentAt = new Date(); await cert.save(); }
    }
    // 🛎️ heads-up to the admin group (to post it)
    W.sendMessage(ADMIN_GROUP, `🏅 *New certificate*\n${cert.teacherName} → ${cert.studentName} (${s.en}): ${achievementEn}\n${family ? '' : '⚠️ The student has no WhatsApp group, so the family did NOT get it.\n'}Open *Certificates* in the LMS to post it to Facebook + Instagram.`).catch(() => {});

    res.status(201).json({ certificate: shape(cert), familySent: !!cert.familySentAt, familyMissing: !family });
  } catch (err) {
    console.error('🏅 Certificate issue error:', err.message);
    res.status(500).json({ message: 'Could not make the certificate. Please try again.' });
  }
};
// GET /api/certificates/mine: the student's certificates
const mine = async (req, res) => {
  try {
    const list = await Certificate.find({ student: req.user._id }).sort({ issuedAt: -1 }).lean();
    res.json(list.map((c) => shape(c)));
  } catch (err) {
    res.status(500).json({ message: 'Could not load your certificates.' });
  }
};

// GET /api/certificates/issued: what this teacher gave (the admin: everything, with the post status)
const issued = async (req, res) => {
  try {
    const admin = isAdmin(req.user);
    const q = admin ? {} : { teacher: req.user._id };
    if (admin && req.query.status) q['post.status'] = String(req.query.status);
    const list = await Certificate.find(q).sort({ issuedAt: -1 }).limit(200).lean();
    res.json({ certificates: list.map((c) => shape(c, { admin })), metaReady: await Meta.metaReady() });
  } catch (err) {
    res.status(500).json({ message: 'Could not load the certificates.' });
  }
};

// POST /api/certificates/:id/post (admin): Facebook + Instagram, first name only
const postPublic = async (req, res) => {
  try {
    if (!oid(req.params.id)) return res.status(404).json({ message: 'Certificate not found.' });
    const cert = await Certificate.findById(req.params.id);
    if (!cert) return res.status(404).json({ message: 'Certificate not found.' });
    if (cert.post.status === 'posted') return res.status(409).json({ message: 'This certificate is already posted.' });
    if (!(await Meta.metaReady())) return res.status(400).json({ message: 'Facebook + Instagram are not connected yet. Press "Connect Facebook + Instagram" at the top of this page.' });
    const typed = String(req.body?.caption ?? cert.post.caption ?? '').trim().slice(0, 2000);
    const caption = typed || defaultCaption(cert);
    const L = links(cert);
    const urls = [L.postEn, L.postAr];
    cert.post.caption = caption;
    const errors = [];
    if (!cert.post.facebookId) {
      try { cert.post.facebookId = await Meta.postFacebook(urls, caption); } catch (e) { errors.push(`Facebook: ${Meta.errText(e)}`); }
    }
    if (!cert.post.instagramId) {
      try { cert.post.instagramId = await Meta.postInstagram(urls, caption); } catch (e) { errors.push(`Instagram: ${Meta.errText(e)}`); }
    }
    cert.post.at = new Date();
    cert.post.by = req.user._id;
    cert.post.status = errors.length ? 'failed' : 'posted';
    cert.post.error = errors.join(' · ');
    await cert.save();
    if (errors.length) return res.status(502).json({ message: `Not everything was posted. ${cert.post.error} Press Post again to try the missing part.`, certificate: shape(cert, { admin: true }) });
    res.json({ certificate: shape(cert, { admin: true }) });
  } catch (err) {
    console.error('🏅 Certificate post error:', err.message);
    res.status(500).json({ message: 'Could not post. Please try again.' });
  }
};

// PUT /api/certificates/:id/skip (admin): don't post (undo = back to waiting)
const skip = async (req, res) => {
  try {
    if (!oid(req.params.id)) return res.status(404).json({ message: 'Certificate not found.' });
    const cert = await Certificate.findById(req.params.id);
    if (!cert) return res.status(404).json({ message: 'Certificate not found.' });
    if (cert.post.status === 'posted') return res.status(409).json({ message: 'This certificate is already posted.' });
    cert.post.status = req.body?.undo ? 'waiting' : 'skipped';
    await cert.save();
    res.json({ certificate: shape(cert, { admin: true }) });
  } catch (err) {
    res.status(500).json({ message: 'Could not save. Please try again.' });
  }
};

// GET /api/certificates/file/:token/:file (open: the links in WhatsApp; Instagram fetches the post-*.jpg itself)
// en.jpg / ar.jpg / en.pdf / ar.pdf = the family's copy · post-en.jpg / post-ar.jpg = first name only
const cache = new Map(); // small: the last few pictures (drawing one takes about a second)
const file = async (req, res) => {
  try {
    const m = /^(post-)?(en|ar)\.(jpg|pdf)$/.exec(String(req.params.file || ''));
    const token = String(req.params.token || '');
    if (!m || !/^[a-f0-9]{36}$/.test(token) || (m[1] && m[3] === 'pdf')) return res.status(404).send('Not found');
    const cert = await Certificate.findOne({ token }).lean();
    if (!cert) return res.status(404).send('Not found');
    const key = `${token}:${req.params.file}:${new Date(cert.updatedAt).getTime()}`;
    let buf = cache.get(key);
    if (!buf) {
      buf = m[3] === 'pdf' ? await certificatePdf(cert, m[2]) : await drawCertificate(cert, m[2], { publicCopy: !!m[1] });
      cache.set(key, buf);
      if (cache.size > 12) cache.delete(cache.keys().next().value);
    }
    const name = `${m[2] === 'ar' ? 'شهادة' : 'Certificate'}-${first(cert.studentName)}.${m[3]}`;
    res.set('Content-Type', m[3] === 'pdf' ? 'application/pdf' : 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=86400');
    res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.send(buf);
  } catch (err) {
    console.error('🏅 Certificate file error:', err.message);
    res.status(500).send('Could not make the certificate.');
  }
};

// 🔗 24 Dec: the ONE page the family link opens: both certificates, each with "Save the picture" and "Print (PDF)"
const escHtml = (s) => String(s || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const page = async (req, res) => {
  try {
    const token = String(req.params.token || '');
    if (!/^[a-f0-9]{36}$/.test(token)) return res.status(404).send('Not found');
    const cert = await Certificate.findOne({ token }).lean();
    if (!cert) return res.status(404).send('Not found');
    const L = links(cert);
    const box = (lang, title, img, pdf, save, print) => `<section dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><h2>${title}</h2><a href="${img}"><img src="${img}" alt="${title}"></a><div class="b"><a class="btn" href="${img}" download>🖼️ ${save}</a><a class="btn pdf" href="${pdf}">📄 ${print}</a></div></section>`;
    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('Cache-Control', 'no-store');
    res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Certificate · ${escHtml(first(cert.studentName))} · Learn With Ayman</title><style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;background:#f4f1ea;color:#1f2d3d}header{background:#1A4D2E;color:#fff;text-align:center;padding:18px 12px}header h1{margin:0;font-size:20px}header p{margin:6px 0 0;font-size:15px}main{max-width:900px;margin:0 auto;padding:12px}section{background:#fff;border-radius:12px;padding:14px;margin:14px 0;box-shadow:0 2px 10px rgba(0,0,0,.06)}h2{margin:0 0 10px;font-size:17px}img{width:100%;height:auto;border-radius:6px;display:block}.b{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}.btn{flex:1;min-width:140px;text-align:center;text-decoration:none;background:#1A4D2E;color:#fff;padding:12px;border-radius:8px;font-weight:bold}.btn.pdf{background:#c9a227;color:#1f2d3d}footer{text-align:center;font-size:13px;color:#636e72;padding:10px 0 24px}</style></head><body><header><h1>🏅 Certificate of Appreciation</h1><h1 dir="rtl">شهادة شكر وتقدير</h1><p>${escHtml(cert.studentName)}${cert.studentNameAr ? ' · ' + escHtml(cert.studentNameAr) : ''}</p></header><main>${box('en', '🇺🇸 English', L.en, L.enPdf, 'Save the picture', 'Print (PDF)')}${box('ar', '🇸🇦 العربية', L.ar, L.arPdf, 'حفظ الصورة', 'للطباعة (PDF)')}</main><footer>Learn With Ayman</footer></body></html>`);
  } catch (err) {
    console.error('🏅 Certificate page error:', err.message);
    res.status(500).send('Could not open the certificate.');
  }
};

// 🔌 The Facebook + Instagram connection (admin): status, the Connect button's address, and Facebook's answer
const metaStatus = async (req, res) => {
  try { res.json(await Meta.metaStatus()); } catch (err) { res.status(500).json({ message: 'Could not check the connection.' }); }
};
const metaConnect = async (req, res) => {
  try { res.json({ url: Meta.connectUrl(req.user._id) }); } catch (err) { res.status(err.expose ? 400 : 500).json({ message: err.expose ? err.message : 'Could not start the connection.' }); }
};
const metaCallback = async (req, res) => {
  const back = (q) => res.redirect(`${LMS}/certificates?${new URLSearchParams(q).toString()}`);
  if (req.query.error) return back({ meta: 'cancelled' });
  try {
    const r = await Meta.finishConnect(req.query.code, req.query.state);
    return back({ meta: 'ok', page: r.pageName, ig: r.igUsername });
  } catch (err) {
    console.error('🔌 Meta connect error:', Meta.errText(err));
    return back({ meta: 'error', why: Meta.errText(err).slice(0, 200) });
  }
};

module.exports = { metaStatus, metaConnect, metaCallback, myStudents, issue, mine, issued, postPublic, skip, file, page, defaultCaption, studentsOf };
