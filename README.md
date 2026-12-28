# Surprise Wishes

Send animated 3D surprise wishes for New Year, Valentine's Day, birthdays, anniversaries, festivals and special days, by WhatsApp and Gmail, right away or on a schedule.

The recipient opens a link and sees a glossy 3D gift box with their name in gold. If the gift is still locked, a live countdown runs until the unlock time. They tap the gift, a 5-4-3-2-1 countdown plays while the box shakes, and then the lid bursts off. Confetti and fireworks follow, the occasion's 3D object rises out of the box (a gold year, a heart, a cake with flickering candles, rings, flowers or a crown), and the message types itself out, with music.

## Stack

| Layer     | Tech |
|-----------|------|
| Frontend  | Plain HTML/CSS/JS modules + **Three.js** (PBR materials, studio reflections, bloom, mirror floor). No build step. |
| Backend   | **Node.js + Express** |
| Database  | **SQLite** through Node's built-in `node:sqlite` (no native compile). File: `data/wishes.db` |
| Email     | Gmail SMTP through **Nodemailer** |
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

| | Send now | Scheduled |
|---|---|---|
| **Email**, Gmail configured | Sent automatically by the server | Sent automatically at the chosen time |
| **Email**, not configured | "Send with Gmail" button opens a pre-filled Gmail compose window | Shows as **Due now** in *My wishes* with a one-tap send button |
| **WhatsApp**, Cloud API configured | Sent automatically (template message) | Sent automatically at the chosen time |
| **WhatsApp**, not configured | "Send on WhatsApp" button opens WhatsApp with the message ready | Shows as **Due now** in *My wishes* with a one-tap send button |

Scheduling needs an account, so senders can see, cancel and track their messages. A background worker checks the queue every 15 seconds and retries failed sends up to 3 times.

"Keep the gift locked until" is separate from the send time. You can send the link early and the recipient sees a countdown, for example to midnight on New Year's Eve.

### Turn on automatic Gmail
1. Turn on 2-Step Verification for the Google account.
2. Create an App Password at https://myaccount.google.com/apppasswords.
3. Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` in `.env`.

Gmail allows about 500 emails a day from a personal account. For higher volume, use a transactional provider such as SES, Postmark or Resend (swap the transport in `lib/mailer.js`).

### Turn on automatic WhatsApp
WhatsApp only allows automatic business messages through the official Cloud API, using a pre-approved template.
1. Create a Meta developer app with WhatsApp and get a **permanent token** and **phone number ID**.
2. In WhatsApp Manager, create a template with 3 body variables: `{{1}}` recipient name, `{{2}}` sender name, `{{3}}` link.
3. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_TEMPLATE` in `.env`.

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
