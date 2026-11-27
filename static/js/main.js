import { api } from './api.js';
import { S } from './state.js';
import { applyRouteFromHash, setHash } from './router.js';
import { $, avatarSVG, brandWordmarkHTML, esc, ic, logoSVG, spinnerSVG, toast } from './ui.js';
import { mountCornerPullCord } from './physics/pullCord.js';
import { renderHeroView } from './views/hero.js';
import { renderLoginView } from './views/login.js';
import { renderDeskView, loadIssues } from './views/desk.js';
import { renderIssueView } from './views/issue.js';
import { renderNewIssueView } from './views/newIssue.js';
import { renderUsersView } from './views/users.js';

export 
function syncMenuBackgroundImage() {
  const bg = document.getElementById('mainMenuBg');
  if (!bg) return;
  const isDark = document.documentElement.classList.contains('dark');
  const showMenuBg = Boolean(S.user) && S.view !== 'hero';
  bg.classList.toggle('is-active', showMenuBg);
  if (!showMenuBg) {
    bg.style.backgroundImage = '';
    return;
  }
  const src = isDark ? '/static/assets/menu-dark.jpg' : '/static/assets/menu.jpg';
  bg.style.backgroundImage = `url('${src}')`;
}

function applyThemeMode(mode) {
  const next = mode === 'dark' ? 'dark' : 'light';
  S.theme = next;
  try { localStorage.setItem('fixedit_theme', next); } catch {}
  document.documentElement.classList.toggle('dark', next === 'dark');
  syncMenuBackgroundImage();
}

export function toggleLightDarkTheme() {
  const isDark = document.documentElement.classList.contains('dark');
  const next = isDark ? 'light' : 'dark';

  const commitTheme = () => {
    applyThemeMode(next);
    if (S.profileOpen) {
      renderAccountPanel();
    }
  };

  commitTheme();
  toast(next === 'dark' ? 'Dark mode enabled' : 'Light mode enabled', 'info');
}

