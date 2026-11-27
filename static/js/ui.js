import { prefersReduced } from './state.js';

export const $ = sel => document.querySelector(sel);

export const enc = encodeURIComponent;

export function esc(str) {
  const amp = '&' + 'amp;';
  const lt = '&' + 'lt;';
  const gt = '&' + 'gt;';
  const quot = '&' + 'quot;';
  const apos = '&' + '#39;';
  return String(str ?? '')
    .replaceAll('&', amp)
    .replaceAll('<', lt)
    .replaceAll('>', gt)
    .replaceAll(String.fromCharCode(34), quot)
    .replaceAll(String.fromCharCode(39), apos);
}

const ICONS = {
  arrow:   '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  back:    '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  bell:    '<path d="M6 8a6 6 0 0 1 12 0c0 6.5 2.5 8 2.5 8H3.5S6 14.5 6 8"/><path d="M10.2 20a2 2 0 0 0 3.6 0"/>',
  plus:    '<path d="M12 5v14M5 12h14"/>',
  lock:    '<rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock:  '<rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V7a4 4 0 0 1 7.6-1.8"/>',
  trash:   '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6"/>',
  check:   '<path d="M5 12.5l4.2 4.2L19 7"/>',
  up:      '<path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/>',
  down:    '<path d="M12 5v14M5.5 12.5L12 19l6.5-6.5"/>',
  ban:     '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  users:   '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.3 3-5.2 6-5.2s5.4 1.9 6 5.2M15.8 5a3.2 3.2 0 0 1 0 6M18 15c1.8.6 3 2.2 3.3 5"/>',
  search:  '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  logout:  '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  x:       '<path d="M6 6l12 12M18 6L6 18"/>',
  inbox:   '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 13h5l2 3h4l2-3h5"/>',
  tag:     '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  refresh: '<path d="M20 11a8 8 0 1 0 2 5.3"/><path d="M20 4v7h-7"/>',
  alert:   '<path d="M12 3L2.5 20h19L12 3z"/><path d="M12 9.5v4.5M12 17h.01"/>',
  key:     '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5M18.5 4.5L21 7"/>',
  sun:     '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon:    '<path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  print:   '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
};

export function ic(name) {
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export function spinnerSVG() {
  return `<svg class="spinner" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.6" opacity="0.25"/><path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
}

const DOT_ROWS = [
  [22,22],[28,22],[34,22],[40,22],[46,22],[52,22],[58,22],[64,22],[70,22],[76,22],[82,22],[88,22],[94,22],[100,22],
  [22,28],[28,28],[34,28],[40,28],[46,28],[52,28],[58,28],[64,28],[70,28],[76,28],[82,28],[88,28],[94,28],[100,28],
  [22,34],[28,34],[34,34],[40,34],[46,34],[52,34],[58,34],[64,34],[70,34],[76,34],[82,34],[88,34],[94,34],[100,34],
  [22,40],[28,40],[34,40],[40,40],[46,40],[52,40],[58,40],[64,40],[70,40],[76,40],[82,40],[88,40],[94,40],[100,40],
  [22,46],[28,46],[34,46],[40,46],[46,46],
  [22,52],[28,52],[34,52],[40,52],[46,52],
  [22,58],[28,58],[34,58],[40,58],[46,58],
  [22,64],[28,64],[34,64],[40,64],[46,64],
  [22,70],[28,70],[34,70],[40,70],[46,70],[52,70],[58,70],[64,70],[70,70],[76,70],[82,70],
  [22,76],[28,76],[34,76],[40,76],[46,76],[52,76],[58,76],[64,76],[70,76],[76,76],[82,76],
  [22,82],[28,82],[34,82],[40,82],[46,82],[52,82],[58,82],[64,82],[70,82],[76,82],[82,82],
  [22,88],[28,88],[34,88],[40,88],[46,88],
  [22,94],[28,94],[34,94],[40,94],[46,94],
  [22,100],[28,100],[34,100],[40,100],[46,100],
  [22,106],[28,106],[34,106],[40,106],[46,106],
  [22,112],[28,112],[34,112],[40,112],[46,112],
  [22,118],[28,118],[34,118],[40,118],[46,118],
  [22,124],[28,124],[34,124],[40,124],[46,124],
  [22,130],[28,130],[34,130],[40,130],[46,130],
];

export function logoSVG() {
  const circles = DOT_ROWS.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.2"/>`).join('');
  return `<svg class="dot-logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 152" fill="none" role="img" aria-label="fixedit dot-matrix F"><g fill="currentColor">${circles}</g></svg>`;
}

