// Sends wish emails through Gmail SMTP (use a Google "App password", not your normal password).
const nodemailer = require('nodemailer');
const { OCCASIONS } = require('./occasions');

let transporter = null;
const enabled = Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
if (enabled) {
  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });
}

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
  if (!enabled) throw new Error('Email is not configured (set GMAIL_USER and GMAIL_APP_PASSWORD).');
  const { subject, text, html } = buildEmail(wish, link);
  await transporter.sendMail({
    from: `"${wish.sender_name.replace(/"/g, '')} via Surprise Wishes" <${process.env.GMAIL_USER}>`,
    to: toEmail, subject, text, html,
  });
}

module.exports = { sendWishEmail, emailEnabled: enabled };
