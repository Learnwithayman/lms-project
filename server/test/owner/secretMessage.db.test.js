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
});
