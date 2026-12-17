const cron = require('node-cron');
const User = require('../models/User');
const { sendMessage } = require('./whatsappBot');

// ==========================================
// ⏸️ STUDENT RETURN-DAY ALERTS (Step 3)
// ==========================================
// No automatic reactivation. On (or after) the return date, each message is sent once:
//   - Admin alerts group: 10:00 AM Cairo
//   - Student group (welcome back): 10:00 AM Eastern
// Teachers are NOT notified (decision 15 Nov).

const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

// Today's date (YYYY-MM-DD) in a time zone
const todayIn = (timeZone) => new Date().toLocaleDateString('en-CA', { timeZone });
// The stored return date (date only, saved as UTC midnight) as YYYY-MM-DD
const dayOf = (date) => new Date(date).toISOString().slice(0, 10);
const fmtDay = (date) => new Date(date).toLocaleDateString('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
const savedCount = (p) => Math.max(0, (p.savedTotalClasses || 0) - (p.savedClassesUsed || 0));

const adminReturnMessage = (user) => {
  const p = user.pause;
  const untilText = p.returnPrecision === 'month' ? new Date(p.returnDate).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }) : fmtDay(p.returnDate); // ⏸️ Step 30
  const untilLine = p.kind === 'full' ? `📅 *Paused until:* ${untilText}` : `🧳 *Away until:* ${untilText}`;
  const savedLine = p.kind === 'full' ? `\n🎒 *Saved classes:* ${savedCount(p)}` : '';
  return `السلام عليكم / Assalamu Alaikum 🌿\n\n⏰ *Student Return Today*\n👤 *Student:* ${user.name}\n${untilLine}${savedLine}\n\nPlease reactivate the subscription and confirm the schedule. ✅`;
};

const studentWelcomeMessage = (user) => {
  const p = user.pause;
  const classesLine = p.kind === 'full'
    ? `📚 Your ${savedCount(p)} saved classes are ready, and our team will confirm your schedule shortly, Insha'Allah.`
    : `📚 Your classes continue as scheduled, Insha'Allah.`;
  return `السلام عليكم / Assalamu Alaikum 🌙\n\n🎉 Welcome back, *${user.name}*! We're delighted to have you with us again.\n${classesLine}\n\n*Learn With Ayman Admin Team* 💚`;
};

// Students still paused whose return date has arrived and who haven't had this message yet
const dueStudents = async (sentField, timeZone) => {
  const today = todayIn(timeZone);
  // 🐛 Item 25 (12 Dec): a pause with no return date stores returnDate null; $exists let it through and null reads as 1 Jan 1970
  const paused = await User.find({ 'pause.kind': { $in: ['full', 'away'] }, 'pause.returnDate': { $ne: null } });
  return paused.filter((u) => !u.pause[sentField] && u.pause.returnDate && u.pause.returnPrecision !== 'none' && dayOf(u.pause.returnDate) <= today);
};

const runAdminReturnAlerts = async () => {
  try {
    const due = await dueStudents('adminAlertSentAt', 'Africa/Cairo');
    for (const user of due) {
      await sendMessage(ADMIN_GROUP_TARGET, adminReturnMessage(user));
      user.pause.adminAlertSentAt = new Date();
      await user.save();
    }
    if (due.length) console.log(`⏰ Return-day admin alerts sent: ${due.map((u) => u.name).join(', ')}`);
  } catch (error) {
    console.error('❌ Error sending return-day admin alerts:', error);
  }
};

const runStudentWelcomes = async () => {
  try {
    const due = await dueStudents('studentWelcomeSentAt', 'America/New_York');
    for (const user of due) {
      if (user.studentGroupId && user.studentGroupId.trim()) {
        await sendMessage(user.studentGroupId.trim(), studentWelcomeMessage(user));
      } else {
        await sendMessage(ADMIN_GROUP_TARGET, `⚠️ ${user.name} returns today but has no group link, so no welcome-back message was sent.`);
      }
      user.pause.studentWelcomeSentAt = new Date();
      await user.save();
    }
    if (due.length) console.log(`🎉 Welcome-back messages sent: ${due.map((u) => u.name).join(', ')}`);
  } catch (error) {
    console.error('❌ Error sending welcome-back messages:', error);
  }
};

// ==========================================
// ⏸️ ITEM 24 (12 Dec): FOLLOW UP A FULL PAUSE AFTER 1 MONTH
// ==========================================
// 1 month (30 days) after a Full pause started, if the student is still paused, the ADMIN group is asked to follow up.
// Once per pause (pause.monthAlertSentAt). Students already paused for longer count too. The student is NOT messaged.
const MONTH_DAYS = 30;

