// 📞 6 Dec: family numbers must become normal WhatsApp chat links, and group codes must stay groups.
const test = require('node:test');
const assert = require('node:assert');
const { phoneLink } = require('../utils/phoneLink');

test('phone numbers in every usual shape become a wa.me chat link', () => {
    assert.strictEqual(phoneLink('+15550100123'), 'https://wa.me/15550100123');
    assert.strictEqual(phoneLink('+1 (555) 010-0123'), 'https://wa.me/15550100123');
    assert.strictEqual(phoneLink('15550100123'), 'https://wa.me/15550100123');
    assert.strictEqual(phoneLink('0015550100123'), 'https://wa.me/15550100123');
    assert.strictEqual(phoneLink('+20 10 0000 0001'), 'https://wa.me/201000000001');
    assert.strictEqual(phoneLink('+447700900123'), 'https://wa.me/447700900123');
});

test('group codes, links, names and too-short or too-long digits are not phone numbers', () => {
    assert.strictEqual(phoneLink('TESTonlyAdminGroup2'), null);
    assert.strictEqual(phoneLink('AbCdEf1234567890xyZ'), null);
    assert.strictEqual(phoneLink('https://chat.whatsapp.com/TESTgroup1'), null);
    assert.strictEqual(phoneLink('Ayman'), null);
    assert.strictEqual(phoneLink('12345'), null);
    assert.strictEqual(phoneLink('1234567890123456'), null);
    assert.strictEqual(phoneLink(''), null);
    assert.strictEqual(phoneLink(undefined), null);
});
