
const axios = require('axios');
const MessageLog = require('../models/MessageLog');
const QueuedMessage = require('../models/QueuedMessage'); // 📨 Step 14: durable copy of the queue (survives a restart)
const { phoneLink } = require('./phoneLink'); // 📞 6 Dec: family numbers → wa.me chat links

// ✅ UPDATED: New MacroDroid Webhook URL
const MACRODROID_URL = 'https://trigger.macrodroid.com/a742c6db-981b-496a-a198-15aa0fcce4ea/send_msg';

// ⏱️ Minimum gap between two phone triggers (milliseconds)
// 📨 Item 43 (22 Dec, Ayman): 20 s was shorter than the phone's routine (about 17-20 s, then backup Send clicks, Back
// and Home), so the next message sometimes arrived mid-paste and the first one stayed as an unsent draft. Now 30 s,
// for EVERY message (urgent, secret, held, resumed, retried: no exceptions). A message 1 minute late is better than
// a message that never arrives. Urgent messages still go to the FRONT of the line, but they wait the 30 s too.
const SEND_GAP_MS = 30000;

// 📨 Step 14: how old a "left waiting" message can be and still be resumed after a restart.
// Older than this → reported to the admin instead of being sent out of context.
const RESUME_MAX_AGE_MS = 3 * 60 * 60 * 1000; // 3 hours

// 🔁 30 Nov: when the phone service refuses a message (5xx, e.g. 503) or cannot be reached, the phone was NOT
// triggered, so the message is tried ONCE more after this wait. Other errors (timeouts) may have reached the
// phone, so they are not retried (no double messages).
const RETRY_AFTER_MS = 60000;
const isRetryable = (error) => (error && error.response && error.response.status >= 500)
    || ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(error && error.code);
const ADMIN_GROUP_TARGET = process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd';

// 🚦 THE UNIVERSAL MESSAGE QUEUE SYSTEM
const messageQueue = [];
let isProcessing = false;
// 📨 Item 43: starts at "now", so the first message after a restart also waits 30 s (the old server may have just
// triggered the phone a moment before it stopped)
let lastSendAt = Date.now(); // ✨ NEW: remembers WHEN the phone was last triggered

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// 📨 Step 14: mark the durable copy as handled (an attempt was made; MessageLog has the sent/failed detail)
const markQueuedDone = async (logId) => {
    if (!logId) return;
    try {
        await QueuedMessage.findByIdAndUpdate(logId, { status: 'done' });
    } catch (dbError) {}
};