export function brandWordmarkHTML(sizeClass = 'sm') {
  return `<span class="brand-wordmark ${sizeClass}"><span class="c-fixed">fixed</span><span class="c-it">it</span></span>`;
}

export function hashStr(str) {
  let h = 2166136261;
  for (const c of String(str || '')) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function avatarSVG(roll, size = 28) {
  const h = hashStr(roll);
  const bgs = ['#5b2556', '#1b6e72', '#a72144', '#c95a0d', '#5e6159'];
  const fgs = ['#ffffff', '#78cdd0', '#faf7f0'];
  const bg = bgs[h % bgs.length];
  const fg = fgs[(h >> 4) % fgs.length];
  let rects = '';
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if ((h >> (y * 3 + x + 2)) & 1) {
        rects += `<rect x="${1.7 + x * 1.32}" y="${1.7 + y * 1.32}" width="1.22" height="1.22" rx="0.32"/>`;
        if (x < 2) {
          rects += `<rect x="${1.7 + (4 - x) * 1.32}" y="${1.7 + y * 1.32}" width="1.22" height="1.22" rx="0.32"/>`;
        }
      }
    }
  }
  return `<svg class="avatar-svg" width="${size}" height="${size}" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="5" fill="${bg}"/><g fill="${fg}">${rects}</g></svg>`;
}

export const EMPTY_ART = `<svg width="152" height="94" viewBox="0 0 152 94" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="18" y="14" width="116" height="66" rx="16" fill="#f8f3e8" stroke="#a1a39a" stroke-width="2"/>
  <path d="M 32 34 A 24 24 0 0 1 76 34" stroke="#5b2556" stroke-width="2.2" stroke-linecap="round"/>
  <rect x="32" y="46" width="56" height="6" rx="3" fill="#e2d5be"/>
  <rect x="32" y="58" width="38" height="6" rx="3" fill="#e2d5be"/>
  <circle cx="109" cy="52" r="17" fill="#78cdd0" stroke="#1b6e72" stroke-width="2"/>
  <path d="M102 52.5l4.6 4.6 9.4-10" stroke="#103235" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="128" cy="20" r="6" fill="#f27a24"/>
</svg>`;

export function toast(msg, type = 'info') {
  const host = $('#toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  const iconName = type === 'ok' ? 'check' : (type === 'bad' || type === 'warn' ? 'alert' : 'bell');
  el.innerHTML = `${ic(iconName)}<span>${esc(msg)}</span>`;
  host.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

export function actionStrip(anchor, text, kind = 'teal') {
  if (!anchor || !anchor.getBoundingClientRect) return;
  document.querySelectorAll('.save-strip').forEach(n => n.remove());
  const r = anchor.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'save-strip ' + kind;
  el.setAttribute('role', 'status');
  el.innerHTML = `<span class="save-strip-dot"></span><span>${esc(text)}</span>`;
  document.body.appendChild(el);
  const w = el.offsetWidth;
  const left = Math.max(8 + w / 2, Math.min(window.innerWidth - 8 - w / 2, r.left + r.width / 2));
  el.style.left = `${left}px`;
  el.style.top = `${Math.min(window.innerHeight - 56, r.bottom + 8)}px`;
  if (!prefersReduced() && el.animate) {
    el.animate(
      [{ opacity: 0, transform: 'translate(-50%, -6px) scale(0.97)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)' }],
      { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' }
    );
  }
  setTimeout(() => {
    const out = !prefersReduced() && el.animate
      ? el.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%, -4px) scale(0.98)' }], { duration: 160, fill: 'forwards' })
      : null;
    if (out) out.onfinish = () => el.remove(); else el.remove();
  }, 1900);
}

export function pressPop(btn) {
  if (!btn || prefersReduced() || !btn.animate) return;
  btn.animate(
    [{ transform: 'scale(0.94)' }, { transform: 'scale(1.03)', offset: 0.55 }, { transform: 'scale(1)' }],
    { duration: 320, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
  );
}
