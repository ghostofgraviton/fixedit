import { S, prefersReduced } from '../state.js';
import { $ } from '../ui.js';

export const SWIPE_TABS = [
  { id: 'all',    title: 'All',    icon: 'inbox' },
  { id: 'open',   title: 'Open',   icon: 'bell'  },
  { id: 'closed', title: 'Closed', icon: 'lock'  },
];

let _drag = null;
let _suppressClick = false;

export function syncSwipeVisuals(progressVal) {
  const count = SWIPE_TABS.length;
  const track = $('#swipeTrack');
  const overlay = $('#swipeOverlay');
  const tablist = $('#swipeTablist');
  const panes = [...document.querySelectorAll('.swipe-pane')];

  if (track) {
    track.style.transform = `translate3d(${(-progressVal * 100) / count}%, 0, 0)`;
  }

  panes.forEach((pane, idx) => {
    const dist = Math.min(Math.abs(progressVal - idx), 1);
    pane.style.opacity = String(1 - dist * (1 - 0.35));
  });

  if (overlay && tablist) {
    const btns = [...tablist.querySelectorAll('.swipe-tab-btn')];
    const tRect = tablist.getBoundingClientRect();
    if (btns.length === count && tRect.width > 0) {
      const clamped = Math.min(Math.max(progressVal, 0), count - 1);
      const i = Math.min(Math.floor(clamped), count - 2);
      const a = btns[i].getBoundingClientRect();
      const b = btns[Math.min(i + 1, count - 1)].getBoundingClientRect();
      const frac = clamped - i;
      const left = (a.left - tRect.left) + ((b.left - tRect.left) - (a.left - tRect.left)) * frac;
      const width = a.width + (b.width - a.width) * frac;
      const right = Math.max(0, tRect.width - left - width);
      overlay.style.clipPath = `inset(0px ${right.toFixed(1)}px 0px ${left.toFixed(1)}px round 999px)`;
    }
  }
}

export function selectSwipeTab(index, animateTrack = true, onChange = null) {
  const clamped = Math.min(Math.max(index, 0), SWIPE_TABS.length - 1);
  const tabObj = SWIPE_TABS[clamped];
  const changed = S.filter !== tabObj.id;
  S.filter = tabObj.id;

  const track = $('#swipeTrack');
  if (track) {
    track.style.transition = (animateTrack && !prefersReduced())
      ? 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)'
      : 'none';
  }
  syncSwipeVisuals(clamped);

  const btns = [...document.querySelectorAll('.swipe-tab-btn')];
  btns.forEach((btn, idx) => {
    btn.setAttribute('aria-selected', String(idx === clamped));
    btn.tabIndex = idx === clamped ? 0 : -1;
  });

  if (changed && typeof onChange === 'function') {
    onChange(tabObj.id);
  }
}

export function attachSwipeStage(stageEl, onTabChange) {
  if (!stageEl) return () => {};

  const onPointerDown = e => {
    if (SWIPE_TABS.length < 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target.closest('button, input, select, textarea, a')) return;
    const curIdx = Math.max(0, SWIPE_TABS.findIndex(t => t.id === S.filter));
    const track = $('#swipeTrack');
    if (track) track.style.transition = 'none';
    _drag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startProg: curIdx,
      axis: null,
      width: stageEl.clientWidth || 1,
      samples: [{ x: e.clientX, t: e.timeStamp }],
    };
  };

  const onPointerMove = e => {
    const d = _drag;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.axis === null && Math.max(Math.abs(dx), Math.abs(dy)) >= 6) {
      d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (d.axis === 'x') {
        stageEl.setPointerCapture?.(e.pointerId);
        stageEl.classList.add('dragging');
        d.startX = e.clientX;
      }
    }
    if (d.axis !== 'x') return;
    d.samples.push({ x: e.clientX, t: e.timeStamp });
    while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > 100) d.samples.shift();
    const raw = d.startProg - (e.clientX - d.startX) / d.width;
    const last = SWIPE_TABS.length - 1;
    const banded = raw < 0 ? raw * 0.35 : raw > last ? last + (raw - last) * 0.35 : raw;
    syncSwipeVisuals(banded);
  };

  const finishSwipe = (e, cancelled) => {
    const d = _drag;
    if (!d || d.pointerId !== e.pointerId) return;
    _drag = null;
    stageEl.classList.remove('dragging');
    if (d.axis !== 'x') return;
    if (!cancelled) {
      _suppressClick = true;
      setTimeout(() => { _suppressClick = false; }, 0);
    }
    const first = d.samples[0] || { x: e.clientX, t: e.timeStamp };
    const vx = (e.clientX - first.x) / Math.max(e.timeStamp - first.t, 1);
    const curIdx = Math.max(0, SWIPE_TABS.findIndex(t => t.id === S.filter));
    const moved = (d.startX - e.clientX) / d.width;
    const approxProg = curIdx + moved;
    let next = Math.round(approxProg);
    if (!cancelled && Math.abs(vx) > 0.11) {
      next = vx < 0 ? Math.floor(approxProg) + 1 : Math.ceil(approxProg) - 1;
    }
    selectSwipeTab(next, true, onTabChange);
  };

  const onPointerUp = e => finishSwipe(e, false);
  const onPointerCancel = e => finishSwipe(e, true);
  const onLostCapture = e => finishSwipe(e, false);

  stageEl.addEventListener('pointerdown', onPointerDown);
  stageEl.addEventListener('pointermove', onPointerMove);
  stageEl.addEventListener('pointerup', onPointerUp);
  stageEl.addEventListener('pointercancel', onPointerCancel);
  stageEl.addEventListener('lostpointercapture', onLostCapture);

  return () => {
    stageEl.removeEventListener('pointerdown', onPointerDown);
    stageEl.removeEventListener('pointermove', onPointerMove);
    stageEl.removeEventListener('pointerup', onPointerUp);
    stageEl.removeEventListener('pointercancel', onPointerCancel);
    stageEl.removeEventListener('lostpointercapture', onLostCapture);
  };
}

export function consumeSwipeClickSuppression() {
  if (!_suppressClick) return false;
  _suppressClick = false;
  return true;
}
