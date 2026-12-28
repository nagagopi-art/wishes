# Surprise Wishes

Send animated 3D surprise wishes for New Year, Valentine's Day, birthdays, anniversaries, festivals and special days, by WhatsApp and Gmail, right away or on a schedule.

The recipient opens a link and sees a glossy 3D gift box with their name in gold. If the gift is still locked, a live countdown runs until the unlock time. They tap the gift, a 5-4-3-2-1 countdown plays while the box shakes, and then the lid bursts off. Confetti and fireworks follow, the occasion's 3D object rises out of the box (a gold year, a heart, a cake with flickering candles, rings, flowers or a crown), and the message types itself out, with music.

## Stack

| Layer     | Tech |
|-----------|------|
| Frontend  | Plain HTML/CSS/JS modules + **Three.js** (PBR materials, studio reflections, bloom, mirror floor). No build step. |
| Backend   | **Node.js + Express** |
| Database  | **SQLite** through Node's built-in `node:sqlite` (no native compile). File: `data/wishes.db` |
| Email     | **Brevo** HTTP API, **Google Apps Script** (your Gmail), or Gmail SMTP |
| SMS       | Spare **Android phone** as gateway (SMS Gateway for Android / httpSMS) |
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

Wishes are delivered **from the site's own accounts**: the site's WhatsApp Business number, the site's SMS phone and the site's email address. They never come from the personal WhatsApp or Gmail of the person creating the wish. The email's display name reads "Vicky via Surprise Wishes" so the recipient knows who it's from.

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

### Site email, free alternative: your own Gmail via Google Apps Script (about 100/day)
1. Sign in to the Gmail the site should send from, then open https://script.google.com and create a **New project**.
2. Paste in [scripts/gmail-sender.gs](scripts/gmail-sender.gs) and change `SECRET` to a long random string.
3. Go to **Deploy → New deployment → Web app**. Set *Execute as: Me* and *Who has access: Anyone*, click Deploy, allow the permissions, and copy the `/exec` URL.
4. Set `GAS_MAIL_URL` (that URL) and `GAS_MAIL_SECRET` (the same secret). Opening the URL in a browser shows `"ok":true` and today's remaining quota.

If both Brevo and Apps Script are set, Brevo is used.

### Site SMS, free, using a spare Android phone
The site tells an Android phone to send each SMS from its SIM, so it costs only your normal SMS plan. The **gateway phone must be Android**, because iPhones don't allow apps to send SMS. **Recipients can use any phone.** Keep the gateway phone charged, online, and exempt from battery optimisation.

- **SMS Gateway for Android** (open source, no limits): install from https://sms-gate.app, turn on **Cloud server**, and note the username and password it shows. Then set `SMS_PROVIDER=smsgate`, `SMSGATE_USER`, `SMSGATE_PASSWORD`.
- **httpSMS** (open source, free tier): install from https://httpsms.com, sign in, and copy the API key. Then set `SMS_PROVIDER=httpsms`, `HTTPSMS_API_KEY`, `HTTPSMS_FROM` (the phone's number with country code).

The SMS is plain text without emoji, so it stays short: `Hi Priya! Vicky has left a surprise Birthday gift for you. Open it: <link>`

### iPhone and Android
The site works in Safari on iPhone (an import-map polyfill covers iOS versions before 16.4) and in Chrome on Android. Rendering quality is reduced slightly on phones for smooth animation. The "Share…" button uses the phone's native share sheet, and the "My SMS" link opens the Messages app on both platforms.

### Site WhatsApp number (Meta WhatsApp Business Cloud API)
1. At https://developers.facebook.com create an app, then add **WhatsApp**. Meta gives you a free test number that can message up to 5 verified numbers, which is enough for testing.
2. For real use, add your own phone number (one that isn't already on the WhatsApp app) and create a **System User permanent token** in Business Settings.
3. In WhatsApp Manager, create a message template with 3 body variables and wait for approval:
   `Hi {{1}}! {{2}} has left a surprise gift for you 🎁 Open it here: {{3}}`
4. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE` (and `WHATSAPP_TEMPLATE_LANG`, default `en`).

Meta charges a small fee per template message, which varies by country and category. Check Meta's WhatsApp pricing page.

## Songs and photos

- **Countdown** (every wish, always on): suspense music with a cinematic boom on each number 5-4-3-2-1, synced to the number animation (gold slam-in, shock-wave rings, flash, screen shake, light flaring from the box), then a timpani roll into the burst.
- **YouTube songs are audio only**: the player is invisible. It is started silently in the recipient's "open" tap (browsers only allow sound after a tap) and turned up at the burst, so the song plays by itself. If a phone still blocks it, a small "Tap to play song" button appears and the default song plays meanwhile.
- **Default song per occasion** (synthesized in the browser, public-domain tunes): Birthday = Happy Birthday, New Year = Auld Lang Syne, Valentine's = Für Elise, Anniversary = Canon in D, Festival = festive tune with tabla and tanpura, Special = Ode to Joy.
- **Language songs** (Telugu, Tamil, English, Hindi, Malayalam, Kannada): the sender picks a language, finds a song on YouTube and pastes its link. The sender crops it Instagram-style (listen, then drag a 30, 45 or 60-second box along the song strip on the create page, in public/js/clipper.js), and only that clip plays, fading out at the end, through YouTube's official embedded player when the gift opens. Film songs are copyrighted, so the site never hosts audio files itself. If the browser blocks sound or the video can't be embedded, the default song plays and the mini player shows "Tap to play".
- **Optional photo** of the recipient: resized to 640px JPEG in the browser, stored in the `wishes.photo` column, served at `/api/wishes/:slug/photo`, and shown in a gold frame on the reveal.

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
| POST | `/api/wishes` | Create (login required). Body: `occasion, senderName, recipientName, message, recipientEmail, recipientPhone, sendEmail, sendWhatsApp, sendSms, revealAt?, sendAt?, songLang?, songUrl?, songStart?, songLength?, photo?` |
| GET  | `/api/wishes/:slug` | Public wish data |
| POST | `/api/wishes/:slug/open` | Counts an open |
| GET  | `/api/my/wishes` | Your wishes with message statuses |
| DELETE | `/api/wishes/:slug` | Delete your wish |
| DELETE | `/api/messages/:id` | Cancel a pending scheduled message |
| POST | `/api/messages/:id/sent` | Mark a manual (due) message as sent |

## Deploying
**Database:** by default data is kept in `data/wishes.db`. Hosts without a persistent disk (Render's free plan wipes it on every restart or sleep, deleting accounts and wishes) should use a free **Turso** database instead:
1. Sign up at https://turso.tech, create a database (pick a region near your server, e.g. Singapore/Mumbai).
2. Copy its URL (`libsql://…turso.io`) and create a database token.
3. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the host's environment. Tables are created automatically on start; the log shows `[database] Turso cloud database`.

**Logins** last until the user taps Logout (400-day cookie, renewed on every visit). Keep `SESSION_SECRET` fixed, or everyone is logged out when it changes.

Otherwise use any host that runs Node 22+ with a persistent disk for `data/` (a VPS, Render or Railway with a volume, Fly.io with a volume). Set `BASE_URL` to your public URL, set a strong `SESSION_SECRET`, and set `NODE_ENV=production` (secure cookies over HTTPS).
