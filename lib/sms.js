// SMS sent FROM THE SITE'S OWN SIM, using a spare Android phone as a free SMS gateway.
// (iPhones can't send SMS from apps, so the gateway phone must be Android. Recipients can use any phone.)
//
// Option A – "SMS Gateway for Android" (open source, free, no limits): https://sms-gate.app
//   Install the app, enable "Cloud server", note the username/password it shows.
//   SMS_PROVIDER=smsgate  SMSGATE_USER=...  SMSGATE_PASSWORD=...
// Option B – httpSMS (open source, free tier): https://httpsms.com
//   Install the app, sign in, copy the API key from the website settings.
//   SMS_PROVIDER=httpsms  HTTPSMS_API_KEY=...  HTTPSMS_FROM=+91XXXXXXXXXX (the gateway phone's number)
const { OCCASIONS } = require('./occasions');

const P = (process.env.SMS_PROVIDER || '').toLowerCase();
const smsProvider =
  P === 'smsgate' && process.env.SMSGATE_USER && process.env.SMSGATE_PASSWORD ? 'smsgate'
  : P === 'httpsms' && process.env.HTTPSMS_API_KEY && process.env.HTTPSMS_FROM ? 'httpsms'
  : null;
const smsEnabled = Boolean(smsProvider);

// Plain text (no emoji) keeps it in the cheaper GSM encoding: 160 chars per SMS part instead of 70.
function smsText(wish, link) {
  return `Hi ${wish.recipient_name}! ${wish.sender_name} has left a surprise ${OCCASIONS[wish.occasion].label} gift for you. Open it: ${link}`;
}

async function sendSms(wish, phoneDigits, link) {
  if (!smsEnabled) throw new Error('SMS is not configured.');
  const to = `+${phoneDigits}`, text = smsText(wish, link);
  let res;
  if (smsProvider === 'smsgate') {
    const url = process.env.SMSGATE_URL || 'https://api.sms-gate.app/3rdparty/v1/message';
    const auth = Buffer.from(`${process.env.SMSGATE_USER}:${process.env.SMSGATE_PASSWORD}`).toString('base64');
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, phoneNumbers: [to] }),
    });
  } else {
    res = await fetch('https://api.httpsms.com/v1/messages/send', {
      method: 'POST',
      headers: { 'x-api-key': process.env.HTTPSMS_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ content: text, from: process.env.HTTPSMS_FROM, to }),
    });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${smsProvider} ${res.status}: ${body.slice(0, 200)}`);
  }
}

module.exports = { sendSms, smsEnabled, smsProvider, smsText };
