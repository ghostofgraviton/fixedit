import { prefersReduced } from '../state.js';

const IB_SIM = 128;
const IB_DYE = 512;
const IB_PRESSURE_ITERS = 20;
const IB_DYE_FADE = 0.35;
const IB_VEL_FADE = 1.2;
const IB_CURL = 22;
const IB_GATHER = 0.06;
const IB_GATHER_AFTER = 1200;
const IB_SLEEP_AFTER = 5000;
const IB_STIR_FORCE = 1450;
const IB_STIR_RADIUS = 0.0018;
const IB_DROP_RADIUS = 0.0035;

const IB_VERTEX = `#version 300 es
in vec2 aPos;
out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;
uniform vec2 texel;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vL = vUv - vec2(texel.x, 0.0);
  vR = vUv + vec2(texel.x, 0.0);
  vT = vUv + vec2(0.0, texel.y);
  vB = vUv - vec2(0.0, texel.y);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const IB_HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 o;
`;

const IB_SHADERS = {
  splat: `${IB_HEAD}
uniform sampler2D uTarget;
uniform float aspect;
uniform vec3 color;
uniform vec2 point;
uniform float radius;
void main() {
  vec2 p = vUv - point;
  p.x *= aspect;
  vec3 s = exp(-dot(p, p) / radius) * color;
  o = vec4(texture(uTarget, vUv).xyz + s, 1.0);
}`,
  advect: `${IB_HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 simTexel;
uniform float dt;
uniform float fade;
void main() {
  vec2 coord = vUv - dt * texture(uVelocity, vUv).xy * simTexel;
  o = texture(uSource, coord) / (1.0 + fade * dt);
}`,
  divergence: `${IB_HEAD}
uniform sampler2D uVelocity;
void main() {
  float l = texture(uVelocity, vL).x;
  float r = texture(uVelocity, vR).x;
  float t = texture(uVelocity, vT).y;
  float b = texture(uVelocity, vB).y;
  vec2 c = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) { l = -c.x; }
  if (vR.x > 1.0) { r = -c.x; }
  if (vT.y > 1.0) { t = -c.y; }
  if (vB.y < 0.0) { b = -c.y; }
  o = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}`,
  curl: `${IB_HEAD}
uniform sampler2D uVelocity;
void main() {
  float l = texture(uVelocity, vL).y;
  float r = texture(uVelocity, vR).y;
  float t = texture(uVelocity, vT).x;
  float b = texture(uVelocity, vB).x;
  o = vec4(0.5 * (r - l - t + b), 0.0, 0.0, 1.0);
}`,
  vorticity: `${IB_HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float curl;
uniform float dt;
void main() {
  float l = texture(uCurl, vL).x;
  float r = texture(uCurl, vR).x;
  float t = texture(uCurl, vT).x;
  float b = texture(uCurl, vB).x;
  float c = texture(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(t) - abs(b), abs(r) - abs(l));
  force /= length(force) + 0.0001;
  force *= curl * c;
  force.y *= -1.0;
  vec2 v = texture(uVelocity, vUv).xy + force * dt;
  o = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);
}`,
  pressure: `${IB_HEAD}
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main() {
  float l = texture(uPressure, vL).x;
  float r = texture(uPressure, vR).x;
  float t = texture(uPressure, vT).x;
  float b = texture(uPressure, vB).x;
  float d = texture(uDivergence, vUv).x;
  o = vec4((l + r + b + t - d) * 0.25, 0.0, 0.0, 1.0);
}`,
  gradient: `${IB_HEAD}
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main() {
  float l = texture(uPressure, vL).x;
  float r = texture(uPressure, vR).x;
  float t = texture(uPressure, vT).x;
  float b = texture(uPressure, vB).x;
  vec2 v = texture(uVelocity, vUv).xy - vec2(r - l, t - b);
  o = vec4(v, 0.0, 1.0);
}`,
  scale: `${IB_HEAD}
uniform sampler2D uTarget;
uniform float value;
void main() {
  o = value * texture(uTarget, vUv);
}`,
  gather: `${IB_HEAD}
uniform sampler2D uDye;
uniform sampler2D uMask;
uniform float rate;
void main() {
  vec4 d = texture(uDye, vUv);
  float m = texture(uMask, vUv).r;
  o = vec4(mix(d.r, m, rate), d.g, 0.0, 1.0);
}`,
  display: `${IB_HEAD}
uniform sampler2D uDye;
uniform vec3 paper;
uniform vec3 ink;
uniform vec3 accent;
uniform vec3 inkB;
uniform float splitX;
void main() {
  vec4 d = texture(uDye, vUv);
  float satInk = smoothstep(0.015, 0.55, d.r);
  float satAcc = smoothstep(0.015, 0.55, d.g);
  vec3 base = mix(ink, inkB, smoothstep(splitX - 0.004, splitX + 0.004, vUv.x));
  vec3 c = mix(base, accent, clamp(satAcc * 1.15, 0.0, 1.0));
  float cov = clamp(max(satInk, satAcc) * 0.98, 0.0, 0.95);
  o = vec4(c, cov);
}`,
};

