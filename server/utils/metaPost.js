// 📤 Row 48 (24 Dec 2026): posts a certificate to the Learn With Ayman Facebook Page and Instagram account
// (Meta Graph API). Ayman presses "Post to Facebook + Instagram" in the admin list; nothing is posted by itself.
//
// 🔌 Connecting (once): the admin presses "Connect Facebook + Instagram" on the Certificates page → Facebook asks
// Ayman to approve the app "LWA Certificates" → Facebook sends him back here (/api/certificates/meta/callback) →
// the server swaps the answer for a 60-day key, then for the Page key (that one never expires) and saves it
// encrypted in MetaConnection. Nobody types or pastes a key.
// Render settings: META_APP_SECRET (from the Meta app, Settings → Basic). META_APP_ID has a default (not secret).
// Instagram fetches the pictures itself, so they must be reachable on the public server address (PUBLIC_API_URL).
const crypto = require('crypto');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const MetaConnection = require('../models/MetaConnection');

const VERSION = process.env.META_GRAPH_VERSION || 'v21.0';
const graph = (p) => `https://graph.facebook.com/${VERSION}/${p}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const appId = () => process.env.META_APP_ID || '2285769125621567'; // the app "LWA Certificates" (24 Dec)
const apiBase = () => (process.env.PUBLIC_API_URL || 'https://lms-backend-02zs.onrender.com').replace(/\/+$/, '');
const redirectUri = () => `${apiBase()}/api/certificates/meta/callback`;
const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish', 'business_management'];
const errText = (e) => e?.response?.data?.error?.message || e?.message || 'Unknown error';

// 🔐 the saved Page key is encrypted with a key made from the server's JWT secret
const encKey = () => crypto.createHash('sha256').update(`meta-page-token:${process.env.JWT_SECRET || ''}`).digest();
const encrypt = (text) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const out = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), out].map((b) => b.toString('base64')).join('.');
};
const decrypt = (s) => {
  const [iv, tag, data] = String(s || '').split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', encKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
};

// What to post with: the saved connection (or, for a manual setup, the env settings)
const credentials = async () => {
  const row = await MetaConnection.findOne({ key: 'main' }).lean();
  if (row && row.pageTokenEnc && row.pageId) {
    try {
      return { pageId: row.pageId, igUserId: row.igUserId, token: decrypt(row.pageTokenEnc), pageName: row.pageName, igUsername: row.igUsername };
    } catch (e) { /* JWT secret changed → connect again */ }
  }
  if (process.env.META_PAGE_ID && process.env.META_PAGE_TOKEN) {
    return { pageId: process.env.META_PAGE_ID, igUserId: process.env.META_IG_USER_ID || '', token: process.env.META_PAGE_TOKEN };
  }
  return null;
};
const metaStatus = async () => {
  const c = await credentials();
  return { connected: !!c, pageName: c?.pageName || '', igUsername: c?.igUsername || '', hasInstagram: !!c?.igUserId, canConnect: !!process.env.META_APP_SECRET };
};

// 🔌 Step 1: the Facebook address the Connect button opens (state = who asked, signed, 15 minutes)
const connectUrl = (adminId) => {
  if (!process.env.META_APP_SECRET) throw Object.assign(new Error('The Meta App Secret is not on the server yet (META_APP_SECRET on Render).'), { expose: true });
  const state = jwt.sign({ id: String(adminId), purpose: 'meta-connect' }, process.env.JWT_SECRET, { expiresIn: '15m' });
  const q = new URLSearchParams({ client_id: appId(), redirect_uri: redirectUri(), state, response_type: 'code', scope: SCOPES.join(',') });
  if (process.env.META_LOGIN_CONFIG_ID) { q.delete('scope'); q.set('config_id', process.env.META_LOGIN_CONFIG_ID); }
  return `https://www.facebook.com/${VERSION}/dialog/oauth?${q.toString()}`;
};

