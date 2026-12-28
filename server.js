require('dotenv').config();
// On Render, use the service's public URL for links when BASE_URL isn't set
if (!process.env.BASE_URL && process.env.RENDER_EXTERNAL_URL) process.env.BASE_URL = process.env.RENDER_EXTERNAL_URL;
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');

const db = require('./lib/db');
const { OCCASIONS } = require('./lib/occasions');
const { sendWishEmail, emailEnabled, emailProvider } = require('./lib/mailer');
const { sendWhatsApp, whatsappEnabled, whatsappText } = require('./lib/whatsapp');
const { sendSms, smsEnabled, smsProvider, smsText } = require('./lib/sms');
const auth = require('./lib/auth');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const DEFAULT_CC = process.env.DEFAULT_COUNTRY_CODE || '91';
const PUBLIC_BASE = () => (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

app.set('trust proxy', 1);
app.use(express.json({ limit: '600kb' }));   // room for one resized photo
app.use(auth.sessionMiddleware);

// ---------- helpers ----------
const baseUrl = req => (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const isEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const nowIso = () => new Date().toISOString();

function newSlug() {
  const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (const b of crypto.randomBytes(10)) s += abc[b % abc.length];
  return s;
}

function normalizePhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);                         // 0091 98765 43210 -> international
  else if (d.length === 11 && d[0] === '0') d = d.slice(1);       // 098765 43210 -> trunk 0 dropped
  if (d.length === 10) d = DEFAULT_CC + d;      // local number -> add default country code
  return d.length >= 8 && d.length <= 15 ? d : null;
}

// Parses an optional future date (within a year). Returns ISO string, null (empty/past) or throws.
function futureDate(v, label) {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d)) throw new Error(`Invalid ${label}.`);
  if (d.getTime() > Date.now() + 366 * 864e5) throw new Error(`${label} must be within a year.`);
  return d.getTime() > Date.now() + 30e3 ? d.toISOString() : null;
}

function rateLimit(max, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.ip, now = Date.now();
    const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (arr.length >= max) return res.status(429).json({ error: 'Too many requests, please slow down.' });
    arr.push(now); hits.set(key, arr); next();
  };
}

