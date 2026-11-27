import { prefersReduced } from '../state.js';

const BP_SAMPLES = 64;
const BP_OVERSCAN = 0.06;
const BP_DRAW_MS = 1400;
const BP_DRAW_STAGGER_MS = 40;
const BP_PART_RADIUS = 150;
const BP_PART_PUSH = 56;
const BP_LAYERS = [
  { width: 1,    opacity: 0.16, phase: 0.6, pace: 0.7,  part: 0.45 },
  { width: 1.25, opacity: 0.26, phase: 0.3, pace: 0.85, part: 0.75 },
  { width: 1.5,  opacity: 0.4,  phase: 0,   pace: 1,    part: 1    },
];
const bpEaseOut = t => 1 - Math.pow(1 - t, 3);

function bpLineY(s, u, layer, frame, shape, band) {
  const t = frame.time * layer.pace;
  const x = u * frame.width;
  const center =
    frame.height * 0.5 +
    shape.slope * (x - frame.width / 2) +
    band * 0.1 * Math.sin(Math.PI * 2 * (0.75 * u + 0.1) + layer.phase + t * 0.35);
  const turn = 0.22 + 0.09 * Math.sin(t * 0.21 + layer.phase);
  const breathe = 0.3 * Math.sin(t * 0.5 + s * 4 + layer.phase);
  const twist = Math.cos(Math.PI * (u - turn) + s * (0.6 + breathe) + layer.phase);
  return center + s * shape.spread * band * twist;
}

function bpPartY(x, y, frame, strength) {
  const { pointer } = frame;
  if (pointer.amount < 0.001) return y;
  const dx = x - pointer.x;
  const dy = y - pointer.y;
  const falloff = Math.exp(-(dx * dx + dy * dy) / (BP_PART_RADIUS * BP_PART_RADIUS));
  const side = dy / (Math.abs(dy) + 24);
  return y + side * falloff * BP_PART_PUSH * strength * pointer.amount;
}

function bpDrawLines(ctx, frame, shape, color) {
  const { width, height } = frame;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const band = Math.min(height, width * 1.1);
  const perLayer = Math.max(1, Math.round(shape.count / BP_LAYERS.length));
  const xs = new Float32Array(BP_SAMPLES + 1);
  const ys = new Float32Array(BP_SAMPLES + 1);

  BP_LAYERS.forEach((layer, layerIndex) => {
    ctx.lineWidth = layer.width;
    for (let i = 0; i < perLayer; i++) {
      const drawn = frame.drawn[layerIndex * perLayer + i] ?? 1;
      if (drawn <= 0) continue;
      const s = perLayer === 1 ? 0 : i / (perLayer - 1) - 0.5;
      const last = Math.max(1, Math.ceil(BP_SAMPLES * drawn));
      for (let k = 0; k <= last; k++) {
        const u = -BP_OVERSCAN + (k / BP_SAMPLES) * (1 + BP_OVERSCAN * 2);
        const x = u * width;
        const y = bpLineY(s, u, layer, frame, shape, band);
        xs[k] = x;
        ys[k] = shape.interactive ? bpPartY(x, y, frame, layer.part) : y;
      }
      ctx.globalAlpha = layer.opacity * (0.45 + 0.55 * (1 - Math.abs(s) * 2));
      ctx.beginPath();
      ctx.moveTo(xs[0], ys[0]);
      for (let k = 1; k < last; k++) {
        const mx = (xs[k] + xs[k + 1]) / 2;
        const my = (ys[k] + ys[k + 1]) / 2;
        ctx.quadraticCurveTo(xs[k], ys[k], mx, my);
      }
      ctx.lineTo(xs[last], ys[last]);
      ctx.stroke();
    }
  });
  ctx.globalAlpha = 1;
}

export function mountBackgroundPaths(hostEl, canvasEl, opts = {}) {
  if (!hostEl || !canvasEl) return () => {};
  const ctx = canvasEl.getContext('2d');
  if (!ctx) return () => {};

  const count = opts.count ?? 42;
  const spread = opts.spread ?? 1;
  const angle = opts.angle ?? -8;
  const speed = opts.speed ?? 1;
  const interactive = opts.interactive ?? true;
  const reduceMotion = prefersReduced();

  const shape = {
    count,
    spread,
    slope: Math.tan((angle * Math.PI) / 180),
    interactive: interactive && !reduceMotion,
  };
  const perLayer = Math.max(1, Math.round(count / BP_LAYERS.length));
  const total = perLayer * BP_LAYERS.length;
  const frame = {
    width: 0,
    height: 0,
    time: 40,
    drawn: new Array(total).fill(reduceMotion ? 1 : 0),
    pointer: { x: 0, y: 0, amount: 0, on: false },
  };

  let color = getComputedStyle(canvasEl).color || '#5b2556';
  let start = 0;
  let last = 0;
  let raf = 0;
  let visible = true;

  const paint = () => bpDrawLines(ctx, frame, shape, color);

  const resize = () => {
    const rect = canvasEl.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    frame.width = Math.max(1, rect.width);
    frame.height = Math.max(1, rect.height);
    canvasEl.width = Math.round(frame.width * dpr);
    canvasEl.height = Math.round(frame.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint();
  };

  const loop = now => {
    raf = 0;
    if (!start) { start = now; last = now; }
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    frame.time += dt * speed;
    const elapsed = now - start;
    for (let i = 0; i < frame.drawn.length; i++) {
      if (frame.drawn[i] < 1) {
        const local = (elapsed - (i % perLayer) * BP_DRAW_STAGGER_MS) / BP_DRAW_MS;
        frame.drawn[i] = bpEaseOut(Math.min(Math.max(local, 0), 1));
      }
    }
    const { pointer } = frame;
    pointer.amount += ((pointer.on ? 1 : 0) - pointer.amount) * 0.08;
    paint();
    const settling =
      frame.drawn.some(d => d < 1) ||
      (pointer.amount > 0.001 && !pointer.on) ||
      pointer.on;
    if (visible && (speed > 0 || settling)) {
      raf = requestAnimationFrame(loop);
    }
  };

  const play = () => {
    if (!raf && visible && !reduceMotion) {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
  };

  resize();
  requestAnimationFrame(() => { canvasEl.style.opacity = '1'; });

  const themeMO = new MutationObserver(() => {
    color = getComputedStyle(canvasEl).color || '#5b2556';
    paint();
  });
  themeMO.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(canvasEl);
  window.addEventListener('resize', resize);

  const onVis = () => {
    visible = !document.hidden;
    if (visible) play();
  };
  document.addEventListener('visibilitychange', onVis);

  const onMove = ev => {
    if (ev.pointerType !== 'mouse' || !shape.interactive) return;
    const rect = canvasEl.getBoundingClientRect();
    frame.pointer.x = ev.clientX - rect.left;
    frame.pointer.y = ev.clientY - rect.top;
    frame.pointer.on = true;
    play();
  };
  const onLeave = () => {
    frame.pointer.on = false;
    play();
  };
  hostEl.addEventListener('pointermove', onMove);
  hostEl.addEventListener('pointerleave', onLeave);
  play();

  return () => {
    cancelAnimationFrame(raf);
    ro?.disconnect();
    themeMO.disconnect();
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVis);
    hostEl.removeEventListener('pointermove', onMove);
    hostEl.removeEventListener('pointerleave', onLeave);
  };
}
