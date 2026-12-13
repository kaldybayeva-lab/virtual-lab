// Облако частиц рядом с заголовком страницы. При переходе между страницами частицы плавно
// перестраиваются из одной фигуры в другую: липосома → решётка → молекула → ракета.
// Без библиотек: обычный canvas 2D. При «уменьшении движения» фигура рисуется один раз, без анимации.

const TAU = Math.PI * 2;

/* ---------- фигуры: n точек в кубе примерно [-1, 1]³ ---------- */
function fill(n, fn) { const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const v = fn(i, n); p[i * 3] = v[0]; p[i * 3 + 1] = v[1]; p[i * 3 + 2] = v[2]; } return p; }
const R = Math.random;
const gauss = () => (R() + R() + R() - 1.5) / 1.5;
function onSphere(i, n, r) { const y = 1 - (2 * (i + 0.5)) / n; const q = Math.sqrt(1 - y * y); const a = i * 2.39996323; return [Math.cos(a) * q * r, y * r, Math.sin(a) * q * r]; }

const SHAPES = {
  // рассеянные наночастицы
  cloud: (n) => ({ mode: 'spin', p: fill(n, () => { const r = Math.cbrt(R()) * 0.95, u = R() * 2 - 1, a = R() * TAU, q = Math.sqrt(1 - u * u); return [r * q * Math.cos(a), r * u, r * q * Math.sin(a)]; }) }),
  // липосома: двойная оболочка и три «молекулы лекарства» внутри
  liposome: (n) => {
    const n1 = Math.floor(n * 0.55), n2 = Math.floor(n * 0.3);
    const core = [[0.18, 0.12, 0.05], [-0.2, -0.08, 0.14], [0.02, -0.22, -0.18]];
    return { mode: 'spin', p: fill(n, (i) => {
      if (i < n1) return onSphere(i, n1, 1);
      if (i < n1 + n2) return onSphere(i - n1, n2, 0.78);
      const c = core[i % 3]; return [c[0] + gauss() * 0.09, c[1] + gauss() * 0.09, c[2] + gauss() * 0.09];
    }) };
  },
  // кубическая решётка: «кирпичики» 0D → 3D
  lattice: (n) => {
    const node = [-0.75, -0.25, 0.25, 0.75];
    return { mode: 'spin', p: fill(n, (i) => {
      const v = [node[(R() * 4) | 0], node[(R() * 4) | 0], node[(R() * 4) | 0]];
      if (i % 10 < 3) return [v[0] + gauss() * 0.035, v[1] + gauss() * 0.035, v[2] + gauss() * 0.035]; // узлы
      v[(R() * 3) | 0] = R() * 1.5 - 0.75; return v;                                                   // рёбра
    }) };
  },
  // молекула: бензольное кольцо с двумя заместителями (мета-положение)
  molecule: (n) => {
    const rr = 0.5, at = [];
    for (let k = 0; k < 6; k++) { const a = Math.PI / 2 + (k * Math.PI) / 3; at.push([rr * Math.cos(a), rr * Math.sin(a)]); }
    const c = [at[0][0], at[0][1] + 0.36]; const o1 = [c[0] + 0.3, c[1] + 0.2], o2 = [c[0] - 0.3, c[1] + 0.2];
    const d = [Math.cos((210 * Math.PI) / 180), Math.sin((210 * Math.PI) / 180)];
    const nn = [at[2][0] + d[0] * 0.36, at[2][1] + d[1] * 0.36];
    const rot = (v, deg) => { const a = (deg * Math.PI) / 180; return [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)]; };
    const e1 = rot(d, 55), e2 = rot(d, -55);
    const o3 = [nn[0] + e1[0] * 0.28, nn[1] + e1[1] * 0.28], o4 = [nn[0] + e2[0] * 0.28, nn[1] + e2[1] * 0.28];
    const atoms = at.concat([c, o1, o2, nn, o3, o4]);
    const bonds = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [6, 7], [6, 8], [2, 9], [9, 10], [9, 11]];
    return { mode: 'sway', p: fill(n, (i) => {
      let x, y;
      if (i % 20 < 9) { const a = atoms[(R() * atoms.length) | 0]; x = a[0] + gauss() * 0.06; y = a[1] + gauss() * 0.06; return [x * 1.05 + 0.08, y * 1.05 - 0.2, gauss() * 0.06]; }
      const b = bonds[(R() * bonds.length) | 0], t = R(), p = atoms[b[0]], q = atoms[b[1]];
      x = p[0] + (q[0] - p[0]) * t; y = p[1] + (q[1] - p[1]) * t;
      return [x * 1.05 + 0.08 + gauss() * 0.012, y * 1.05 - 0.2 + gauss() * 0.012, gauss() * 0.02];
    }) };
  },
  // ракета «Наностартапа»: корпус, три стабилизатора и пламя
  rocket: (n) => {
    const tilt = (-38 * Math.PI) / 180, ct = Math.cos(tilt), st = Math.sin(tilt);
    const body = (s) => (s > 0.45 ? 0.26 * Math.sqrt(Math.max(0, 1 - ((s - 0.45) / 0.55) ** 2)) : s > -0.45 ? 0.26 : 0.26 - ((-0.45 - s) / 0.15) * 0.08);
    return { mode: 'sway', p: fill(n, (i) => {
      let x, y, z; const k = i % 20;
      if (k < 11) { const s = R() * 1.6 - 0.6, a = R() * TAU, r = body(s); x = r * Math.cos(a); y = s; z = r * Math.sin(a); }
      else if (k < 14) { const s = -0.75 + R() * 0.45, a = ((i % 3) * TAU) / 3, r = body(Math.max(s, -0.6)) + R() * 0.3 * (1 - (s + 0.75) / 0.45); x = r * Math.cos(a); y = s; z = r * Math.sin(a); }
      else { const u = R(), s = -0.62 - u * 1.0, r = 0.17 * (1 - u) * Math.sqrt(R()), a = R() * TAU; x = r * Math.cos(a) + gauss() * 0.02; y = s; z = r * Math.sin(a); }
      y = y * 0.74 + 0.22; x *= 0.74; z *= 0.74;
      return [x * ct - y * st, x * st + y * ct, z];
    }) };
  },
  // волна-сетка (вид преподавателя)
  wave: (n) => { const m = Math.ceil(Math.sqrt(n)); return { mode: 'spin', p: fill(n, (i) => { const x = ((i % m) / (m - 1)) * 2 - 1, z = (Math.floor(i / m) / (m - 1)) * 2 - 1; return [x * 0.95, 0.16 * Math.sin(3 * x) * Math.cos(3 * z), z * 0.95]; }) }; },
};

export function createParticles(canvas) {
  const ctx = canvas.getContext('2d');
  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const N = window.innerWidth < 720 ? 420 : 780;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), tgt = new Float32Array(N * 3);
  const start = new Float32Array(N), size = new Float32Array(N);
  for (let i = 0; i < N; i++) size[i] = 0.7 + R() * 1.3;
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
    const cx = mob ? w - 78 : Math.min(w - 150, w / 2 + 378), cy = mob ? 146 : 182, rad = mob ? 66 : 104;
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
