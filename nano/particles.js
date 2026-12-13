// Облако частиц рядом с заголовком страницы. При переходе между страницами частицы плавно
// перестраиваются из одной фигуры в другую: мицелла → дендример → капсула → цепь полимера.
// Без библиотек: обычный canvas 2D. При «уменьшении движения» фигура рисуется один раз, без анимации.

const TAU = Math.PI * 2;

/* ---------- фигуры: n точек в кубе примерно [-1, 1]³ ---------- */
function fill(n, fn) { const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const v = fn(i, n); p[i * 3] = v[0]; p[i * 3 + 1] = v[1]; p[i * 3 + 2] = v[2]; } return p; }
const R = Math.random;
const gauss = () => (R() + R() + R() - 1.5) / 1.5;
function onSphere(i, n, r) { const y = 1 - (2 * (i + 0.5)) / n; const q = Math.sqrt(1 - y * y); const a = i * 2.39996323; return [Math.cos(a) * q * r, y * r, Math.sin(a) * q * r]; }

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Два единичных вектора, перпендикулярных d. */
function perp(d) { const u = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); return [u, cross(d, u)]; }
const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
const near = (c, r) => [c[0] + gauss() * r, c[1] + gauss() * r, c[2] + gauss() * r];
const inBall = (r) => { const k = Math.cbrt(R()) * r, u = R() * 2 - 1, a = R() * TAU, q = Math.sqrt(1 - u * u); return [k * q * Math.cos(a), k * u, k * q * Math.sin(a)]; };

// Фигуры — из названия дисциплины: «нано» (наночастицы, дендример), «полимерные» (мицелла, цепь полимера),
// «лекарственные формы» (капсула с гранулами).
const SHAPES = {
  // наночастицы в растворе
  cloud: (n) => ({ mode: 'spin', p: fill(n, () => inBall(0.95)) }),
  // полимерная мицелла: плотное ядро с лекарством и «корона» из полимерных цепей
  micelle: (n) => {
    const m = 34, chains = [];
    for (let k = 0; k < m; k++) { const d = onSphere(k, m, 1); chains.push({ d, pv: perp(d), ph: R() * TAU }); }
    return { mode: 'spin', p: fill(n, (i) => {
      if (i % 10 < 3) return inBall(0.36);
      const c = chains[(R() * m) | 0], r = 0.38 + R() * 0.62, w = 0.085 * (r - 0.28);
      const s1 = Math.sin(r * 14 + c.ph) * w, s2 = Math.cos(r * 11 + c.ph) * w;
      return [c.d[0] * r + c.pv[0][0] * s1 + c.pv[1][0] * s2, c.d[1] * r + c.pv[0][1] * s1 + c.pv[1][1] * s2, c.d[2] * r + c.pv[0][2] * s1 + c.pv[1][2] * s2];
    }) };
  },
  // дендример: ядро и ветви, которые раздваиваются от поколения к поколению
  dendrimer: (n) => {
    const segs = [], tips = [];
    const grow = (p, d, len, g) => {
      const q = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len]; segs.push([p, q]);
      if (g === 0) { tips.push(q); return; }
      const pv = perp(d);
      for (let j = 0; j < 2; j++) { const a = j * Math.PI + g * 1.1; grow(q, norm([d[0] + 0.66 * (pv[0][0] * Math.cos(a) + pv[1][0] * Math.sin(a)), d[1] + 0.66 * (pv[0][1] * Math.cos(a) + pv[1][1] * Math.sin(a)), d[2] + 0.66 * (pv[0][2] * Math.cos(a) + pv[1][2] * Math.sin(a))]), len * 0.74, g - 1); }
    };
    [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].forEach((d) => grow([0, 0, 0], norm(d), 0.37, 3));
    return { mode: 'spin', p: fill(n, (i) => {
      if (i % 10 < 4) return near(tips[(R() * tips.length) | 0], 0.035);
      if (i % 10 === 4) return near([0, 0, 0], 0.06);
      const s = segs[(R() * segs.length) | 0]; return near(mix(s[0], s[1], R()), 0.008);
    }) };
  },
  // лекарственная форма: капсула; в нижней половине — гранулы с наночастицами
  capsule: (n) => {
    const tilt = -0.62, ct = Math.cos(tilt), st = Math.sin(tilt), rad = 0.36, hl = 0.52, grains = [];
    for (let k = 0; k < 16; k++) { const a = R() * TAU, r = Math.sqrt(R()) * rad * 0.62; grains.push([r * Math.cos(a), -0.06 - R() * (hl + 0.1), r * Math.sin(a)]); }
    const wall = (s) => { const r = Math.abs(s) <= hl ? rad : Math.sqrt(Math.max(0, rad * rad - (Math.abs(s) - hl) ** 2)), a = R() * TAU; return [r * Math.cos(a), s, r * Math.sin(a)]; };
    return { mode: 'sway', p: fill(n, (i) => {
      const k = i % 20; let v;
      if (k < 8) v = wall((R() * 2 - 1) * (hl + rad));              // вся оболочка
      else if (k < 11) v = wall(-R() * (hl + rad));                 // нижняя половина плотнее
      else if (k < 13) { const a = R() * TAU; v = [rad * 1.03 * Math.cos(a), gauss() * 0.008, rad * 1.03 * Math.sin(a)]; } // стык половинок
      else v = near(grains[(R() * grains.length) | 0], 0.05);       // гранулы
      return [v[0] * ct - v[1] * st, v[0] * st + v[1] * ct, v[2]];
    }) };
  },
  // цепь полимера: звенья-мономеры, соединённые связями
  chain: (n) => {
    const m = 21, beads = [];
    for (let k = 0; k < m; k++) { const u = (k / (m - 1)) * 2 - 1, a = u * Math.PI * 2.3; beads.push([u * 0.94, 0.33 * Math.sin(a) + 0.1 * u, 0.33 * Math.cos(a)]); }
    return { mode: 'sway', p: fill(n, (i) => {
      const k = (R() * (m - 1)) | 0;
      if (i % 10 < 6) return near(beads[R() < 0.5 ? k : k + 1], 0.042);
      return near(mix(beads[k], beads[k + 1], R()), 0.008);
    }) };
  },
  // нанопленка (вид преподавателя)
  wave: (n) => { const m = Math.ceil(Math.sqrt(n)); return { mode: 'spin', p: fill(n, (i) => { const x = ((i % m) / (m - 1)) * 2 - 1, z = (Math.floor(i / m) / (m - 1)) * 2 - 1; return [x * 0.95, 0.16 * Math.sin(3 * x) * Math.cos(3 * z), z * 0.95]; }) }; },
};