const processQueue = async () => {
    if (isProcessing) return;
    isProcessing = true;

    while (messageQueue.length > 0) {

        // ✨ THE FIX: Always respect the gap since the LAST send, even if the queue was empty.
        // We wait BEFORE picking the next message, so an urgent message that arrives
        // during the wait can still jump to the front.
        const waitMs = lastSendAt + SEND_GAP_MS - Date.now();
        if (waitMs > 0) {
            console.log(`⏳ Queue pause: Waiting ${Math.ceil(waitMs / 1000)}s for MacroDroid to finish UI automation...`);
            await sleep(waitMs);
        }

        const { remoteJid, text, resolve, logId, retried, logText } = messageQueue.shift(); // 🔐 Item 10: logText = what the logs show for a secret message

        let cleanTarget = remoteJid ? remoteJid.replace(/@s\.whatsapp\.net/gi, '').replace(/@g\.us/gi, '').trim() : '';

        // ✨ SMART URL BUILDER: Ensure MacroDroid always gets a full HTTP link
        if (cleanTarget && !cleanTarget.startsWith('http')) {
            if (phoneLink(cleanTarget)) {
                cleanTarget = phoneLink(cleanTarget); // 📞 6 Dec: a phone number → a normal chat (it used to become a group link or be refused)
            } else if (/^[a-zA-Z0-9_-]{10,30}$/.test(cleanTarget)) {
                cleanTarget = `https://chat.whatsapp.com/${cleanTarget}`;
            } else if (/^\d+$/.test(cleanTarget)) {
                cleanTarget = `https://wa.me/${cleanTarget}`;
            }
        }

        // 🛑 SAFETY CHECK: Prevent Android intent crashes
        if (!cleanTarget.startsWith('http') || cleanTarget.includes(' ') || cleanTarget === '') {
            console.log(`⚠️ Aborted: Invalid URL target (${cleanTarget}).`);
            try {
                await MessageLog.create({
                    recipient: cleanTarget || 'Unknown',
                    messageBody: logText || text || 'No text provided',
                    status: 'failed',
                    errorMessage: `Aborted by System: '${cleanTarget}' is not a valid web link.`
                });
            } catch (dbError) {}
            await markQueuedDone(logId);
            resolve(false);
            continue; // Nothing was sent to the phone, so no gap is needed
        }

        try {
            console.log(`📱 Routing message through phone to: ${cleanTarget}`);

            const response = await axios.get(MACRODROID_URL, {
                params: {
                    phone: cleanTarget,
                    message: text
                }
            });

            lastSendAt = Date.now(); // ✨ NEW: phone was triggered, start the gap clock

            console.log(`🚀 Phone trigger response:`, response.data);

            try {
                await MessageLog.create({
                    recipient: cleanTarget,
                    messageBody: logText || text,
                    status: 'sent'
                });
            } catch (dbError) {}

            await markQueuedDone(logId);
            resolve(true);

        } catch (error) {
            lastSendAt = Date.now(); // ✨ NEW: be safe, the phone may have been triggered anyway

            console.error('❌ Failed to trigger physical phone automation:', error.message);
            // 🔁 30 Nov: first refusal → try again in 1 minute (the durable copy stays 'pending', so a restart resumes it)
            if (!retried && isRetryable(error)) {
                console.log(`🔁 Phone service refused (${error.message}). Trying again in ${RETRY_AFTER_MS / 1000}s.`);
                setTimeout(() => enqueue({ remoteJid, text, urgent: !!logText, logId, resolve, retried: true, logText }), RETRY_AFTER_MS);
                continue;
            }
            try {
                await MessageLog.create({
                    recipient: cleanTarget,
                    messageBody: logText || text || 'No text provided',
                    status: 'failed',
                    errorMessage: `Phone Error: ${error.message}${retried ? ' (also failed when tried again 1 minute later)' : ''}`
                });
            } catch (dbError) {}
            await markQueuedDone(logId);
            resolve(false);
        }
    }

    isProcessing = false;
};

// Adds one message to the in-memory queue (urgent jumps to the front) and starts the queue.
// `resolve` may be a no-op when resuming a message left over from before a restart (its original
// caller is long gone by then).
const enqueue = ({ remoteJid, text, urgent, logId, resolve = () => {}, retried = false, logText = null }) => {
    if (urgent) {
        console.log('🚨 URGENT MESSAGE DETECTED: Jumping to the front of the queue.');
        messageQueue.unshift({ remoteJid, text, resolve, logId, retried, logText });
    } else {
        messageQueue.push({ remoteJid, text, resolve, logId, retried, logText });
    }
    processQueue();
};