const adminPausedMonthMessage = (user) => `السلام عليكم / Assalamu Alaikum 🌿\n\n⏸️ *Paused for 1 month*\n👤 *Student:* ${user.name}\n\nPlease follow up: ask how they are, share our updates, and see if they want to come back.`;

const runPausedMonthAlerts = async () => {
  try {
    const cutoff = new Date(Date.now() - MONTH_DAYS * 24 * 60 * 60 * 1000);
    const due = (await User.find({ 'pause.kind': 'full' }))
      .filter((u) => !u.pause.monthAlertSentAt && u.pause.startedAt && new Date(u.pause.startedAt) <= cutoff);
    for (const user of due) {
      await sendMessage(ADMIN_GROUP_TARGET, adminPausedMonthMessage(user));
      user.pause.monthAlertSentAt = new Date();
      await user.save();
    }
    if (due.length) console.log(`⏸️ 1-month pause follow-ups sent: ${due.map((u) => u.name).join(', ')}`);
  } catch (error) {
    console.error('❌ Error sending the 1-month pause follow-ups:', error);
  }
};

// ==========================================
// 🔙 ITEM 39 (18 Dec): HEADS-UP 3 DAYS BEFORE THE RETURN DATE
// ==========================================
// Once per return date (pause.soonAlertSentAt; reset when the date changes), to the ADMIN group only, so the schedule
// can be confirmed with the family and the teacher in time. The return-day alert above still comes on the day.
const SOON_DAYS = 3;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const adminSoonReturnMessage = (user, daysLeft) => {
  const p = user.pause;
  const untilText = p.returnPrecision === 'month' ? new Date(p.returnDate).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }) : fmtDay(p.returnDate);
  const kindLine = p.kind === 'full' ? `⏸️ *Paused* · 🎒 *Saved classes:* ${savedCount(p)}` : '🧳 *Away* (subscription continues)';
  const inText = daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`;
  return `السلام عليكم / Assalamu Alaikum 🌿\n\n🔜 *Student returns ${inText}*\n👤 *Student:* ${user.name}\n📅 *Return:* ${untilText}\n${kindLine}\n\nPlease confirm the schedule with the family and the teacher before the return. ✅`;
};

const runSoonReturnAlerts = async () => {
  try {
    const today = todayIn('Africa/Cairo');
    const last = addDays(today, SOON_DAYS);
    const paused = await User.find({ 'pause.kind': { $in: ['full', 'away'] }, 'pause.returnDate': { $ne: null } });
    const due = paused.filter((u) => !u.pause.soonAlertSentAt && !u.pause.adminAlertSentAt && u.pause.returnPrecision !== 'none'
      && dayOf(u.pause.returnDate) > today && dayOf(u.pause.returnDate) <= last);
    for (const user of due) {
      const daysLeft = Math.round((Date.parse(`${dayOf(user.pause.returnDate)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
      await sendMessage(ADMIN_GROUP_TARGET, adminSoonReturnMessage(user, daysLeft));
      user.pause.soonAlertSentAt = new Date();
      await user.save();
    }
    if (due.length) console.log(`🔜 3-day return heads-ups sent: ${due.map((u) => u.name).join(', ')}`);
  } catch (error) {
    console.error('❌ Error sending the 3-day return heads-ups:', error);
  }
};

cron.schedule('0 10 * * *', async () => { await runAdminReturnAlerts(); await runPausedMonthAlerts(); await runSoonReturnAlerts(); }, { timezone: 'Africa/Cairo' }); // ⏸️ Item 24: the 1-month follow-up rides on the same 10:00 Cairo cron · 🔙 Item 39: and the 3-day heads-up
cron.schedule('0 10 * * *', runStudentWelcomes, { timezone: 'America/New_York' });

// 📅 Item 15 (7 Dec): planned pauses start on their day (Cairo). Every hour, and once a minute after the server starts.
const runPlannedPauses = () => require('../controllers/pauseController').startPlannedPauses().catch((e) => console.error('❌ Planned pauses:', e.message));
cron.schedule('5 * * * *', runPlannedPauses, { timezone: 'Africa/Cairo' });
setTimeout(runPlannedPauses, 60 * 1000);

module.exports = { runAdminReturnAlerts, runStudentWelcomes, adminReturnMessage, studentWelcomeMessage, runPausedMonthAlerts, adminPausedMonthMessage, runSoonReturnAlerts, adminSoonReturnMessage }; // ⏸️ Item 24 · 🔙 Item 39
