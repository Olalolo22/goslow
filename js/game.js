// Runs jobs and decides what the city throws at you next.
import { rnd, rndi, chance, pick, weighted, dist, hypot, atan2, sin, cos, clamp, money, lerp, min, max, abs, wrap, PI } from './util.js';
import { places, route, routeLen, nearRoad, along, heading, edges, randomRoadSpot, sStart, sEnd, district, ground, ranks, longBridge } from './map.js';
import { Ped, LOOKS, WEAPONS } from './people.js'; import { HUSTLE, CHASE, CHAOS, AMBIENT } from './jobs.js'; import { STORY } from './story.js';

class Fail extends Error { }
export class Game {
  constructor(W, ui, save) { this.W = W; this.ui = ui; this.s = Object.assign({ story: 0, done: {}, played: 0 }, save); this.job = null; this.marks = []; this.offer = null; this.next = 22; this.recent = []; this.amb = []; this.nextAmb = 40; this.subs = []; this.fail = null; W.offers = [add => this.prompts(add)]; W.onDay = () => this.rent(); this.lastStory = -99; }
  // ---- what a job script can use
  obj(t) { this.objT = t; this.ui.objective(t); }
  say(who, t, d) { this.subs.push({ who, t, d: d || clamp(1.1 + t.length * .052, 1.8, 6) }); }
  *talk(lines) { for (const [w, t] of lines) this.say(w, t); while (this.subs.length || this.sub) yield; }
  mark(x, z, o = {}) { const m = { x, z, r: 1.6, gps: true, ...o }; this.marks.push(m); this.gpsT = 0; return m; }
  unmark(m) { if (m) this.marks = this.marks.filter(k => k !== m); else this.marks.length = 0; this.gpsT = 0; }
  timer(s, label) { this.time = s == null ? null : { t: s, label: label || '' }; }
  count(n, of, label) { this.tally = n == null ? null : { n, of, label }; }
  bar(v, label) { this.meter = v == null ? null : { v, label }; }
  need(ok, why) { if (!ok) throw new Fail(why); }
  *until(f, tick) { while (!f()) { tick && tick(); yield; } }
  *wait(s) { const t = this.W.time + s; while (this.W.time < t) yield; }
  *goto(x, z, o = {}) { const m = this.mark(x, z, o), W = this.W, R = o.r || 1.6; yield* this.until(() => { const T = W.me.car || W.me; if (o.v) { const inn = W.me.car === o.v; m.x = inn ? x : o.v.x; m.z = inn ? z : o.v.z; if (m.inn !== inn) { m.inn = inn; this.gpsT = 0; if (!inn) { this.back = this.objT; this.obj('Get back in the ' + o.v.T.name); } else if (this.back) { this.obj(this.back); this.back = null; } } if (!inn) return false; } const d = hypot(T.x - m.x, T.z - m.z); return d < R + (W.me.car ? 1.6 : .5) && (!o.car || (W.me.car && o.car(W.me.car))) && (!o.stop || (W.me.car ? W.me.car.speed() : 0) < 1.4) && (!o.foot || !W.me.car) && (!o.calm || !W.police.stars); }, o.tick); this.unmark(m); this.W.snd('mark', W.me, .7); }
  car(type, x, z, h, o = {}) { for (const v of this.W.vehicles) if (v !== this.W.me.car && !v.keep && hypot(v.x - x, v.z - z) < v.T.L / 2 + 3.4) { this.W.traffic.leave(v); v.gone = true; } const v = this.W.addCar(type, x, z, h, o); v.keep = true; this.kit.push(v); return v; }
  ped(look, x, z, o = {}) { const p = this.W.addPed(x, z, look, { keep: true, ...o }); this.kit.push(p); return p; }
  foe(x, z, o = {}) { const p = this.ped(o.look || 'thug', x, z, { team: 'foe', hp: 62, state: 'fight', ...o }); if (o.wpn) p.setWeapon(o.wpn); p.acc = o.acc ?? .35; p.slowfire = o.slowfire ?? 1.5; return p; }
  gear(t, x, z, a) { const g = { t, x, z, a, y: 0 }; (this.W.gear = this.W.gear || []).push(g); this.gearK.push(g); return g; }
  *lose(text = 'Lose the Task Force') { const W = this.W; if (!W.police.stars) return; const o = this.objT; this.obj(text); yield* this.until(() => !W.police.stars); this.obj(o || ''); }
  spot(minD, maxD, from, ok) { const T = from || this.W.me.car || this.W.me, near = edges.filter(e => { if (e.bridge || (ok && !ok(e))) return false; const d = hypot((e.a.x + e.b.x) / 2 - T.x, (e.a.z + e.b.z) / 2 - T.z); return d > minD - 60 && d < maxD + 60; }); let best = null; for (let i = 0; i < 90 && near.length; i++) { const e = pick(near), d = chance(.5) ? 0 : 1, p = along(e, d, lerp(sStart(e, d) + 4, sEnd(e, d) - 4, Math.random()), e.hw + .95), q = hypot(p.x - T.x, p.z - T.z), s = { x: p.x, z: p.z, h: heading(e, d), e, d }; best = best || s; if (q > minD && q < maxD) return s; } return best || randomRoadSpot(Math.random); }
  // seconds a job should allow for a drive, allowing for traffic
  secs(ax, az, bx, bz, k = 1) { return (14 + routeLen(route(ax, az, bx, bz)) / 9.5) * k; }
  *scene(shots) { // letterboxed talk: [camera from, camera at, [[who, line]...]]
    const W = this.W, V = this.view; W.in.x = W.in.z = W.in.t = W.in.s = 0; W.in.b = 1; this.cut = true; this.ui.letterbox(true); this.skip = false; const g0 = W.me.god; W.me.god = true; try { for (const [f, a, lines, drift = [0, 0, 0]] of shots) { const t0 = W.time; if (V) V.cine = c => { const k = (W.time - t0); c.position.set(f[0] + drift[0] * k, f[1] + drift[1] * k, f[2] + drift[2] * k); c.lookAt(a[0], a[1], a[2]); c.fov = 42; c.updateProjectionMatrix(); }; for (const [w, t] of lines) this.say(w, t); if (!lines.length) yield* this.wait(1.6); while ((this.subs.length || this.sub) && !this.skip) yield; if (this.skip) break; } } finally { this.subs.length = 0; this.sub = null; this.ui.subtitle(null); if (V) V.cine = null; this.cut = false; this.ui.letterbox(false); W.me.god = g0; W.in.b = 0; }
  }

