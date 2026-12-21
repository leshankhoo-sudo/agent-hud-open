// Faces that can be pulled like dough, on the four cards at the end of the page.
// After the owner's "Face Stretch Studio" (only its faces: no labels, toolbar, sounds or grid). The pull, the
// expressions and the blush are its rules and numbers: a pull stretches the skin round the grabbed point while the
// skull and hair stay put, a light pull surprises, a strong one worries, an extreme one hurts; let go and it
// springs back, reddest on the rebound; a poke makes the face smile; at rest it blinks now and then.
// Different here: all four faces are drawn by ONE WebGL canvas and copied to a 2D canvas on each card (a browser
// keeps only a few WebGL contexts, and the map and other parts of this site need theirs), each person is one small
// picture (scripts/make_face_sheets.py), and nothing is worked out or drawn while a face is at rest.
import { onCanvasRestored } from './gpuReset.js';

const SEG = 40, COLS = SEG + 1, N = COLS * COLS;
const BOX = [0.22734, 0.15078, 0.5625, 0.70234];   // the part of the square picture that was kept, from make_face_sheets.py
const EXPR = ['neutral', 'surprised', 'fear', 'pain', 'happy', 'blink'];   // the sheet's cells, in this order; the 7th is the skin mask
// the studio's "Mochi" setting; the coupling between neighbours is scaled to this coarser grid
const P = { maxPull: 0.5, sigma: 0.3, follow: 0.045, torque: 0.06, poisson: 0.16, dragK: 260, dragC: 19.5, backK: 165, backC: 8.8, couple: 62 * (SEG / 64) ** 2 };
const H = 1 / 120;

const VERT = `precision highp float; attribute vec2 aPos; attribute vec2 aUv; attribute float aStrain; varying vec2 vUv; varying float vStrain;
void main() { vUv = aUv; vStrain = aStrain; gl_Position = vec4(aPos, 0.0, 1.0); }`;
const FRAG = `precision highp float;
uniform sampler2D uTex; uniform vec4 uBox; uniform float uW[6]; uniform float uBlush; uniform vec2 uSpot; varying vec2 vUv; varying float vStrain;
vec4 cell(vec2 p, float i) { return texture2D(uTex, (clamp(p, 0.01, 0.99) + vec2(mod(i, 4.0), floor(i / 4.0))) / vec2(4.0, 2.0)); }
void main() {
  vec2 p = (vUv - uBox.xy) / uBox.zw;
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) discard;
  vec4 c = cell(p, 0.0) * uW[0] + cell(p, 1.0) * uW[1] + cell(p, 2.0) * uW[2] + cell(p, 3.0) * uW[3] + cell(p, 4.0) * uW[4] + cell(p, 5.0) * uW[5];
  if (c.a < 0.004) discard;
  vec3 rgb = c.rgb / c.a;
  float skin = cell(p, 6.0).r * smoothstep(0.35, 0.85, c.a);
  float d = length(vUv - uSpot);
  float spot = exp(-d * d / (2.0 * 0.19 * 0.19)), around = exp(-d * d / (2.0 * 0.34 * 0.34)) * 0.28;
  float blush = clamp(skin * uBlush * (around + 0.92 * spot), 0.0, 0.88);
  vec3 rosy = mix(vec3(0.95, 0.40, 0.42), vec3(0.90, 0.22, 0.26), spot * 0.6);
  float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
  rgb = mix(rgb, mix(rgb * vec3(1.06, 0.72, 0.74), rosy * (0.48 + luma * 0.58), 0.46), blush * 0.85);
  rgb = clamp(rgb * (1.0 + clamp(vStrain * 0.07, -0.085, 0.06)), 0.0, 1.0);
  gl_FragColor = vec4(rgb * c.a, c.a);
}`;

const REST = new Float32Array(N * 2), LEAN = new Float32Array(N), UV = new Float32Array(N * 2), TRI = new Uint16Array(SEG * SEG * 6);
for (let r = 0, t = 0; r < COLS; r++) for (let c = 0; c < COLS; c++) {
  const i = r * COLS + c;
  UV[i * 2] = c / SEG; UV[i * 2 + 1] = r / SEG; REST[i * 2] = c / SEG * 2 - 1; REST[i * 2 + 1] = 1 - r / SEG * 2; LEAN[i] = Math.exp(-(REST[i * 2] ** 2 + REST[i * 2 + 1] ** 2) * 2.2) * 0.008;
  if (r < SEG && c < SEG) { TRI.set([i, i + COLS, i + 1, i + 1, i + COLS, i + COLS + 1], t); t += 6; }
}

