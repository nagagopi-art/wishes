import { renderHeader, OCCASIONS, QUOTES, api, esc, toast, $ } from './common.js';
import { createClipper, youTubeId, fmtTime } from './clipper.js';
import { createStage, buildOccasionObject, makeSparkles, THEMES } from './scenes.js';

const params = new URLSearchParams(location.search);
let occasion = OCCASIONS[params.get('occasion')] ? params.get('occasion') : 'birthday';
let user = null, config = { emailEnabled: false, whatsappEnabled: false, smsEnabled: false };
let mode = 'now';
const HAS_PICKER = 'contacts' in navigator && 'select' in navigator.contacts;           // Android Chrome
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const CAN_PICK = HAS_PICKER || IS_IOS;                                                    // hidden on computers
const SONG_LANGS = [['tune', 'Default song'], ['telugu', 'Telugu'], ['tamil', 'Tamil'], ['english', 'English'], ['hindi', 'Hindi'], ['malayalam', 'Malayalam'], ['kannada', 'Kannada']];
const BUILTIN_SONG = { birthday: 'Happy Birthday', newyear: 'Auld Lang Syne', valentine: 'Für Elise', anniversary: 'Canon in D', festival: 'a festive tune with tabla', special: 'Ode to Joy' };
const SONG_QUERY = { birthday: 'birthday song', newyear: 'new year song', valentine: 'love song', anniversary: 'anniversary wedding song', festival: 'festival celebration song', special: 'celebration song' };
let songLang = 'tune', photoData = null, songLen = 45, clipper = null, msgFont = 'classic';
// The 5 text styles Gen Z uses most (Instagram-story style)
const MSG_FONTS = [['classic', 'Classic'], ['neon', 'Neon'], ['typewriter', 'Typewriter'], ['bubbly', 'Bubbly'], ['handwritten', 'Handwritten']];

