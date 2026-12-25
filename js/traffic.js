// The go-slow. Cars follow lanes, keep their distance, queue at junctions, and weave if they are bikes.
// Block a road and a real queue builds behind you.
import { sin, cos, abs, min, max, hypot, clamp, lerp, wrap, sqrt, rnd, chance, pick, weighted, damp, dampAng, dist, PI, segDist } from './util.js';
import { edges, nodes, along, turnAt, turnsFrom, endNode, sStart, sEnd, heading, green, district, nearRoad, ranks, randomRoadSpot, longBridge, places } from './map.js';
import { Vehicle, TYPES } from './vehicles.js';

const KINDS = Object.values(TYPES).filter(t => t.w); const tmp = {};
export class Traffic {
  constructor(W) { this.W = W; this.cap = 112; this.tick = 0; this.scan = 0; this.spots = []; }
  list(e, d) { return e.cars[d]; }
  // How bad is each road? Drifts with the hour, with random trouble, and with whatever you have done to it.
  jams(dt) {
    const W = this.W, hr = W.hour, am = Math.exp(-((hr - 8) ** 2) / 5), pm = Math.exp(-((hr - 18) ** 2) / 6), night = hr < 5 || hr > 22.5 ? .45 : 1;
    for (const e of edges) for (const d of [0, 1]) { const south = (e.dz * (d ? -1 : 1)) > .5; let t = e.base[d] * night; if (e.t === 'A') t += (south ? am : pm) * .35 + (am + pm) * .08; if (e.block && e.block[d] > W.time) t = max(t, .96); if (e.ease > W.time) t *= .25; t = clamp(t + (e.wob?.[d] || 0), .02, 1); e.jam[d] = damp(e.jam[d], t, .12, dt); }
    this.wt = (this.wt || 0) - dt; if (this.wt < 0) { this.wt = 14; for (const e of edges) { e.wob = e.wob || [0, 0]; for (const d of [0, 1]) e.wob[d] = clamp(e.wob[d] * .7 + rnd(-.16, .16), -.25, .3); } }
  }
  block(e, d, secs) { e.block = e.block || [0, 0]; for (const k of d == null ? [0, 1] : [d]) e.block[k] = max(e.block[k], this.W.time + secs); }
  choose(e, onBridge) { const D = e.d.kind; return weighted(KINDS, t => { let w = t.w; if (t.id === 'keke') w *= e.t === 'A' ? .12 : D === 'cbd' || D === 'estate' || D === 'reclaim' ? .2 : 1.5; if (t.id === 'danfo') w *= D === 'estate' ? .1 : D === 'reclaim' ? .4 : e.t === 'A' ? 1.3 : 1; if (t.id === 'jeep' || t.id === 'sport') w *= D === 'estate' || D === 'reclaim' || D === 'cbd' ? 3.2 : .7; if (t.L > 8) w *= e.t === 'A' ? 1.8 : .15; if (t.id === 'okada') w *= this.W.moreBikes ? 2 : 1; return w; }).id; }
  spawnRail(e, d, l, s, type) {
    const T = TYPES[type]; for (const c of e.cars[d]) if (abs(c.rail.s - s) < (c.T.L + T.L) / 2 + 1.6 && abs(c.rail.off - e.off[l]) < 2.6) return null;
    const p = along(e, d, s, e.off[l], tmp); for (const v of this.W.vehicles) if (v.mode !== 'rail' && hypot(v.x - p.x, v.z - p.z) < (v.T.L + T.L) / 2 + 1) return null;
    const v = new Vehicle(type, p.x, p.z, heading(e, d), { y: p.y }); v.mode = 'rail'; v.driver = 'ai'; const jit = T.bike ? 0 : rnd(-.18, .18); v.rail = { e, d, l, s, off: e.off[l] + jit, to: e.off[l] + jit, jit, turn: null, ts: 0, next: null, hold: false }; v.y = p.y; v.v = lerp(e.v, 1, e.jam[d]) * .8; v.temper = rnd(); v.people = type === 'danfo' || type === 'bus' ? 3 : chance(.3) ? 1 : 0; this.pickTurn(v); e.cars[d].push(v); this.W.vehicles.push(v); return v;
  }
  pickTurn(v) { const r = v.rail; let t = turnsFrom(r.e, r.d, r.l); if (!t.length) t = turnsFrom(r.e, r.d); r.next = v.plan ? (t.find(k => k.q === v.plan(r)) || pick(t)) : weighted(t, k => (abs(k.turn) < .5 ? 2 : 1) * (k.q.closed ? .02 : 1)); }
  // Keep the streets around you as full as they should be, packing the worst queues first.
  populate(px, pz, all) {
    const W = this.W, C = W.cam; let n = 0; const rail = []; for (const v of W.vehicles) if (v.mode === 'rail' && !v.gone) { n++; rail.push(v); }
    if (!all && n > this.cap - 8) for (const v of rail) { const dx = v.x - px, dz = v.z - pz, q = hypot(dx, dz); if (q > 125 && (v.x - C.x) * C.fx + (v.z - C.z) * C.fz < 0) { this.leave(v); v.gone = true; if (--n <= this.cap - 8) break; } }
    if (n >= this.cap) return; const L = []; for (const e of edges) { if (segDist(px, pz, e.a.x, e.a.z, e.b.x, e.b.z) > 205) continue; for (const d of [0, 1]) { const J = e.jam[d], want = this.dens(J) * (e.len - e.ta - e.tb) * e.n, have = e.cars[d].length; if (want - have > .5) L.push({ e, d, w: (want - have) * (J > .6 ? 3 : 1), c: 0 }); } } if (!L.length) return;
    for (let i = 0; i < (all ? 2600 : 34) && n < this.cap; i++) {
      const o = weighted(L, k => k.w), { e, d } = o, l = Math.floor(Math.random() * e.n), a = sStart(e, d) + 3, b = sEnd(e, d) - 5; if (b < a) continue; const s = rnd(a, b), p = along(e, d, s, e.off[l], tmp), q = hypot(p.x - px, p.z - pz), jam = e.jam[d] > .6; if (q > (jam ? 185 : 205) || q < (all ? 9 : 55)) continue; if (all && jam && q > 120 && i < 900) continue;
      if (!all && q < 150) { const dx = p.x - C.x, dz = p.z - C.z; if ((dx * C.fx + dz * C.fz) / (hypot(dx, dz) || 1) > .3) continue; }
      if (this.spawnRail(e, d, l, s, this.choose(e))) { n++; o.w -= jam ? 3 : 1; }
    }
  }
  dens(J) { return lerp(1 / 60, 1 / 7.4, Math.pow(J, 1.6)); }
  parked(px, pz) { // cars half on the pavement
    const W = this.W; for (const S of this.spots) { const q = hypot(S.x - px, S.z - pz); if (S.v && (S.v.gone || S.v.mode !== 'parked')) S.v = null, S.t = W.time + 90; if (!S.v && q < 190 && q > (W.time < 1 ? 5 : 90) && !(S.t > W.time)) { if (W.vehicles.some(v => hypot(v.x - S.x, v.z - S.z) < 5)) continue; const v = S.v = new Vehicle(S.type || this.choose(S.e || edges[0]), S.x, S.z, S.h); W.vehicles.push(v); } else if (S.v && q > 230) { S.v.gone = true; S.v = null; } }
  }
  init() { for (const r of ranks) this.spots.push({ ...r, type: chance(.8) ? 'danfo' : 'bus' }); for (let i = 0; i < 95; i++) { const s = randomRoadSpot(Math.random, e => e.d.kind !== 'market'); if (s && !this.spots.some(o => hypot(o.x - s.x, o.z - s.z) < 9) && !Object.values(places).some(p => hypot(p.x - s.x, p.z - s.z) < 14)) this.spots.push({ ...s, type: weighted(KINDS, t => (t.L > 8 ? 0 : t.w * (s.e.d.kind === 'estate' && (t.id === 'jeep' || t.id === 'sport') ? 8 : 1))).id }); } const m = places.mansion.park; this.spots.push({ ...m, type: 'jeep' }); }