export function animateSurface(el, distance = 7, duration = 260) {
  if (!el || !el.animate) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  el.getAnimations().forEach(anim => anim.cancel());
  el.animate(
    [
      { opacity: 0, transform: `translate3d(0, ${distance}px, 0)` },
      { opacity: 1, transform: 'translate3d(0, 0, 0)' }
    ],
    { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
  );
}

export function viewEnter() {
  const target = $('#mainView') || $('#login') || $('#inkHeroRoot');
  animateSurface(target, 7, 260);
}

export async function refreshSubscriptions() {
  if (!S.user) return;
  const r = await api('GET', '/me/subscriptions');
  if (r.ok && Array.isArray(r.data)) {
    S.subscribedUids = new Set(r.data.map(Number));
  }
}

export async function handleLogout() {
  await api('POST', '/auth/logout');
  S.user = null;
  S.issues = [];
  S.subscribedUids = new Set();
  S.profileOpen = false;
  S.pwOpen = false;
  S.view = 'login';
  S.activeUid = null;
  renderLoginView();
}

export function handleUnauthorized() {
  if (S.view === 'login' || S.view === 'hero') return;
  S.user = null;
  S.issues = [];
  S.subscribedUids = new Set();
  S.profileOpen = false;
  S.pwOpen = false;
  S.view = 'login';
  toast('Session expired — please sign in again.', 'warn');
  renderLoginView();
}

export function navigateTo(view, uid = null, { resetFilters = false } = {}) {
  S.profileOpen = false;
  S.pwOpen = false;
  if (resetFilters) {
    S.filter = 'all';
    S.tag = 'all';
    S.q = '';
  }
  S.view = view;
  S.activeUid = uid;

  if (view === 'desk') setHash(S.tag && S.tag !== 'all' ? `#tag/${S.tag}` : '#home');
  else if (view === 'issue' && uid !== null) setHash(`#issue/${uid}`);
  else if (view === 'new') setHash('#new');
  else if (view === 'users') setHash('#users');

  renderCurrentView();
}

export function renderCurrentView() {
  if (!S.user) {
    if (S.view === 'login') renderLoginView();
    else renderHeroView();
    return;
  }
  if (!$('#mainView')) {
    renderShell();
  syncMenuBackgroundImage();
  }
  syncMenuBackgroundImage();
  updateTopBadge();
  renderAccountPanel();

  if (S.view === 'issue' && S.activeUid !== null) {
    renderIssueView(S.activeUid);
  } else if (S.view === 'new' && S.user.role === 'student') {
    renderNewIssueView();
  } else if (S.view === 'users' && S.user.role === 'admin') {
    renderUsersView();
  } else {
    renderDeskView();
  }
}

export function updateTopBadge() {
  const el = $('#topOpenBadge');
  if (!el) return;
  if (S.loadingIssues && !S.issues.length) {
    el.innerHTML = `<i></i><span>Syncing...</span>`;
    return;
  }
  if (S.issuesError) {
    el.innerHTML = `<i style="background:var(--crimson)"></i><span style="color:var(--crimson)">Offline</span>`;
    return;
  }
  const openCount = S.issues.filter(i => i.status === 'open').length;
  el.innerHTML = `<i></i><span>${openCount} open</span>`;
}

export function renderAccountPanel() {
  const mount = $('#accountMount');
  const btn = $('#accountBtn');
  if (!mount || !S.user) return;
  if (btn) btn.setAttribute('aria-expanded', String(S.profileOpen));

  if (!S.profileOpen) {
    mount.innerHTML = '';
    return;
  }

  const u = S.user;
  const subLabel = u.role === 'admin'
    ? (u.name || 'Administrator')
    : (u.banned ? 'Account restricted' : (u.name || 'Active hostel student'));

  mount.innerHTML = `
    <div class="acc-panel-wrap is-open enter" id="accPanelWrap" role="dialog" aria-label="Account menu">
      <div class="acc-surface-layer"></div>
      <div class="acc-clip-stage">
        <div class="acc-page" id="accPageMain">
          <div class="acc-header">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              ${avatarSVG(u.roll, 36)}
              <div style="min-width:0;">
                <div class="acc-id-name">${esc(u.roll)}</div>
                <div class="acc-id-sub">${esc(subLabel)}</div>
              </div>
            </div>
            <span class="role-badge ${esc(u.role)}">${esc(u.role)}</span>
          </div>

          <div class="acc-counts">
            <div class="acc-count-box">
              <b>${u.raised_count ?? 0}</b>
              <span>Raised</span>
            </div>
            <div class="acc-count-box">
              <b>${u.subscribed_count ?? 0}</b>
              <span>Watched</span>
            </div>
          </div>

          <fieldset class="acc-fieldset" aria-label="Status">
            <span class="acc-fs-label">Status</span>
            <div class="acc-radio-group" id="accStatusGroup">
              ${['online', 'away', 'busy'].map(st => {
                const lbl = st === 'online' ? 'Online' : st === 'away' ? 'Away' : 'DND';
                return `<button type="button" class="acc-status-btn" role="menuitemradio" aria-checked="${S.status === st}" data-st="${st}">
                  <span class="acc-sdot ${st}"></span>${lbl}
                </button>`;
              }).join('')}
            </div>
          </fieldset>

          <hr class="acc-sep">

          <button type="button" class="acc-menu-btn" id="accTogglePwBtn">
            ${ic('key')}
            <span>${S.pwOpen ? 'Hide password form' : 'Change password'}</span>
          </button>

          ${S.pwOpen ? `
            <form class="ap-pw-form" id="pwForm" style="padding:0 6px 6px;">
              <input id="oldPw" type="password" placeholder="Current password" autocomplete="current-password">
              <input id="newPw" type="password" placeholder="New password (min 4 chars)" autocomplete="new-password">
              <button type="submit" class="btn primary sm" id="pwSaveBtn" style="width:100%">Update password</button>
            </form>` : ''}

          ${u.role === 'admin' ? `
            <button type="button" class="acc-menu-btn" id="accManageUsersBtn">
              ${ic('users')}
              <span>Manage users</span>
            </button>` : ''}

          <hr class="acc-sep">

          <button type="button" class="acc-menu-btn" id="accLogoutBtn">
            ${ic('logout')}
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>`;

  $('#accPanelWrap')?.addEventListener('click', e => e.stopPropagation());

  $('#accStatusGroup')?.addEventListener('click', e => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    S.status = b.dataset.st;
    try { localStorage.setItem('fixedit_status', S.status); } catch {}
    const pillDot = $('#accountStatusDot');
    if (pillDot) pillDot.className = `pill-status-dot ${S.status}`;
    toast(`Presence set to ${S.status.toUpperCase()}`, 'info');
    renderAccountPanel();
  });

  $('#accTogglePwBtn')?.addEventListener('click', () => {
    S.pwOpen = !S.pwOpen;
    renderAccountPanel();
  });

  $('#accManageUsersBtn')?.addEventListener('click', () => {
    navigateTo('users');
  });

  $('#accLogoutBtn')?.addEventListener('click', () => {
    handleLogout();
  });

  const pwForm = $('#pwForm');
  if (pwForm) {
    pwForm.onsubmit = async e => {
      e.preventDefault();
      const old_password = $('#oldPw').value;
      const new_password = $('#newPw').value;
      if (!old_password) return toast('Enter your current password.', 'warn');
      if (new_password.length < 4) return toast('New password needs at least 4 characters.', 'warn');

      const saveBtn = $('#pwSaveBtn');
      saveBtn.disabled = true;
      saveBtn.innerHTML = `${spinnerSVG()} Saving...`;
      const r = await api('PATCH', '/auth/password', { old_password, new_password });
      saveBtn.disabled = false;
      saveBtn.textContent = 'Update password';
      if (r.ok) {
        S.pwOpen = false;
        toast('Password updated.', 'ok');
        renderAccountPanel();
      } else {
        toast(r.data?.detail || 'Could not update password.', 'bad');
      }
    };
  }
}

