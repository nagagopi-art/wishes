import { renderHeader, OCCASIONS, api, esc, toast, $ } from './common.js';
import { createStage, buildOccasionObject, makeSparkles, THEMES } from './scenes.js';

const params = new URLSearchParams(location.search);
let occasion = OCCASIONS[params.get('occasion')] ? params.get('occasion') : 'birthday';
let user = null, config = { emailEnabled: false, whatsappEnabled: false, smsEnabled: false };
let mode = 'now';

// ---------- live 3D preview ----------
const stage = createStage($('#preview'), { theme: occasion, camPos: [0, 0.35, 4.6], target: [0, 0.15, 0] });
const sparkles = makeSparkles({ count: 120, color: THEMES[occasion].spark, area: [6, 4, 3], size: 0.05, center: [0, 0, -1] });
stage.scene.add(sparkles); stage.onFrame(sparkles.userData.update);
let current = null, off = null, buildId = 0;
async function showPreview(key) {
  const id = ++buildId;
  stage.setTheme(key, 0.8); sparkles.userData.setColor(THEMES[key].spark);
  $('#previewCap').textContent = OCCASIONS[key].label;
  const obj = await buildOccasionObject(key);
  if (id !== buildId) return;
  if (current) { stage.scene.remove(current); off(); }
  obj.userData.baseY = 0.3;
  current = obj; stage.scene.add(obj); off = stage.onFrame(obj.userData.update);
}

// ---------- form ----------
const toLocalInput = d => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);

function renderForm() {
  const minDt = toLocalInput(new Date(Date.now() + 60e3));
  $('#formPanel').innerHTML = `
  <h2>Create your surprise</h2>
  <p class="sub">They'll get a link that opens a 3D animated gift.</p>
  <form id="wishForm" novalidate>
    <div class="field"><label>Occasion</label><div class="chips" id="chips">
      ${Object.entries(OCCASIONS).map(([k, o]) => `<button type="button" class="chip ${k === occasion ? 'on' : ''}" data-k="${k}">${esc(o.label)}</button>`).join('')}
    </div></div>
    <div class="row2">
      <div class="field"><label for="senderName">Your name</label><input id="senderName" maxlength="40" required value="${esc(user?.name || '')}" placeholder="e.g. Vicky"></div>
      <div class="field"><label for="recipientName">Their name</label><input id="recipientName" maxlength="40" required placeholder="e.g. Priya" value="${esc(params.get('to') || '')}"></div>
    </div>
    <div class="field"><label for="message">Your message</label>
      <textarea id="message" maxlength="600">${esc(OCCASIONS[occasion].defaultMessage)}</textarea></div>
    <div class="field"><label for="revealAt">Keep the gift locked until (optional)</label>
      <input type="datetime-local" id="revealAt" min="${minDt}">
      <div class="hint">If they open the link early, they'll see the gift with a live countdown, like midnight on New Year.</div></div>

    <fieldset>
      <legend>Deliver it</legend>
      <div class="row2">
        <div class="field"><label for="recipientPhone">Their mobile number (WhatsApp / SMS)</label><input id="recipientPhone" type="tel" placeholder="+91 98765 43210"></div>
        <div class="field"><label for="recipientEmail">Their Gmail / email</label><input id="recipientEmail" type="email" placeholder="name@gmail.com"></div>
      </div>
      <div class="field" style="display:flex;gap:18px;flex-wrap:wrap">
        ${channelBox('sendWhatsApp', 'WhatsApp', config.whatsappEnabled)}
        ${channelBox('sendSms', 'SMS', config.smsEnabled)}
        ${channelBox('sendEmail', 'email', config.emailEnabled)}
      </div>
      <div class="hint" style="margin:-6px 0 12px">Messages are sent from the Surprise Wishes account, not your personal WhatsApp, SMS or email.</div>
      <div class="seg" role="tablist">
        <button type="button" data-m="now" class="on">Send now</button>
        <button type="button" data-m="schedule" ${anyAuto() ? '' : 'disabled title="Automatic sending is not set up yet"'}>Schedule</button>
      </div>
      <div id="scheduleBox" class="field hidden">
        <label for="sendAt">Send the message on</label>
        <input type="datetime-local" id="sendAt" min="${minDt}">
        <label class="check" style="margin-top:10px"><input type="checkbox" id="lockSame" checked> Also keep the gift locked until then</label>
        <div class="hint" id="schedHint"></div>
      </div>
    </fieldset>

    <div class="error" id="err"></div>
    <button class="btn gold block" id="submitBtn" type="submit">🎁 Create surprise</button>
  </form>`;

  $('#chips').onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const prevDefault = OCCASIONS[occasion].defaultMessage;
    occasion = b.dataset.k;
    document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b));
    const msg = $('#message'); if (!msg.value.trim() || msg.value === prevDefault) msg.value = OCCASIONS[occasion].defaultMessage;
    history.replaceState(null, '', `?occasion=${occasion}`);
    showPreview(occasion);
  };
  document.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
    mode = b.dataset.m;
    document.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b));
    $('#scheduleBox').classList.toggle('hidden', mode !== 'schedule');
  });
  $('#schedHint').innerHTML = (user ? '' : '<b>You need to <a href="/login?next=/create">log in</a> to schedule.</b> ') +
    'Surprise Wishes will send it automatically at that time.';
  $('#wishForm').onsubmit = submit;
}

