// 🎁 7 Dec: the free trial family reminder (made-up names and numbers only)
const test = require('node:test');
const assert = require('node:assert');
const { parseTrial, familyClock, trialFamilyReminder } = require('../utils/trialReminder');

const description = [
    'TeacherGroupLink: https://chat.whatsapp.com/TESTteacherGroup1',
    'FreeTrialFor: Test Family',
    'ParentWhatsApp: +15550100123',
    'FamilyTimeZone: America/New_York',
    'LeadId: 0123456789abcdef01234567',
    '',
    'Booked by the family from the website (free trial, 30 minutes).'
].join('\n');

test('a trial description gives the name, the number and the zone; a normal class gives null', () => {
    assert.deepStrictEqual(parseTrial(description), { name: 'Test Family', phone: '+15550100123', timeZone: 'America/New_York' });
    assert.strictEqual(parseTrial('TeacherGroupLink: https://chat.whatsapp.com/X\nStudentGroupLink: https://chat.whatsapp.com/Y'), null);
    assert.strictEqual(parseTrial('FreeTrialFor: Test Family'), null); // no number: nobody to tell
    assert.strictEqual(parseTrial(undefined), null);
});

test('the time is in the family zone, or Cairo time when the zone is missing or unknown', () => {
    const start = new Date('2026-12-21T00:00:00Z'); // 7 PM New York = 2 AM Cairo
    assert.strictEqual(familyClock(start, 'America/New_York'), '7:00 PM your time');
    assert.strictEqual(familyClock(start, ''), '2:00 AM Cairo time');
    assert.strictEqual(familyClock(start, 'Not/AZone'), '2:00 AM Cairo time');
});

test('the message has the bold title (so it is never sent twice), the time, the teacher and the link', () => {
    const text = trialFamilyReminder({
        trial: parseTrial(description), title: '🎁 Free trial: Test Family', start: new Date('2026-12-21T00:00:00Z'),
        startsIn: 'exactly *1 Hour*', teacherName: 'Sara', joinLink: 'https://zoom.example/j/1', zoomExtra: '\n🆔 *Meeting ID:* 1'
    });
    assert.ok(text.includes('*🎁 Free trial: Test Family*'));
    assert.ok(text.includes('Free trial reminder'));
    assert.ok(text.includes('*7:00 PM your time*'));
    assert.ok(text.includes('*Teacher Sara*'));
    assert.ok(text.includes('https://zoom.example/j/1\n🆔 *Meeting ID:* 1'));
    const noLink = trialFamilyReminder({ trial: parseTrial(description), title: 'T', start: new Date(), startsIn: '*40 minutes*', teacherName: '', joinLink: '', zoomExtra: '' });
    assert.ok(noLink.includes('We will send you the link shortly.'));
    assert.ok(!noLink.includes('Teacher '));
});