  update(dt) {
    const W = this.W, T = W.time; for (const e of edges) { if (e.cars[0].length) e.cars[0].length = 0; if (e.cars[1].length) e.cars[1].length = 0; } this.block2 = this.block2 || []; const obs = this.block2; obs.length = 0;
    for (const v of W.vehicles) { if (v.gone) continue; if (v.mode === 'rail') { if (v.rail.turn) obs.push(v); else v.rail.e.cars[v.rail.d].push(v); } else obs.push(v); }
    for (const e of edges) for (const d of [0, 1]) if (e.cars[d].length > 1) e.cars[d].sort((a, b) => a.rail.s - b.rail.s);
    const folk = this.folk = []; for (const p of W.people) if (!p.car && p.onroad && p.state !== 'dead') folk.push(p); for (const c of W.cows || []) folk.push(c); for (const g of W.gear || []) if (!g.gone) folk.push(g);
    for (const e of edges) for (const d of [0, 1]) { const L = e.cars[d]; for (let i = 0; i < L.length; i++) this.drive(L[i], L, i, dt, obs, folk, T); } for (const v of obs) if (v.mode === 'rail') this.drive(v, null, 0, dt, obs, folk, T);
  }
  // Nearest thing in the way that is not queueing in a lane: wrecks, you, people, cars crossing.
  ahead(v, obs, folk, reach) {
    let g = 1e9, u = 0, who = null; const fx = v.fx, fz = v.fz, hl = v.T.L / 2, hw = v.T.W / 2; const test = (o, L, w, ov) => { const dx = o.x - v.x, dz = o.z - v.z; if (abs(dx) > reach + 8 || abs(dz) > reach + 8 || abs((o.y || 0) - v.y) > 2.5) return; const f = dx * fx + dz * fz, r = abs(-dx * fz + dz * fx); let ex = w, el = L; if (o.T) { const a = abs(sin(wrap(o.h - v.h))), b = abs(cos(wrap(o.h - v.h))); ex = (o.T.L * a + o.T.W * b) / 2; el = (o.T.L * b + o.T.W * a) / 2; } if (f < 0 || r > hw + ex + .12) return; const q = f - hl - el; if (q < g && q > -1.5) { g = q; u = ov; who = o; } };
    for (const o of obs) if (o !== v) { const s = o.mode === 'rail' ? o.v : hypot(o.vx, o.vz); if (o.mode === 'rail' && abs(wrap(o.h - v.h)) > 2.5) continue; test(o, 0, 0, s * max(0, cos(wrap((s > 1 && o.mode === 'free' ? Math.atan2(o.vx, o.vz) : o.h) - v.h)))); } for (const p of folk) test(p, p.ph != null && p.gx != null ? 1 : .35, p.hawk ? .12 : p.t === 'barrier' ? 1.2 : p.gx != null && p.v ? .7 : .45, 0); return { g, u, who };
  }
  drive(v, L, i, dt, obs, folk, time) {
    const W = this.W, r = v.rail, T = v.T, e = r.e, bike = T.bike, jam = e.jam[r.d]; let v0 = r.turn ? min(e.v, 7.5) : lerp(e.v, 1.5, Math.pow(jam, .7)) * (bike ? 1 + jam * 3 : 1) * (.88 + v.temper * .24); v0 = min(v0, T.top * .62); if (v.cruise) v0 = min(v.cruise, T.top * .8); if (v.panic > time) v0 = T.top * .6; if (W.rain > .4) v0 *= .85; if (v.halt > time) v0 = .01;
    let gap = 1e9, u = 0, who = null; const see = (g, s, w) => { if (g < gap) { gap = g; u = s; who = w; } };
    if (L) for (let k = i + 1; k < L.length; k++) { const c = L[k], g = c.rail.s - r.s - (c.T.L + T.L) / 2; if (g > 42) break; if (abs(c.rail.off - r.off) < (c.T.W + T.W) / 2 + (bike || c.T.bike ? .06 : .16) || (abs(c.rail.to - r.off) < (c.T.W + T.W) / 2 && g > -1)) { if (g > -T.L * .6) { see(max(.05, g), c.v, c); break; } } }
    const near = this.ahead(v, obs, folk, 24 + v.v); if (near.who) see(max(.05, near.g), near.u, near.who);
    if (!r.turn) { const end = sEnd(e, r.d), ds = end - r.s - T.L / 2, t = r.next, n = endNode(e, r.d);
      if (ds < 26 && t) { const Q = t.q.cars[t.d2]; let last = null; for (const c of Q) if (abs(c.rail.off - t.q.off[t.j]) < 1.7) { last = c; break; } const room = last ? last.rail.s - last.T.L / 2 - sStart(t.q, t.d2) : 99;
        if (!n.junction) { if (last) see(max(.05, ds + t.len + room), last.v, last); }
        else if (r.hold && v.wait > 4) { this.leave(v); v.wait = 0; see(max(.05, ds - .4), 0, null); }
        else if (!r.hold) { let go = ds < 9 && gap > ds + 1 && (green(n, t.g, time) || (bike && v.temper > .45 && ds < 3) || v.panic > time) && room > T.L + 1.2; if (go && n.act) for (const [k, c] of n.act) if (c > 0 && t.bad.has(k)) { go = false; break; } if (go) { r.hold = true; (n.act = n.act || new Map()).set(t.id, (n.act.get(t.id) || 0) + 1); } else see(max(.05, ds - .4), 0, null); } }
    } else { const t = r.turn, Q = t.q.cars[t.d2]; for (const c of Q) if (abs(c.rail.off - t.q.off[t.j]) < 1.7) { see(max(.05, t.len - r.ts + c.rail.s - sStart(t.q, t.d2) - (c.T.L + T.L) / 2), c.v, c); break; } }
    // follow the leader (intelligent driver model)
    const A = bike ? 4.5 : T.L > 8 ? 1.4 : 2.6, B = 4.5, s0 = bike ? .7 : 1.5, dv = v.v - u, S = s0 + max(0, v.v * .75 + v.v * dv / (2 * sqrt(A * B))); let a = A * (1 - (v.v / max(.05, v0)) ** 4 - (S / max(.12, gap)) ** 2); a = clamp(a, -13, A); if (gap < .35 && a > -6 && v.v > .1) a = -13; v.v = max(0, v.v + a * dt); v.acc = a; v.brake = a < -.8 || v.v < .3; if (gap < .12) v.v = 0;
    v.wait = v.v < .5 ? (v.wait || 0) + dt : max(0, (v.wait || 0) - dt * 3); if (v.wait > 3 && (who && (!who.T || who.mode !== 'rail')) && chance(dt * .35)) W.honk(v); else if (v.wait > 5 && chance(dt * .035)) W.honk(v);
    // lane changes, filtering and squeezing past
    if (!r.turn && !r.hold) { v.lc = (v.lc || rnd(0, 2)) - dt; const end = sEnd(e, r.d) - r.s; if (v.lc < 0) { v.lc = bike ? .35 : rnd(.8, 2.2); this.lateral(v, L, gap, u, who, end); } } const lim = bike ? 2.4 : 1.25, dOff = clamp(r.to - r.off, -lim * dt, lim * dt) * (v.v > .3 || bike ? 1 : .25) * min(1, .25 + v.v * .4); r.off += dOff; const slew = clamp((r.to - r.off) * .22, -.32, .32) * min(1, v.v / 3);
    const step = v.v * dt; v.spin += step;
    if (r.turn) { r.ts += step; if (r.ts >= r.turn.len) { const t = r.turn, over = r.ts - t.len; this.leave(v); r.e = t.q; r.d = t.d2; r.l = t.j; r.s = sStart(t.q, t.d2) + over; r.off = r.to = t.q.off[t.j] + r.lat; r.turn = null; this.pickTurn(v); if (W.onEdge) W.onEdge(v); } }
    else { r.s += step; if (r.s >= sEnd(e, r.d)) { const t = r.next; r.lat = clamp(r.off - e.off[t.i], -1.2, 1.2); r.turn = t; r.ts = r.s - sEnd(e, r.d); } }
    const ox = v.x, oz = v.z; if (r.turn) { const p = turnAt(r.turn, r.ts, tmp); v.x = p.x - cos(p.h) * r.lat; v.z = p.z + sin(p.h) * r.lat; v.y = p.y; v.hT = p.h; } else { const p = along(r.e, r.d, r.s, r.off, tmp); v.x = p.x; v.z = p.z; v.y = p.y; v.hT = heading(r.e, r.d) - slew; } const h0 = v.h; v.h = dampAng(v.h, v.hT, r.turn ? 12 : 7, dt); v.w = wrap(v.h - h0) / max(dt, 1e-3); v.steer = clamp(-v.w * 1.4, -1, 1); v.vx = (v.x - ox) / dt; v.vz = (v.z - oz) / dt;
  }
  lateral(v, L, gap, u, who, end) {
    const r = v.rail, e = r.e, T = v.T, home = e.off[r.l] + r.jit, edge = e.hw - T.W / 2 - .15; if (end < 13 && !T.bike) { r.to = clamp(home, -edge, edge); return; }
    const freeAt = (off, back, fwd) => { for (const c of L) { if (c === v) continue; const g = c.rail.s - r.s; if (g > -back - c.T.L / 2 && g < fwd + c.T.L / 2 && abs(c.rail.off - off) < (c.T.W + T.W) / 2 + .14) return false; } for (const o of this.block2) { if (o === v) continue; const dx = o.x - v.x, dz = o.z - v.z; if (abs(dx) + abs(dz) > 40) continue; const g = dx * v.fx + dz * v.fz, q = r.off - dx * v.fz + dz * v.fx; const a = abs(sin(wrap(o.h - v.h))), b = abs(cos(wrap(o.h - v.h))); if (g > -back && g < fwd + o.T.L / 2 && abs(q - off) < (o.T.L * a + o.T.W * b + T.W) / 2 + .2) return false; } return true; };
    if (T.bike) { const cand = e.n > 1 ? [home, (e.off[0] + e.off[1]) / 2, e.off[1] + 1.55, e.off[0] - 1.6] : [home, e.off[0] + 1.75, e.off[0] - 1.72, .5]; if (gap < 14 && u < 7) { let b = null, bs = -1; for (const c of cand) { if (abs(c) > edge) continue; let f = 0; for (const k of [4, 9, 16]) if (freeAt(c, 1.6, k)) f = k; f -= abs(c - r.off) * 1.1; if (f > bs) { bs = f; b = c; } } if (b != null) r.to = b; } else if (freeAt(home, 2, 10) && end < 40) r.to = home; return; }
    if (e.n > 1 && gap < 16 && u < v.v + 1 && end > 26 && chance(.4)) { const o = 1 - r.l; if (freeAt(e.off[o], T.L + 4, T.L + 6)) { r.l = o; r.to = e.off[o] + r.jit; this.pickTurn(v); return; } }
    if (who && (!who.T || who.mode !== 'rail') && gap < 9 && v.wait > 2.5 && u < 1) { for (const c of [home - 2.1, home + 1.2, home - 3.3, home - 4.6]) { if (abs(c) > edge) continue; if (c < T.W / 2 + .2) { let on = false; for (const q of e.cars[1 - r.d]) { const s = e.len - q.rail.s - r.s; if (s > -4 && s < 34) on = true; } if (on) continue; } if (freeAt(c, 2, 13)) { r.to = c; v.pass = this.W.time + 4; return; } } }
    if (!(v.pass > this.W.time) && abs(r.to - home) > .1 && freeAt(home, T.L, T.L)) r.to = home;
  }
  leave(v) { const r = v.rail; if (r && r.hold) { const t = r.turn || r.next, n = t.n, c = (n.act?.get(t.id) || 1) - 1; if (c > 0) n.act.set(t.id, c); else n.act?.delete(t.id); r.hold = false; } }
  derail(v) { if (v.mode === 'rail') this.leave(v); v.free(); }
  // A shunted driver tries to rejoin the flow.
  rejoin(v) { const nr = nearRoad(v.x, v.z, 14); if (!nr) return false; const e = nr.e, d = cos(wrap(v.h - heading(e, 0))) > 0 ? 0 : 1; if (abs(wrap(v.h - heading(e, d))) > .9) return false; const s = d ? e.len - nr.t : nr.t; if (s < sStart(e, d) || s > sEnd(e, d) - 6) return false; const dx = v.x - e.a.x, dz = v.z - e.a.z, right = (d ? -1 : 1) * (-dx * e.dz + dz * e.dx); if (right < -1 || right > e.hw + 1) return false; let l = 0; for (let i = 1; i < e.n; i++) if (abs(e.off[i] - right) < abs(e.off[l] - right)) l = i; for (const c of e.cars[d]) if (abs(c.rail.s - s) < (c.T.L + v.T.L) / 2 + .5 && abs(c.rail.off - right) < 2.2) return false; v.mode = 'rail'; v.v = max(0, v.fwd()); v.rail = { e, d, l, s, off: right, to: e.off[l], jit: 0, turn: null, ts: 0, next: null, hold: false }; this.pickTurn(v); return true; }
}
