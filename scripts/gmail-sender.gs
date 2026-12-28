/**
 * Free email sender for Surprise Wishes, using your own Gmail via Google Apps Script.
 * Emails go out FROM the Gmail account that deploys this script (about 100 emails/day on a free account).
 *
 * Setup:
 *  1. Sign in to the Gmail account the site should send from (e.g. surprisewishes.app@gmail.com).
 *  2. Open https://script.google.com -> New project. Replace everything with this file.
 *  3. Change SECRET below to a long random string (put the same value in GAS_MAIL_SECRET on the server).
 *  4. Deploy -> New deployment -> type "Web app".
 *       Execute as: Me      Who has access: Anyone
 *     Click Deploy, allow the permissions, and copy the Web app URL (ends in /exec).
 *  5. On the server set:  GAS_MAIL_URL=<that URL>   GAS_MAIL_SECRET=<your secret>
 *  If you edit this script later: Deploy -> Manage deployments -> edit -> Version: New version.
 */
const SECRET = 'CHANGE-ME-to-a-long-random-string';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.secret !== SECRET) return json({ ok: false, error: 'unauthorized' });
    if (!d.to || !d.subject) return json({ ok: false, error: 'missing to/subject' });
    MailApp.sendEmail({
      to: d.to,
      subject: d.subject,
      body: d.text || '',
      htmlBody: d.html || undefined,
      name: d.fromName || 'Surprise Wishes',
    });
    return json({ ok: true, remainingToday: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

// Visiting the URL in a browser shows that it's running and how many emails are left today.
function doGet() {
  return json({ ok: true, service: 'surprise-wishes-mailer', remainingToday: MailApp.getRemainingDailyQuota() });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