// ---- the one WebGL canvas ----
let gl = null, cv = null, loc = null, bufs = null, users = 0, lost = false;
const faces = new Set();
function setup() {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { gl = null; return; }
  gl.useProgram(pr);
  const u = (n) => gl.getUniformLocation(pr, n), a = (n) => gl.getAttribLocation(pr, n);
  loc = { w: u('uW[0]'), blush: u('uBlush'), spot: u('uSpot') };
  const buf = (name, size, data, use) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); gl.enableVertexAttribArray(a(name)); gl.vertexAttribPointer(a(name), size, gl.FLOAT, false, 0, 0); return b; };
  bufs = { pos: buf('aPos', 2, REST, gl.DYNAMIC_DRAW), strain: buf('aStrain', 1, new Float32Array(N), gl.DYNAMIC_DRAW) }; buf('aUv', 2, UV, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, TRI, gl.STATIC_DRAW);
  gl.uniform4fv(u('uBox'), BOX); gl.uniform1i(u('uTex'), 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
}
function open() {
  if (cv) return;
  cv = document.createElement('canvas'); cv.width = cv.height = 16;
  const opt = { alpha: true, premultipliedAlpha: true, antialias: true };
  gl = cv.getContext('webgl2', opt) || cv.getContext('webgl', opt);
  if (!gl) return;
  setup();
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  cv.addEventListener('webglcontextrestored', () => { lost = false; setup(); for (const f of faces) { f.tex = null; f.paint(); } });
}
function close() { if (users > 0 || !cv) return; gl?.getExtension('WEBGL_lose_context')?.loseContext(); cv = gl = loc = bufs = null; lost = false; }

