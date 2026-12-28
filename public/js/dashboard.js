import { renderHeader, api, $, esc, toast, OCCASIONS } from './common.js';
import { mountCinematicBg, nextRotatingTheme } from './bg-shader.js';

// A different cinematic theme every time the dashboard opens
const bg = mountCinematicBg(nextRotatingTheme('dashTheme'));
if (bg) { document.body.classList.add('cine'); $('#themeName').textContent = `✨ Today's theme: ${bg.theme.name}`; }

const fmt = iso => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
const STATUS = { pending: 'Scheduled', sent: 'Sent', manual: 'Due now: tap to send', failed: 'Failed' };

function msgRow(m, w) {
  const icon = { email: '✉️', whatsapp: '💬', sms: '📱' }[m.channel];
  const link = { email: w.links.gmail, whatsapp: w.links.whatsapp, sms: w.links.sms }[m.channel];
  let actions = '';
  if (m.status === 'pending') actions = `<button class="btn ghost sm" data-cancel="${m.id}">Cancel</button>`;
  if (m.status === 'manual' || m.status === 'failed')
    actions = `<a class="btn ${{ email: 'gm', whatsapp: 'wa', sms: 'ghost' }[m.channel]} sm" target="_blank" rel="noopener" href="${esc(link)}" data-manual="${m.id}">${icon} Send now</a>`;
  return `<div class="msg">${icon} <span>${esc(m.channel === 'email' ? m.to_address : '+' + m.to_address)}</span>
    <span class="badge ${m.status}">${STATUS[m.status] || m.status}</span>
    <span class="hint" style="margin:0">${m.status === 'sent' ? fmt(m.sent_at) : fmt(m.send_at)}</span>${actions}</div>`;
}

async function load() {
  const { wishes } = await api('/api/my/wishes');
  const list = $('#list');
  if (!wishes.length) { list.innerHTML = '<div class="empty">nothing here yet 👀 <a href="/create">drop your first surprise</a> 🎁</div>'; return; }
  list.innerHTML = wishes.map(w => `
    <article class="wish-item">
      <div>
        <h3>${esc(OCCASIONS[w.occasion]?.label)} for ${esc(w.recipientName)}</h3>
        <div class="meta">
          <span>Created ${fmt(w.createdAt)}</span>
          ${w.revealAt ? `<span>🔒 Unlocks ${fmt(w.revealAt)}</span>` : ''}
          <span>${w.firstOpenedAt ? `<span class="badge sent">Opened ${fmt(w.firstOpenedAt)}</span>` : '<span class="badge">Not opened yet</span>'}</span>
          <span>👁 ${w.views} view${w.views === 1 ? '' : 's'}</span>
        </div>
        ${w.messages.length ? `<div class="msgs">${w.messages.map(m => msgRow(m, w)).join('')}</div>` : ''}
      </div>
      <div class="actions">
        <a class="btn wa sm" target="_blank" rel="noopener" href="${esc(w.links.whatsapp)}">WhatsApp</a>
        <a class="btn gm sm" target="_blank" rel="noopener" href="${esc(w.links.gmail)}">Gmail</a>
        <button class="btn ghost sm" data-copy="${esc(w.url)}">Copy link</button>
        <a class="btn ghost sm" href="${esc(w.url)}" target="_blank">View</a>
        <button class="btn ghost sm" data-del="${esc(w.slug)}">Delete</button>
      </div>
    </article>`).join('');
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-copy],[data-del],[data-cancel],[data-manual]');
  if (!t) return;
  try {
    if (t.dataset.copy) { await navigator.clipboard.writeText(t.dataset.copy); toast('Link copied!'); }
    if (t.dataset.del && confirm('Delete this surprise? The link will stop working.')) { await api(`/api/wishes/${t.dataset.del}`, { method: 'DELETE' }); toast('Deleted'); load(); }
    if (t.dataset.cancel && confirm('Cancel this scheduled message?')) { await api(`/api/messages/${t.dataset.cancel}`, { method: 'DELETE' }); toast('Scheduled message cancelled'); load(); }
    if (t.dataset.manual) { await api(`/api/messages/${t.dataset.manual}/sent`, { method: 'POST' }); setTimeout(load, 500); }
  } catch (err) { toast(err.message, 'err'); }
});

renderHeader().then(u => {
  if (!u) return (location.href = '/login?next=/dashboard');
  load();
  setInterval(load, 30e3); // refresh scheduled statuses
});
