// ✏️ Row 56 (28 Dec 2026): renaming a student in Manage Users also renames their classes in Google Calendar
// (title + StudentGroupName line; a weekly class once for its series). A brother/sister on the same group link and
// group classes are not touched. Google Calendar is a fake here. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

let existing = [];
let masters = [];
const patched = [];
const fakeCalendar = {
  events: {
    list: async () => ({ data: { items: existing } }),
    insert: async ({ requestBody }) => ({ data: { id: 'x', ...requestBody } }),
    delete: async () => ({}),
    get: async ({ eventId }) => ({ data: masters.find((e) => e.id === eventId) || existing.find((e) => e.id === eventId) }),
    patch: async ({ eventId, requestBody }) => { patched.push({ eventId, requestBody }); return { data: {} }; }
  }
};
const schedulePath = require.resolve('../controllers/scheduleController');
const fakeSchedule = new Module(schedulePath);
fakeSchedule.filename = schedulePath;
fakeSchedule.loaded = true;
fakeSchedule.exports = { calendar: fakeCalendar };
require.cache[schedulePath] = fakeSchedule;

const H = require('./owner/helpers');
const W = require('../utils/whatsappBot');
const sent = [];
W.sendMessage = async (to, text) => { sent.push({ to, text }); return true; };

const { updateUserProfile } = require('../controllers/userController');

const FAMILY = 'https://chat.whatsapp.com/TESTfamilyRename1';
const TEACHER = 'https://chat.whatsapp.com/TESTteacherRename1';
const ev = (id, name, days, extra = {}) => {
  const start = new Date(Date.now() + days * 86400000);
  return {
    id, status: 'confirmed', summary: name,
    description: `TeacherGroupLink: ${TEACHER}\nStudentGroupLink: ${FAMILY}\nStudentGroupName: ${name}\nZoom Link: https://zoom.us/j/123`,
    start: { dateTime: start.toISOString(), timeZone: 'America/New_York' }, end: { dateTime: new Date(start.getTime() + 3600000).toISOString(), timeZone: 'America/New_York' },
    ...extra
  };
};
const run = (req) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(s) { this.statusCode = s; return this; }, json(d) { resolve({ status: this.statusCode, data: d }); return this; } };
  updateUserProfile(req, res, (err) => (err ? reject(err) : resolve({ status: res.statusCode })));
});

describe('✏️ Row 56: a new student name goes to Google Calendar', { skip: H.SKIP }, () => {
  let boy;
  before(async () => { await H.startDb(); });
  after(async () => { await H.stopDb(); });
  beforeEach(async () => {
    await H.clearDb();
    patched.length = 0; sent.length = 0;
    boy = await H.makeUser({ name: 'Nessren Ahmad', email: 'boy.rename@test.local', role: 'student', studentGroupId: FAMILY });
    await H.makeUser({ name: 'Sara Ahmad', email: 'sis.rename@test.local', role: 'student', studentGroupId: FAMILY });
    existing = [
      ev('w1', 'Nessren Ahmad', 2, { recurringEventId: 'boySeries' }),
      ev('w2', 'Nessren Ahmad', 9, { recurringEventId: 'boySeries' }),
      ev('mk', '🎒 Makeup: Nessren Ahmad', 4),
      ev('sis', 'Sara Ahmad', 3, { recurringEventId: 'sisSeries' }),
      ev('grp', '👥 Group: Nessren Ahmad', 5, { description: `TeacherGroupLink: ${TEACHER}\nStudentGroupLink: ${FAMILY}\nStudentGroupName: 👥 Group: Nessren Ahmad\nLMSGroupID: abc` })
    ];
    masters = [{ ...existing[0], id: 'boySeries' }, { ...existing[3], id: 'sisSeries' }];
  });

  test('the series once, the makeup, nothing of the sister or the group; the save says how many', async () => {
    const r = await run({ params: { id: String(boy._id) }, body: { name: 'Mohammed Ahmad' }, user: { role: 'admin' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.name, 'Mohammed Ahmad');
    assert.ok(r.data.calendarNote.includes('2 class(es) renamed'), r.data.calendarNote);
    assert.deepEqual(patched.map((p) => p.eventId).sort(), ['boySeries', 'mk']);
    const series = patched.find((p) => p.eventId === 'boySeries').requestBody;
    assert.equal(series.summary, 'Mohammed Ahmad');
    assert.ok(series.description.includes('StudentGroupName: Mohammed Ahmad'));
    assert.ok(series.description.includes('Zoom Link: https://zoom.us/j/123') && series.description.includes(FAMILY), 'other lines stay');
    assert.equal(patched.find((p) => p.eventId === 'mk').requestBody.summary, '🎒 Makeup: Mohammed Ahmad');
    assert.equal(sent.length, 0, 'no WhatsApp message');
  });

  test('saving without a name change touches nothing', async () => {
    const r = await run({ params: { id: String(boy._id) }, body: { name: 'Nessren Ahmad', timezone: 'America/Chicago' }, user: { role: 'admin' } });
    assert.equal(r.status, 200);
    assert.equal(patched.length, 0);
    assert.equal(r.data.calendarNote, undefined);
  });
});
