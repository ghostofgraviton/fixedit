import { S, prefersReduced, tagMeta } from '../state.js';
import { esc, ic } from '../ui.js';

const RP_SLOT_Y = 74;
const RP_LINE = 15;
const RP_FEED_RATE = 34;
const RP_LINE_PAUSE = 0.045;
const RP_LINE_JITTER = 0.035;
const RP_STEP = 1 / 120;
const RP_GRAVITY = 5200;
const RP_DAMPING = 0.98;
const RP_MAX_PULL = 12;
const RP_TEAR_DRAG = 28;
const RP_TEAR_SPEED = 360;
const RP_GLIDE = 0.14;
const RP_REST_EPSILON = 0.025;
const RP_TOOTH = 8;

const RP_BARS = [
  2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1, 1, 2, 1,
  3, 1, 1, 2, 2, 1, 1, 3, 1, 2,
];

function rpEdgeMask(side) {
  const deg = side === 'bottom' ? '-45deg at 50% 100%' : '135deg at 50% 0';
  const pos = side === 'bottom' ? '100%' : '0';
  return `conic-gradient(from ${deg}, #0000, #000 1deg 89deg, #0000 90deg) 50% ${pos} / ${RP_TOOTH}px ${RP_TOOTH / 2}px repeat-x`;
}

const RP_FILL_MASK = `linear-gradient(#000 0 0) 0 ${RP_TOOTH / 2}px / 100% calc(100% - ${RP_TOOTH}px) no-repeat`;
const RP_MASK_RESTING = `${rpEdgeMask('bottom')}, linear-gradient(#000 0 0) 0 0 / 100% calc(100% - ${RP_TOOTH / 2}px) no-repeat`;
const RP_MASK_TORN = `${rpEdgeMask('top')}, ${rpEdgeMask('bottom')}, ${RP_FILL_MASK}`;

function rpDamp(distance, max) {
  return max * (1 - Math.exp(-distance / max));
}

function rpHaptic(ms = 8) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate(ms);
  }
}

function rpTurn(px, py, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [px * cos - py * sin, px * sin + py * cos];
}

