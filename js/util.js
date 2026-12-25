// Small maths helpers shared by everything.
export const { sin, cos, abs, min, max, hypot, atan2, sqrt, floor, ceil, round, PI, sign, exp } = Math;
export const TAU = PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - exp(-k * dt));
export const wrap = a => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };
export const dampAng = (a, b, k, dt) => a + wrap(b - a) * (1 - exp(-k * dt));
export const dist = (a, b) => hypot(a.x - b.x, a.z - b.z);
export const dist2 = (a, b) => { const x = a.x - b.x, z = a.z - b.z; return x * x + z * z; };

// Seeded generator: the city must come out identical on every load.
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  f.i = (lo, hi) => floor(lo + (hi - lo + 1) * f());
  f.pick = l => l[floor(f() * l.length)];
  return f;
}
// Unseeded: what happens in the city is different every time.
export const rnd = (lo = 0, hi = 1) => lo + (hi - lo) * Math.random();
export const rndi = (lo, hi) => floor(lo + (hi - lo + 1) * Math.random());
export const pick = l => l[floor(Math.random() * l.length)];
export const chance = p => Math.random() < p;
export function weighted(list, w) { let t = 0; for (const e of list) t += max(0, w(e)); let r = Math.random() * t; for (const e of list) { r -= max(0, w(e)); if (r <= 0) return e; } return list[list.length - 1]; }

// Uniform grid for fast "what is near here" questions.
export class Grid {
  constructor(size) { this.s = size; this.m = new Map(); }
  key(i, j) { return (i + 2048) * 4096 + (j + 2048); }
  add(o, x0, z0, x1, z1) { const s = this.s; for (let i = floor(x0 / s); i <= floor(x1 / s); i++) for (let j = floor(z0 / s); j <= floor(z1 / s); j++) { const k = this.key(i, j); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(o); } }
  at(x, z) { return this.m.get(this.key(floor(x / this.s), floor(z / this.s))) || NONE; }
  near(x, z, r, fn) { const s = this.s; this.q = (this.q || 0) + 1; for (let i = floor((x - r) / s); i <= floor((x + r) / s); i++) for (let j = floor((z - r) / s); j <= floor((z + r) / s); j++) { const a = this.m.get(this.key(i, j)); if (a) for (const o of a) if (o._q !== this.q) { o._q = this.q; if (fn(o) === true) return true; } } return false; }
}
const NONE = [];

// Oriented boxes: {x,z,hx,hz,c,s} where (c,s) is the unit direction of the local z axis: (sin a, cos a).
export function obb(x, z, hx, hz, a, extra) { return { x, z, hx, hz, a, s: sin(a), c: cos(a), ...extra }; }
export const corners = (b, m = 0) => { const X = b.hx + m, Z = b.hz + m; return [[-X, -Z], [X, -Z], [X, Z], [-X, Z]].map(([u, v]) => [b.x + u * b.c + v * b.s, b.z - u * b.s + v * b.c]); };
export function boxHit(a, b, m = 0) { // separating axis test
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ux, uz] of [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]) {
    const ra = a.hx * abs(a.c * ux - a.s * uz) + a.hz * abs(a.s * ux + a.c * uz), rb = b.hx * abs(b.c * ux - b.s * uz) + b.hz * abs(b.s * ux + b.c * uz);
    if (abs(dx * ux + dz * uz) > ra + rb + m) return false;
  }
  return true;
}
// Circle against box. Returns push-out normal and depth in `out`, or false.
export function circleBox(px, pz, r, b, out) {
  const dx = px - b.x, dz = pz - b.z, u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c;
  const qu = clamp(u, -b.hx, b.hx), qv = clamp(v, -b.hz, b.hz); let nu = u - qu, nv = v - qv, d = nu * nu + nv * nv;
  if (d > r * r) return false;
  if (d > 1e-8) { d = sqrt(d); nu /= d; nv /= d; out.d = r - d; }
  else { const eu = b.hx - abs(u), ev = b.hz - abs(v); if (eu < ev) { nu = sign(u) || 1; nv = 0; out.d = eu + r; } else { nu = 0; nv = sign(v) || 1; out.d = ev + r; } }
  out.nx = nu * b.c + nv * b.s; out.nz = -nu * b.s + nv * b.c; return true;
}
// Does the segment p->q cross the box?
export function segBox(x0, z0, x1, z1, b) {
  const a0 = x0 - b.x, b0 = z0 - b.z, a1 = x1 - b.x, b1 = z1 - b.z;
  const u0 = a0 * b.c - b0 * b.s, v0 = a0 * b.s + b0 * b.c, du = a1 * b.c - b1 * b.s - u0, dv = a1 * b.s + b1 * b.c - v0; let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[u0, du, b.hx], [v0, dv, b.hz]]) { if (abs(d) < 1e-9) { if (abs(p) > h) return -1; } else { let a = (-h - p) / d, c = (h - p) / d; if (a > c) [a, c] = [c, a]; t0 = max(t0, a); t1 = min(t1, c); if (t0 > t1) return -1; } }
  return t0;
}
export function inPoly(p, x, z) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
export function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return hypot(px - ax - dx * t, pz - az - dz * t); }
export const money = n => '₦' + round(n).toLocaleString('en-NG');