function ibCompile(gl, type, source) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function ibLink(gl, vert, fragSrc) {
  const frag = ibCompile(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!frag || !prog) return null;
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  const uniforms = {};
  const cnt = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < cnt; i++) {
    const info = gl.getActiveUniform(prog, i);
    if (info) uniforms[info.name] = gl.getUniformLocation(prog, info.name);
  }
  return { program: prog, uniforms };
}

function ibHexToRgb(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map(ch => ch + ch).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16) || 0;
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function ibCreateFluid(gl) {
  if (!gl.getExtension('EXT_color_buffer_float')) return null;
  gl.getExtension('OES_texture_float_linear');
  const vert = ibCompile(gl, gl.VERTEX_SHADER, IB_VERTEX);
  if (!vert) return null;

  const programs = {};
  for (const name of Object.keys(IB_SHADERS)) {
    const made = ibLink(gl, vert, IB_SHADERS[name]);
    if (!made) return null;
    programs[name] = made;
  }

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const textures = [];
  const framebuffers = [];

  const makeTarget = (w, h, internal, format) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    textures.push(tex);
    framebuffers.push(fbo);
    return { tex, fbo, w, h };
  };

  const makeDouble = (w, h, internal, format) => {
    const pair = {
      read: makeTarget(w, h, internal, format),
      write: makeTarget(w, h, internal, format),
      swap: () => {
        const tmp = pair.read;
        pair.read = pair.write;
        pair.write = tmp;
      },
    };
    return pair;
  };

  let velocity, dye, pressure, divergence, curl;
  let aspect = 1;
  let canvasW = 1;
  let canvasH = 1;
  let paperRgb = [0.98, 0.968, 0.941];
  let inkRgb = [0.357, 0.145, 0.337];
  let accentRgb = [0.949, 0.478, 0.141];
  let inkBRgb = [0.82, 0.29, 0.23];
  let splitXVal = 2;

  const maskTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, maskTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));

  const freeTargets = () => {
    for (const t of textures) gl.deleteTexture(t);
    for (const f of framebuffers) gl.deleteFramebuffer(f);
    textures.length = 0;
    framebuffers.length = 0;
  };

  const sizeFor = shortSide => aspect >= 1
    ? [Math.max(1, Math.round(shortSide * aspect)), Math.max(1, shortSide)]
    : [Math.max(1, shortSide), Math.max(1, Math.round(shortSide / aspect))];

  let unit = 0;
  const runProg = (name, texel) => {
    const p = programs[name];
    gl.useProgram(p.program);
    gl.uniform2f(p.uniforms.texel, texel[0], texel[1]);
    unit = 0;
    return p;
  };
  const bindTex = (p, uni, tex) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(p.uniforms[uni], unit);
    unit++;
  };
  const blitTo = (out, w, h) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fbo : null);
    gl.viewport(0, 0, out ? out.w : (w || 1), out ? out.h : (h || 1));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return {
    resize(w, h) {
      canvasW = Math.max(1, w);
      canvasH = Math.max(1, h);
      aspect = canvasW / canvasH;
      freeTargets();
      const [sw, sh] = sizeFor(IB_SIM);
      const [dw, dh] = sizeFor(IB_DYE);
      velocity = makeDouble(sw, sh, gl.RG16F, gl.RG);
      pressure = makeDouble(sw, sh, gl.R16F, gl.RED);
      divergence = makeTarget(sw, sh, gl.R16F, gl.RED);
      curl = makeTarget(sw, sh, gl.R16F, gl.RED);
      dye = makeDouble(dw, dh, gl.RGBA16F, gl.RGBA);
    },
    setMask(sourceCanvas) {
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, sourceCanvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    },
    setColors(p, i, a, b, sx) {
      paperRgb = p;
      inkRgb = i;
      accentRgb = a;
      inkBRgb = b || i;
      splitXVal = sx == null ? 2 : sx;
    },
    splat(x, y, vx, vy, inkArr, radius) {
      const r = radius * (aspect > 1 ? aspect : 1);
      let p = runProg('splat', [1 / velocity.read.w, 1 / velocity.read.h]);
      bindTex(p, 'uTarget', velocity.read.tex);
      gl.uniform1f(p.uniforms.aspect, aspect);
      gl.uniform2f(p.uniforms.point, x, y);
      gl.uniform3f(p.uniforms.color, vx, vy, 0);
      gl.uniform1f(p.uniforms.radius, r);
      blitTo(velocity.write);
      velocity.swap();

      if (inkArr[0] || inkArr[1]) {
        p = runProg('splat', [1 / dye.read.w, 1 / dye.read.h]);
        bindTex(p, 'uTarget', dye.read.tex);
        gl.uniform1f(p.uniforms.aspect, aspect);
        gl.uniform2f(p.uniforms.point, x, y);
        gl.uniform3f(p.uniforms.color, inkArr[0], inkArr[1], 0);
        gl.uniform1f(p.uniforms.radius, r);
        blitTo(dye.write);
        dye.swap();
      }
    },
    step(dt, gatherRate) {
      const simTexel = [1 / velocity.read.w, 1 / velocity.read.h];
      let p = runProg('curl', simTexel);
      bindTex(p, 'uVelocity', velocity.read.tex);
      blitTo(curl);

      p = runProg('vorticity', simTexel);
      bindTex(p, 'uVelocity', velocity.read.tex);
      bindTex(p, 'uCurl', curl.tex);
      gl.uniform1f(p.uniforms.curl, IB_CURL);
      gl.uniform1f(p.uniforms.dt, dt);
      blitTo(velocity.write);
      velocity.swap();

      p = runProg('divergence', simTexel);
      bindTex(p, 'uVelocity', velocity.read.tex);
      blitTo(divergence);

      p = runProg('scale', simTexel);
      bindTex(p, 'uTarget', pressure.read.tex);
      gl.uniform1f(p.uniforms.value, 0.8);
      blitTo(pressure.write);
      pressure.swap();

      for (let i = 0; i < IB_PRESSURE_ITERS; i++) {
        p = runProg('pressure', simTexel);
        bindTex(p, 'uPressure', pressure.read.tex);
        bindTex(p, 'uDivergence', divergence.tex);
        blitTo(pressure.write);
        pressure.swap();
      }

      p = runProg('gradient', simTexel);
      bindTex(p, 'uPressure', pressure.read.tex);
      bindTex(p, 'uVelocity', velocity.read.tex);
      blitTo(velocity.write);
      velocity.swap();

      p = runProg('advect', simTexel);
      bindTex(p, 'uVelocity', velocity.read.tex);
      bindTex(p, 'uSource', velocity.read.tex);
      gl.uniform2f(p.uniforms.simTexel, simTexel[0], simTexel[1]);
      gl.uniform1f(p.uniforms.dt, dt);
      gl.uniform1f(p.uniforms.fade, IB_VEL_FADE);
      blitTo(velocity.write);
      velocity.swap();

      p = runProg('advect', [1 / dye.read.w, 1 / dye.read.h]);
      bindTex(p, 'uVelocity', velocity.read.tex);
      bindTex(p, 'uSource', dye.read.tex);
      gl.uniform2f(p.uniforms.simTexel, simTexel[0], simTexel[1]);
      gl.uniform1f(p.uniforms.dt, dt);
      gl.uniform1f(p.uniforms.fade, IB_DYE_FADE);
      blitTo(dye.write);
      dye.swap();

      if (gatherRate > 0) {
        p = runProg('scale', simTexel);
        bindTex(p, 'uTarget', velocity.read.tex);
        gl.uniform1f(p.uniforms.value, 1 - gatherRate);
        blitTo(velocity.write);
        velocity.swap();

        p = runProg('gather', [1 / dye.read.w, 1 / dye.read.h]);
        bindTex(p, 'uDye', dye.read.tex);
        bindTex(p, 'uMask', maskTex);
        gl.uniform1f(p.uniforms.rate, gatherRate);
        blitTo(dye.write);
        dye.swap();
      }
    },
    draw() {
      const p = runProg('display', [1 / dye.read.w, 1 / dye.read.h]);
      bindTex(p, 'uDye', dye.read.tex);
      gl.uniform3fv(p.uniforms.paper, paperRgb);
      gl.uniform3fv(p.uniforms.ink, inkRgb);
      gl.uniform3fv(p.uniforms.accent, accentRgb);
      gl.uniform3fv(p.uniforms.inkB, inkBRgb);
      gl.uniform1f(p.uniforms.splitX, splitXVal);
      blitTo(null, canvasW, canvasH);
    },
    destroy() {
      freeTargets();
      gl.deleteTexture(maskTex);
      gl.deleteBuffer(quad);
      for (const item of Object.values(programs)) gl.deleteProgram(item.program);
      gl.deleteShader(vert);
    },
  };
}

