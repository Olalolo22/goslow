// Vehicle types and the arcade physics they share.
import { sin, cos, abs, min, max, hypot, clamp, lerp, exp, wrap, sign, circleBox, rnd, pick, chance, atan2, PI } from './util.js';
import { ground, solids, WATER } from './map.js';

const COL = { yellow: 0xf6b800, white: 0xeeece4, black: 0x1d1c1f, silver: 0xaeb4b8, red: 0xb3202a, blue: 0x24508c, green: 0x2e7d4f, gold: 0xc9a24b, wine: 0x5d1626, orange: 0xe2711d, teal: 0x1f7a7d, grey: 0x5c6166, sky: 0x6fa8c9 };
const CAR = [COL.white, COL.black, COL.silver, COL.silver, COL.red, COL.blue, COL.green, COL.gold, COL.wine, COL.grey, COL.sky, COL.teal];
// L length, W width, H height, m tonnes, top m/s, acc m/s², g grip, wb wheelbase
export const TYPES = {
  danfo: { name: 'Danfo', L: 4.7, W: 1.84, H: 2.15, m: 1.7, top: 27, acc: 6, g: 1.0, wb: 2.6, hp: 130, seats: 4, paint: [COL.yellow], val: 1800, horn: 'danfo', eng: 'van', w: .27 },
  keke: { name: 'Keke', L: 2.75, W: 1.32, H: 1.8, m: .55, top: 17, acc: 5.5, g: 1.0, wb: 1.9, hp: 70, seats: 3, paint: [COL.yellow, COL.yellow, COL.green, COL.orange], val: 600, horn: 'beep', eng: 'bike', w: .15 },
  okada: { name: 'Okada', L: 2.0, W: .62, H: 1.2, m: .3, top: 31, acc: 11, g: 1.25, wb: 1.35, hp: 80, seats: 2, paint: [COL.red, COL.black, COL.blue, COL.orange, COL.green], val: 500, horn: 'beep', eng: 'bike', bike: 1, w: .2 },
  saloon: { name: 'First Body', L: 4.55, W: 1.78, H: 1.44, m: 1.35, top: 38, acc: 8, g: 1.12, wb: 2.7, hp: 110, seats: 4, paint: CAR, val: 2600, horn: 'car', eng: 'car', w: .17 },
  hatch: { name: 'Tokunbo', L: 3.85, W: 1.66, H: 1.46, m: 1.05, top: 34, acc: 7.5, g: 1.12, wb: 2.4, hp: 95, seats: 4, paint: CAR, val: 1500, horn: 'car', eng: 'car', w: .11 },
  taxi: { name: 'Kabukabu', L: 4.55, W: 1.78, H: 1.44, m: 1.35, top: 35, acc: 7, g: 1.05, wb: 2.7, hp: 105, seats: 4, paint: [COL.yellow], val: 1400, horn: 'car', eng: 'car', body: 'saloon', w: .06 },
  jeep: { name: 'Big Man Jeep', L: 4.9, W: 1.98, H: 1.86, m: 2.2, top: 41, acc: 9, g: 1.08, wb: 2.85, hp: 170, seats: 4, paint: [COL.black, COL.black, COL.white, COL.wine, COL.silver, COL.gold], val: 7500, horn: 'big', eng: 'car', w: .08 },
  sport: { name: 'Detty December', L: 4.45, W: 1.92, H: 1.2, m: 1.4, top: 54, acc: 14, g: 1.35, wb: 2.6, hp: 100, seats: 2, paint: [COL.red, COL.orange, COL.white, 0x7a28c9, 0x12a37f], val: 16000, horn: 'big', eng: 'sport', w: .02 },
  pickup: { name: 'Hustler', L: 5.1, W: 1.86, H: 1.8, m: 1.9, top: 37, acc: 8, g: 1.05, wb: 3.1, hp: 150, seats: 2, paint: CAR, val: 3200, horn: 'car', eng: 'van', w: .05 },
  bus: { name: 'Molue', L: 9.2, W: 2.4, H: 3, m: 7, top: 24, acc: 4, g: .95, wb: 5.2, hp: 320, seats: 6, paint: [COL.yellow, COL.yellow, 0x2a6fb0, 0xb3202a], val: 5200, horn: 'truck', eng: 'truck', w: .035 },
  tanker: { name: 'Tanker', L: 10.4, W: 2.45, H: 3.2, m: 12, top: 21, acc: 3.2, g: .9, wb: 6, hp: 240, seats: 2, paint: [COL.white, 0x2e7d4f, 0xd9531e], val: 9000, horn: 'truck', eng: 'truck', boom: 2.2, w: .012 },
  police: { name: 'Task Force Hilux', L: 5.1, W: 1.86, H: 1.95, m: 2.1, top: 41, acc: 10.5, g: 1.2, wb: 3.1, hp: 190, seats: 4, paint: [0x223b66], val: 0, horn: 'car', eng: 'van', body: 'pickup', cop: 1, w: 0 },
  copbike: { name: 'Task Force Bike', L: 2.0, W: .62, H: 1.2, m: .34, top: 35, acc: 12, g: 1.35, wb: 1.4, hp: 80, seats: 2, paint: [0xeeece4], val: 0, horn: 'beep', eng: 'bike', body: 'okada', bike: 1, cop: 1, w: 0 },
};
for (const k in TYPES) { const T = TYPES[k]; T.id = k; T.body = T.body || k; T.r = T.W / 2; const span = T.L - T.W, n = max(2, Math.ceil(span / (T.W * .8)) + 1); T.c = T.bike ? [-.62, 0, .62] : Array.from({ length: n }, (_, i) => -span / 2 + span * i / (n - 1)); if (T.bike) T.r = .33; T.I = T.m * (T.L * T.L + T.W * T.W) / 12; }

