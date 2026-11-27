import { api, errMsg } from '../api.js';
import { S } from '../state.js';
import { $, brandWordmarkHTML, esc, ic, logoSVG, spinnerSVG } from '../ui.js';
import { mountBackgroundPaths } from '../physics/bgPaths.js';
import { loadIssues } from './desk.js';
import { refreshSubscriptions, renderCurrentView, renderShell } from '../main.js';
import { renderHeroView } from './hero.js';

export function renderLoginView(errorText = '') {
  document.body.classList.remove('has-menu-bg');
  $('#root').innerHTML = '';

  $('#login').innerHTML = `
    <div class="bg-paths-wrap" aria-hidden="true">
      <canvas class="bg-paths-canvas" id="bgPathsCanvas"></canvas>
    </div>
    <section class="login-card" id="loginCard" aria-label="Sign in to fixedit">
      <div class="login-brand">
        <div class="login-emblem-wrap">
          <div class="login-emblem">${logoSVG()}</div>
        </div>
        ${brandWordmarkHTML('lg')}
        <h1>Sign in to fixedit</h1>
        <p class="login-sub">Use your roll number or administrator ID</p>
      </div>

      <form class="login-form" id="loginForm" novalidate>
        ${errorText ? `<div class="login-error" role="alert">${ic('alert')}<span>${esc(errorText)}</span></div>` : ''}
        <div>
          <label class="f-label" for="rollInput">Roll / Admin ID</label>
          <input id="rollInput" placeholder="e.g. IC2026006 or warden" autocomplete="username" spellcheck="false" autofocus>
        </div>
        <div>
          <label class="f-label" for="pwInput">Password</label>
          <input id="pwInput" type="password" placeholder="Enter your password" autocomplete="current-password">
        </div>
        <button id="loginBtn" type="submit" class="btn plum">
          Continue to workspace ${ic('arrow')}
        </button>
      </form>

      <div class="login-foot">
        <span>Hostel Desk</span>
        <span>·</span>
        <button type="button" class="login-back-hero" id="backToHeroBtn">Back to hero</button>
      </div>
    </section>`;

  const cleanupPaths = mountBackgroundPaths($('#login'), $('#bgPathsCanvas'));

  $('#backToHeroBtn').onclick = () => {
    cleanupPaths?.();
    S.view = 'hero';
    renderHeroView();
  };

  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    const roll = ($('#rollInput')?.value || '').trim();
    const password = ($('#pwInput')?.value || '').trim();
    if (!roll || !password) {
      cleanupPaths?.();
      return renderLoginView('Enter both your Roll / Admin ID and password.');
    }

    const btn = $('#loginBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `${spinnerSVG()} Signing in...`;
    }

    const r = await api('POST', '/auth/login', { roll, password });
    if (!r.ok) {
      cleanupPaths?.();
      renderLoginView(errMsg(r.data));
      return;
    }

    cleanupPaths?.();
    S.user = r.data;
    S.view = 'desk';
    S.activeUid = null;
    S.filter = 'all';
    S.tag = 'all';
    S.profileOpen = false;
    S.pwOpen = false;

    renderShell();
    await Promise.all([loadIssues(), refreshSubscriptions()]);
    renderCurrentView();
  };
}