// ---------- live 3D preview ----------
document.body.dataset.occ = occasion;   // occasion-coloured buttons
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
  <h2>make it a moment ✨</h2>
  <p class="sub">they get a link → a 3D gift unwraps on their screen 🎁</p>
  <form id="wishForm" novalidate>
    <div class="field"><label>the occasion</label><div class="chips" id="chips">
      ${Object.entries(OCCASIONS).map(([k, o]) => `<button type="button" class="chip ${k === occasion ? 'on' : ''}" data-k="${k}">${esc(o.label)}</button>`).join('')}
    </div></div>
    <div class="row2">
      <div class="field"><label for="senderName">your name</label><input id="senderName" maxlength="40" required value="${esc(user?.name || '')}" placeholder="e.g. Vicky"></div>
      <div class="field"><label for="recipientName">who's the lucky one?</label><input id="recipientName" maxlength="40" required placeholder="e.g. Priya" value="${esc(params.get('to') || '')}"></div>
    </div>
    <div class="field"><label for="message" class="label-row">say something nice 💬 <button type="button" class="shuffle-btn" id="shuffleQuote">🎲 new quote</button></label>
      <textarea id="message" maxlength="600" class="mf-${msgFont}">${esc(OCCASIONS[occasion].defaultMessage)}</textarea>
      <div class="chips font-chips" id="fontChips" style="margin-top:10px">
        ${MSG_FONTS.map(([k, l]) => `<button type="button" class="chip mf-${k} ${k === msgFont ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}
      </div></div>
    <div class="field"><label>their pic (optional) 📸</label>
      <div class="photo-pick">
        <label class="photo-drop" id="photoDrop" for="photoInput"><img id="photoImg" alt="" class="hidden"><span id="photoPh">📷<br>add pic</span></label>
        <input id="photoInput" type="file" accept="image/*" class="hidden">
        <div><div class="hint">pops up in a glowing frame when they unwrap it ✨ (shrunk on your phone before upload)</div>
          <button type="button" class="btn ghost sm hidden" id="photoRemove" style="margin-top:8px">Remove photo</button></div>
      </div></div>
    <div class="field"><label for="revealAt">lock it until… (optional) 🔒</label>
      <input type="datetime-local" id="revealAt" min="${minDt}">
      <div class="hint">If they open the link early, they'll see the gift with a live countdown, like midnight on New Year.</div></div>

    <fieldset>
      <legend>the soundtrack 🎧</legend>
      <div class="chips" id="langChips">
        ${SONG_LANGS.map(([k, l]) => `<button type="button" class="chip ${k === songLang ? 'on' : ''}" data-l="${k}">${l}</button>`).join('')}
      </div>
      <div id="songBuiltin" class="hint" style="margin-top:10px"></div>
      <div id="songYt" class="hidden" style="margin-top:12px">
        <a class="btn ghost sm" id="ytSearch" target="_blank" rel="noopener" href="#">🔍 Find songs on YouTube</a>
        <div class="field" style="margin-top:12px"><label for="songUrl">Paste the YouTube song link</label>
          <input id="songUrl" type="url" inputmode="url" placeholder="https://youtu.be/…" autocomplete="off">
          <div class="hint">On YouTube tap <b>Share → Copy link</b>, then paste it here.</div></div>
        <input id="songStart" type="hidden">
        <div class="field"><label>Song length</label>
          <div class="seg" id="songLen">
            <button type="button" data-s="30">30 sec</button><button type="button" data-s="45" class="on">45 sec</button><button type="button" data-s="60">60 sec</button>
          </div></div>
        <div class="clipper" id="clipper" hidden></div>
      </div>
    </fieldset>

    <fieldset>
      <legend>send it 🚀</legend>
      <p class="hint need-one">add their WhatsApp number <b>or</b> email — at least one is needed, so it goes only to them 🔒</p>
      <div class="row2">
        <div class="field"><label for="recipientPhone">Their mobile number (WhatsApp / SMS)</label>
          <div class="with-btn"><input id="recipientPhone" type="tel" inputmode="tel" placeholder="+91 98765 43210" autocomplete="off">
            ${CAN_PICK ? '<button type="button" class="pick-btn" data-pick="tel" aria-label="Choose from contacts">👤 Contacts</button>' : ''}</div></div>
        <div class="field"><label for="recipientEmail">Their Gmail / email</label>
          <input id="recipientEmail" type="email" inputmode="email" placeholder="name@gmail.com"></div>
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
    <button class="btn gold block" id="submitBtn" type="submit">drop the surprise 🎁</button>
  </form>`;

  document.querySelector('.pick-btn')?.addEventListener('click', pickContact);
  $('#photoInput').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { photoData = await resizePhoto(f); showPhoto(); }
    catch { toast('Could not read that photo. Try a JPG or PNG.'); }
  };
  $('#photoRemove').onclick = () => { photoData = null; showPhoto(); };
  showPhoto();
  $('#shuffleQuote').onclick = e => {                     // next Gen Z quote for this occasion
    e.preventDefault();
    const list = QUOTES[occasion], msg = $('#message');
    msg.value = list[(list.indexOf(msg.value) + 1) % list.length];
  };
  $('#fontChips').onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    msgFont = b.dataset.f;
    document.querySelectorAll('#fontChips .chip').forEach(c => c.classList.toggle('on', c === b));
    $('#message').className = 'mf-' + msgFont;
  };
  $('#langChips').onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    songLang = b.dataset.l;
    document.querySelectorAll('#langChips .chip').forEach(c => c.classList.toggle('on', c === b));
    updateSong();
  };
  updateSong();
  // Instagram-style cropper: paste a link -> listen and drag to pick the 30/45/60 s part
  clipper = createClipper($('#clipper'), { onChange: s => ($('#songStart').value = fmtTime(s)) });
  document.querySelectorAll('#songLen button').forEach(b => b.onclick = () => {
    songLen = +b.dataset.s; document.querySelectorAll('#songLen button').forEach(x => x.classList.toggle('on', x === b));
    clipper.setLength(songLen);
  });
  clipper.setLength(songLen);
  const onLink = () => {
    const url = $('#songUrl').value.trim(), id = youTubeId(url);
    if (!id) { if (!url) clipper.hide(); return; }
    const m = url.match(/[?&](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?/);
    clipper.load(id, m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : null);
  };
  $('#songUrl').addEventListener('input', onLink);
  $('#songUrl').addEventListener('change', onLink);
  $('#chips').onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const prevQuotes = QUOTES[occasion];
    occasion = b.dataset.k;
    document.body.dataset.occ = occasion;
    document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b));
    const msg = $('#message'); if (!msg.value.trim() || prevQuotes.includes(msg.value)) msg.value = QUOTES[occasion][0];   // keep their own text
    history.replaceState(null, '', `?occasion=${occasion}`);
    showPreview(occasion); updateSong();
  };
  document.querySelectorAll('.seg button[data-m]').forEach(b => b.onclick = () => {
    mode = b.dataset.m;
    document.querySelectorAll('.seg button[data-m]').forEach(x => x.classList.toggle('on', x === b));
    $('#scheduleBox').classList.toggle('hidden', mode !== 'schedule');
  });
  $('#schedHint').textContent = 'Surprise Wishes will send it automatically at that time.';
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
    songLang: songLang === 'tune' ? '' : songLang, songUrl: songLang === 'tune' ? '' : v('songUrl'), photo: photoData, msgFont, songStart: v('songStart'), songLength: songLen,
  };
  if (!body.recipientPhone && !body.recipientEmail) {
    $('#err').textContent = 'Add their WhatsApp number or email, so the surprise reaches only them.';
    $('#recipientPhone').focus(); $('#recipientPhone').scrollIntoView({ block: 'center', behavior: 'smooth' }); return;
  }
  if (body.songLang && !body.songUrl) return ($('#err').textContent = 'Paste a YouTube song link, or choose "Default song".');
  if (mode === 'schedule') {
    if (!v('sendAt')) return ($('#err').textContent = 'Pick the date and time to send.');
    body.sendAt = iso('sendAt');
    if ($('#lockSame').checked && !body.revealAt) body.revealAt = body.sendAt;
  }
  $('#err').textContent = '';
  clipper?.pause();
  const btn = $('#submitBtn'); btn.disabled = true; btn.textContent = 'wrapping it up… 🎀';
  try {
    renderSuccess(await api('/api/wishes', { method: 'POST', body }));
  } catch (err) {
    if (err.status === 401) return location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
    $('#err').textContent = err.message;
    btn.disabled = false; btn.textContent = 'drop the surprise 🎁';
  }
}

