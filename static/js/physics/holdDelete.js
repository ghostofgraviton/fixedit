import { prefersReduced } from '../state.js';
import { ic } from '../ui.js';

export function attachHoldToDelete(btnEl, { holdDuration = 1200, onComplete } = {}) {
  if (!btnEl) return () => {};

  const fillEl = btnEl.querySelector('.hold-del-fill');
  const textEl = btnEl.querySelector('.hold-del-text');
  const iconHost = btnEl.querySelector('.hold-del-icon');
  const DRAIN_MS = 300;
  const LABEL_DELAY_MS = 150;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const reduced = prefersReduced();

  let phase = 'idle';
  let progress = 0;
  let labelTimer = null;
  let showHoldingLabel = false;
  let rafId = 0;
  let completed = false;

  const checkSvg = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const trashSvg = ic('trash');

  function setFill(p) {
    const c = Math.max(0, Math.min(1, p));
    if (fillEl) fillEl.style.clipPath = `inset(0 ${((1 - c) * 100).toFixed(2)}% 0 0)`;
  }

  function refreshText() {
    if (!textEl) return;
    if (phase === 'complete') {
      textEl.textContent = 'Deleted';
      if (iconHost) iconHost.innerHTML = checkSvg;
    } else if (phase === 'holding' && showHoldingLabel) {
      textEl.textContent = 'Keep holding';
      if (iconHost) iconHost.innerHTML = trashSvg;
    } else {
      textEl.textContent = 'Hold to delete';
      if (iconHost) iconHost.innerHTML = trashSvg;
    }
  }

  function stopRaf() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function animTo(goal, ms, curve, done) {
    stopRaf();
    const startP = progress;
    if (reduced || ms <= 0 || Math.abs(goal - startP) < 0.001) {
      progress = goal;
      setFill(progress);
      done?.();
      return;
    }
    const startTime = performance.now();
    const step = now => {
      const t = Math.min(1, (now - startTime) / ms);
      progress = startP + (goal - startP) * (curve ? curve(t) : t);
      setFill(progress);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        progress = goal;
        setFill(progress);
        rafId = 0;
        done?.();
      }
    };
    rafId = requestAnimationFrame(step);
  }

  function finish() {
    if (completed) return;
    completed = true;
    phase = 'complete';
    showHoldingLabel = false;
    if (labelTimer) { clearTimeout(labelTimer); labelTimer = null; }
    progress = 1;
    setFill(1);
    btnEl.classList.add('is-complete');
    refreshText();
    onComplete?.();
  }

  function start() {
    if (phase !== 'idle' || btnEl.disabled || completed) return;
    phase = 'holding';
    showHoldingLabel = false;
    refreshText();
    if (labelTimer) clearTimeout(labelTimer);
    labelTimer = setTimeout(() => {
      if (phase === 'holding') {
        showHoldingLabel = true;
        refreshText();
      }
    }, LABEL_DELAY_MS);
    const remMs = Math.max(0, (1 - progress) * holdDuration);
    animTo(1, remMs, null, () => {
      if (phase === 'holding') finish();
    });
  }

  function cancel() {
    if (phase !== 'holding') return;
    phase = 'idle';
    showHoldingLabel = false;
    if (labelTimer) { clearTimeout(labelTimer); labelTimer = null; }
    refreshText();
    animTo(0, reduced ? 0 : progress * DRAIN_MS, easeOut);
  }

  const onDown = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    start();
  };
  const onKeyDown = e => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) start();
    }
  };
  const onKeyUp = e => {
    if (e.key === ' ' || e.key === 'Enter') cancel();
  };

  btnEl.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', cancel);
  window.addEventListener('pointercancel', cancel);
  btnEl.addEventListener('blur', cancel);
  btnEl.addEventListener('keydown', onKeyDown);
  btnEl.addEventListener('keyup', onKeyUp);

  return () => {
    stopRaf();
    if (labelTimer) { clearTimeout(labelTimer); labelTimer = null; }
    btnEl.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointerup', cancel);
    window.removeEventListener('pointercancel', cancel);
    btnEl.removeEventListener('blur', cancel);
    btnEl.removeEventListener('keydown', onKeyDown);
    btnEl.removeEventListener('keyup', onKeyUp);
  };
}
