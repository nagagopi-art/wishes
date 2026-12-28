import { renderHeader, api, $, esc } from './common.js';

const next = new URLSearchParams(location.search).get('next');
const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
const fromCreate = safeNext.startsWith('/create');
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
      <div class="field"><label for="password">Password</label><input id="password" type="password" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}" minlength="6" required></div>
      <div class="error" id="err"></div>
      <button class="btn gold block" id="go">${tab === 'login' ? 'Login' : 'Create account'}</button>
    </form>
    <p class="hint" style="text-align:center;margin-top:14px">${tab === 'login'
      ? 'New here? <a href="#" data-t="register">Create a free account</a>'
      : 'Already have an account? <a href="#" data-t="login">Log in</a>'}</p>`;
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
