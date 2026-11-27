const CC_W = 76;
const CC_H = 156;
const CC_ANCHOR = { x: 46, y: 24 };
const CC_LINKS = 10;
const CC_LINK = 7.5;
const CC_STEP = 1 / 120;
const CC_GRAVITY = 1400;
const CC_DAMPING = 0.992;
const CC_MAX_SPEED = 4;
const CC_BEND_MIN = CC_LINK * 1.9;
const CC_BEND_STIFFNESS = 0.8;
const CC_ITER = 12;
const CC_CLICK_PULL = 18;
const CC_MAX_STRETCH = 30;
const CC_REST_EPS = 0.015;
const CC_REST_STEPS = 24;

function ccRestChain() {
  const xs = new Float64Array(CC_LINKS + 1);
  const ys = new Float64Array(CC_LINKS + 1);
  for (let i = 0; i <= CC_LINKS; i++) {
    xs[i] = CC_ANCHOR.x;
    ys[i] = CC_ANCHOR.y + i * CC_LINK;
  }
  return { xs, ys };
}

function ccPath(xs, ys) {
  let d = `M${xs[0].toFixed(2)} ${ys[0].toFixed(2)}`;
  for (let i = 1; i < xs.length - 1; i++) {
    const mx = (xs[i] + xs[i + 1]) / 2;
    const my = (ys[i] + ys[i + 1]) / 2;
    d += ` Q${xs[i].toFixed(2)} ${ys[i].toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`;
  }
  const n = xs.length - 1;
  d += ` L${xs[n].toFixed(2)} ${ys[n].toFixed(2)}`;
  return d;
}

function ccRelax(xs, ys, held, a, b, len, bend) {
  const aFix = a === 0 || a === held;
  const bFix = b === held;
  if (aFix && bFix) return;
  const dx = xs[b] - xs[a];
  const dy = ys[b] - ys[a];
  const dist = Math.hypot(dx, dy) || 0.0001;
  if (bend && dist >= len) return;
  const diff = ((dist - len) / dist) * (bend ? CC_BEND_STIFFNESS : 1);
  let wa = 0.5;
  if (aFix) wa = 0;
  else if (bFix) wa = 1;
  xs[a] += dx * diff * wa;
  ys[a] += dy * diff * wa;
  xs[b] -= dx * diff * (1 - wa);
  ys[b] -= dy * diff * (1 - wa);
}

