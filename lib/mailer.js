// Sends wish emails FROM THE SITE'S OWN ADDRESS (not the person creating the wish).
// Provider 1 (works on Render free tier): Brevo HTTP API. Set BREVO_API_KEY + MAIL_FROM_EMAIL.
// Provider 2 (free, sends from your own Gmail): Google Apps Script web app (scripts/gmail-sender.gs).
//             Set GAS_MAIL_URL + GAS_MAIL_SECRET.
// Provider 3: Gmail SMTP with an App Password. Set GMAIL_USER + GMAIL_APP_PASSWORD.
//             Note: many free hosts (including Render free) block outgoing SMTP ports, so prefer Brevo there.
const nodemailer = require('nodemailer');
const { OCCASIONS } = require('./occasions');

const BREVO_KEY = process.env.BREVO_API_KEY;
const FROM_EMAIL = process.env.MAIL_FROM_EMAIL || process.env.GMAIL_USER;
const FROM_NAME = process.env.MAIL_FROM_NAME || 'Surprise Wishes';
const GAS_URL = process.env.GAS_MAIL_URL, GAS_SECRET = process.env.GAS_MAIL_SECRET;
const provider = BREVO_KEY && FROM_EMAIL ? 'brevo'
  : GAS_URL && GAS_SECRET ? 'gas'
  : process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD ? 'gmail' : null;
const emailEnabled = Boolean(provider);

const transporter = provider === 'gmail' ? nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
}) : null;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function buildEmail(wish, link) {
  const occ = OCCASIONS[wish.occasion] || OCCASIONS.special;
  const subject = `🎁 ${wish.sender_name} has left a surprise ${occ.label} gift for you`;
  const text = `Hi ${wish.recipient_name},\n\n${wish.sender_name} has left a surprise gift for you.\nOpen it here: ${link}\n`;
  const html = `
<div style="background:#14040a;padding:40px 16px;font-family:Georgia,serif">
  <div style="max-width:520px;margin:0 auto;background:linear-gradient(160deg,#3a0a1c,#12030a);border:1px solid #6b2340;border-radius:20px;padding:40px 28px;text-align:center;color:#f7e9ee">
    <div style="font-size:64px;line-height:1">🎁</div>
    <h1 style="font-weight:normal;color:#f3c46b;font-size:34px;margin:16px 0 8px">${esc(wish.recipient_name)}</h1>
    <p style="font-size:18px;margin:0 0 28px">${esc(wish.sender_name)} has left a surprise <b>${esc(occ.label)}</b> gift for you</p>
    <a href="${esc(link)}" style="display:inline-block;background:linear-gradient(180deg,#f6d27c,#c98a2c);color:#2a0710;text-decoration:none;padding:14px 32px;border-radius:999px;font-family:Arial,sans-serif;font-weight:bold;font-size:16px">Open your surprise</a>
    <p style="font-size:12px;color:#b98a9a;margin-top:28px;font-family:Arial,sans-serif">Or paste this link in your browser:<br>${esc(link)}</p>
  </div>
</div>`;
  return { subject, text, html };
}

async function sendWishEmail(wish, toEmail, link) {
  if (!emailEnabled) throw new Error('Email is not configured.');
  const { subject, text, html } = buildEmail(wish, link);
  // Display name shows who the wish is from; the address is always the site's.
  const fromName = `${wish.sender_name} via ${FROM_NAME}`.replace(/["<>]/g, '');

  if (provider === 'brevo') {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': BREVO_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: fromName, email: FROM_EMAIL },
        to: [{ email: toEmail, name: wish.recipient_name }],
        subject, htmlContent: html, textContent: text,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(`Brevo ${res.status}: ${data.message || 'send failed'}`);
    }
    return;
  }
  if (provider === 'gas') {
    // Apps Script answers with a redirect to the result; fetch follows it automatically.
    const res = await fetch(GAS_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify({ secret: GAS_SECRET, to: toEmail, subject, text, html, fromName }),
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok) throw new Error(`Apps Script: ${data?.error || `HTTP ${res.status} (check the URL and that access is "Anyone")`}`);
    return;
  }
  await transporter.sendMail({ from: `"${fromName}" <${FROM_EMAIL}>`, to: toEmail, subject, text, html });
}

module.exports = { sendWishEmail, emailEnabled, emailProvider: provider };
