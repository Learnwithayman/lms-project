// 📎 Item 47 step 3 (25 Dec 2026): files in Google Drive: save, open, move to the bin.
// They are in the academy's Shared Drive "LMS files", in one folder per student > one per month. The robot that reads the
// Calendar is a member of this one Shared Drive (it may add and bin; only Ayman can delete forever). No file ever gets a
// public link: families and teachers open it through the LMS only.
const path = require('path');
const fs = require('fs');
const { Readable } = require('stream');

const DRIVE_ID = '0AHD1LT1oPuk4Uk9PVA'; // the Shared Drive "LMS files" (an address, not a secret)
const QUICK = { timeout: 15000 };
const SLOW = { timeout: 60000 }; // sending or reading a file
const FOLDER = 'application/vnd.google-apps.folder';
const everywhere = { supportsAllDrives: true };

let drive = null;
let robot = null; // its login, for the one call the package does not have (openUpload)
const getDrive = () => {
  if (!drive) {
    const { google } = require('googleapis');
    let keyFile = path.join(__dirname, '..', 'credentials.json');
    if (!fs.existsSync(keyFile)) keyFile = path.join(__dirname, '..', '..', 'credentials.json');
    const auth = new google.auth.GoogleAuth({ keyFile, scopes: ['https://www.googleapis.com/auth/drive'] });
    drive = google.drive({ version: 'v3', auth });
    robot = auth;
  }
  return drive;
};

const codeOf = (err) => Number(err?.response?.status || err?.status || err?.code) || 0;
const isFull = (err) => ['storageQuotaExceeded', 'quotaExceeded', 'teamDriveFileLimitExceeded'].includes(err?.response?.data?.error?.errors?.[0]?.reason);

// What the file really is, from its first bytes (a name or a label can lie). null = not allowed
const realType = (b) => {
  if (!Buffer.isBuffer(b) || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
};

// The folders are found by a hidden mark, so Ayman may rename them (not move them). Always asked with "in parents": without it
// Google does not show a new folder for a long time (seen 25 Dec), and the student would get a second one. Remembered while the server runs; two files sent at
// the same moment wait for the same folder instead of making it twice.
const folders = new Map(); // mark → Promise of the folder's id
const folder = (mark, name, parent) => {
  if (!folders.has(mark)) {
    const job = (async () => {
      const q = `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents and appProperties has { key='lmsFolder' and value='${mark}' }`;
      const found = await getDrive().files.list({ q, corpora: 'drive', driveId: DRIVE_ID, includeItemsFromAllDrives: true, ...everywhere, orderBy: 'createdTime', fields: 'files(id)' }, QUICK);
      if (found.data.files?.length) return found.data.files[0].id;
      const made = await getDrive().files.create({ ...everywhere, fields: 'id', requestBody: { name, mimeType: FOLDER, parents: [parent], appProperties: { lmsFolder: mark } } }, QUICK);
      return made.data.id;
    })();
    job.catch(() => folders.delete(mark));
    folders.set(mark, job);
  }
  return folders.get(mark);
};

// To the bin. Already gone = fine
const bin = async (driveId) => {
  try {
    await getDrive().files.update({ fileId: driveId, ...everywhere, fields: 'id', requestBody: { trashed: true } }, QUICK);
  } catch (err) {
    if (codeOf(err) !== 404) throw err;
  }
};

// → the file's id in Drive, only when Google has the whole file. `id` = the id of the row in our own list
const save = async ({ id, account, name, type, buffer, now = new Date() }) => {
  const month = now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).slice(0, 7);
  const marks = [String(account._id), `${account._id}-${month}`];
  const put = async () => {
    const parent = await folder(marks[1], month, await folder(marks[0], account.name || 'Student', DRIVE_ID));
    const { data } = await getDrive().files.create({
      ...everywhere,
      fields: 'id,size,trashed',
      requestBody: { name, parents: [parent], appProperties: { lmsFile: String(id) } },
      media: { mimeType: type, body: Readable.from([buffer]) }
    }, SLOW);
    return data;
  };
  let saved = null;
  try { saved = await put(); } catch (err) { if (codeOf(err) !== 404) throw err; }
  if (!saved || saved.trashed) { // the remembered folder was deleted by hand: look again, once
    marks.forEach((m) => folders.delete(m));
    saved = await put();
  }
  if (saved.trashed || Number(saved.size) !== buffer.length) {
    await bin(saved.id).catch(() => {});
    throw new Error('Google Drive did not keep the whole file.');
  }
  return saved.id;
};

const read = async (driveId) => {
  const { data } = await getDrive().files.get({ fileId: driveId, alt: 'media', ...everywhere }, { ...SLOW, responseType: 'arraybuffer' });
  return Buffer.from(data);
};

// 🎥 Step 12e: a big video goes from the browser straight to Google. → an address that takes this one file, from this one page
const openUpload = async ({ id, account, name, type, size, origin, now = new Date() }) => {
  const month = now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).slice(0, 7);
  const marks = [String(account._id), `${account._id}-${month}`];
  const ask = async () => {
    const parent = await folder(marks[1], month, await folder(marks[0], account.name, DRIVE_ID));
    getDrive();
    const res = await robot.request({
      url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size), Origin: origin },
      body: JSON.stringify({ name, parents: [parent], appProperties: { lmsFile: String(id) } }),
      ...QUICK
    });
    const at = typeof res.headers.get === 'function' ? res.headers.get('location') : res.headers.location;
    if (!at) throw new Error('Google Drive gave no upload address.');
    return at;
  };
  try { return await ask(); } catch (err) {
    if (codeOf(err) !== 404) throw err;
    marks.forEach((m) => folders.delete(m)); // the remembered folder was deleted by hand: look again, once
    return ask();
  }
};
// Did this very file arrive, whole, in our Shared Drive?
const isWhole = async ({ driveId, id, size }) => {
  if (!/^[\w-]{10,}$/.test(driveId)) return false;
  try {
    const { data } = await getDrive().files.get({ fileId: driveId, ...everywhere, fields: 'size,trashed,driveId,appProperties' }, QUICK);
    return !data.trashed && data.driveId === DRIVE_ID && Number(data.size) === size && data.appProperties?.lmsFile === String(id);
  } catch (err) {
    if (codeOf(err) === 404) return false;
    throw err;
  }
};
// A piece of a video → { status, headers, data (stream) }
const stream = async (driveId, range) => {
  const res = await getDrive().files.get({ fileId: driveId, alt: 'media', ...everywhere }, { responseType: 'stream', headers: range ? { Range: range } : {} });
  const headers = typeof res.headers?.get === 'function' ? Object.fromEntries(res.headers.entries()) : res.headers || {};
  return { status: res.status, headers, data: res.data };
};

// Is the Shared Drive there, and may the robot add files to it?
const connected = async () => {
  const { data } = await getDrive().drives.get({ driveId: DRIVE_ID, fields: 'name,capabilities(canAddChildren)' }, QUICK);
  return data.capabilities?.canAddChildren === true;
};

const _setDrive = (fake, fakeRobot = null) => { drive = fake; robot = fakeRobot; folders.clear(); }; // for the tests

module.exports = { DRIVE_ID, realType, save, read, openUpload, isWhole, stream, bin, connected, isFull, codeOf, _setDrive };