export class StretchFace {
  constructor(canvas, src) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.dx = new Float32Array(N); this.dy = new Float32Array(N); this.vx = new Float32Array(N); this.vy = new Float32Array(N);
    this.tx = new Float32Array(N); this.ty = new Float32Array(N); this.pos = REST.slice(); this.strain = new Float32Array(N);
    this.w = new Float32Array(6); this.w[0] = 1; this.goal = new Float32Array(6);
    this.drag = false; this.gx = this.gy = this.px = this.py = this.pull = this.squish = this.shake = 0; this.lx = this.ly = this.lvx = this.lvy = 0;
    this.hx = this.hy = this.sx = this.sy = 0;     // a slight lean to the pointer
    this.max = 0; this.flat = true; this.acc = 0; this.last = 0; this.raf = 0;
    this.blush = 0; this.spot = [0.5, 0.56]; this.peak = 0; this.held = 0; this.pulled = false; this.pain = 0; this.happy = 0; this.blink = -1;
    this.tex = null; this.ready = false; this.awake = false; this.frames = 0;
    canvas.__face = this;   // for the tests
    users++; faces.add(this); open();
    this.img = new Image(); this.img.decoding = 'async';
    this.img.onload = () => {
      if (!faces.has(this)) return;
      this.ready = true;
      const h = document.createElement('canvas'); h.width = 56; h.height = 70; const g = h.getContext('2d', { willReadFrequently: true });
      g.drawImage(this.img, 0, 0, this.img.width / 4, this.img.height / 2, 0, 0, 56, 70); this.hit = g.getImageData(0, 0, 56, 70).data;
      this.paint(); canvas.dataset.face = 'ready';
    };
    this.img.src = src;
    this.stopRestore = onCanvasRestored([canvas], () => this.paint());
  }

  // is this point (0..1 across the square picture) on the face?
  on(u, v) { const x = (u - BOX[0]) / BOX[2], y = (v - BOX[1]) / BOX[3]; return !!this.hit && x >= 0 && y >= 0 && x < 1 && y < 1 && this.hit[((y * 70 | 0) * 56 + (x * 56 | 0)) * 4 + 3] > 40; }

  // on screen (awake) it blinks now and then; off screen nothing runs at all
  setAwake(on, still = false) {
    if (on === this.awake) return;
    this.awake = on; clearTimeout(this.timer);
    if (on) { if (this.ready) this.paint(); if (!still) this.nextBlink(); } else { this.release(); cancelAnimationFrame(this.raf); this.raf = 0; }
  }
  nextBlink() { clearTimeout(this.timer); this.timer = setTimeout(() => { if (!this.drag && this.max < 0.01 && !this.happy) { this.blink = 0; this.kick(); } this.nextBlink(); }, 3300 + Math.random() * 3000); }

  hover(u, v) { this.hx = Math.max(-1, Math.min(1, u * 2 - 1)); this.hy = Math.max(-1, Math.min(1, 1 - v * 2)); this.kick(); }
  leave() { this.hx = this.hy = 0; this.kick(); }
  grab(u, v) {
    this.drag = true; this.gx = u * 2 - 1; this.gy = 1 - v * 2; this.px = this.py = this.lx = this.ly = this.pull = this.squish = 0;
    this.held = this.happy = this.pain = this.peak = 0; this.pulled = false; this.spot = [u, v]; this.blink = -1; this.kick();
  }
  move(u, v) {
    if (!this.drag) return;
    const x = u * 2 - 1 - this.gx, y = 1 - v * 2 - this.gy, m = Math.hypot(x, y);
    this.pull = m > 1e-5 ? P.maxPull * Math.tanh(m / (P.maxPull * 1.12)) : 0;
    this.px = m > 1e-5 ? x * this.pull / m : 0; this.py = m > 1e-5 ? y * this.pull / m : 0;
    const c = Math.hypot(this.gx, this.gy);   // pushed inwards, toward the middle of the face
    this.squish = c > 0.08 && this.pull > 0.02 ? Math.max(0, -(this.px * this.gx + this.py * this.gy) / (c * this.pull)) * Math.min(1, this.pull / 0.22) : 0;
    this.kick();
  }
  release() {
    if (!this.drag) return 0;
    const m = Math.max(this.pull, this.max * 0.65);
    this.drag = false; this.flat = false; this.px = this.py = this.pull = this.squish = 0;
    if (this.pulled || m > 0.015) { this.blush = Math.min(1, Math.max(this.blush + 0.3, 0.55 + m * 1.1)); this.peak = 0.35; }
    if (m > 0.18) { this.pain = 0.42; this.happy = 0.97; } else if (m > 0.055) this.happy = 0.62;
    this.held = 0; this.pulled = false; this.kick();
    return m;
  }
  poke(u, v) {
    const mx = u * 2 - 1, my = 1 - v * 2;
    this.drag = false; this.pull = this.px = this.py = 0;
    for (let i = 0; i < N; i++) {
      const ex = REST[i * 2] - mx, ey = REST[i * 2 + 1] - my, w = Math.exp(-(ex * ex + ey * ey) / (2 * 0.24 * 0.24));
      if (w < 0.01) continue;
      const l = Math.max(0.05, Math.hypot(ex, ey));
      this.vx[i] += (-mx * 0.55 - ex / l * 0.45) * w * 2.43; this.vy[i] += (-my * 0.55 - ey / l * 0.45) * w * 2.43;
    }
    this.flat = false; this.happy = 0.75; this.kick();
  }

  kick() { if (!this.raf && this.awake && this.ready) { this.last = 0; this.raf = requestAnimationFrame(this.frame); } }
  frame = (now) => {
    this.raf = 0;
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60; this.last = now;
    const more = this.step(dt); this.paint();
    if (more && this.awake) this.raf = requestAnimationFrame(this.frame);
  };

  step(dt) {
    const { dx, dy, vx, vy, tx, ty } = this, drag = this.drag, k = drag ? P.dragK : P.backK, c = drag ? P.dragC : P.backC;
    const hr = 1 - Math.exp(-dt * 8.5); this.sx += (this.hx - this.sx) * hr; this.sy += (this.hy - this.sy) * hr;
    if (drag) {
      const vx0 = (this.px - this.lx) / dt, vy0 = (this.py - this.ly) / dt;
      this.shake = Math.min(1, Math.max(this.shake * Math.exp(-dt * 2.8), Math.min(1, Math.hypot(vx0, vy0) * 0.35 + Math.hypot(vx0 - this.lvx, vy0 - this.lvy) * 0.025)));
      this.lx = this.px; this.ly = this.py; this.lvx = vx0; this.lvy = vy0;
      this.targets();
    } else { this.shake *= Math.exp(-dt * 3.5); this.lvx = this.lvy = 0; tx.fill(0); ty.fill(0); }
    // the springs only run while the skin is moved; blinking or leaning to the pointer needs none of this
    const loose = drag || !this.flat;
    if (loose) for (this.acc += dt; this.acc >= H; this.acc -= H) {
      for (let r = 0, i = 0; r < COLS; r++) for (let q = 0; q < COLS; q++, i++) {
        const up = r ? i - COLS : i, dn = r < SEG ? i + COLS : i, lt = q ? i - 1 : i, rt = q < SEG ? i + 1 : i;
        vx[i] += ((tx[i] - dx[i]) * k + ((dx[up] + dx[dn] + dx[lt] + dx[rt]) * 0.25 - dx[i]) * P.couple - vx[i] * c) * H;
        vy[i] += ((ty[i] - dy[i]) * k + ((dy[up] + dy[dn] + dy[lt] + dy[rt]) * 0.25 - dy[i]) * P.couple - vy[i] * c) * H;
      }
      for (let i = 0; i < N; i++) { dx[i] += vx[i] * H; dy[i] += vy[i] * H; }
    }
    let max = 0, vmax = 0; const p = this.pos;
    for (let i = 0; i < N; i++) {
      const x = REST[i * 2], y = REST[i * 2 + 1], lean = LEAN[i];
      p[i * 2] = x + dx[i] + this.sx * lean; p[i * 2 + 1] = y + dy[i] + this.sy * lean; if (!loose) continue;
      max = Math.max(max, dx[i] * dx[i] + dy[i] * dy[i]); vmax = Math.max(vmax, vx[i] * vx[i] + vy[i] * vy[i]);
    }
    this.max = Math.sqrt(max);
    if (loose) for (let r = 0, i = 0; r < COLS; r++) for (let q = 0; q < COLS; q++, i++) {   // how far the skin is stretched here: a little lighter or darker
      const l = q ? i - 1 : i, R = q < SEG ? i + 1 : i, u = r ? i - COLS : i, d = r < SEG ? i + COLS : i;
      this.strain[i] = Math.max(-1, Math.min(1, ((p[R * 2] - p[l * 2]) * (p[u * 2 + 1] - p[d * 2 + 1]) / ((R - l) * (d - u) / COLS * (2 / SEG) ** 2) - 1) * 1.45));
    }
    const calm = this.express(dt);
    this.flat = !drag && this.max < 0.0008 && vmax < 0.0004;
    if (this.flat && loose) { dx.fill(0); dy.fill(0); vx.fill(0); vy.fill(0); this.strain.fill(0); this.acc = 0; }
    return !(this.flat && calm && Math.abs(this.hx - this.sx) < 0.02 && Math.abs(this.hy - this.sy) < 0.02);
  }

  // where the skin wants to be during a pull: a soft bell round the grabbed point, thinner across the pull; the
  // forehead and hair hold when the lower face is pulled
  targets() {
    const { gx, gy, px, py, pull } = this, a = 1 / (2 * P.sigma ** 2), b = 1 / (2 * (P.sigma * 1.65) ** 2);
    const ux = pull > 1e-5 ? px / pull : 0, uy = pull > 1e-5 ? py / pull : 0, tq = (gx * py - gy * px) * P.torque;
    for (let i = 0; i < N; i++) {
      const x = REST[i * 2], y = REST[i * 2 + 1], ex = x - gx, ey = y - gy, d2 = ex * ex + ey * ey, near = Math.exp(-d2 * a), wide = Math.exp(-d2 * b);
      const hold = gy < 0.08 ? 1 - Math.max(0, Math.min(1, (y - 0.1) / 0.42)) * 0.72 : 1, w = (near * 0.94 + wide * 0.11 + P.follow) * hold;
      const an = tq * (0.28 + 0.72 * wide) * hold, ca = Math.cos(an), sa = Math.sin(an);
      const along = ex * ux + ey * uy, across = ey * ux - ex * uy, sq = -across * pull * P.poisson * Math.exp(-along * along / (2 * 0.23 * 0.23)) * wide * hold;
      this.tx[i] = px * w + (x * ca - y * sa - x) * 0.42 - uy * sq;
      this.ty[i] = py * w + (x * sa + y * ca - y) * 0.42 + ux * sq;
    }
  }

  // which of the six pictures show, and how red the skin is; returns true once the face is calm
  express(dt) {
    const g = this.goal; g.fill(0);
    const px = (this.drag ? this.pull : this.max) * 210;
    if (this.drag) {
      this.held += dt; if (px > 2.5) this.pulled = true;
      if (px > 96 || this.squish > 0.44 || this.shake > 0.65) { g[3] = Math.min(1, Math.max((px - 88) / 28, this.squish * 1.15, (this.shake - 0.4) * 1.6)); g[2] = (1 - g[3]) * 0.92; }
      else if (px >= 46) { g[2] = Math.min(1, (px - 42) / 34); g[1] = (1 - g[2]) * 0.94; }
      else if (px >= 8) g[1] = Math.min(1, (px - 4) / 24);
      else g[1] = Math.min(0.38, this.held * 1.2);
      if (this.pulled) { const b = Math.min(0.95, 0.22 + px / 95 * 0.62 + Math.min(0.32, this.held * 0.18) + this.shake * 0.18); this.blush += (b - this.blush) * (1 - Math.exp(-dt * (b > this.blush ? 4.2 : 0.8))); }
    } else {
      if (this.peak > 0) this.peak = Math.max(0, this.peak - dt); else { this.blush *= Math.exp(-dt * 0.72); if (this.blush < 0.02) this.blush = 0; }
      if (this.pain > 0) { this.pain = Math.max(0, this.pain - dt); this.happy = Math.max(0, this.happy - dt); g[3] = Math.min(1, this.pain / 0.16); }
      else if (this.happy > 0) { this.happy = Math.max(0, this.happy - dt); g[4] = Math.min(1, this.happy / 0.3); }
      else if (this.max > 0.07) g[1] = Math.min(0.45, (this.max - 0.07) * 3);
      else if (this.blink >= 0) { this.blink += dt / 0.135; if (this.blink >= 1) this.blink = -1; else g[5] = Math.sin(this.blink * Math.PI) ** 0.7; }
    }
    g[0] = Math.max(0, 1 - g[1] - g[2] - g[3] - g[4] - g[5]);
    const f = 1 - Math.exp(-dt * (this.blink >= 0 ? 30 : this.pain > 0 ? 18 : this.drag ? 14 : 9.5)), w = this.w;
    let sum = 0; for (let i = 0; i < 6; i++) { w[i] += (g[i] - w[i]) * f; if (w[i] < 0.0005) w[i] = 0; sum += w[i]; }
    for (let i = 0; i < 6; i++) w[i] /= sum || 1;
    const calm = w[0] > 0.995 && !this.blush && this.blink < 0 && !this.happy;
    if (calm) { w.fill(0); w[0] = 1; }
    return calm;
  }
  // the picture that shows most, for the tests
  get mood() { let b = 0; for (let i = 1; i < 6; i++) if (this.w[i] > this.w[b]) b = i; return EXPR[b]; }

  // the size is read when the page is laid out, never in a frame: asked there, the browser would have to lay the page out early
  measure() { this.size = Math.round(this.canvas.clientWidth * Math.min(devicePixelRatio || 1, 2)); }

  paint() {
    if (!this.ready) return;
    if (!this.size) this.measure();
    const s = this.size; if (!s) return;
    if (this.canvas.width !== s) this.canvas.width = this.canvas.height = s;
    const g = this.ctx; g.clearRect(0, 0, s, s); this.frames++;
    if (!gl || lost) {   // no WebGL (or it is being restored): the still face
      g.drawImage(this.img, 0, 0, this.img.width / 4, this.img.height / 2, BOX[0] * s, BOX[1] * s, BOX[2] * s, BOX[3] * s); return;
    }
    if (cv.width < s) cv.width = cv.height = s;
    if (!this.tex) {
      this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img);
      const two = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext; if (two) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, two ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.viewport(0, cv.height - s, s, s); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.pos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.strain); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.strain);
    gl.uniform1fv(loc.w, this.w); gl.uniform1f(loc.blush, this.blush); gl.uniform2fv(loc.spot, this.spot);
    gl.drawElements(gl.TRIANGLES, TRI.length, gl.UNSIGNED_SHORT, 0);
    g.drawImage(cv, 0, 0, s, s, 0, 0, s, s);
  }
  destroy() { this.setAwake(false); cancelAnimationFrame(this.raf); clearTimeout(this.timer); this.stopRestore?.(); if (this.tex && gl) gl.deleteTexture(this.tex); faces.delete(this); users--; close(); }
}
