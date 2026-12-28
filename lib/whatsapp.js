// Automatic WhatsApp sending via the official WhatsApp Business Cloud API (Meta).
// Business-initiated messages must use a pre-approved template. Create one in WhatsApp Manager with
// three body variables, e.g.:  "Hi {{1}}! {{2}} has left a surprise gift for you 🎁 Open it here: {{3}}"
// Without these env vars, scheduled WhatsApp messages become "due" reminders with a one-tap wa.me link.
const { OCCASIONS } = require('./occasions');

const TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const TEMPLATE = process.env.WHATSAPP_TEMPLATE;
const LANG = process.env.WHATSAPP_TEMPLATE_LANG || 'en';
const whatsappEnabled = Boolean(TOKEN && PHONE_ID && TEMPLATE);

async function sendWhatsApp(wish, phone, link) {
  if (!whatsappEnabled) throw new Error('WhatsApp Cloud API is not configured.');
  const res = await fetch(`https://graph.facebook.com/v21.0/${PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: phone, type: 'template',
      template: {
        name: TEMPLATE, language: { code: LANG },
        components: [{ type: 'body', parameters: [
          { type: 'text', text: wish.recipient_name },
          { type: 'text', text: wish.sender_name },
          { type: 'text', text: link },
        ] }],
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `WhatsApp API error ${res.status}`);
  return data;
}

function whatsappText(wish, link) {
  return `🎁 Hi ${wish.recipient_name}! ${wish.sender_name} has left a surprise ${OCCASIONS[wish.occasion].label} gift for you. Open it here: ${link}`;
}

module.exports = { sendWhatsApp, whatsappEnabled, whatsappText };