function ibHeadlineMetrics(w, h) {
  const size = Math.max(44, Math.min(w * 0.13, h * 0.24, 140));
  return { size, center: Math.max(size * 0.75, h * 0.25) };
}

function ibSplitX(text, prefix, w, h) {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return 0.6;
  const { size } = ibHeadlineMetrics(w, h);
  c.font = `800 ${size}px 'Outfit', 'Rubik', sans-serif`;
  c.letterSpacing = `${-size * 0.04}px`;
  const total = c.measureText(text).width;
  const pre = c.measureText(prefix).width;
  return ((w / 2 - total / 2) + pre) / w;
}

function ibDrawMaskCanvas(maskCanvas, headlineText, w, h) {
  const scale = IB_DYE / Math.max(1, Math.min(w, h));
  maskCanvas.width = Math.max(1, Math.round(w * scale));
  maskCanvas.height = Math.max(1, Math.round(h * scale));
  const mctx = maskCanvas.getContext('2d');
  if (!mctx) return;
  const { size, center } = ibHeadlineMetrics(w, h);
  mctx.setTransform(scale, 0, 0, scale, 0, 0);
  mctx.fillStyle = 'black';
  mctx.fillRect(0, 0, w, h);
  mctx.font = `800 ${size}px 'Outfit', 'Rubik', sans-serif`;
  mctx.letterSpacing = `${-size * 0.04}px`;
  mctx.textAlign = 'center';
  mctx.textBaseline = 'middle';
  mctx.filter = `blur(${Math.max(1, size * 0.012)}px)`;
  mctx.fillStyle = 'white';
  mctx.fillText(headlineText, w / 2, center, w - 32);
}