function shareLinks(wish, url) {
  const text = whatsappText(wish, url);
  const subject = `🎁 ${wish.sender_name} has left a surprise gift for you`;
  return {
    whatsapp: `https://wa.me/${wish.recipient_phone || ''}?text=${encodeURIComponent(text)}`,
    // "sms:NUMBER?&body=" works on both iPhone and Android
    sms: `sms:${wish.recipient_phone ? '+' + wish.recipient_phone : ''}?&body=${encodeURIComponent(smsText(wish, url))}`,
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(wish.recipient_email || '')}` +
      `&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`,
    // mailto: opens the phone's default mail app (Gmail app on Android, Mail/Gmail on iPhone)
    mailto: `mailto:${encodeURIComponent(wish.recipient_email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`,
    shareText: text,
  };
}

// Accepts youtube.com/watch?v=, youtu.be/, /shorts/, /embed/ and music.youtube.com links (optional t= start time).
const LANGS = ['telugu', 'tamil', 'english', 'hindi', 'malayalam', 'kannada'];
function parseYouTube(url) {
  const s = clean(url, 300);
  if (!s) return '';
  let u; try { u = new URL(/^https?:/i.test(s) ? s : 'https://' + s); } catch { return null; }
  if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(u.hostname)) return null;
  const m = u.hostname.endsWith('youtu.be') ? u.pathname.slice(1) : u.searchParams.get('v') || (u.pathname.match(/\/(?:shorts|embed|live|v)\/([^/?#]+)/) || [])[1];
  if (!m || !/^[\w-]{11}$/.test(m)) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start') || '0';
  const hms = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const start = hms ? (+(hms[1] || 0)) * 3600 + (+(hms[2] || 0)) * 60 + (+(hms[3] || 0)) : 0;
  return { id: m, start: Math.min(start, 36000) };
}
function musicOf(w) {
  const [kind, id, start, lang, len] = (w.music || '').split(':');
  return kind === 'yt' ? { type: 'youtube', id, start: +start || 0, lang: lang || null, length: +len || 45 } : null;
}

function publicWish(w) {
  return {
    slug: w.slug, occasion: w.occasion, occasionLabel: OCCASIONS[w.occasion]?.label,
    senderName: w.sender_name, recipientName: w.recipient_name, message: w.message,
    revealAt: w.reveal_at, createdAt: w.created_at, music: musicOf(w), msgFont: w.msg_font || 'classic',
    photo: w.photo ? `/api/wishes/${w.slug}/photo` : null,
  };
}

const getWish = slug => db.get('SELECT * FROM wishes WHERE slug = ?', slug);
const queueMsg = (...a) => db.run('INSERT INTO message_queue (wish_id, channel, to_address, send_at) VALUES (?, ?, ?, ?)', ...a);
const msgsForWish = id => db.all('SELECT id, channel, to_address, send_at, status, sent_at, last_error FROM message_queue WHERE wish_id = ? ORDER BY id', id);

// Express 4 doesn't catch errors from async handlers; pass them on to the error handler below.
const h = fn => (req, res, next) => fn(req, res, next).catch(next);

// Logged in AND the account still exists. Refreshes the cookie so people stay logged in until they log out.
const requireUser = h(async (req, res, next) => {
  const u = req.userId && await db.get('SELECT id, name, email FROM users WHERE id = ?', req.userId);
  if (!u) { auth.clearSession(res); return res.status(401).json({ error: 'Please log in or create a free account first.' }); }
  req.user = u; auth.setSession(res, u.id); next();
});

// ---------- auth API ----------
const authLimit = rateLimit(20, 15 * 60e3);

app.post('/api/auth/register', authLimit, h(async (req, res) => {
  const name = clean(req.body.name, 60), email = clean(req.body.email, 120).toLowerCase();
  const password = String(req.body.password || '');
  if (!name || !isEmail(email)) return res.status(400).json({ error: 'Please enter your name and a valid email.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (await db.get('SELECT 1 FROM users WHERE email = ?', email)) return res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
  const r = await db.run('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', name, email, auth.hashPassword(password));
  auth.setSession(res, r.lastInsertRowid);
  res.json({ user: { name, email } });
}));

app.post('/api/auth/login', authLimit, h(async (req, res) => {
  const email = clean(req.body.email, 120).toLowerCase();
  const u = await db.get('SELECT * FROM users WHERE email = ?', email);
  if (!u || !auth.verifyPassword(String(req.body.password || ''), u.password_hash))
    return res.status(401).json({ error: 'Incorrect email or password.' });
  auth.setSession(res, u.id);
  res.json({ user: { name: u.name, email: u.email } });
}));

app.post('/api/auth/logout', (req, res) => { auth.clearSession(res); res.json({ ok: true }); });

// Every page calls this; it also renews the login cookie, so people stay logged in until they tap Logout.
app.get('/api/auth/me', h(async (req, res) => {
  const u = req.userId && await db.get('SELECT id, name, email FROM users WHERE id = ?', req.userId);
  if (u) auth.setSession(res, u.id); else if (req.userId) auth.clearSession(res);
  res.json({ user: u ? { name: u.name, email: u.email } : null });
}));

// persistentDb: true when accounts/wishes are kept across deploys and restarts (Turso), false for a local file
app.get('/api/config', (_req, res) => res.json({ emailEnabled, whatsappEnabled, smsEnabled, persistentDb: db.kind === 'turso' }));

// ---------- wishes API ----------
// An account is required to create and send wishes (opening a received wish never needs one).
app.post('/api/wishes', requireUser, rateLimit(30, 60 * 60e3), h(async (req, res) => {
  const b = req.body || {};
  const occasion = OCCASIONS[b.occasion] ? b.occasion : null;
  const sender = clean(b.senderName, 40), recipient = clean(b.recipientName, 40);
  const message = clean(b.message, 600) || (occasion && OCCASIONS[occasion].defaultMessage);
  const email = clean(b.recipientEmail, 120).toLowerCase();
  const phone = normalizePhone(b.recipientPhone);

  if (!occasion) return res.status(400).json({ error: 'Please choose an occasion.' });
  if (!sender || !recipient) return res.status(400).json({ error: 'Please enter both your name and their name.' });
  if (email && !isEmail(email)) return res.status(400).json({ error: 'That email address does not look right.' });
  if (phone === null) return res.status(400).json({ error: 'That WhatsApp number does not look right. Include the country code.' });
  // The surprise is meant for one person: we need their WhatsApp number or email to send it to.
  if (!phone && !email) return res.status(400).json({ error: 'Add their WhatsApp number or email so it reaches only them.' });
  const yt = parseYouTube(b.songUrl);
  if (yt === null) return res.status(400).json({ error: 'That song link does not look like a YouTube link. Copy it from YouTube’s Share button.' });
  const lang = LANGS.includes(b.songLang) ? b.songLang : '';
  // Only a short clip is played: "Start from" (m:ss, overrides the link's t=) and a 30/45/60 s length.
  const st = String(b.songStart ?? '').trim().match(/^(?:(\d{1,2}):)?(\d{1,4})$/);
  const start = st ? Math.min((+(st[1] || 0)) * 60 + +st[2], 36000) : yt?.start || 0;
  const len = [30, 45, 60].includes(+b.songLength) ? +b.songLength : 45;
  const music = yt ? `yt:${yt.id}:${start}:${lang}:${len}` : null;
  const msgFont = ['classic', 'neon', 'typewriter', 'bubbly', 'handwritten'].includes(b.msgFont) ? b.msgFont : 'classic';
  const photo = typeof b.photo === 'string' && b.photo ? b.photo : null;
  if (photo && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(photo) || photo.length > 500_000))
    return res.status(400).json({ error: 'That photo could not be used. Try a different JPG or PNG.' });

  let revealAt, sendAt;
  try {
    revealAt = futureDate(b.revealAt, 'Unlock time');
    sendAt = futureDate(b.sendAt, 'Send time');
  } catch (e) { return res.status(400).json({ error: e.message }); }

  // Messages are always sent from the site's own WhatsApp number / email address.
  const wantEmail = Boolean(b.sendEmail && email && emailEnabled);
  const wantWa = Boolean(b.sendWhatsApp && phone && whatsappEnabled);
  const wantSms = Boolean(b.sendSms && phone && smsEnabled);
  if (sendAt && !wantEmail && !wantWa && !wantSms) return res.status(400).json({ error: 'To schedule, add their email or mobile number and tick at least one channel.' });

  let slug; do { slug = newSlug(); } while (await getWish(slug));
  const r = await db.run(`INSERT INTO wishes (slug, user_id, occasion, sender_name, recipient_name, message, reveal_at, recipient_email, recipient_phone, music, photo, msg_font)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    slug, req.user.id, occasion, sender, recipient, message, revealAt, email || null, phone || null, music, photo, msgFont);
  const wishId = r.lastInsertRowid;

  const when = sendAt || nowIso();
  if (wantEmail) await queueMsg(wishId, 'email', email, when);
  if (wantWa) await queueMsg(wishId, 'whatsapp', phone, when);
  if (wantSms) await queueMsg(wishId, 'sms', phone, when);
  setImmediate(processQueue);

  const wish = await getWish(slug);
  const url = `${baseUrl(req)}/w/${slug}`;
  res.status(201).json({ wish: publicWish(wish), recipient: { recipientPhone: wish.recipient_phone, recipientEmail: wish.recipient_email }, url, links: shareLinks(wish, url), messages: await msgsForWish(wishId), sendAt, emailEnabled, whatsappEnabled, smsEnabled });
}));