  // ---- running
  start(def, arg) { if (this.job) return; this.offer = null; this.ui.offer(null); this.kit = []; this.gearK = []; this.job = { def, it: def.run(this, this.W, arg), t: this.W.time, c0: this.W.cash }; this.recent.push(def.id); if (this.recent.length > 7) this.recent.shift(); this.ui.title(def.kind === 'story' ? `Part ${STORY.indexOf(def) + 1}` : { hustle: 'Hustle', chase: 'Chase', chaos: 'Chaos' }[def.kind], def.name); this.W.snd('start', this.W.me, .8); }
  end(ok, why) {
    const j = this.job, W = this.W; if (!j) return; try { j.it.return?.(); } catch { } this.job = null; this.unmark(); this.obj(''); this.timer(null); this.count(null); this.bar(null); this.subs.length = 0; this.sub = null; this.ui.subtitle(null); W.noheat = false; W.heatMul = 1; W.maxStars = 5; W.clockRate = 1; W.extraCops = 0; W.nobust = false; W.me.god = false; W.me.carry = null; W.me.dance = false; this.hot = null; for (const k of this.kit) { k.keep = false; if (k instanceof Ped) { if (k.team === 'foe' || k.team === 'ally') { k.team = 'civ'; } if (k.brain || k.state === 'fight' || k.state === 'follow') { k.brain = null; if (k.up && !k.car) { k.state = 'flee'; k.t = 6; k.threat = W.me; } } } else { k.ai = null; k.locked = false; k.hostile = false; k.god = false; } } for (const g of this.gearK) g.gone = true; if (W.gear) W.gear = W.gear.filter(g => !g.gone); this.kit = []; this.gearK = [];
    this.next = W.time + rnd(16, 30); if (ok) { this.s.played++; this.s.done[j.def.id] = (this.s.done[j.def.id] || 0) + 1; const got = W.cash - j.c0; if (j.def.kind === 'story' && STORY[this.s.story] === j.def) { this.s.story++; this.lastStory = W.time; } this.ui.result(true, j.def.pass || 'Money don enter', got > 0 ? money(got) : j.def.name); W.snd('win', W.me, 1); } else { this.ui.result(false, why || 'E no work', j.def.name); W.snd('lose', W.me, .9); this.retry = this.lastFail !== j.def.id && (j.def.kind === 'story' || chance(.4)) ? j.def : null; this.lastFail = j.def.id; if (this.retry) this.next = W.time + 3.5; } this.saveNow?.();
  }
  reset(why) { if (this.job) this.end(false, why); }
  update(dt) {
    const W = this.W; if (this.sub) { this.sub.d -= dt; if (this.sub.d <= 0) { this.sub = null; if (!this.subs.length) this.ui.subtitle(null); } } if (!this.sub && this.subs.length) { this.sub = this.subs.shift(); this.ui.subtitle(this.sub.who, this.sub.t); }
    if (this.time && !this.cut) { this.time.t -= dt; if (this.time.t <= 0) { this.time.t = 0; if (this.job && !this.time.soft) return this.end(false, 'Time don finish'); } }
    if (this.job) { if (W.busy) { this.end(false, W.me.state === 'dead' ? 'You don kpai' : 'Dem don catch you'); } else try { const r = this.job.it.next(dt); if (r.done) this.end(true); } catch (e) { if (e instanceof Fail) this.end(false, e.message); else { console.error('job', this.job.def.id, e); this.end(false, 'E no work'); } } }
    else if (!W.busy && !this.offer && W.time > this.next && !W.police.stars && W.me.up) this.call(this.retry || this.roll()); if (this.offer && (W.time > this.offer.till || W.police.stars > 1)) { this.offer = null; this.ui.offer(null); this.next = W.time + rnd(14, 26); }
    for (const a of this.amb) { try { const r = a.it.next(dt); if (r.done) a.end = true; } catch (e) { console.error('event', a.def.id, e); a.end = true; } } this.amb = this.amb.filter(a => !a.end); if (W.time > this.nextAmb && !this.cut) { this.nextAmb = W.time + rnd(45, 95); if (!this.job || this.job.def.kind !== 'story') this.happen(); }
    if (!(this.gpsT > W.time)) { this.gpsT = W.time + .8; const T = W.me.car || W.me, m = this.marks.find(m => m.gps && m.x != null) || this.pin; this.path = m ? route(T.x, T.z, m.x, m.z, { slow: true }) : null; if (this.path && this.path.length > 2) { const p = this.path; while (p.length > 2) { const a = p[1], b = p[2], q = p[0]; if (hypot(a.x - q.x, a.z - q.z) < 7) p.splice(0, 1); else break; } } if (this.pin && hypot(this.pin.x - T.x, this.pin.z - T.z) < 12) this.pin = null; }
  }
  // Pick the next thing at random, but keep the mix moving: whatever you have not seen lately is likelier.
  roll(kind) { const story = STORY[this.s.story]; const pool = [...HUSTLE, ...CHASE, ...CHAOS]; if (story) pool.push(story); const last = this.recent.map(id => pool.find(d => d.id === id)?.kind); return weighted(pool.filter(d => !kind || d.kind === kind), d => { let w = d.kind === 'story' ? (this.W.time - this.lastStory > 90 ? 4 : 1.6) : 1; const i = this.recent.lastIndexOf(d.id); if (i >= 0) w *= .06 * (this.recent.length - i); if (last[last.length - 1] === d.kind) w *= .25; if (d.when && !d.when(this.W, this)) w = 0; return w; }); }
  call(def) { this.retry = null; if (!def) return; this.offer = { def, till: this.W.time + 16 }; const [who, t] = pick(def.call); this.ui.offer({ who, t, kind: def.kind, name: def.name }); this.W.snd('phone', this.W.me, .8); }
  accept() { if (!this.offer || this.job) return; const d = this.offer.def; if (this.W.police.stars) { this.W.toast('Lose the Task Force first'); return; } this.start(d); } decline() { this.offer = null; this.ui.offer(null); this.next = this.W.time + rnd(10, 18); }
  surprise() { if (this.job || this.W.busy) return false; if (this.W.police.stars) this.W.police.clear(); this.start(this.roll()); return true; }
  happen(id) { const W = this.W, d = id ? AMBIENT.find(a => a.id === id) : weighted(AMBIENT, a => (a.id === this.lastAmb ? 0 : a.when && !a.when(W) ? 0 : a.w || 1)); if (!d || this.amb.length > 1) return; this.lastAmb = d.id; this.amb.push({ def: d, it: d.run(this, W) }); }
  prompts(add) { if (this.hot) this.hot(add); }
  rent() { const W = this.W; let n = 0; for (const id in W.own) n += places[id]?.inc || 0; if (n) { W.pay(n); W.toast('Your businesses paid ' + money(n)); } this.saveNow?.(); }
  buy(id) { const W = this.W, p = places[id]; if (!p || W.own[id]) return false; if (W.cash < p.buy) { W.toast('Your money no reach'); return false; } W.pay(-p.buy); W.own[id] = 1; W.snd('win', W.me, .8); this.ui.title('You own it now', p.name); this.saveNow?.(); return true; }
}
export { STORY };
