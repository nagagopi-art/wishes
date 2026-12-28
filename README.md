# Surprise Wishes

Send animated 3D surprise wishes for New Year, Valentine's Day, birthdays, anniversaries, festivals and special days, by WhatsApp and Gmail, right away or on a schedule.

The recipient opens a link and sees a glossy 3D gift box with their name in gold. If the gift is still locked, a live countdown runs until the unlock time. They tap the gift, a 5-4-3-2-1 countdown plays while the box shakes, and then the lid bursts off. Confetti and fireworks follow, the occasion's 3D object rises out of the box (a gold year, a heart, a cake with flickering candles, rings, flowers or a crown), and the message types itself out, with music.

## Stack

| Layer     | Tech |
|-----------|------|
| Frontend  | Plain HTML/CSS/JS modules + **Three.js** (PBR materials, studio reflections, bloom, mirror floor). No build step. |
| Backend   | **Node.js + Express** |
| Database  | **SQLite** through Node's built-in `node:sqlite` (no native compile). File: `data/wishes.db` |
| Email     | **Brevo** HTTP API (or Gmail SMTP through Nodemailer) |
| WhatsApp  | **WhatsApp Business Cloud API** for automatic sends, `wa.me` links otherwise |

## Run locally

Requires **Node.js 22.5+**.

```bash
npm install
cp .env.example .env     # optional, edit it to enable automatic email/WhatsApp
npm start                # http://localhost:3000
```

`npm run dev` restarts the server when files change.

## How sending works

Wishes are delivered **from the site's own accounts**: the site's WhatsApp Business number and the site's email address. They never come from the personal WhatsApp or Gmail of the person creating the wish. The email's display name reads "Vicky via Surprise Wishes" so the recipient knows who it's from.

- **Send now**: queued and sent within seconds.
- **Schedule**: sent automatically at the chosen time. You need to log in to schedule, so you can see and cancel messages. A worker checks every 15 seconds and retries failures up to 3 times.
- A channel that isn't configured shows as "coming soon" on the create page. The creator can still copy the link, or optionally share it from their own apps.

"Keep the gift locked until" is separate from the send time. You can send early and the recipient sees a countdown.

### Site email (Brevo, recommended, free 300/day)
Render's free tier blocks SMTP, so email goes through Brevo's HTTP API.
1. Sign up at https://www.brevo.com.
2. Go to **Senders, Domains & Dedicated IPs → Senders**, then add and verify the address emails come from (e.g. a new Gmail like `surprisewishes.app@gmail.com`). For better inbox delivery later, verify your own domain.
3. Go to **SMTP & API → API Keys** and generate a key.
4. Set `BREVO_API_KEY`, `MAIL_FROM_EMAIL` (and optionally `MAIL_FROM_NAME`).

Alternative on hosts that allow SMTP: set `GMAIL_USER` and `GMAIL_APP_PASSWORD` (Google App Password).

### Site WhatsApp number (Meta WhatsApp Business Cloud API)
1. At https://developers.facebook.com create an app, then add **WhatsApp**. Meta gives you a free test number that can message up to 5 verified numbers, which is enough for testing.
2. For real use, add your own phone number (one that isn't already on the WhatsApp app) and create a **System User permanent token** in Business Settings.
3. In WhatsApp Manager, create a message template with 3 body variables and wait for approval:
   `Hi {{1}}! {{2}} has left a surprise gift for you 🎁 Open it here: {{3}}`
4. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE` (and `WHATSAPP_TEMPLATE_LANG`, default `en`).

Meta charges a small fee per template message, which varies by country and category. Check Meta's WhatsApp pricing page.

## Pages

| URL | What |
|---|---|
| `/` | Occasion picker with a live 3D card for each occasion |
| `/preview/:occasion` | Demo of the full animation (the ▶ buttons). Add `?autoplay=1` to open automatically. |
| `/create` | Create a wish, with a live 3D preview |
| `/w/:slug` | The recipient's surprise page (Open Graph tags give a rich link preview in WhatsApp) |
| `/login`, `/dashboard` | Account, open tracking, scheduled-message management |

## API

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register` · `/api/auth/login` · `/api/auth/logout` | Signed httpOnly cookie session |
| GET  | `/api/auth/me` | Current user |
| GET  | `/api/config` | Which channels can send automatically |
| POST | `/api/wishes` | Create. Body: `occasion, senderName, recipientName, message, recipientEmail, recipientPhone, sendEmail, sendWhatsApp, revealAt?, sendAt?` |
| GET  | `/api/wishes/:slug` | Public wish data |
| POST | `/api/wishes/:slug/open` | Counts an open |
| GET  | `/api/my/wishes` | Your wishes with message statuses |
| DELETE | `/api/wishes/:slug` | Delete your wish |
| DELETE | `/api/messages/:id` | Cancel a pending scheduled message |
| POST | `/api/messages/:id/sent` | Mark a manual (due) message as sent |

## Deploying
Use any host that runs Node 22+ with a persistent disk for `data/` (a VPS, Render or Railway with a volume, Fly.io with a volume). Set `BASE_URL` to your public URL, set a strong `SESSION_SECRET`, and set `NODE_ENV=production` (secure cookies over HTTPS).
