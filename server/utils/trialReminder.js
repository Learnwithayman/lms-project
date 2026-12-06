// 🎁 7 Dec: the 1-hour reminder for a FREE TRIAL family, with the teacher's room link.
// A trial family has no WhatsApp group, so the normal student reminder never reached them (on 6 Dec Ayman had
// to send the link by hand). A trial class says who to tell in its calendar description:
//   FreeTrialFor: <name>   ParentWhatsApp: <number>   FamilyTimeZone: <zone>
// (written by the website booking and by "📅 Book the trial" in Enrollments).

// The trial lines of a class description, or null when the class is not a free trial
const parseTrial = (description) => {
    const text = String(description || '');
    const line = (key) => {
        const m = text.match(new RegExp(`${key}\\s*:\\s*([^\\n<]+)`, 'i'));
        return m ? m[1].trim() : '';
    };
    const name = line('FreeTrialFor');
    const phone = line('ParentWhatsApp');
    if (!name || !phone) return null;
    return { name, phone, timeZone: line('FamilyTimeZone') };
};

// "7:00 PM" in the family's zone; Cairo time (said so) when the zone is missing or unknown
const familyClock = (start, timeZone) => {
    const opts = { hour: 'numeric', minute: '2-digit' };
    try {
        if (timeZone) return `${new Date(start).toLocaleTimeString('en-US', { ...opts, timeZone })} your time`;
    } catch (e) { /* unknown zone: Cairo below */ }
    return `${new Date(start).toLocaleTimeString('en-US', { ...opts, timeZone: 'Africa/Cairo' })} Cairo time`;
};

// The message. The class title stays in it in bold (*title*): the reminder job uses it to never send twice.
const trialFamilyReminder = ({ trial, title, start, startsIn, teacherName, joinLink, zoomExtra }) =>
    `السلام عليكم / Assalamu Alaikum *${trial.name}* 🌿\n\n` +
    `🔔 *Free trial reminder*\n` +
    `Your class *${title}* starts in ${startsIn}, at *${familyClock(start, trial.timeZone)}*${teacherName ? `, with *Teacher ${teacherName}*` : ''}.\n\n` +
    `🔗 *Join Here:*\n${joinLink || 'We will send you the link shortly.'}${zoomExtra || ''}\n\n` +
    `See you soon, Insha'Allah!\n\nWarm regards,\n*Learn With Ayman Support Team*`;

module.exports = { parseTrial, familyClock, trialFamilyReminder };
