import { prefersReduced } from '../state.js';

const BB_STEP = 1 / 240;
const BB_BELL_K = 380;
const BB_BELL_D = 5;
const BB_CLAP_K = 150;
const BB_CLAP_D = 4;
const BB_LIP = 13;
const BB_RESTITUTION = 0.45;
const BB_RECOIL = 0.18;
const BB_STRIKE_SPEED = 260;
const BB_RING_KICK = 600;
const BB_NUDGE_KICK = 160;
const BB_MUTE_KICK = 300;
const BB_REST = 0.05;
const BB_PIVOT = { x: 12, y: 2.5 };

export function bellButtonHTML(subscribed = false, disabled = false) {
  return `
    <button type="button" class="bell-sub-btn ${subscribed ? 'is-subscribed' : ''}" id="bellSubBtn" data-act="sub" aria-pressed="${subscribed}" ${disabled ? 'disabled' : ''}>
      <svg class="bell-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path class="bell-wave bb-wave-right" d="M21.5 4.5c1.2 1.6 1.8 3.4 1.8 5.5"/>
        <path class="bell-wave bb-wave-left" d="M2.5 4.5C1.3 6.1.7 7.9.7 10"/>
        <path class="bb-clapper" d="M10.27 21a2 2 0 0 0 3.46 0"/>
        <g class="bb-bell">
          <path class="bell-body-fill" d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"/>
          <path class="bell-mute-slash" d="M3 3l18 18"/>
        </g>
      </svg>
      <span class="bell-label-txt">${subscribed ? 'Subscribed' : 'Subscribe'}</span>
    </button>`;
}

export function attachBellPhysics(btnEl, isSubscribedInitial = false) {
  if (!btnEl) return () => {};

  const bellG = btnEl.querySelector('.bb-bell');
  const clapperPath = btnEl.querySelector('.bb-clapper');
  const leftWave = btnEl.querySelector('.bb-wave-left');
  const rightWave = btnEl.querySelector('.bb-wave-right');

  const sim = {
    bell: 0,
    bellSpeed: 0,
    clapper: 0,
    clapperSpeed: 0,
    muffled: !isSubscribedInitial,
    raf: 0,
    last: 0,
    carry: 0,
    lastNudge: 0,
  };

  const draw = () => {
    bellG?.setAttribute('transform', `rotate(${sim.bell.toFixed(2)} ${BB_PIVOT.x} ${BB_PIVOT.y})`);
    clapperPath?.setAttribute('transform', `rotate(${sim.clapper.toFixed(2)} ${BB_PIVOT.x} ${BB_PIVOT.y})`);
  };

  const flare = (side, strength) => {
    const wave = side > 0 ? rightWave : leftWave;
    if (!wave?.animate || prefersReduced()) return;
    const peak = Math.min(1, 0.45 + strength * 0.55);
    wave.animate([
      { opacity: peak, transform: 'translateX(0px)' },
      { opacity: 0, transform: `translateX(${side * 3}px)` },
    ], { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  };

  const stepPendulums = () => {
    sim.bellSpeed += (-sim.bell * BB_BELL_K - sim.bellSpeed * BB_BELL_D) * BB_STEP;
    sim.bell += sim.bellSpeed * BB_STEP;
    if (sim.muffled) {
      sim.clapper = sim.bell;
      sim.clapperSpeed = sim.bellSpeed;
      return;
    }
    sim.clapperSpeed += (-sim.clapper * BB_CLAP_K - sim.clapperSpeed * BB_CLAP_D) * BB_STEP;
    sim.clapper += sim.clapperSpeed * BB_STEP;
    const rel = sim.clapper - sim.bell;
    if (Math.abs(rel) <= BB_LIP) return;
    const side = rel > 0 ? 1 : -1;
    const impact = (sim.clapperSpeed - sim.bellSpeed) * side;
    sim.clapper = sim.bell + side * BB_LIP;
    if (impact <= 0) return;
    sim.clapperSpeed -= side * impact * (1 + BB_RESTITUTION);
    sim.bellSpeed += side * impact * BB_RECOIL;
    if (impact > BB_STRIKE_SPEED) {
      flare(side, impact / 1600);
      if (navigator.vibrate) navigator.vibrate(6);
    }
  };

  const tick = now => {
    sim.raf = 0;
    const elapsed = sim.last ? Math.min((now - sim.last) / 1000, 0.05) : BB_STEP;
    sim.last = now;
    sim.carry += elapsed;
    while (sim.carry >= BB_STEP) {
      stepPendulums();
      sim.carry -= BB_STEP;
    }
    draw();
    const energy = Math.abs(sim.bell) + Math.abs(sim.bellSpeed) * 0.02 + Math.abs(sim.clapper) + Math.abs(sim.clapperSpeed) * 0.02;
    if (energy < BB_REST) {
      sim.bell = 0;
      sim.bellSpeed = 0;
      sim.clapper = 0;
      sim.clapperSpeed = 0;
      sim.last = 0;
      draw();
      return;
    }
    sim.raf = requestAnimationFrame(tick);
  };

  const kick = speed => {
    if (prefersReduced()) return;
    sim.bellSpeed += speed;
    if (!sim.raf) {
      sim.raf = requestAnimationFrame(tick);
    }
  };

  const onEnter = ev => {
    if (ev.pointerType !== 'mouse' || sim.muffled) return;
    if (ev.timeStamp - sim.lastNudge < 700) return;
    sim.lastNudge = ev.timeStamp;
    kick(sim.bellSpeed >= 0 ? BB_NUDGE_KICK : -BB_NUDGE_KICK);
  };

  btnEl._triggerBellRing = nowSub => {
    if (nowSub) {
      sim.muffled = false;
      kick(sim.bellSpeed >= 0 ? BB_RING_KICK : -BB_RING_KICK);
      if (prefersReduced()) {
        flare(1, 0.6);
        flare(-1, 0.6);
      }
      if (navigator.vibrate) navigator.vibrate(10);
    } else {
      sim.muffled = true;
      kick(-BB_MUTE_KICK);
    }
  };

  btnEl.addEventListener('pointerenter', onEnter);
  draw();

  return () => {
    cancelAnimationFrame(sim.raf);
    sim.raf = 0;
    btnEl.removeEventListener('pointerenter', onEnter);
  };
}