let uid = 1; const o = {};
export class Vehicle {
  constructor(type, x, z, h = 0, opt = {}) {
    this.T = TYPES[type]; this.type = type; this.id = uid++; this.x = x; this.z = z; this.y = ground(x, z, opt.y == null ? 99 : opt.y + 1); this.h = h; this.vx = this.vz = this.vy = this.w = 0; this.steer = 0; this.hp = this.T.hp; this.paint = opt.paint ?? pick(this.T.paint); this.v = 0;
    this.mode = 'parked'; this.driver = null; this.ctl = { t: 0, s: 0, b: 0 }; this.spin = 0; this.lean = 0; this.pitch = 0; this.roll = 0; this.air = 0; this.fire = 0; this.slog = Math.floor(rnd(0, 16)); this.people = opt.people ?? 0; this.t = rnd(0, 9); this.look = Math.floor(rnd(0, 1e6)); this.temper = rnd();
  }
  get fx() { return sin(this.h); } get fz() { return cos(this.h); }
  speed() { return this.mode === 'rail' ? this.v : hypot(this.vx, this.vz); }
  fwd() { return this.mode === 'rail' ? this.v : this.vx * sin(this.h) + this.vz * cos(this.h); }
  free() { if (this.mode === 'free') return; const v = this.mode === 'rail' ? this.v : 0; this.mode = 'free'; this.vx = this.fx * v; this.vz = this.fz * v; this.w = 0; this.off0 = 0; }
  push(ix, iz, px, pz) { const rx = px - this.x, rz = pz - this.z; this.vx += ix / this.T.m; this.vz += iz / this.T.m; this.w = clamp(this.w + (rz * ix - rx * iz) / this.T.I, -6, 6); }
  pv(px, pz) { return [this.vx + this.w * (pz - this.z), this.vz - this.w * (px - this.x)]; }