export function renderShell() {
  if (!S.user) return;
  $('#login').innerHTML = '';
  document.body.classList.add('has-menu-bg');

  $('#root').innerHTML = `
    <div class="shell">
      <header class="topbar">
        <button class="brand-home" id="homeBrandBtn" title="Back to all issues">
          <span class="nav-emblem">${logoSVG()}</span>
          ${brandWordmarkHTML('sm')}
        </button>
        <span class="desk-chip" id="topOpenBadge"><i></i><span>Syncing...</span></span>
        <div class="spacer"></div>
        ${S.user.role === 'student' ? `
          <button class="btn primary" id="topRaiseBtn">
            ${ic('plus')}<span class="topbar-raise-txt">Raise issue</span>
          </button>` : ''}
        <div class="account-wrap" id="accountWrap">
          <button class="account-pill" id="accountBtn" aria-expanded="false" title="Account & settings">
            <span class="pill-avatar-wrap">
              ${avatarSVG(S.user.roll, 28)}
              <span class="pill-status-dot ${esc(S.status)}" id="accountStatusDot" aria-hidden="true"></span>
            </span>
            <span class="chip-roll">${esc(S.user.roll)}</span>
            <span class="role-badge ${esc(S.user.role)}">${esc(S.user.role)}</span>
          </button>
          <div id="accountMount"></div>
        </div>
      </header>

      <div class="workspace">
        <aside class="rail" id="rail" aria-label="Navigation and tag filters"></aside>
        <main class="main-area" id="mainView"></main>
      </div>
    </div>`;

  $('#homeBrandBtn').onclick = () => navigateTo('desk', null, { resetFilters: true });
  $('#topRaiseBtn')?.addEventListener('click', () => navigateTo('new'));
  $('#accountBtn').onclick = e => {
    e.stopPropagation();
    S.profileOpen = !S.profileOpen;
    if (!S.profileOpen) S.pwOpen = false;
    renderAccountPanel();
  };

  updateTopBadge();
}

async function bootstrap() {
  let savedTheme = 'light';
  try {
    savedTheme = localStorage.getItem('fixedit_theme') || 'light';
    const savedStatus = localStorage.getItem('fixedit_status');
    if (savedStatus && ['online', 'away', 'busy'].includes(savedStatus)) {
      S.status = savedStatus;
    }
  } catch {}
  applyThemeMode(savedTheme);
  mountCornerPullCord(() => toggleLightDarkTheme());

  document.addEventListener('click', e => {
    if (S.profileOpen && !e.target.closest('#accountWrap')) {
      S.profileOpen = false;
      S.pwOpen = false;
      renderAccountPanel();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && S.profileOpen) {
      S.profileOpen = false;
      S.pwOpen = false;
      renderAccountPanel();
    }
  });

  const meRes = await api('GET', '/auth/me');
  if (meRes.ok && meRes.data) {
    S.user = meRes.data;
    renderShell();
    applyRouteFromHash(async () => {
      await Promise.all([loadIssues(), refreshSubscriptions()]);
      renderCurrentView();
    });
    await Promise.all([loadIssues(), refreshSubscriptions()]);
    renderCurrentView();
  } else {
    S.user = null;
    S.view = 'hero';
    renderHeroView();
  }

  window.addEventListener('hashchange', () => {
    if (!S.user) return;
    applyRouteFromHash(() => renderCurrentView());
  });
}

bootstrap();