// Square-crop and shrink the photo in the browser (keeps uploads ~50-120 KB, works with iPhone HEIC->JPEG picks)
async function resizePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const S = 640, side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas'); c.width = c.height = Math.min(S, side);
    c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 3, side, side, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}
function showPhoto() {
  $('#photoImg').classList.toggle('hidden', !photoData); $('#photoPh').classList.toggle('hidden', !!photoData);
  $('#photoRemove').classList.toggle('hidden', !photoData);
  if (photoData) $('#photoImg').src = photoData;
}

function updateSong() {
  const yt = songLang !== 'tune';
  $('#songYt').classList.toggle('hidden', !yt);
  if (!yt) clipper?.pause();
  $('#songBuiltin').classList.toggle('hidden', yt);
  $('#songBuiltin').innerHTML = `Default ${OCCASIONS[occasion].label} song: <b>${BUILTIN_SONG[occasion]}</b>, plays when the gift opens. Or pick a language to use a real song from YouTube.`;
  if (yt) {
    const name = SONG_LANGS.find(([k]) => k === songLang)[1];
    $('#ytSearch').textContent = `🔍 Find ${name} ${OCCASIONS[occasion].label} songs on YouTube`;
    $('#ytSearch').href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${name} ${SONG_QUERY[occasion]}`);
  }
}

// ---------- pick a contact from the phone ----------
// Android Chrome: the Contact Picker API opens the phone's contact list (the site only receives the one person chosen).
// iPhone Safari has no such API, so we explain iOS's own AutoFill → Contacts, which fills the box from any contact.
async function pickContact() {
  if (HAS_PICKER) {
    let list;
    try { list = await navigator.contacts.select(['name', 'tel'], { multiple: false }); }
    catch { return; }                                           // closed without choosing
    const c = list?.[0]; if (!c) return;
    const name = (c.name || []).find(Boolean), tels = [...new Set((c.tel || []).map(t => t.trim()).filter(Boolean))];
    if (name && !$('#recipientName').value.trim()) $('#recipientName').value = name.slice(0, 40);
    if (!tels.length) return toast(`${name || 'This contact'} has no phone number saved.`);
    const tel = tels.length === 1 ? tels[0] : await chooseOne(`Which number for ${esc(name || 'this contact')}?`, tels);
    if (tel) $('#recipientPhone').value = tel;
    return;
  }
  chooseOne('Pick from your iPhone contacts', [], `
    <ol class="ios-steps">
      <li><b>Touch and hold</b> the mobile number box.</li>
      <li>Tap <b>AutoFill</b> → <b>Contacts</b>.</li>
      <li>Choose the person, then tap their number.</li>
    </ol>
    <p class="hint">Needs iOS 17 or later. On older iPhones, open Contacts, copy the number and paste it here.</p>`)
    .then(() => $('#recipientPhone').focus());
}

// Small bottom-sheet chooser. Resolves with the chosen option (or null).
function chooseOne(title, options, html = '') {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><h3>${title}</h3>${html}
      ${options.map((o, i) => `<button type="button" class="btn ghost block sheet-opt" data-i="${i}">${esc(o)}</button>`).join('')}
      <button type="button" class="btn gold block sheet-close">${options.length ? 'Cancel' : 'OK'}</button></div>`;
    const done = v => { wrap.remove(); resolve(v); };
    wrap.onclick = e => {
      if (e.target === wrap || e.target.closest('.sheet-close')) return done(null);
      const b = e.target.closest('.sheet-opt'); if (b) done(options[+b.dataset.i]);
    };
    document.body.appendChild(wrap);
  });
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
      <h2>it's live 🎉</h2>
      <p class="sub">${lines ? (res.sendAt ? 'all scheduled, we got you ⏰' : 'sending it now 🚀') : 'now send it their way 👇'}</p>
      ${lines ? `<ul class="sched-list">${lines}</ul>` : ''}
      <p class="share-title">${lines ? 'or send it yourself' : `send it to ${esc(res.wish.recipientName)}`} 🔒</p>
      <div class="share-grid">${shareTiles(res.recipient, res.links)}</div>
      <div class="share-row">
        <a class="btn ghost sm" href="${esc(res.url)}" target="_blank">👀 Preview</a>
        <a class="btn ghost sm" href="/dashboard">My wishes</a>
        <a class="btn ghost sm" href="/create?occasion=${occasion}">+ Create another</a>
      </div>
    </div>`;
}

// Only the recipient's own channels: WhatsApp/SMS go to their number, Email to their address.
function shareTiles(w, links) {
  const tel = w.recipientPhone, mail = w.recipientEmail;
  return [
    tel && `<a class="share-tile wa" target="_blank" rel="noopener" href="${esc(links.whatsapp)}"><span>💬</span>WhatsApp<small>+${esc(tel)}</small></a>`,
    tel && `<a class="share-tile sms" href="${esc(links.sms)}"><span>📱</span>SMS<small>+${esc(tel)}</small></a>`,
    mail && `<a class="share-tile gm" ${IS_PHONE ? '' : 'target="_blank" rel="noopener"'} href="${esc(IS_PHONE ? links.mailto : links.gmail)}"><span>✉️</span>Email<small>${esc(mail)}</small></a>`,
  ].filter(Boolean).join('');
}

(async () => {
  [user, config] = await Promise.all([renderHeader(), api('/api/config').catch(() => config)]);
  // Creating a surprise needs an account: send visitors to log in / sign up, then bring them back here.
  if (!user) return location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
  renderForm();
  showPreview(occasion);
})();