// 🔌 Step 2: Facebook sent Ayman back with a code → the Page key, saved
const finishConnect = async (code, state) => {
  const who = jwt.verify(String(state || ''), process.env.JWT_SECRET);
  if (who.purpose !== 'meta-connect') throw new Error('Wrong link.');
  const secret = process.env.META_APP_SECRET;
  const short = await axios.get(graph('oauth/access_token'), { params: { client_id: appId(), client_secret: secret, redirect_uri: redirectUri(), code } });
  const long = await axios.get(graph('oauth/access_token'), { params: { grant_type: 'fb_exchange_token', client_id: appId(), client_secret: secret, fb_exchange_token: short.data.access_token } });
  const pages = await axios.get(graph('me/accounts'), { params: { fields: 'id,name,access_token,instagram_business_account{id,username}', access_token: long.data.access_token, limit: 100 } });
  const list = pages.data.data || [];
  const want = process.env.META_PAGE_ID;
  const page = (want && list.find((p) => p.id === want)) || list.find((p) => /learn\s*with\s*ayman/i.test(p.name)) || list.find((p) => p.instagram_business_account);
  if (!page) throw new Error('The Learn With Ayman Page was not ticked in Facebook. Press Connect again and tick it.');
  await MetaConnection.findOneAndUpdate({ key: 'main' }, {
    pageId: page.id,
    pageName: page.name,
    igUserId: page.instagram_business_account?.id || '',
    igUsername: page.instagram_business_account?.username || '',
    pageTokenEnc: encrypt(page.access_token),
    connectedAt: new Date(),
    connectedBy: who.id
  }, { upsert: true, new: true });
  return { pageName: page.name, igUsername: page.instagram_business_account?.username || '' };
};

// Facebook: both pictures in ONE post (each uploaded unpublished, then one feed post with both)
const postFacebook = async (urls, caption) => {
  const c = await credentials();
  if (!c) throw new Error('Facebook is not connected.');
  const ids = [];
  for (const url of urls) {
    const r = await axios.post(graph(`${c.pageId}/photos`), null, { params: { url, published: false, access_token: c.token } });
    ids.push(r.data.id);
  }
  const r = await axios.post(graph(`${c.pageId}/feed`), {
    message: caption,
    attached_media: ids.map((id) => ({ media_fbid: id })),
    access_token: c.token
  });
  return r.data.id;
};

// Instagram waits until a picture is ready before it can be published
const waitReady = async (id, token) => {
  for (let i = 0; i < 10; i += 1) {
    const r = await axios.get(graph(id), { params: { fields: 'status_code', access_token: token } });
    if (r.data.status_code === 'FINISHED') return;
    if (r.data.status_code === 'ERROR') throw new Error('Instagram could not read the picture.');
    await sleep(3000);
  }
  throw new Error('Instagram took too long to read the picture.');
};

// Instagram: both pictures as one carousel post
const postInstagram = async (urls, caption) => {
  const c = await credentials();
  if (!c || !c.igUserId) throw new Error('No Instagram account is linked to the Page.');
  const children = [];
  for (const url of urls) {
    const r = await axios.post(graph(`${c.igUserId}/media`), null, { params: { image_url: url, is_carousel_item: true, access_token: c.token } });
    children.push(r.data.id);
  }
  const box = await axios.post(graph(`${c.igUserId}/media`), null, { params: { media_type: 'CAROUSEL', children: children.join(','), caption, access_token: c.token } });
  await waitReady(box.data.id, c.token);
  const r = await axios.post(graph(`${c.igUserId}/media_publish`), null, { params: { creation_id: box.data.id, access_token: c.token } });
  return r.data.id;
};

const metaReady = async () => !!(await credentials());

module.exports = { metaReady, metaStatus, connectUrl, finishConnect, postFacebook, postInstagram, errText, encrypt, decrypt, redirectUri };