export function mountCornerPullCord(onPullToggle) {
  const existing = document.getElementById('cornerCordFixed');
  if (existing) existing.remove();

  const host = document.createElement('div');
  host.className = 'corner-cord-fixed';
  host.id = 'cornerCordFixed';
  const rest = ccRestChain();
  const restD = ccPath(rest.xs, rest.ys);
  const isDark = document.documentElement.classList.contains('dark');

  host.innerHTML = `
    <svg class="corner-cord-svg" id="ccSvg" viewBox="0 0 ${CC_W} ${CC_H}" width="${CC_W}" height="${CC_H}" aria-label="Pull cord to toggle dark and light mode">
      <line x1="${CC_ANCHOR.x}" y1="0" x2="${CC_ANCHOR.x}" y2="12" stroke="var(--stone-deep)" stroke-width="1.5"/>
      <path d="M${CC_ANCHOR.x - 10} 12 h20 l8 12 h-36 z" fill="${isDark ? '#7b3576' : 'var(--plum)'}"/>
      <circle id="ccBulb" cx="${CC_ANCHOR.x}" cy="24" r="4.5" fill="${isDark ? '#71717a' : '#fbbf24'}"/>
      <path id="ccLine" d="${restD}" fill="none" stroke="${isDark ? '#b56fb0' : 'var(--plum)'}" stroke-linecap="round" stroke-width="1.75"/>
      <path id="ccHit" d="${restD}" fill="none" stroke="transparent" stroke-width="20" style="cursor:grab;"/>
      <g id="ccBead" transform="translate(${CC_ANCHOR.x} ${CC_ANCHOR.y + CC_LINKS * CC_LINK})" style="cursor:grab;">
        <circle fill="transparent" r="18"/>
        <rect id="ccBeadRect" x="-5" y="0" width="10" height="16" rx="5" fill="${isDark ? '#f27a24' : '#5b2556'}"/>
      </g>
    </svg>`;

  document.body.appendChild(host);

  const svgEl = host.querySelector('#ccSvg');
  const lineEl = host.querySelector('#ccLine');
  const hitEl = host.querySelector('#ccHit');
  const beadEl = host.querySelector('#ccBead');
  const bulbEl = host.querySelector('#ccBulb');
  const rectEl = host.querySelector('#ccBeadRect');

  const s = {
    xs: Float64Array.from(rest.xs),
    ys: Float64Array.from(rest.ys),
    pxs: Float64Array.from(rest.xs),
    pys: Float64Array.from(rest.ys),
    raf: 0,
    last: 0,
    carry: 0,
    still: 0,
    held: -1,
    targetX: 0,
    targetY: 0,
    armed: true,
  };

  const syncVisuals = () => {
    const dark = document.documentElement.classList.contains('dark');
    bulbEl?.setAttribute('fill', dark ? '#71717a' : '#fbbf24');
    rectEl?.setAttribute('fill', dark ? '#f27a24' : '#5b2556');
    lineEl?.setAttribute('stroke', dark ? '#b56fb0' : '#5b2556');
  };

  const draw = () => {
    const d = ccPath(s.xs, s.ys);
    lineEl?.setAttribute('d', d);
    hitEl?.setAttribute('d', d);
    const n = CC_LINKS;
    const ang = (Math.atan2(s.xs[n] - s.xs[n - 1], s.ys[n] - s.ys[n - 1]) * 180) / Math.PI;
    beadEl?.setAttribute('transform', `translate(${s.xs[n].toFixed(2)} ${s.ys[n].toFixed(2)}) rotate(${(-ang).toFixed(2)})`);
  };

  const stepSim = () => {
    const { xs, ys, pxs, pys } = s;
    for (let i = 1; i <= CC_LINKS; i++) {
      if (i === s.held) continue;
      let vx = (xs[i] - pxs[i]) * CC_DAMPING;
      let vy = (ys[i] - pys[i]) * CC_DAMPING;
      const sp = Math.hypot(vx, vy);
      if (sp > CC_MAX_SPEED) {
        vx = (vx / sp) * CC_MAX_SPEED;
        vy = (vy / sp) * CC_MAX_SPEED;
      }
      pxs[i] = xs[i];
      pys[i] = ys[i];
      xs[i] += vx;
      ys[i] += vy + CC_GRAVITY * CC_STEP * CC_STEP;
    }
    if (s.held >= 0) {
      xs[s.held] = s.targetX;
      ys[s.held] = s.targetY;
    }
    for (let k = 0; k < CC_ITER; k++) {
      xs[0] = CC_ANCHOR.x;
      ys[0] = CC_ANCHOR.y;
      for (let i = 0; i < CC_LINKS; i++) ccRelax(xs, ys, s.held, i, i + 1, CC_LINK, false);
      for (let i = 0; i + 2 <= CC_LINKS; i++) ccRelax(xs, ys, s.held, i, i + 2, CC_BEND_MIN, true);
    }
    let moved = 0;
    for (let i = 1; i <= CC_LINKS; i++) {
      moved = Math.max(moved, Math.hypot(xs[i] - pxs[i], ys[i] - pys[i]));
    }
    if (moved < CC_REST_EPS && s.held < 0) s.still++;
    else s.still = 0;
  };

  const tick = now => {
    s.raf = 0;
    const elapsed = s.last ? Math.min((now - s.last) / 1000, 0.05) : CC_STEP;
    s.last = now;
    s.carry += elapsed;
    while (s.carry >= CC_STEP) {
      stepSim();
      s.carry -= CC_STEP;
    }
    draw();
    if (s.still >= CC_REST_STEPS) {
      s.last = 0;
      return;
    }
    s.raf = requestAnimationFrame(tick);
  };

  const wake = () => {
    s.still = 0;
    if (!s.raf) s.raf = requestAnimationFrame(tick);
  };

  const toSvgPt = ev => {
    const pt = svgEl?.createSVGPoint();
    if (!pt || !svgEl) return { x: CC_ANCHOR.x, y: CC_ANCHOR.y };
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const m = svgEl.getScreenCTM()?.inverse();
    const out = m ? pt.matrixTransform(m) : pt;
    return { x: out.x, y: out.y };
  };

  const release = () => {
    if (s.held < 0) return;
    s.held = -1;
    wake();
  };

  const onBeadDown = ev => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.stopPropagation();
    const p = toSvgPt(ev);
    s.held = CC_LINKS;
    s.targetX = p.x;
    s.targetY = p.y;
    s.armed = true;
    beadEl?.setPointerCapture?.(ev.pointerId);
    wake();
  };

  const onBeadMove = ev => {
    if (s.held < 0) return;
    const p = toSvgPt(ev);
    const dy = p.y - CC_ANCHOR.y;
    if (dy > CC_MAX_STRETCH) {
      const scale = CC_MAX_STRETCH / dy;
      s.targetX = CC_ANCHOR.x + (p.x - CC_ANCHOR.x) * scale;
      s.targetY = CC_ANCHOR.y + CC_MAX_STRETCH;
    } else {
      s.targetX = p.x;
      s.targetY = p.y;
    }
    if (s.armed && s.targetY - rest.ys[CC_LINKS] >= CC_CLICK_PULL) {
      s.armed = false;
      onPullToggle?.();
      syncVisuals();
    }
    wake();
  };

  const onLineDown = ev => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.stopPropagation();
    s.ys[CC_LINKS] += CC_CLICK_PULL;
    s.pys[CC_LINKS] = s.ys[CC_LINKS] - 2;
    onPullToggle?.();
    syncVisuals();
    wake();
  };

  beadEl?.addEventListener('pointerdown', onBeadDown);
  beadEl?.addEventListener('pointermove', onBeadMove);
  beadEl?.addEventListener('pointerup', release);
  beadEl?.addEventListener('pointercancel', release);
  beadEl?.addEventListener('lostpointercapture', release);
  hitEl?.addEventListener('pointerdown', onLineDown);

  const mo = new MutationObserver(syncVisuals);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  return () => {
    cancelAnimationFrame(s.raf);
    mo.disconnect();
    beadEl?.removeEventListener('pointerdown', onBeadDown);
    beadEl?.removeEventListener('pointermove', onBeadMove);
    beadEl?.removeEventListener('pointerup', release);
    beadEl?.removeEventListener('pointercancel', release);
    beadEl?.removeEventListener('lostpointercapture', release);
    hitEl?.removeEventListener('pointerdown', onLineDown);
    host.remove();
  };
}