function buildIssueReceiptHTML(issue) {
  const uidNum = Number(issue.uid ?? 0);
  const uidCode = '#' + String(uidNum).padStart(3, '0');
  const tagsList = Array.isArray(issue.tags) && issue.tags.length
    ? issue.tags.map(t => tagMeta(t).label).join(', ')
    : 'none';
  const nowStamp = new Date().toLocaleString([], {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const bodyText = (issue.body || '').trim() || '(no extra details)';
  const subsCount = issue.subs_count ?? (Array.isArray(issue.subs) ? issue.subs.length : 1);

  return `
    <div class="receipt-paper-body">
      <p class="rcpt-head">FIXEDIT DESK</p>
      <p class="rcpt-meta">${esc(nowStamp)}</p>
      <p class="rcpt-meta">Ticket ${esc(uidCode)}</p>
      <p aria-hidden="true" class="rcpt-rule">${'- '.repeat(36)}</p>
      <div class="rcpt-row"><span class="k">Author</span><span class="v">${esc(issue.author || S.user?.roll || 'STUDENT')}</span></div>
      <div class="rcpt-row"><span class="k">Status</span><span class="v">${esc((issue.status || 'open').toUpperCase())}</span></div>
      <div class="rcpt-row"><span class="k">Tags</span><span class="v">${esc(tagsList)}</span></div>
      <div class="rcpt-title-box">${esc(issue.title || 'Untitled issue')}</div>
      <div class="rcpt-row"><span class="k">Details</span><span class="v">${esc(bodyText)}</span></div>
      <p aria-hidden="true" class="rcpt-rule">${'- '.repeat(36)}</p>
      <div class="rcpt-row"><span class="k">Auto-sub</span><span class="v">YES</span></div>
      <div class="rcpt-row"><span class="k">Watching</span><span class="v">${esc(subsCount)}</span></div>
      <div class="rcpt-total-row"><span>ISSUE ID</span><span>${esc(uidCode)}</span></div>
      <div aria-hidden="true" class="rcpt-bars">
        ${RP_BARS.map((w, idx) => `<span style="width:${w}px;background:${idx % 2 ? 'transparent' : 'currentColor'};height:100%;display:inline-block;"></span>`).join('')}
      </div>
      <p class="rcpt-foot">Pull down lightly or click Tear off</p>
    </div>`;
}

export function mountReceiptPrinter(containerEl, issueData) {
  if (!containerEl || !issueData) return () => {};

  containerEl.innerHTML = `
    <div class="receipt-dock" id="receiptDock">
      <div class="receipt-printer-card" id="rpCard">
        <div class="receipt-slot-stage" id="rpStage">
          <div class="receipt-sheet" id="rpPaper" role="document" aria-label="Issued ticket receipt ${esc(issueData.uid)}">
            <span aria-hidden="true" class="receipt-perforation" id="rpPerf"></span>
            ${buildIssueReceiptHTML(issueData)}
          </div>
        </div>
        <div class="receipt-housing" id="rpHousing">
          <div class="receipt-housing-top">
            <span class="receipt-housing-brand">
              <span class="receipt-led" aria-hidden="true"></span>
              ${ic('tag')} <span>THERMAL SLIP · #${esc(String(issueData.uid).padStart(3, '0'))}</span>
            </span>
            <span class="receipt-housing-status" id="rpStatus" aria-live="polite">Printing…</span>
          </div>
          <div class="receipt-housing-slot"></div>
        </div>
      </div>
      <div class="receipt-dock-footer">
        <span>Light downward pull detaches the slip, or keep it pinned above the ticket.</span>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn sm" id="rpTearBtn">${ic('trash')} Tear off</button>
          <button type="button" class="btn ghost sm" id="rpDismissBtn">${ic('x')} Hide</button>
        </div>
      </div>
    </div>`;

  const cardEl = containerEl.querySelector('#rpCard');
  const stageEl = containerEl.querySelector('#rpStage');
  const paperEl = containerEl.querySelector('#rpPaper');
  const housingEl = containerEl.querySelector('#rpHousing');
  const statusEl = containerEl.querySelector('#rpStatus');
  const perfEl = containerEl.querySelector('#rpPerf');
  const tearBtn = containerEl.querySelector('#rpTearBtn');
  const dismissBtn = containerEl.querySelector('#rpDismissBtn');

  const s = {
    phase: 'idle',
    torn: false,
    width: 332,
    height: 310,
    slotX: 280,
    cx: 0,
    cy: 0,
    pcx: 0,
    pcy: 0,
    angle: 0,
    spin: 0,
    hx: 0,
    hy: 0,
    hingeX: 0,
    hingeY: 0,
    hidden: 0,
    feedTarget: 0,
    pause: 0,
    pointerId: -1,
    grabX: 0,
    grabY: 0,
    startX: 0,
    startY: 0,
    samples: [],
    raf: 0,
    last: 0,
    carry: 0,
    busy: 0,
    visible: true,
    reduceMotion: prefersReduced(),
  };

  function syncStatusText() {
    if (!statusEl) return;
    if (s.phase === 'printing') statusEl.textContent = 'Printing…';
    else if (s.phase === 'hanging') statusEl.textContent = 'Pull to tear';
    else if (s.phase === 'held') statusEl.textContent = 'Detached';
    else if (s.phase === 'falling') statusEl.textContent = 'Released';
    else statusEl.textContent = s.torn ? 'Detached' : 'Ready';
  }

  function setPhaseBoth(next) {
    s.phase = next;
    s.busy = 1;
    paperEl.classList.toggle('hanging', next === 'hanging');
    paperEl.classList.toggle('held', next === 'held');
    paperEl.classList.toggle('torn-gone', next === 'idle' && s.torn);
    if (tearBtn) tearBtn.disabled = next !== 'hanging';
    syncStatusText();
  }

  function applyMask() {
    paperEl.style.mask = s.torn ? RP_MASK_TORN : RP_MASK_RESTING;
    paperEl.style.webkitMask = s.torn ? RP_MASK_TORN : RP_MASK_RESTING;
    stageEl.style.overflow = s.torn ? 'visible' : 'hidden';
    if (perfEl) perfEl.style.display = s.torn ? 'none' : '';
  }

  function drawPaper() {
    if (!paperEl) return;
    const [ox, oy] = rpTurn(s.width / 2, s.height / 2, s.angle);
    const left = s.slotX - s.width / 2;
    const tx = s.cx - ox - left;
    const ty = s.cy - oy - RP_SLOT_Y;
    paperEl.style.transform = `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) rotate(${s.angle.toFixed(4)}rad)`;
  }

  function hangAt(angle) {
    const [dx, dy] = rpTurn(s.width / 2 - s.hingeX, s.height / 2 - s.hingeY, angle);
    return [s.hx + dx, s.hy + dy];
  }

  function placeAtSlot(pull) {
    s.hingeX = s.width / 2;
    s.hingeY = 0;
    s.hx = s.slotX;
    s.hy = RP_SLOT_Y + pull;
    const [cx, cy] = hangAt(0);
    s.cx = cx;
    s.cy = cy;
    s.pcx = cx;
    s.pcy = cy;
    s.angle = 0;
  }

  function measureSheet() {
    if (!cardEl || !paperEl) return;
    s.width = paperEl.offsetWidth || 332;
    s.height = Math.max(paperEl.offsetHeight || 0, 310);
    s.slotX = (cardEl.clientWidth || 560) / 2;
  }

  function stepPrinting(dt) {
    if (s.pause > 0) {
      s.pause -= dt;
    } else if (s.feedTarget > 0) {
      s.feedTarget = Math.max(0, s.feedTarget - RP_LINE);
      s.pause = RP_LINE_PAUSE + Math.random() * RP_LINE_JITTER;
    }
    s.hidden += (s.feedTarget - s.hidden) * Math.min(1, RP_FEED_RATE * dt);
    if (Math.abs(s.hidden - s.feedTarget) < 0.05) {
      s.hidden = s.feedTarget;
    }
    placeAtSlot(-s.hidden);
    if (housingEl) {
      const buzz = s.pause > 0 ? 0 : Math.sin(performance.now() / 9) * 0.35;
      housingEl.style.transform = `translate3d(${buzz.toFixed(2)}px,0,0)`;
    }
    if (s.hidden === 0 && s.feedTarget === 0) {
      if (housingEl) housingEl.style.transform = '';
      setPhaseBoth('hanging');
      return 0;
    }
    return 1;
  }

  function stepPendulum() {
    const vx = (s.cx - s.pcx) * RP_DAMPING;
    const vy = (s.cy - s.pcy) * RP_DAMPING;
    s.pcx = s.cx;
    s.pcy = s.cy;
    s.cx += vx;
    s.cy += vy + RP_GRAVITY * RP_STEP * RP_STEP;
    const rod = Math.hypot(s.width / 2 - s.hingeX, s.height / 2 - s.hingeY);
    const dx = s.cx - s.hx;
    const dy = s.cy - s.hy;
    const dist = Math.hypot(dx, dy) || 1;
    s.cx = s.hx + (dx / dist) * rod;
    s.cy = s.hy + (dy / dist) * rod;
    const rest = Math.atan2(s.height / 2 - s.hingeY, s.width / 2 - s.hingeX);
    s.angle = Math.atan2(s.cy - s.hy, s.cx - s.hx) - rest;
    return Math.abs(vx) + Math.abs(vy);
  }

  function stepFalling() {
    let vx = (s.cx - s.pcx) * RP_DAMPING;
    const vy = (s.cy - s.pcy) * RP_DAMPING;
    vx += Math.sin(s.angle) * Math.max(vy, 0) * RP_GLIDE * RP_STEP * 10;
    s.pcx = s.cx;
    s.pcy = s.cy;
    s.cx += vx;
    s.cy += vy + RP_GRAVITY * RP_STEP * RP_STEP;
    s.angle += s.spin * RP_STEP;
    s.spin *= 0.988;
    const floor = (cardEl?.clientHeight ?? 550) + Math.hypot(s.width, s.height) / 2;
    return s.cy > floor ? 0 : 1;
  }

  function stepPhysics(elapsed) {
    s.carry += elapsed;
    while (s.carry >= RP_STEP) {
      s.carry -= RP_STEP;
      if (s.phase === 'falling') s.busy = stepFalling();
      else if (s.phase === 'hanging' || s.phase === 'held') s.busy = stepPendulum();
    }
    return s.busy;
  }

  function tick(now) {
    s.raf = 0;
    const elapsed = s.last ? Math.min((now - s.last) / 1000, 0.05) : RP_STEP;
    s.last = now;
    const busy = s.phase === 'printing' ? stepPrinting(elapsed) : stepPhysics(elapsed);
    drawPaper();
    if (s.phase === 'falling' && busy === 0) {
      setPhaseBoth('idle');
      s.last = 0;
      return;
    }
    const keepGoing =
      s.phase === 'printing' ||
      s.phase === 'falling' ||
      s.pointerId >= 0 ||
      busy > RP_REST_EPSILON;
    if (keepGoing && s.visible) {
      s.raf = requestAnimationFrame(tick);
    } else {
      s.last = 0;
    }
  }

  function wake() {
    if (!s.raf && s.visible) {
      s.raf = requestAnimationFrame(tick);
    }
  }

  function triggerTear(held) {
    s.torn = true;
    applyMask();
    rpHaptic(14);
    housingEl?.animate(
      [{ transform: 'translate3d(0,1.5px,0)' }, { transform: 'translate3d(0,0,0)' }],
      { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
    );
    if (s.reduceMotion) {
      setPhaseBoth('idle');
      return;
    }
    setPhaseBoth(held ? 'held' : 'falling');
    wake();
  }

  function localPt(ev) {
    const rect = cardEl?.getBoundingClientRect();
    return rect
      ? { x: ev.clientX - rect.left, y: ev.clientY - rect.top }
      : { x: 0, y: 0 };
  }

  function toSheetPt(x, y) {
    const [ox, oy] = rpTurn(s.width / 2, s.height / 2, s.angle);
    return rpTurn(x - (s.cx - ox), y - (s.cy - oy), -s.angle);
  }

  function onDown(ev) {
    if (s.phase !== 'hanging' || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const pt = localPt(ev);
    paperEl.setPointerCapture?.(ev.pointerId);
    s.pointerId = ev.pointerId;
    s.startX = pt.x;
    s.startY = pt.y;
    const [gx, gy] = toSheetPt(pt.x, pt.y);
    s.grabX = gx;
    s.grabY = gy;
    s.samples = [{ t: ev.timeStamp, x: pt.x, y: pt.y }];
    wake();
  }

  function onMove(ev) {
    if (s.pointerId !== ev.pointerId) return;
    const pt = localPt(ev);
    s.samples.push({ t: ev.timeStamp, x: pt.x, y: pt.y });
    if (s.samples.length > 5) s.samples.shift();

    if (s.phase === 'hanging') {
      if (pt.y - s.startY > RP_TEAR_DRAG) {
        s.hingeX = s.grabX;
        s.hingeY = s.grabY;
        s.hx = pt.x;
        s.hy = pt.y;
        triggerTear(true);
      } else {
        const pull = rpDamp(Math.max(0, pt.y - s.startY), RP_MAX_PULL);
        s.hingeX = s.width / 2;
        s.hingeY = 0;
        s.hx = s.slotX;
        s.hy = RP_SLOT_Y + pull;
        const reach = Math.max(s.grabY, 70);
        const angle = -Math.atan2((pt.x - s.slotX - (s.grabX - s.width / 2)) * 0.35, reach);
        const clampedAngle = Math.max(-0.16, Math.min(0.16, angle * 0.35));
        const [cx, cy] = hangAt(clampedAngle);
        s.pcx = s.cx;
        s.pcy = s.cy;
        s.cx = cx;
        s.cy = cy;
        s.angle = clampedAngle;
      }
    } else if (s.phase === 'held') {
      s.hx = pt.x;
      s.hy = pt.y;
    }
    wake();
  }

  function onUp(ev) {
    if (s.pointerId !== ev.pointerId) return;
    s.pointerId = -1;
    const first = s.samples[0] || { t: ev.timeStamp, x: 0, y: 0 };
    const last = s.samples.at(-1) || first;
    const dt = Math.max((last.t - first.t) / 1000, 0.016);
    const vx = (last.x - first.x) / dt;
    const vy = (last.y - first.y) / dt;

    if (s.phase === 'held') {
      const prevAngle = s.angle;
      stepPendulum();
      s.spin = (s.angle - prevAngle) / RP_STEP + vx * 0.0005;
      s.pcx = s.cx - vx * RP_STEP * 0.25;
      s.pcy = s.cy - vy * RP_STEP * 0.25;
      setPhaseBoth('falling');
    } else if (s.phase === 'hanging' && vy > RP_TEAR_SPEED) {
      s.pcx = s.cx - vx * RP_STEP * 0.25;
      s.pcy = s.cy - vy * RP_STEP * 0.25;
      s.spin = vx * 0.001;
      triggerTear(false);
    } else if (s.phase === 'hanging') {
      s.hy = RP_SLOT_Y;
      s.pcx = s.cx;
      s.pcy = s.cy;
    }
    wake();
  }

  paperEl.addEventListener('pointerdown', onDown);
  paperEl.addEventListener('pointermove', onMove);
  paperEl.addEventListener('pointerup', onUp);
  paperEl.addEventListener('pointercancel', onUp);
  paperEl.addEventListener('lostpointercapture', onUp);

  if (tearBtn) {
    tearBtn.onclick = () => {
      if (s.phase === 'hanging') {
        s.spin = 0.45;
        s.pcy = s.cy - 2;
        triggerTear(false);
      }
    };
  }
  if (dismissBtn) {
    dismissBtn.onclick = () => {
      cancelAnimationFrame(s.raf);
      s.raf = 0;
      s.visible = false;
      containerEl.innerHTML = '';
    };
  }

  const startPrinter = () => {
    if (!s.visible) return;
    measureSheet();
    s.torn = false;
    applyMask();
    if (s.reduceMotion) {
      placeAtSlot(0);
      drawPaper();
      setPhaseBoth('hanging');
      return;
    }
    s.hidden = s.height;
    s.feedTarget = s.height;
    s.pause = 0.12;
    placeAtSlot(-s.hidden);
    drawPaper();
    setPhaseBoth('printing');
    wake();
  };

  requestAnimationFrame(() => requestAnimationFrame(startPrinter));

  return () => {
    cancelAnimationFrame(s.raf);
    s.raf = 0;
    s.visible = false;
    paperEl?.removeEventListener('pointerdown', onDown);
    paperEl?.removeEventListener('pointermove', onMove);
    paperEl?.removeEventListener('pointerup', onUp);
    paperEl?.removeEventListener('pointercancel', onUp);
    paperEl?.removeEventListener('lostpointercapture', onUp);
    if (containerEl) containerEl.innerHTML = '';
  };
}