app.get('/api/wishes/:slug/photo', h(async (req, res) => {
  const w = await db.get('SELECT photo FROM wishes WHERE slug = ?', req.params.slug);
  const m = w?.photo?.match(/^data:(image\/\w+);base64,(.+)$/);
  if (!m) return res.status(404).end();
  res.set({ 'Content-Type': m[1], 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.send(Buffer.from(m[2], 'base64'));
}));

app.get('/api/wishes/:slug', h(async (req, res) => {
  const w = await getWish(req.params.slug);
  if (!w) return res.status(404).json({ error: 'This surprise could not be found.' });
  res.json({ wish: publicWish(w), serverTime: nowIso() });
}));

app.post('/api/wishes/:slug/open', h(async (req, res) => {
  const w = await getWish(req.params.slug);
  if (!w) return res.status(404).json({ error: 'Not found' });
  await db.run('UPDATE wishes SET views = views + 1, first_opened_at = COALESCE(first_opened_at, ?) WHERE id = ?', nowIso(), w.id);
  res.json({ ok: true });
}));

app.get('/api/my/wishes', requireUser, h(async (req, res) => {
  const rows = await db.all('SELECT * FROM wishes WHERE user_id = ? ORDER BY id DESC LIMIT 200', req.user.id);
  const base = baseUrl(req);
  res.json({
    wishes: await Promise.all(rows.map(async w => {
      const url = `${base}/w/${w.slug}`;
      return { ...publicWish(w), url, views: w.views, firstOpenedAt: w.first_opened_at,
        recipientEmail: w.recipient_email, recipientPhone: w.recipient_phone,
        messages: await msgsForWish(w.id), links: shareLinks(w, url) };
    })),
  });
}));

app.delete('/api/wishes/:slug', requireUser, h(async (req, res) => {
  const w = await db.get('SELECT id FROM wishes WHERE slug = ? AND user_id = ?', req.params.slug, req.user.id);
  if (!w) return res.status(404).json({ error: 'Not found' });
  await db.run('DELETE FROM message_queue WHERE wish_id = ?', w.id);   // explicit: remote DBs may not enforce ON DELETE CASCADE
  await db.run('DELETE FROM wishes WHERE id = ?', w.id);
  res.json({ ok: true });
}));

// Manage a scheduled message the user owns: cancel it, or mark a manual send as done.
const ownedMsg = (id, userId) => db.get('SELECT q.* FROM message_queue q JOIN wishes w ON w.id = q.wish_id WHERE q.id = ? AND w.user_id = ?', id, userId);
app.delete('/api/messages/:id', requireUser, h(async (req, res) => {
  const m = await ownedMsg(Number(req.params.id), req.user.id);
  if (!m || m.status !== 'pending') return res.status(400).json({ error: 'Only pending messages can be cancelled.' });
  await db.run('DELETE FROM message_queue WHERE id = ?', m.id);
  res.json({ ok: true });
}));
app.post('/api/messages/:id/sent', requireUser, h(async (req, res) => {
  const m = await ownedMsg(Number(req.params.id), req.user.id);
  if (!m) return res.status(404).json({ error: 'Not found' });
  await db.run("UPDATE message_queue SET status = 'sent', sent_at = ? WHERE id = ?", nowIso(), m.id);
  res.json({ ok: true });
}));

// ---------- scheduled message worker ----------
let working = false;
async function processQueue() {
  if (working) return;
  working = true;
  try {
    const jobs = await db.all(`SELECT q.*, w.slug FROM message_queue q JOIN wishes w ON w.id = q.wish_id
                             WHERE q.status = 'pending' AND q.send_at <= ? ORDER BY q.send_at LIMIT 25`, nowIso());
    for (const job of jobs) {
      const wish = await getWish(job.slug);
      const link = `${PUBLIC_BASE()}/w/${wish.slug}`;
      const auto = { email: emailEnabled, whatsapp: whatsappEnabled, sms: smsEnabled }[job.channel];
      if (!auto) {   // can't send automatically: show it as "due" in the sender's dashboard
        await db.run("UPDATE message_queue SET status = 'manual' WHERE id = ?", job.id);
        continue;
      }
      try {
        if (job.channel === 'email') await sendWishEmail(wish, job.to_address, link);
        else if (job.channel === 'sms') await sendSms(wish, job.to_address, link);
        else await sendWhatsApp(wish, job.to_address, link);
        await db.run("UPDATE message_queue SET status = 'sent', sent_at = ?, attempts = attempts + 1 WHERE id = ?", nowIso(), job.id);
        console.log(`[queue] ${job.channel} sent for wish ${wish.slug}`);
      } catch (e) {
        const attempts = job.attempts + 1;
        const retryAt = new Date(Date.now() + attempts * 60e3).toISOString();
        await db.run('UPDATE message_queue SET attempts = ?, last_error = ?, status = ?, send_at = ? WHERE id = ?',
          attempts, String(e.message).slice(0, 500), attempts >= 3 ? 'failed' : 'pending', retryAt, job.id);
        console.error(`[queue] ${job.channel} failed for ${wish.slug}:`, e.message);
      }
    }
  } catch (e) { console.error('[queue]', e.message); } finally { working = false; }
}

// ---------- pages ----------
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three'), { maxAge: '7d' }));
// Import-map polyfill for older iPhone Safari (< iOS 16.4) and older Android browsers
app.use('/vendor/esms', express.static(path.join(__dirname, 'node_modules', 'es-module-shims', 'dist'), { maxAge: '7d' }));
app.use(express.static(PUBLIC, { extensions: ['html'] }));

const wishTemplate = () => fs.readFileSync(path.join(PUBLIC, 'wish.html'), 'utf8');

// Wish page: server-injects Open Graph tags so WhatsApp/Gmail show a nice preview.
app.get('/w/:slug', h(async (req, res) => {
  const w = await getWish(req.params.slug);
  const title = w ? `🎁 ${w.recipient_name}, ${w.sender_name} has left a surprise gift for you` : 'Surprise not found';
  const desc = w ? `Tap to open your ${OCCASIONS[w.occasion].label} surprise.` : 'This link may have expired.';
  res.status(w ? 200 : 404).type('html').send(
    wishTemplate().replace('<!--OG-->',
      `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">` +
      `<meta property="og:type" content="website"><meta property="og:url" content="${esc(baseUrl(req) + req.originalUrl)}">` +
      `<title>${esc(title)}</title>`));
}));

// Demo of each animation (the play buttons on the home page)
app.get('/preview/:occasion', (req, res) => {
  if (!OCCASIONS[req.params.occasion]) return res.redirect('/');
  res.type('html').send(wishTemplate().replace('<!--OG-->', `<title>Preview – ${esc(OCCASIONS[req.params.occasion].label)}</title>`));
});

// Any unexpected error -> JSON 500 for the API, plain text otherwise
app.use((err, req, res, _next) => {
  console.error('[error]', req.method, req.originalUrl, err.message);
  if (res.headersSent) return;
  res.status(500);
  req.path.startsWith('/api/') ? res.json({ error: 'Something went wrong. Please try again.' }) : res.send('Something went wrong.');
});

db.init().then(() => app.listen(PORT, () => {
  setInterval(processQueue, 15e3);
  console.log(`Surprise Wishes running at http://localhost:${PORT}`);
  console.log(`[database] ${db.kind === 'turso' ? 'Turso cloud database (data is kept across restarts)' : 'local SQLite file' + (process.env.RENDER ? ' (WARNING: Render free plan wipes this on restart; set TURSO_DATABASE_URL)' : '')}`);
  console.log(`[email]    ${emailEnabled ? `sending from the site via ${emailProvider}` : 'not configured (Brevo, Apps Script or Gmail SMTP; see README)'}`);
  console.log(`[sms]      ${smsEnabled ? `sending from the site via ${smsProvider} (Android gateway)` : 'not configured (set SMS_PROVIDER; see README)'}`);
  console.log(`[whatsapp] ${whatsappEnabled ? 'sending from the site via WhatsApp Cloud API' : 'not configured (set WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE)'}`);
})).catch(e => { console.error('[database] could not start:', e.message); process.exit(1); });