// ✅ THE FIX: Add a double newline at the end of the text to isolate links
// This prevents the word "message" or other Android clipboard artifacts from corrupting the URL.
// 3 Dec: pulled out of sendMessage so queueMessages below prepares a message in EXACTLY the same
// way. If these two ever drifted apart, a message would be urgent down one road and not the other.
// 🔧 13 Dec (Ayman: the welcome stopped at "(homework"): the phone cuts a message at the first "&", so an "&"
// in words becomes "and" ("&&" too). Links keep theirs ("?a=1&b=2" is left as it is).
const safeTextOf = (text) => String(text || '').trim().replace(/\S*&\S*/g, (word) => (/^https?:\/\//i.test(word) ? word : word.replace(/\s*&+\s*/g, ' and ').trim() || 'and')) + '\n\n';
const isUrgentText = (safeText) => safeText.includes('Late') || safeText.includes('Absent') || safeText.includes('Reminder') || safeText.includes('Alert');

// 📨 Step 14: save a durable copy BEFORE anything is attempted, so a restart while this is
// still waiting in line never loses it silently.
const saveDurableCopy = async (remoteJid, safeText, isUrgent) => {
    try {
        const saved = await QueuedMessage.create({ recipient: remoteJid || 'Unknown', messageBody: safeText, urgent: isUrgent, status: 'pending' });
        return saved._id;
    } catch (dbError) {
        console.error('📨 Could not save the durable queue copy:', dbError.message);
        return null;
    }
};

// ✨ VIP PRIORITY QUEUE SYSTEM (Funnels ALL messages universally)
const sendMessage = (remoteJid, text) => {
    return new Promise(async (resolve) => {
        const safeText = safeTextOf(text);
        const isUrgent = isUrgentText(safeText);
        const logId = await saveDurableCopy(remoteJid, safeText, isUrgent);

        enqueue({ remoteJid, text: safeText, urgent: isUrgent, logId, resolve });
    });
};

// 🚀 3 Dec: PUT SEVERAL MESSAGES IN THE QUEUE AND COME STRAIGHT BACK.
// sendMessage() only resolves once the phone has ACTUALLY sent, and the queue keeps a 30-second (Item 43)
// gap, so a controller that awaits three messages makes the person on the website wait about 40
// seconds for its answer - and far longer if the queue is already busy with class reminders, in
// which case the page gives up and tells a family their booking failed when it did not.
// This saves the durable copy of EVERY message first, in the order given, then puts them all in
// the queue and returns. Awaiting it costs a few database inserts, not a single phone send.
// The phone still sends them one at a time, 30 seconds apart (Item 43), and urgent messages still jump the
// queue, exactly as before. Nothing about the queue itself is changed.
const queueMessages = async (list) => {
    for (const item of (list || [])) {
        if (!item) continue;
        if (!item.text) { console.error('📨 queueMessages: a message with no text was skipped.'); continue; }
        // A missing target (e.g. a teacher with no group link) is NOT skipped quietly: it goes
        // through exactly as sendMessage sent it before, so it still appears as ❌ FAILED in the
        // Bot Message Log. A teacher who was never told must be visible, not silently dropped.
        if (!item.to) console.error('📨 queueMessages: a message has no target - it will be recorded as FAILED.');
        const safeText = safeTextOf(item.text);
        const isUrgent = isUrgentText(safeText);
        const logId = await saveDurableCopy(item.to, safeText, isUrgent);
        enqueue({ remoteJid: item.to, text: safeText, urgent: isUrgent, logId });
    }
};

// 🔐 Item 10 (3 Dec): a SECRET message (owner login codes). It jumps to the FRONT of the queue, it is NOT saved in
// QueuedMessage (after a restart it is simply gone: a new code can be asked for), and the MessageLog copy shows
// `logText` instead of the real text, so a code never sits in a log that admins can read. Other messages are unchanged.
const sendSecretMessage = (remoteJid, text, logText = '🔐 [secret message: text hidden]') => {
    return new Promise((resolve) => {
        const safeText = (text || '').trim() + '\n\n';
        enqueue({ remoteJid, text: safeText, urgent: true, logId: null, resolve, logText: logText || '🔐 [secret message: text hidden]' });
    });
};

// ↩️ STEP 31 (28 Nov): messages of an admin action (postpone, cancel, book, credit, pause) wait HOLD_MS before they
// join the queue, so an Undo within that minute sends nothing. Saved as 'held' (a restart keeps them); release and
// cancel are both single database updates on status 'held', so a message is never both sent and cancelled.
const HOLD_MS = 60 * 1000;
const holdTimers = new Map(); // actionId → [timeouts]
const releaseHeld = async (id) => {
    try {
        const row = await QueuedMessage.findOneAndUpdate({ _id: id, status: 'held' }, { status: 'pending' }, { new: true });
        if (row) enqueue({ remoteJid: row.recipient, text: row.messageBody, urgent: row.urgent, logId: row._id });
    } catch (dbError) {
        console.error('📨 Could not release a held message:', dbError.message);
    }
};
const sendMessageHeld = async (remoteJid, text, actionId, holdMs = HOLD_MS) => {
    const safeText = (text || '').trim() + '\n\n';
    const isUrgent = safeText.includes('Late') || safeText.includes('Absent') || safeText.includes('Reminder') || safeText.includes('Alert');
    let row;
    try {
        row = await QueuedMessage.create({ recipient: remoteJid || 'Unknown', messageBody: safeText, urgent: isUrgent, status: 'held', actionId: String(actionId), releaseAt: new Date(Date.now() + holdMs) });
    } catch (dbError) {
        console.error('📨 Could not hold the message, sending it now:', dbError.message);
        sendMessage(remoteJid, text);
        return true;
    }
    const timer = setTimeout(() => releaseHeld(row._id), holdMs);
    holdTimers.set(String(actionId), [...(holdTimers.get(String(actionId)) || []), timer]);
    return true;
};
// Undo: cancel the messages of an action that are still waiting. Returns how many were stopped.
const cancelHeld = async (actionId) => {
    (holdTimers.get(String(actionId)) || []).forEach(clearTimeout);
    holdTimers.delete(String(actionId));
    const r = await QueuedMessage.updateMany({ actionId: String(actionId), status: 'held' }, { status: 'cancelled' });
    return r.modifiedCount || 0;
};

// 📨 Step 14: on startup, pick up anything left "pending" from before a restart.
// Recent ones are resumed in their original order; anything too old to resend sensibly is
// reported to the admin instead (never resent blindly, never silently dropped).
const resumePendingQueue = async () => {
    let pending;
    try {
        pending = await QueuedMessage.find({ status: 'pending' }).sort({ createdAt: 1 });
    } catch (dbError) {
        console.error('📨 Could not check for messages left over from before a restart:', dbError.message);
        return;
    }
    // ↩️ Step 31: held messages: release when due (now, if the minute passed during the restart)
    try {
        const held = await QueuedMessage.find({ status: 'held' });
        held.forEach((m) => {
            const wait = Math.max(0, new Date(m.releaseAt || 0).getTime() - Date.now());
            const timer = setTimeout(() => releaseHeld(m._id), wait);
            if (m.actionId) holdTimers.set(m.actionId, [...(holdTimers.get(m.actionId) || []), timer]);
        });
    } catch (dbError) {
        console.error('📨 Could not check held messages:', dbError.message);
    }
    if (!pending.length) return;

    const cutoff = Date.now() - RESUME_MAX_AGE_MS;
    const fresh = pending.filter((m) => m.createdAt.getTime() >= cutoff);
    const stale = pending.filter((m) => m.createdAt.getTime() < cutoff);

    if (fresh.length) {
        console.log(`📨 Resuming ${fresh.length} message(s) left over from before a restart.`);
        fresh.forEach((m) => enqueue({ remoteJid: m.recipient, text: m.messageBody, urgent: m.urgent, logId: m._id }));
    }

    if (stale.length) {
        console.log(`📨 ${stale.length} message(s) are too old to resume safely; reporting to the admin.`);
        const ids = stale.map((m) => m._id);
        try {
            await QueuedMessage.updateMany({ _id: { $in: ids } }, { status: 'lost' });
        } catch (dbError) {}
        const lines = stale.slice(0, 10).map((m) => {
            const when = new Date(m.createdAt).toLocaleString('en-US', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
            const preview = (m.messageBody || '').replace(/\s+/g, ' ').trim().slice(0, 70);
            return `• ${when} Cairo → ${m.recipient}: "${preview}${preview.length === 70 ? '…' : ''}"`;
        });
        const more = stale.length > 10 ? `\n…and ${stale.length - 10} more.` : '';
        const report = `⚠️ *Messages lost in a restart*\n\nThe server restarted while ${stale.length} WhatsApp message(s) were still waiting to be sent. They were too old to send automatically once the server came back, so they were NOT sent:\n\n${lines.join('\n')}${more}\n\nPlease check if any of these still need to go out by hand.`;
        enqueue({ remoteJid: ADMIN_GROUP_TARGET, text: report, urgent: false });
    }
};

resumePendingQueue();

const client = {
    sendMessage: async (jid, payload) => {
        const msgText = typeof payload === 'object' ? payload.text : payload;
        return await sendMessage(jid, msgText);
    }
};

const _setLastSendAt = (ms) => { lastSendAt = ms; }; // tests only (📨 Item 43)

module.exports = { client, sendMessage, sendMessageHeld, cancelHeld, HOLD_MS, queueMessages, sendSecretMessage, SEND_GAP_MS, _setLastSendAt }; // ↩️ Step 31: held messages · 🚀 3 Dec: queueMessages · 🔐 Item 10: secret messages
