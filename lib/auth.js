// Password hashing (scrypt) and signed session cookies (HMAC) using only node:crypto.
const crypto = require('crypto');

const SECRET = process.env.SESSION_SECRET || (() => {
  const s = crypto.randomBytes(32).toString('hex');
  console.warn('[auth] SESSION_SECRET not set; using a random one (sessions reset on restart).');
  return s;
})();
const COOKIE = 'sid';
// Stay logged in until Logout: 400 days is the longest browsers allow, and the cookie is renewed on every visit.
const MAX_AGE_DAYS = 400;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [, saltHex, hashHex] = String(stored).split('$');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function unsign(token) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (data.exp && Date.now() > data.exp) return null;
    return data;
  } catch { return null; }
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(c => c.trim().split('=').map(decodeURIComponent)).filter(p => p[0]));
}

function setSession(res, userId) {
  const token = sign({ uid: userId, exp: Date.now() + MAX_AGE_DAYS * 864e5 });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    maxAge: MAX_AGE_DAYS * 864e5,
  });
}

function clearSession(res) { res.clearCookie(COOKIE); }

// Attaches req.userId (or null) on every request.
function sessionMiddleware(req, _res, next) {
  const data = unsign(parseCookies(req.headers.cookie)[COOKIE]);
  req.userId = data ? data.uid : null;
  next();
}

function requireAuth(req, res, next) {
  if (!req.userId) return res.status(401).json({ error: 'Please log in or create a free account first.' });
  next();
}

module.exports = { hashPassword, verifyPassword, setSession, clearSession, sessionMiddleware, requireAuth };