export function createParticles(canvas) {
  const ctx = canvas.getContext('2d');
  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const N = window.innerWidth < 720 ? 480 : 900;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), tgt = new Float32Array(N * 3);
  const start = new Float32Array(N), size = new Float32Array(N);
  for (let i = 0; i < N; i++) size[i] = 0.8 + R() * 1.5;
  let shape = '', mode = 'spin', color = '143,220,255', additive = true, strength = 1;
  let raf = 0, visible = true, settled = 0, placed = false;

  function theme() {
    const cs = getComputedStyle(document.documentElement);
    color = (cs.getPropertyValue('--pt') || '143,220,255').trim();
    additive = (cs.getPropertyValue('--pt-add') || '1').trim() === '1';
    strength = Number((cs.getPropertyValue('--pt-a') || '1').trim()) || 1;
    kick();
  }
  function setShape(name) {
    if (!SHAPES[name] || name === shape) return;
    shape = name;
    const s = SHAPES[name](N); tgt.set(s.p); mode = s.mode;
    const now = performance.now();
    for (let i = 0; i < N; i++) start[i] = now + R() * 380;
    if (!placed || reduce) { pos.set(tgt); placed = true; }
    settled = 0; kick();
  }
  function kick() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); }

  function frame(now) {
    raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const mob = w < 720;
    const cx = mob ? w - 92 : Math.min(w - 182, w / 2 + 366), cy = mob ? 152 : 212, rad = mob ? 80 : 134;
    const t = now / 1000;
    const ang = reduce ? 0.5 : mode === 'spin' ? t * 0.22 : Math.sin(t * 0.55) * 0.42;
    const tilt = mode === 'spin' ? 0.36 : 0.1;
    const ca = Math.cos(ang), sa = Math.sin(ang), cb = Math.cos(tilt), sb = Math.sin(tilt);
    let moving = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = additive ? 'lighter' : 'source-over';
    ctx.fillStyle = 'rgb(' + color + ')';
    const alphaK = (mob ? 0.6 : 1) * strength;
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (!reduce && now >= start[i]) {
        for (let a = 0; a < 3; a++) { const v = (vel[j + a] + (tgt[j + a] - pos[j + a]) * 0.05) * 0.84; vel[j + a] = v; pos[j + a] += v; if (v > 0.0006 || v < -0.0006) moving++; }
      } else if (!reduce) moving++;
      const x = pos[j], y = pos[j + 1], z = pos[j + 2];
      const x1 = x * ca + z * sa, z1 = -x * sa + z * ca;
      const y2 = y * cb - z1 * sb, z2 = y * sb + z1 * cb;
      const sc = 3.2 / (3.2 + z2);
      const s = size[i] * sc * (mob ? 0.85 : 1);
      ctx.globalAlpha = Math.max(0.08, Math.min(1, (0.62 - z2 * 0.38) * alphaK));
      if (s < 1.5) ctx.fillRect(cx + x1 * rad * sc, cy - y2 * rad * sc, s, s);
      else { ctx.beginPath(); ctx.arc(cx + x1 * rad * sc, cy - y2 * rad * sc, s * 0.6, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (reduce) return;
    settled = moving ? 0 : settled + 1;
    if (visible && !document.hidden) raf = requestAnimationFrame(frame); // медленное вращение идёт, пока фигура на экране
  }

  if ('IntersectionObserver' in window) new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) kick(); }).observe(canvas);
  document.addEventListener('visibilitychange', kick);
  window.addEventListener('resize', kick);
  theme();
  return { shape: setShape, theme };
}