  // Free-body step. ctl.t throttle, ctl.s steer (+ is right), ctl.b handbrake.
  step(dt, W) {
    const T = this.T, up = this.up2 || 1, sh = sin(this.h), ch = cos(this.h), rx = -ch, rz = sh; let f = this.vx * sh + this.vz * ch, r = this.vx * rx + this.vz * rz; const g = ground(this.x, this.z, this.y + .6), dead = this.hp <= 0 || !this.driver, wet = W.rain > .3 ? .78 : 1;
    const t = dead ? 0 : this.ctl.t, hb = dead ? 0 : this.ctl.b; this.steer += (clamp(this.ctl.s, -1, 1) * (dead ? 0 : 1) - this.steer) * min(1, dt * (this.driver === 'player' ? T.bike ? 6.5 : 6 : T.bike ? 9 : 7));
    const ong = this.y <= g + .06; this.air = ong ? 0 : this.air + dt;
    if (ong) {
      const top = T.top * up * (this.sunk ? .1 : 1); let a = 0; if (t > 0) a = f < -.5 ? 16 : T.acc * up * t * max(0, 1 - (f / top) ** 2) * (f < 6 ? 1.15 : 1); else if (t < 0) a = f > .6 ? -15 * -t : f > -8 ? -T.acc * .7 * -t : 0; else a = -sign(f) * min(abs(f) / dt, dead ? 5 : 2.2);
      if (hb) a -= sign(f) * min(abs(f) / dt, 9); f += a * dt; f *= 1 - .02 * dt; const grip = T.g * 10 * wet * (hb ? .32 : 1); const dr = clamp(r * 14 * dt, -grip * dt, grip * dt); this.slip = abs(r); r -= abs(dr) > abs(r) ? r : dr; if (this.slip > 3) f *= 1 - .25 * dt;
      const k = clamp(abs(f) / 34, 0, 1), st = this.steer * lerp(T.bike ? .7 : .62, T.bike ? .085 : .075, Math.pow(k, .62)); let w = -f * Math.tan(st) / T.wb; const wl = T.g * wet * 12.5 / max(3, abs(f)); if (this.driver === 'player') { // you: the whole push of the thumb counts, from a nudge to the hardest turn the tyres allow
        const top = min(abs(f) * Math.tan(lerp(T.bike ? .7 : .62, T.bike ? .085 : .075, Math.pow(k, .62))) / T.wb, wl * (T.bike ? .88 : 1)); w = -sign(f) * this.steer * top + (this.ctl.a || 0); } w = clamp(w, -wl, wl) * (hb && abs(f) > 5 ? 1.7 : 1); this.w += (w - this.w) * min(1, dt * (hb ? 5 : 11));
      this.vx = sh * f + rx * r; this.vz = ch * f + rz * r; this.acc = a; this.spin += f * dt;
    } else { this.w *= 1 - .6 * dt; this.spin += f * dt * 1.2; }
    if (!ong || this.vy > 0) this.vy -= 21 * dt; else if (this.vy < 0) { if (this.vy < -7) { W.hurtVehicle(this, (-this.vy - 7) * 3, null); W.fx('dust', this.x, g, this.z, 6); W.snd('land', this, .6); } this.vy = 0; }
    this.h = wrap(this.h + this.w * dt); this.x += this.vx * dt; this.z += this.vz * dt; const g2 = ground(this.x, this.z, this.y + .6);
    if (ong && g2 > this.y) { const rise = (g2 - this.y) / max(dt, 1e-3); this.y = g2; this.vy = 0; this.rise = lerp(this.rise || 0, rise, .4); } else if (ong && g2 < this.y - .05) { if ((this.rise || 0) > 2 && this.rise * 1 > 0) { this.vy = min(this.rise * 1.22, 12); this.rise = 0; } this.y += this.vy * dt; if (this.vy <= 0 && this.y - g2 < .35) this.y = g2; } else { this.rise = (this.rise || 0) * .8; this.y += this.vy * dt; if (this.y < g2) this.y = g2; }
    if (this.y <= WATER + .05 && g2 <= WATER + .05) { if (!this.sunk) { this.sunk = .001; W.fx('splash', this.x, WATER, this.z, 26); W.snd('splash', this, 1); } this.sunk += dt; this.vx *= 1 - 2.4 * dt; this.vz *= 1 - 2.4 * dt; this.y = WATER - min(3.2, this.sunk * .8); if (this.sunk > 1.2 && this.driver) W.bail(this); }
    this.collide(W);
  }
  collide(W) { // buildings, walls, poles, stalls
    const T = this.T, sh = this.fx, ch = this.fz;
    for (const c of T.c) { const px = this.x + sh * c, pz = this.z + ch * c;
      for (const b of solids.at(px, pz)) {
        if (b.solid) { if (b.gone) continue; const dx = px - b.x, dz = pz - b.z, d = hypot(dx, dz), R = T.r + b.r; if (d >= R || abs(b.y - this.y) > 2) continue; const v = this.speed(); if (b.brk && (T.m > .45 || v > 6) && v > (b.t === 'pole' || b.t === 'lamp1' || b.t === 'lamp2' ? 9 : 1.2)) { W.smash(b, this); const heavy = b.t === 'pole' || b.t[0] === 'l' ? .28 : .06, k = 1 - heavy / max(.4, T.m); this.vx *= k; this.vz *= k; if (heavy > .1) W.hurtVehicle(this, v * .5, null); if (T.bike && heavy > .1) W.hardHit(this, v); continue; } const n = d || 1; this.bump(dx / n, dz / n, R - d, px - dx / n * T.r, pz - dz / n * T.r, W, b); continue; }
        if (b.h != null && this.y > b.h - .2) continue; if (b.y != null && this.y + 1 < b.y) continue;
        if (circleBox(px, pz, T.r, b, o)) this.bump(o.nx, o.nz, o.d, px - o.nx * T.r, pz - o.nz * T.r, W, b);
      } }
  }
  bump(nx, nz, d, px, pz, W) { this.x += nx * d; this.z += nz * d; const [ux, uz] = this.pv(px, pz), vn = ux * nx + uz * nz; if (vn >= 0) return; const rx = px - this.x, rz = pz - this.z, cr = rz * nx - rx * nz, K = 1 / this.T.m + cr * cr / this.T.I, J = -vn * 1.22 / K; this.push(nx * J, nz * J, px, pz); const tx = -nz, tz = nx, vt = ux * tx + uz * tz, Jt = clamp(-vt * .25 / K, -J * .25, J * .25); this.push(tx * Jt, tz * Jt, px, pz); const hit = -vn; if (hit > 3) { W.impact(this, hit, px, pz); if (this.T.bike && hit > 8) W.hardHit(this, hit); } }
}
// Two vehicles touching.
export function collidePair(a, b, W) {
  const R = a.T.L / 2 + b.T.L / 2 + .4; if (abs(a.x - b.x) > R || abs(a.z - b.z) > R || abs(a.y - b.y) > 2.2) return; let best = 0, nx = 0, nz = 0, cx = 0, cz = 0;
  for (const i of a.T.c) for (const j of b.T.c) { const ax = a.x + a.fx * i, az = a.z + a.fz * i, bx = b.x + b.fx * j, bz = b.z + b.fz * j, dx = ax - bx, dz = az - bz, d = hypot(dx, dz), D = a.T.r + b.T.r - d; if (D > best) { best = D; nx = dx / (d || 1); nz = dz / (d || 1); cx = bx + nx * b.T.r; cz = bz + nz * b.T.r; } }
  if (!best) return; const pb = a.T.bike && a.driver === 'player' ? a : b.T.bike && b.driver === 'player' ? b : null; // you on a bike: clip a corner and you scrape past it; ride square into something and you fall
  if (pb && pb.fwd() > 3) { const lx = pb.fz, lz = -pb.fx, q = nx * lx + nz * lz; if (abs(q) > .4 && abs(q) < .97) { const g = sign(q); nx = lx * g; nz = lz * g; best = min(best * 1.3, .3); if (!(W.time < pb.scr)) { pb.scr = W.time + .3; W.crash(a, b, 4.2, cx, cz); pb.vx *= .94; pb.vz *= .94; } } }
  const fb = b.mode === 'free', fa = a.mode === 'free'; const vel = v => (v.mode === 'free' ? v.pv(cx, cz) : [v.fx * v.v, v.fz * v.v]); const [ax, az] = vel(a), [bx, bz] = vel(b), vn = (ax - bx) * nx + (az - bz) * nz;
  if (vn < 0) { const hit = -vn, J0 = hit * min(a.T.m, b.T.m); if (!fb && J0 > (b.mode === 'parked' ? .5 : 2.1)) b.free(); if (!fa && J0 > 2.1) a.free(); }
  const ma = a.mode === 'free' ? 1 / a.T.m : 0, mb = b.mode === 'free' ? 1 / b.T.m : 0; if (!ma && !mb) return; const s = best / (ma + mb); a.x += nx * s * ma; a.z += nz * s * ma; b.x -= nx * s * mb; b.z -= nz * s * mb; if (vn >= 0) return;
  const cr = (v, k) => { if (!k) return 0; const q = (cz - v.z) * nx - (cx - v.x) * nz; return q * q / v.T.I; }; const K = ma + mb + cr(a, ma) + cr(b, mb), J = -vn * 1.25 / K; if (ma) a.push(nx * J, nz * J, cx, cz); if (mb) b.push(-nx * J, -nz * J, cx, cz);
  const hit = -vn; if (hit > 2) { W.crash(a, b, hit, cx, cz); const fall = v => v.T.bike && hit > (v === pb ? 9.5 : 7.5); if (fall(a) && b.T.m > .4) W.hardHit(a, hit); if (fall(b) && a.T.m > .4) W.hardHit(b, hit); }
}
export const paints = COL;
