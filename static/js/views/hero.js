import { S } from '../state.js';
import { $, brandWordmarkHTML, ic, logoSVG } from '../ui.js';
import { mountInkHero } from '../physics/inkHero.js';
import { renderLoginView } from './login.js';

export function renderHeroView() {
  document.body.classList.remove('has-menu-bg');
  $('#root').innerHTML = '';

  $('#login').innerHTML = `
    <section class="ink-hero-root" id="inkHeroRoot" aria-label="fixedit hero">
      <div class="ink-hero-photo-bg" id="heroBgImg" aria-hidden="true"></div>
      <div class="ink-hero-canvas-wrap" aria-hidden="true">
        <canvas class="ink-hero-canvas" id="inkHeroCanvas"></canvas>
      </div>
      <h2 class="ink-hero-fallback-title" id="inkHeroFallback" style="display:none;font-size:clamp(44px,9vw,112px);">
        ${brandWordmarkHTML('lg')}
      </h2>
      <div class="ink-hero-overlay-content hero-editorial-stage" id="inkHeroContent">
        <span class="ink-hero-badge">${logoSVG()} <span>Hostel Issue Desk</span></span>
        <h1 class="ink-hero-headline">
          Structured campus issue tracking from report to resolution.
        </h1>
        <p class="ink-hero-desc">
          Submit hostel maintenance, utility, and facility requests with clear status visibility, thread updates, and transparent resolution tracking for residents and administrators.
        </p>
        <p class="ink-hero-copy">
          Filter issues by status, category, or keyword, track active subscriptions, and manage accounts or resolutions from one desk.
        </p>
        <div class="ink-hero-actions hero-actions-centered">
          <button type="button" class="ink-hero-login-btn hero-login-centered" id="heroLoginBtn">
            Login ${ic('arrow')}
          </button>
          <button type="button" class="ink-hero-hint-btn" id="heroDropInkBtn">
            ${ic('bell')} Drop ink
          </button>
        </div>
      </div>
      <div class="hero-corner-credit" aria-hidden="true">made by GEETHESHWAR<br>cgeetheshwarreddy09@gmail.com</div>
    </section>`;

  $('#heroLoginBtn').onclick = async () => {
    const rootEl = $('#inkHeroRoot');
    const contentEl = $('#inkHeroContent');
    if (!rootEl || !rootEl.animate) {
      S.view = 'login';
      renderLoginView();
      return;
    }
    const curtain = document.createElement('div');
    curtain.className = 'hero-to-login-curtain';
    document.body.appendChild(curtain);

    await Promise.all([
      contentEl?.animate(
        [{ opacity: 1, transform: 'translateY(0px) scale(1)' }, { opacity: 0, transform: 'translateY(-14px) scale(0.98)' }],
        { duration: 350, easing: 'ease-out', fill: 'forwards' }
      ).finished.catch(() => {}),
      curtain.animate(
        [{ clipPath: 'circle(0% at 50% 50%)', opacity: 0.7 }, { clipPath: 'circle(150% at 50% 50%)', opacity: 1 }],
        { duration: 520, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' }
      ).finished.catch(() => {}),
    ]);

    S.view = 'login';
    renderLoginView();
    await curtain.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
    curtain.remove();
  };

  $('#heroDropInkBtn').onclick = () => {
    const rootEl = $('#inkHeroRoot');
    if (!rootEl) return;
    const rect = rootEl.getBoundingClientRect();
    rootEl.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true,
      clientX: rect.left + rect.width * (0.35 + Math.random() * 0.3),
      clientY: rect.top + rect.height * (0.28 + Math.random() * 0.25),
    }));
    rootEl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  };

  
  const syncHeroBg = () => {
    const bgEl = document.getElementById('heroBgImg');
    if (!bgEl) return;
    const isDark = document.documentElement.classList.contains('dark');
    bgEl.style.backgroundImage = `url('/static/assets/${isDark ? 'hero-dark.jpg' : 'hero.jpg'}')`;
  };
  syncHeroBg();
  const heroBgObserver = new MutationObserver(syncHeroBg);
  heroBgObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  mountInkHero($('#inkHeroRoot'), $('#inkHeroCanvas'), $('#inkHeroContent'), $('#inkHeroFallback'), 'fixedit');
}
