import { renderHeader, api, $, esc } from './common.js';

const next = new URLSearchParams(location.search).get('next');
const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
const fromCreate = safeNext.startsWith('/create');
const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.9 9.9 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
let tab = new URLSearchParams(location.search).get('tab') === 'register' ? 'register' : 'login';

function render() {
  $('#authBox').innerHTML = `
    <div class="tabs">
      <button class="btn sm ${tab === 'login' ? 'gold' : 'ghost'}" data-t="login">Login</button>
      <button class="btn sm ${tab === 'register' ? 'gold' : 'ghost'}" data-t="register">Create account</button>
    </div>
    <h2>${tab === 'login' ? 'Welcome back' : 'Join Surprise Wishes'}</h2>
    <p class="sub">${fromCreate ? 'Log in or create a free account to send a surprise.' : tab === 'login' ? 'Log in to create, track and schedule your surprises.' : 'Free forever. Create surprises, track opens and schedule messages.'}</p>
    <form id="f">
      ${tab === 'register' ? '<div class="field"><label for="name">Your name</label><input id="name" autocomplete="name" required></div>' : ''}
      <div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="password">Password</label>
        <div class="pw-wrap"><input id="password" type="password" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}" minlength="6" required>
          <button type="button" class="pw-toggle" id="pwToggle" aria-label="Show password" aria-pressed="false" title="Show password">${EYE}</button></div></div>
      <div class="error" id="err"></div>
      <button class="btn gold block" id="go">${tab === 'login' ? 'Login' : 'Create account'}</button>
    </form>
    <p class="hint" style="text-align:center;margin-top:14px">${tab === 'login'
      ? 'New here? <a href="#" data-t="register">Create a free account</a>'
      : 'Already have an account? <a href="#" data-t="login">Log in</a>'}</p>`;
  $('#pwToggle').onclick = () => {                           // show / hide the password
    const pw = $('#password'), show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    const t = $('#pwToggle'); t.innerHTML = show ? EYE_OFF : EYE;
    t.setAttribute('aria-pressed', show); t.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); t.title = t.getAttribute('aria-label');
    pw.focus({ preventScroll: true });
  };
  document.querySelectorAll('[data-t]').forEach(b => (b.onclick = e => { e.preventDefault(); tab = b.dataset.t; render(); }));
  $('#f').onsubmit = async e => {
    e.preventDefault();
    const body = { email: $('#email').value, password: $('#password').value, name: $('#name')?.value };
    $('#go').disabled = true;
    try { await api(`/api/auth/${tab}`, { method: 'POST', body }); location.href = safeNext; }
    catch (err) { $('#err').textContent = err.message; $('#go').disabled = false; }
  };
}

renderHeader().then(u => (u ? (location.href = safeNext) : render()));
