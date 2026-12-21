// 💼 Item 10 (3 Dec 2026): a SECRET WhatsApp message (owner code) reaches the phone with its real text, but the
// message log shows only the hidden text, and nothing is saved in the durable queue. (Needs the test database.)
// The phone is never really called: axios.get is replaced by a recorder.

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');

describe('secret WhatsApp messages', { skip: H.SKIP }, () => {
  const axios = require('axios');
  const calls = [];
  let savedGet;

  before(async () => {
    await H.startDb();
    await H.clearDb();
    savedGet = axios.get;
    axios.get = async (url, options) => {
      calls.push({ url, params: options && options.params });
      return { data: 'ok (test)' };
    };
  });
  after(async () => {
    axios.get = savedGet;
    await H.stopDb();
  });

  test('the phone gets the code; the log shows "[code hidden]"; the durable queue keeps nothing', async () => {
    const MessageLog = require('../../models/MessageLog');
    const QueuedMessage = require('../../models/QueuedMessage');
    const bot = require('../../utils/whatsappBot');
    bot._setLastSendAt(0); // 📨 Item 43: no 30-second wait in this test
    const target = 'https://chat.whatsapp.com/TESTonlyCodeGroup1';
    const ok = await bot.sendSecretMessage(target, '🔐 *Owner login code*\n\nYour code: *482913*', '🔐 Owner login code [code hidden]');
    assert.equal(ok, true);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].params.message.includes('482913'), 'the phone gets the real text');
    const logs = await MessageLog.find({}).lean();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].messageBody, '🔐 Owner login code [code hidden]');
    assert.ok(!JSON.stringify(logs).includes('482913'), 'the code is in no log');
    assert.equal(await QueuedMessage.countDocuments({}), 0);
  });

  test('📨 Item 43: every message waits 30 seconds after the last phone trigger, urgent ones too', async () => {
    const bot = require('../../utils/whatsappBot');
    assert.equal(bot.SEND_GAP_MS, 30000);
    calls.length = 0;
    bot._setLastSendAt(Date.now() - bot.SEND_GAP_MS + 1500); // the phone was triggered 28.5 s ago
    const t0 = Date.now();
    const savedLog = console.log;
    console.log = () => {}; // the queue's own log lines can garble the test runner's output (Node 22) while it waits
    let ok;
    try { ok = await bot.sendMessage('https://chat.whatsapp.com/TESTonlyGapGroup1', '⏰ Class Reminder (urgent words: Late, Alert)'); } finally { console.log = savedLog; }
    assert.equal(ok, true);
    assert.ok(Date.now() - t0 >= 1400, 'an urgent message still waited for the gap');
    assert.equal(calls.length, 1);
  });
});
