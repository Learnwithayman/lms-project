// 📞 6 Dec: a family's WhatsApp NUMBER becomes a normal chat link (https://wa.me/<digits>).
// Before this, "+1 555..." was refused by the sender (not a web link), and plain digits such as "5550100123"
// were turned into a GROUP link (chat.whatsapp.com/5550100123), so families never got the website's messages.
// A number may have a leading "+" or "00", spaces, dashes, dots and brackets. Group codes have letters, so
// they never match. Anything that is not a phone number gives null and is handled as before.
const phoneLink = (target) => {
    const raw = String(target || '').trim();
    if (!/^(\+|00)?[\d\s().-]+$/.test(raw)) return null;
    let digits = raw.replace(/\D/g, '');
    if (raw.startsWith('00')) digits = digits.slice(2);
    if (digits.length < 8 || digits.length > 15) return null; // international numbers are 8 to 15 digits
    return `https://wa.me/${digits}`;
};

module.exports = { phoneLink };