export function mountInkHero(rootEl, canvasEl, contentBoxEl, fallbackEl, headlineText = 'fixedit') {
  if (!rootEl || !canvasEl) return () => {};

  const gl = canvasEl.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: false,
  });
  const fluid = gl ? ibCreateFluid(gl) : null;

  if (!fluid) {
    if (fallbackEl) fallbackEl.style.display = 'block';
    if (contentBoxEl) contentBoxEl.style.marginTop = '14px';
    return () => {};
  }

  if (fallbackEl) fallbackEl.style.display = 'none';
  const reduceMotion = prefersReduced();
  const maskCanvas = document.createElement('canvas');

  let w = 1;
  let h = 1;
  let raf = 0;
  let lastNow = 0;
  let visible = true;
  let touched = -Infinity;
  let active = performance.now();
  const born = performance.now();
  const hand = { x: 0, y: 0, on: false, down: false, moved: 0 };

  const applyInkColors = () => {
    const dark = document.documentElement.classList.contains('dark');
    fluid.setColors(
      ibHexToRgb('#faf7f0'),
      ibHexToRgb(dark ? '#b56fb0' : '#5b2556'),
      ibHexToRgb('#f27a24'),
      ibHexToRgb(dark ? '#ef6a58' : '#d24a3b'),
      ibSplitX(headlineText, headlineText.slice(0, -2), w, h)
    );
  };

  const rebuildScene = () => {
    const rect = rootEl.getBoundingClientRect();
    w = Math.max(2, rect.width);
    h = Math.max(2, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvasEl.width = Math.max(1, Math.round(w * dpr));
    canvasEl.height = Math.max(1, Math.round(h * dpr));
    fluid.resize(canvasEl.width, canvasEl.height);
    ibDrawMaskCanvas(maskCanvas, headlineText, w, h);
    fluid.setMask(maskCanvas);
    applyInkColors();
    const { size, center } = ibHeadlineMetrics(w, h);
    if (contentBoxEl) {
      contentBoxEl.style.marginTop = `${Math.round(center + size * 0.5 + 14)}px`;
    }
    fluid.step(1 / 60, reduceMotion ? 1 : 0);
    fluid.draw();
  };

  const dropBloom = () => {
    const { size, center } = ibHeadlineMetrics(w, h);
    const y = 1 - center / h;
    for (let i = 0; i < 9; i++) {
      const x = 0.2 + (0.6 * (i + Math.random() * 0.6)) / 9;
      const dy = ((Math.random() - 0.5) * size * 0.6) / h;
      fluid.splat(
        x,
        y + dy,
        (Math.random() - 0.5) * 320,
        (Math.random() - 0.5) * 320,
        [0.45, 0],
        IB_DROP_RADIUS * (0.6 + Math.random())
      );
    }
  };

  const stepFrame = now => {
    raf = 0;
    if (!visible) return;
    const dt = Math.min((now - (lastNow || now - 16)) / 1000, 1 / 30);
    lastNow = now;
    if (hand.down || hand.moved > now - 100) active = now;

    const idle = now - touched;
    let gather = 0;
    if (idle > IB_GATHER_AFTER) {
      gather = IB_GATHER * Math.min(1, (idle - IB_GATHER_AFTER) / 1500);
    }
    const age = now - born;
    if (age < 1500) {
      gather = Math.max(gather, 0.012 + (age / 1500) * IB_GATHER);
    }
    fluid.step(dt, gather);
    fluid.draw();
    if (now - active < IB_SLEEP_AFTER || age < 4000) {
      raf = requestAnimationFrame(stepFrame);
    }
  };

  const startLoop = () => {
    if (!raf && visible && !reduceMotion) {
      lastNow = 0;
      raf = requestAnimationFrame(stepFrame);
    }
  };

  rebuildScene();
  const themeMO = new MutationObserver(() => { applyInkColors(); fluid.draw(); });
  themeMO.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  requestAnimationFrame(() => { canvasEl.style.opacity = '1'; });
  if (!reduceMotion) {
    dropBloom();
    startLoop();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(rebuildScene) : null;
  ro?.observe(rootEl);
  window.addEventListener('resize', rebuildScene);

  const onVis = () => {
    visible = document.visibilityState === 'visible';
    if (visible) startLoop();
  };
  document.addEventListener('visibilitychange', onVis);

  const toNorm = ev => {
    const rect = rootEl.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) / Math.max(1, rect.width),
      y: 1 - (ev.clientY - rect.top) / Math.max(1, rect.height),
    };
  };

  const onMove = ev => {
    const p = toNorm(ev);
    if (hand.on) {
      const dx = p.x - hand.x;
      const dy = p.y - hand.y;
      if (dx || dy) {
        fluid.splat(
          p.x, p.y,
          dx * IB_STIR_FORCE, dy * IB_STIR_FORCE,
          hand.down ? [0, 0.015] : [0, 0],
          IB_STIR_RADIUS
        );
        touched = performance.now();
        hand.moved = touched;
      }
    }
    hand.x = p.x;
    hand.y = p.y;
    hand.on = true;
    startLoop();
  };

  const onLeave = () => {
    hand.on = false;
    hand.down = false;
  };

  const onDown = ev => {
    if (ev.target.closest('a, button, input, textarea')) return;
    const p = toNorm(ev);
    hand.down = true;
    hand.on = true;
    hand.x = p.x;
    hand.y = p.y;
    fluid.splat(p.x, p.y, 0, 0, [0, 0.24], IB_DROP_RADIUS);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const rad = 0.012;
      fluid.splat(
        p.x + Math.cos(ang) * rad * (h / w),
        p.y + Math.sin(ang) * rad,
        Math.cos(ang) * 130,
        Math.sin(ang) * 130,
        [0, 0],
        IB_STIR_RADIUS * 0.6
      );
    }
    touched = performance.now();
    active = touched;
    startLoop();
  };

  const onUp = () => { hand.down = false; };

  if (!reduceMotion) {
    rootEl.addEventListener('pointermove', onMove);
    rootEl.addEventListener('pointerleave', onLeave);
    rootEl.addEventListener('pointerdown', onDown);
    rootEl.addEventListener('pointerup', onUp);
    rootEl.addEventListener('pointercancel', onUp);
  }

  return () => {
    cancelAnimationFrame(raf);
    ro?.disconnect();
    themeMO.disconnect();
    window.removeEventListener('resize', rebuildScene);
    document.removeEventListener('visibilitychange', onVis);
    rootEl.removeEventListener('pointermove', onMove);
    rootEl.removeEventListener('pointerleave', onLeave);
    rootEl.removeEventListener('pointerdown', onDown);
    rootEl.removeEventListener('pointerup', onUp);
    rootEl.removeEventListener('pointercancel', onUp);
    fluid.destroy();
  };
}
