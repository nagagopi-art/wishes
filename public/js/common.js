// Shared helpers: API calls, header with login state, toasts, occasion metadata.
export const OCCASIONS = {
  newyear:     { label: 'New Year',        title: 'Happy New Year',          defaultMessage: "new year, same iconic you ✨ 2027 better be ready for your glow up. happy new year!" },
  valentine:   { label: "Valentine’s Day", title: 'Happy Valentine’s Day',   defaultMessage: "you're my favourite notification 💌 happy valentine's day!" },
  birthday:    { label: 'Birthday',        title: 'Happy Birthday',          defaultMessage: "happy birthday to the main character 🎂✨ this year is literally yours, no cap." },
  anniversary: { label: 'Anniversary',     title: 'Happy Anniversary',       defaultMessage: "another year of us being the moment 💍✨ happy anniversary, love." },
  festival:    { label: 'Festival',        title: 'Festive Greetings',       defaultMessage: "sending lit vibes your way ✨🪔 may this festival bring you all the W's." },
  special:     { label: 'Special',         title: 'Just for You',            defaultMessage: "just a lil reminder that you're literally the best 💖" },
};

// Gen Z quotes per occasion (the first one is the default; the create page can shuffle through them)
export const QUOTES = {
 "newyear": [
  "new year, same iconic you ✨ 2027 better be ready for your glow up. happy new year!",
  "manifesting a year full of W's, good vibes and zero L's for you 🙏🎆",
  "this year we're romanticizing our lives 💫 happy new year bestie!",
  "new year, new era 🦋 may it be your most main-character year yet.",
  "leaving the drama in the old year and only taking the vibes 😌🎉 happy new year!"
 ],
 "valentine": [
  "you're my favourite notification 💌 happy valentine's day!",
  "not me catching feelings for you all over again 🥺💘 happy valentine's!",
  "you + me = a whole vibe 💕 happy valentine's day, babe.",
  "real ones know you're the best part of my day, every day 💖",
  "lowkey obsessed with you, highkey grateful 🫶 happy valentine's!"
 ],
 "birthday": [
  "happy birthday to the main character 🎂✨ this year is literally yours, no cap.",
  "another year of you being iconic 💅 hope your day slaps as hard as you do. hbd bestie!",
  "it's your birthday, so you're legally allowed to be extra today 🥳 love you fr fr.",
  "hbd!! you're not getting older, you're leveling up 🎮🎉",
  "sending cake, good vibes and zero drama your way today 🎂💖"
 ],
 "anniversary": [
  "another year of us being the moment 💍✨ happy anniversary, love.",
  "still obsessed with you, no cap 🥹 happy anniversary!",
  "we've been through it all and we're still each other's person 💞",
  "couple goals? that's literally us 😌💕 happy anniversary!",
  "you're my forever plus one 🫶 here's to us, happy anniversary!"
 ],
 "festival": [
  "sending lit vibes your way ✨🪔 may this festival bring you all the W's.",
  "good food, good fam, good vibes only 🎉 happy festival!",
  "may your home glow brighter than your screen time 💡😂 festive wishes!",
  "this festival, manifest joy, money and main-character energy 💫",
  "wishing you peace, sweets and a camera roll full of memories 📸🎊"
 ],
 "special": [
  "just a lil reminder that you're literally the best 💖",
  "you deserve the world, so here's a tiny surprise for now 🎁✨",
  "no reason, just felt like making your day 🥹💫",
  "you're that one person who makes everything better, fr 💕",
  "if no one told you today: you're a whole vibe and i appreciate you 🫶"
 ]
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
