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
    revealAt: w.reveal_at, createdAt: w.created_at, music: musicOf(w),
    photo: w.photo ? `/api/wishes/${w.slug}/photo` : null,
  };
}

const getWish = db.prepare('SELECT * FROM wishes WHERE slug = ?');
const queueMsg = db.prepare('INSERT INTO message_queue (wish_id, channel, to_address, send_at) VALUES (?, ?, ?, ?)');
const msgsForWish = db.prepare('SELECT id, channel, to_address, send_at, status, sent_at, last_error FROM message_queue WHERE wish_id = ? ORDER BY id');

// ---------- auth API ----------
const authLimit = rateLimit(20, 15 * 60e3);

app.post('/api/auth/register', authLimit, (req, res) => {
  const name = clean(req.body.name, 60), email = clean(req.body.email, 120).toLowerCase();
  const password = String(req.body.password || '');
  if (!name || !isEmail(email)) return res.status(400).json({ error: 'Please enter your name and a valid email.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'An account with this email already exists.' });
  const r = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(name, email, auth.hashPassword(password));
  auth.setSession(res, Number(r.lastInsertRowid));
  res.json({ user: { name, email } });
});

app.post('/api/auth/login', authLimit, (req, res) => {
  const email = clean(req.body.email, 120).toLowerCase();
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!u || !auth.verifyPassword(String(req.body.password || ''), u.password_hash))
    return res.status(401).json({ error: 'Incorrect email or password.' });
  auth.setSession(res, u.id);
  res.json({ user: { name: u.name, email: u.email } });
});

app.post('/api/auth/logout', (req, res) => { auth.clearSession(res); res.json({ ok: true }); });

app.get('/api/auth/me', (req, res) => {
  const u = req.userId && db.prepare('SELECT name, email FROM users WHERE id = ?').get(req.userId);
  res.json({ user: u || null });
});

app.get('/api/config', (_req, res) => res.json({ emailEnabled, whatsappEnabled, smsEnabled }));

// ---------- wishes API ----------
app.post('/api/wishes', rateLimit(30, 60 * 60e3), (req, res) => {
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
  const yt = parseYouTube(b.songUrl);
  if (yt === null) return res.status(400).json({ error: 'That song link does not look like a YouTube link. Copy it from YouTube’s Share button.' });
  const lang = LANGS.includes(b.songLang) ? b.songLang : '';
  // Only a short clip is played: "Start from" (m:ss, overrides the link's t=) and a 30/45/60 s length.
  const st = String(b.songStart ?? '').trim().match(/^(?:(\d{1,2}):)?(\d{1,4})$/);
  const start = st ? Math.min((+(st[1] || 0)) * 60 + +st[2], 36000) : yt?.start || 0;
  const len = [30, 45, 60].includes(+b.songLength) ? +b.songLength : 45;
  const music = yt ? `yt:${yt.id}:${start}:${lang}:${len}` : null;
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
  if (sendAt && !req.userId) return res.status(401).json({ error: 'Please log in to schedule messages, so you can track and manage them.' });

  let slug; do { slug = newSlug(); } while (getWish.get(slug));
  const r = db.prepare(`INSERT INTO wishes (slug, user_id, occasion, sender_name, recipient_name, message, reveal_at, recipient_email, recipient_phone, music, photo)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(slug, req.userId, occasion, sender, recipient, message, revealAt, email || null, phone || null, music, photo);
  const wishId = Number(r.lastInsertRowid);

  const when = sendAt || nowIso();
  if (wantEmail) queueMsg.run(wishId, 'email', email, when);
  if (wantWa) queueMsg.run(wishId, 'whatsapp', phone, when);
  if (wantSms) queueMsg.run(wishId, 'sms', phone, when);
  setImmediate(processQueue);

  const wish = getWish.get(slug);
  const url = `${baseUrl(req)}/w/${slug}`;
  res.status(201).json({ wish: publicWish(wish), url, links: shareLinks(wish, url), messages: msgsForWish.all(wishId), sendAt, emailEnabled, whatsappEnabled, smsEnabled });
});

app.get('/api/wishes/:slug/photo', (req, res) => {
  const w = db.prepare('SELECT photo FROM wishes WHERE slug = ?').get(req.params.slug);
  const m = w?.photo?.match(/^data:(image\/\w+);base64,(.+)$/);
  if (!m) return res.status(404).end();
  res.set({ 'Content-Type': m[1], 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.send(Buffer.from(m[2], 'base64'));
});

app.get('/api/wishes/:slug', (req, res) => {
  const w = getWish.get(req.params.slug);
  if (!w) return res.status(404).json({ error: 'This surprise could not be found.' });
  res.json({ wish: publicWish(w), serverTime: nowIso() });
});

app.post('/api/wishes/:slug/open', (req, res) => {
  const w = getWish.get(req.params.slug);
  if (!w) return res.status(404).json({ error: 'Not found' });
  db.prepare('UPDATE wishes SET views = views + 1, first_opened_at = COALESCE(first_opened_at, ?) WHERE id = ?').run(nowIso(), w.id);
  res.json({ ok: true });
});

app.get('/api/my/wishes', auth.requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM wishes WHERE user_id = ? ORDER BY id DESC LIMIT 200').all(req.userId);
  const base = baseUrl(req);
  res.json({
    wishes: rows.map(w => {
      const url = `${base}/w/${w.slug}`;
      return { ...publicWish(w), url, views: w.views, firstOpenedAt: w.first_opened_at,
        recipientEmail: w.recipient_email, recipientPhone: w.recipient_phone,
        messages: msgsForWish.all(w.id), links: shareLinks(w, url) };
    }),
  });
});

app.delete('/api/wishes/:slug', auth.requireAuth, (req, res) => {
  const r = db.prepare('DELETE FROM wishes WHERE slug = ? AND user_id = ?').run(req.params.slug, req.userId);
  if (!r.changes) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

// Manage a scheduled message the user owns: cancel it, or mark a manual send as done.
const ownedMsg = db.prepare('SELECT q.* FROM message_queue q JOIN wishes w ON w.id = q.wish_id WHERE q.id = ? AND w.user_id = ?');
app.delete('/api/messages/:id', auth.requireAuth, (req, res) => {
  const m = ownedMsg.get(Number(req.params.id), req.userId);
  if (!m || m.status !== 'pending') return res.status(400).json({ error: 'Only pending messages can be cancelled.' });
  db.prepare('DELETE FROM message_queue WHERE id = ?').run(m.id);
  res.json({ ok: true });
});
app.post('/api/messages/:id/sent', auth.requireAuth, (req, res) => {
  const m = ownedMsg.get(Number(req.params.id), req.userId);
  if (!m) return res.status(404).json({ error: 'Not found' });
  db.prepare("UPDATE message_queue SET status = 'sent', sent_at = ? WHERE id = ?").run(nowIso(), m.id);
  res.json({ ok: true });
});

// ---------- scheduled message worker ----------
let working = false;
async function processQueue() {
  if (working) return;
  working = true;
  try {
    const jobs = db.prepare(`SELECT q.*, w.slug FROM message_queue q JOIN wishes w ON w.id = q.wish_id
                             WHERE q.status = 'pending' AND q.send_at <= ? ORDER BY q.send_at LIMIT 25`).all(nowIso());
    for (const job of jobs) {
      const wish = getWish.get(job.slug);
      const link = `${PUBLIC_BASE()}/w/${wish.slug}`;
      const auto = { email: emailEnabled, whatsapp: whatsappEnabled, sms: smsEnabled }[job.channel];
      if (!auto) {   // can't send automatically: show it as "due" in the sender's dashboard
        db.prepare("UPDATE message_queue SET status = 'manual' WHERE id = ?").run(job.id);
        continue;
      }
      try {
        if (job.channel === 'email') await sendWishEmail(wish, job.to_address, link);
        else if (job.channel === 'sms') await sendSms(wish, job.to_address, link);
        else await sendWhatsApp(wish, job.to_address, link);
        db.prepare("UPDATE message_queue SET status = 'sent', sent_at = ?, attempts = attempts + 1 WHERE id = ?").run(nowIso(), job.id);
        console.log(`[queue] ${job.channel} sent for wish ${wish.slug}`);
      } catch (e) {
        const attempts = job.attempts + 1;
        const retryAt = new Date(Date.now() + attempts * 60e3).toISOString();
        db.prepare('UPDATE message_queue SET attempts = ?, last_error = ?, status = ?, send_at = ? WHERE id = ?')
          .run(attempts, String(e.message).slice(0, 500), attempts >= 3 ? 'failed' : 'pending', retryAt, job.id);
        console.error(`[queue] ${job.channel} failed for ${wish.slug}:`, e.message);
      }
    }
  } finally { working = false; }
}
setInterval(processQueue, 15e3);

// ---------- pages ----------
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three'), { maxAge: '7d' }));
// Import-map polyfill for older iPhone Safari (< iOS 16.4) and older Android browsers
app.use('/vendor/esms', express.static(path.join(__dirname, 'node_modules', 'es-module-shims', 'dist'), { maxAge: '7d' }));
app.use(express.static(PUBLIC, { extensions: ['html'] }));

const wishTemplate = () => fs.readFileSync(path.join(PUBLIC, 'wish.html'), 'utf8');

// Wish page: server-injects Open Graph tags so WhatsApp/Gmail show a nice preview.
app.get('/w/:slug', (req, res) => {
  const w = getWish.get(req.params.slug);
  const title = w ? `🎁 ${w.recipient_name}, ${w.sender_name} has left a surprise gift for you` : 'Surprise not found';
  const desc = w ? `Tap to open your ${OCCASIONS[w.occasion].label} surprise.` : 'This link may have expired.';
  res.status(w ? 200 : 404).type('html').send(
    wishTemplate().replace('<!--OG-->',
      `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">` +
      `<meta property="og:type" content="website"><meta property="og:url" content="${esc(baseUrl(req) + req.originalUrl)}">` +
      `<title>${esc(title)}</title>`));
});

// Demo of each animation (the play buttons on the home page)
app.get('/preview/:occasion', (req, res) => {
  if (!OCCASIONS[req.params.occasion]) return res.redirect('/');
  res.type('html').send(wishTemplate().replace('<!--OG-->', `<title>Preview – ${esc(OCCASIONS[req.params.occasion].label)}</title>`));
});

app.listen(PORT, () => {
  console.log(`Surprise Wishes running at http://localhost:${PORT}`);
  console.log(`[email]    ${emailEnabled ? `sending from the site via ${emailProvider}` : 'not configured (Brevo, Apps Script or Gmail SMTP; see README)'}`);
  console.log(`[sms]      ${smsEnabled ? `sending from the site via ${smsProvider} (Android gateway)` : 'not configured (set SMS_PROVIDER; see README)'}`);
  console.log(`[whatsapp] ${whatsappEnabled ? 'sending from the site via WhatsApp Cloud API' : 'not configured (set WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE)'}`);
});