async function submit(e) {
  e.preventDefault();
  const v = id => $('#' + id).value.trim();
  const iso = id => (v(id) ? new Date(v(id)).toISOString() : null);
  const body = {
    occasion, senderName: v('senderName'), recipientName: v('recipientName'), message: v('message'),
    recipientPhone: v('recipientPhone'), recipientEmail: v('recipientEmail'),
    sendWhatsApp: $('#sendWhatsApp').checked, sendEmail: $('#sendEmail').checked, sendSms: $('#sendSms').checked,
    revealAt: iso('revealAt'),
  };
  if (mode === 'schedule') {
    if (!v('sendAt')) return ($('#err').textContent = 'Pick the date and time to send.');
    body.sendAt = iso('sendAt');
    if ($('#lockSame').checked && !body.revealAt) body.revealAt = body.sendAt;
  }
  $('#err').textContent = '';
  const btn = $('#submitBtn'); btn.disabled = true; btn.textContent = 'Wrapping your gift…';
  try {
    renderSuccess(await api('/api/wishes', { method: 'POST', body }));
  } catch (err) {
    $('#err').textContent = err.message;
    btn.disabled = false; btn.textContent = '🎁 Create surprise';
  }
}

function channelBox(id, name, enabled) {
  return enabled
    ? `<label class="check"><input type="checkbox" id="${id}" checked> Send on ${name}</label>`
    : `<label class="check" style="opacity:.5" title="Not set up on this site yet"><input type="checkbox" id="${id}" disabled> Send on ${name} <small>(coming soon)</small></label>`;
}
const anyAuto = () => config.emailEnabled || config.whatsappEnabled || config.smsEnabled;

const IS_PHONE = matchMedia('(pointer: coarse)').matches;
const fmt = iso => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function renderSuccess(res) {
  const queued = res.messages || [];
  const lines = queued.map(m => {
    const name = { email: '✉️ Email', whatsapp: '💬 WhatsApp', sms: '📱 SMS' }[m.channel];
    return res.sendAt
      ? `<li>${name} to <b>${esc(m.channel === 'email' ? m.to_address : '+' + m.to_address)}</b> will be sent by Surprise Wishes on <b>${fmt(m.send_at)}</b></li>`
      : `<li>${name} to <b>${esc(m.channel === 'email' ? m.to_address : '+' + m.to_address)}</b> is being sent by Surprise Wishes</li>`;
  }).join('');
  $('#formPanel').innerHTML = `
    <div class="success">
      <div class="big">🎉</div>
      <h2>Your surprise is ready!</h2>
      <p class="sub">${lines ? (res.sendAt ? 'Everything is scheduled.' : 'We’re delivering it now.') : 'Choose how to send it.'}</p>
      ${lines ? `<ul class="sched-list">${lines}</ul>` : ''}
      <p class="share-title">${lines ? 'Also share it yourself' : `Send it to ${esc(res.wish.recipientName)}`}</p>
      <div class="share-grid">
        <a class="share-tile wa" target="_blank" rel="noopener" href="${esc(res.links.whatsapp)}"><span>💬</span>WhatsApp</a>
        <a class="share-tile gm" ${IS_PHONE ? '' : 'target="_blank" rel="noopener"'} href="${esc(IS_PHONE ? res.links.mailto : res.links.gmail)}"><span>✉️</span>Email</a>
        <a class="share-tile sms" href="${esc(res.links.sms)}"><span>📱</span>SMS</a>
        <button class="share-tile link" id="shareLink" type="button"><span>🔗</span>Share link</button>
      </div>
      <div class="linkbox"><input id="link" readonly value="${esc(res.url)}"><button class="btn ghost sm" id="copyBtn">Copy</button></div>
      <div class="share-row">
        <a class="btn ghost sm" href="${esc(res.url)}" target="_blank">👀 Preview</a>
        ${user ? '<a class="btn ghost sm" href="/dashboard">My wishes</a>' : ''}
        <a class="btn ghost sm" href="/create?occasion=${occasion}">+ Create another</a>
      </div>
      ${user ? '' : '<p class="hint"><a href="/login">Create a free account</a> to see when they open it and to schedule messages.</p>'}
    </div>`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(res.url); }
    catch { $('#link').select(); document.execCommand('copy'); }
    toast('Link copied!');
  };
  // Phone share sheet (WhatsApp, Instagram, Telegram, Messages…) where supported, otherwise copy the link
  $('#shareLink').onclick = () => navigator.share
    ? navigator.share({ title: 'A surprise for you 🎁', text: res.links.shareText.replace(res.url, '').trim(), url: res.url }).catch(() => {})
    : copy();
  $('#copyBtn').onclick = copy;
}

(async () => {
  [user, config] = await Promise.all([renderHeader(), api('/api/config').catch(() => config)]);
  renderForm();
  showPreview(occasion);
})();
