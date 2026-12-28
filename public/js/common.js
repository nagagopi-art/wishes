// Shared helpers: API calls, header with login state, toasts, occasion metadata.
export const OCCASIONS = {
  newyear:     { label: 'New Year',        title: 'Happy New Year',          defaultMessage: 'May the new year bring you endless joy, good health and dreams come true. Happy New Year!' },
  valentine:   { label: "Valentine’s Day", title: 'Happy Valentine’s Day',   defaultMessage: "Every moment with you is my favourite. Happy Valentine's Day, my love!" },
  birthday:    { label: 'Birthday',        title: 'Happy Birthday',          defaultMessage: 'Wishing you a day as wonderful as you are. Happy Birthday! Have the best year ever.' },
  anniversary: { label: 'Anniversary',     title: 'Happy Anniversary',       defaultMessage: "Here's to love, laughter and happily ever after. Happy Anniversary!" },
  festival:    { label: 'Festival',        title: 'Festive Greetings',       defaultMessage: 'May this festival fill your home with light, happiness and prosperity.' },
  special:     { label: 'Special',         title: 'Just for You',            defaultMessage: 'You are truly special to me. This little surprise is just for you!' },
};

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

export const $ = (sel, el = document) => el.querySelector(sel);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function toast(msg, type = 'ok') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.append(box); }
  const t = document.createElement('div'); t.className = `toast ${type}`; t.textContent = msg; box.append(t);
  setTimeout(() => t.classList.add('out'), 3200); setTimeout(() => t.remove(), 3700);
}

const LOGO = `<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff4fd8"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>
<rect x="7" y="20" width="34" height="23" rx="6" fill="url(#lg)"/><rect x="5" y="14" width="38" height="8" rx="4" fill="#a855f7"/>
<rect x="21" y="14" width="6" height="29" fill="#c6ff3d"/><path d="M24 14c-6-9-14-6-11-1 2 3 8 2 11 1zm0 0c6-9 14-6 11-1-2 3-8 2-11 1z" fill="#c6ff3d"/></svg>`;

export async function renderHeader() {
  const h = document.querySelector('header.site');
  if (!h) return null;
  h.innerHTML = `<a class="brand" href="/">${LOGO}<span>surprise<br>wishes</span></a>
    <nav><a class="pill" href="/create">+ create</a><span id="authNav"></span></nav>`;
  let user = null;
  try { user = (await api('/api/auth/me')).user; } catch {}
  const nav = $('#authNav');
  if (user) {
    nav.innerHTML = `<a class="pill" href="/dashboard">my wishes</a><button class="pill" id="logoutBtn">log out</button>`;
    $('#logoutBtn').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); location.href = '/'; };
  } else {
    nav.innerHTML = `<a class="pill" href="/login">log in</a>`;
  }
  return user;
}
