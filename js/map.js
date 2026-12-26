// The city as plain data: land, roads, lanes, junctions, buildings, street furniture.
// Nothing here draws anything, so the whole game can also run without a screen.
import { rng, Grid, obb, boxHit, corners, inPoly, segDist, hypot, min, max, abs, clamp, lerp, atan2, wrap, PI, floor, ceil, sin, cos, sqrt, segBox, sign } from './util.js';

const R = rng(20261225);
export const WATER = -1.7;
export const BOUNDS = { x0: -520, x1: 520, z0: -760, z1: 800 };

export const LAND = [
  [[-455, -690], [-330, -712], [-120, -700], [60, -716], [230, -700], [395, -708], [440, -640], [432, -500], [446, -380], [420, -260], [414, -130], [330, -108], [210, -112], [120, -96], [20, -100], [-70, -108], [-190, -112], [-300, -104], [-420, -108], [-446, -230], [-462, -380], [-450, -540]],
  [[-372, 292], [-250, 280], [-120, 288], [-60, 274], [60, 272], [180, 284], [318, 280], [352, 360], [346, 480], [360, 600], [352, 742], [180, 770], [0, 764], [-180, 774], [-352, 740], [-366, 600], [-380, 440]],
];
export const onLand = (x, z) => inPoly(LAND[0], x, z) || inPoly(LAND[1], x, z);

// ---- districts
export const DISTRICTS = [
  { name: 'Danfo Park', kind: 'park', x: -325, z: -600, k: 1 }, { name: 'Face-Me Estate', kind: 'housing', x: -330, z: -440, k: 1 },
  { name: 'Oke Market', kind: 'market', x: -165, z: -350, k: 1 }, { name: 'Palmwine Way', kind: 'commercial', x: 45, z: -440, k: 1 },
  { name: 'Railside', kind: 'housing', x: -70, z: -600, k: 1 }, { name: 'Campus Side', kind: 'campus', x: 285, z: -590, k: 1 },
  { name: 'Generator Alley', kind: 'housing', x: 300, z: -370, k: 1 }, { name: 'Lagoon View', kind: 'waterfront', x: 170, z: -190, k: 1 },
  { name: 'Stiltside', kind: 'housing', x: -230, z: -170, k: 1.1 },
  { name: 'Marina Row', kind: 'cbd', x: 60, z: 380, k: 1 }, { name: 'Marina Row', kind: 'cbd', x: -80, z: 390, k: 1 }, { name: 'Big Gate Estate', kind: 'estate', x: -250, z: 480, k: 1 },
  { name: 'New Commerce', kind: 'commercial', x: -70, z: 560, k: 1 }, { name: 'The Reclaim', kind: 'reclaim', x: 220, z: 560, k: 1 }, { name: 'Last Beach', kind: 'beach', x: 0, z: 735, k: .5 }, { name: 'Last Beach', kind: 'beach', x: -220, z: 735, k: .5 }, { name: 'Last Beach', kind: 'beach', x: 220, z: 745, k: .5 },
];
export function district(x, z) {
  if (!onLand(x, z)) return z > -100 && z < 280 && x > -20 && x < 110 ? LONGBR : z > -100 && z < 280 && x < -290 ? OLDBR : LAGOON;
  let b = null, bd = 1e9; const isl = z > 100; for (const d of DISTRICTS) { if ((d.z > 100) !== isl) continue; const q = hypot(d.x - x, (d.z - z) * (d.kind === 'beach' ? 1.7 : 1)) / d.k * (d.kind === 'beach' && z < 700 ? 9 : 1); if (q < bd) { bd = q; b = d; } } return b;
}
const LONGBR = { name: 'The Long Bridge', kind: 'bridge' }, OLDBR = { name: 'Old Bridge', kind: 'bridge' }, LAGOON = { name: 'The Lagoon', kind: 'water' };

// ---- roads
export const nodes = [], edges = [];
const N = {};
const node = (id, x, z, y = 0) => (N[id] = nodes[nodes.push({ id: nodes.length, tag: id, x, z, y, e: [], turns: [] }) - 1]);
const MX = [[[-380, -640], [-255, -655], [-95, -640], [55, -650], [205, -632], [352, -640]], [[-400, -520], [-245, -535], [-105, -525], [50, -530], [215, -515], [372, -522]], [[-392, -400], [-262, -412], [-92, -405], [48, -408], [200, -398], [365, -402]], [[-375, -282], [-240, -290], [-98, -285], [52, -288], [212, -280], [350, -290]], [[-360, -168], [-235, -172], [-90, -165], [55, -162], [195, -170], [335, -175]]];
const IX = [[[-300, 335], [-155, 345], [-5, 338], [135, 345], [262, 338]], [[-310, 450], [-148, 455], [-8, 452], [140, 448], [280, 455]], [[-295, 562], [-155, 565], [-2, 560], [132, 566], [272, 560]], [[-285, 668], [-150, 672], [0, 668], [138, 670], [265, 665]]];
MX.forEach((r, i) => r.forEach((p, j) => node(`M${i}${j}`, p[0], p[1]))); IX.forEach((r, i) => r.forEach((p, j) => node(`I${i}${j}`, p[0], p[1])));
node('L1', 72, -58, 7); node('L2', 66, 60, 8.6); node('L3', 34, 180, 7.6); node('L4', 8, 262, 3.2); node('O1', -352, -60, 4.6); node('O2', -340, 85, 5.4); node('O3', -318, 235, 3.6);

const TYPE = { A: { hw: 8.6, sw: 3, off: [2.7, 6.4], v: 15 }, B: { hw: 5, sw: 2.8, off: [2.45], v: 11 } };
function edge(a, b, t, name, bridge) {
  a = N[a]; b = N[b]; const len = hypot(b.x - a.x, b.z - a.z), T = TYPE[t];
  const e = { id: edges.length, a, b, len, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, t, hw: T.hw, sw: bridge ? .9 : T.sw, off: T.off, n: T.off.length, v: bridge ? T.v + 4 : T.v, name, bridge: !!bridge, ta: 0, tb: 0, jam: [.2, .2], base: [.2, .2], cars: [[], []] };
  e.ang = atan2(e.dx, e.dz); edges.push(e); a.e.push(e); b.e.push(e); return e;
}
const SKIP = new Set(['M11-M21', 'M24-M25', 'M04-M14', 'M31-M41', 'I11-I21', 'I23-I33']);
const HN = ['Railway Line', 'Motor Park Road', 'Palmwine Way', 'Oke Road', 'Lagoon Road'], IN = ['Marina Row', 'Big Gate Road', 'Commerce Avenue', 'Beach Road'], VN = ['Old Bridge Road', 'Tailor Street', 'Oke Lane', 'Independence Expressway', 'Generator Alley', 'Campus Road'], JN = ['Old Bridge Road', 'Gate Close', 'Independence Expressway', 'Reclaim Drive', 'Seaside Road'];
for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) { const a = `M${i}${j}`; if (j < 5 && !SKIP.has(`${a}-M${i}${j + 1}`)) edge(a, `M${i}${j + 1}`, i === 2 ? 'A' : 'B', HN[i]); if (i < 4 && !SKIP.has(`${a}-M${i + 1}${j}`)) edge(a, `M${i + 1}${j}`, j === 3 ? 'A' : 'B', VN[j]); }
edge('M14', 'M25', 'B', 'Lecture Road');
for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const a = `I${i}${j}`; if (j < 4 && !SKIP.has(`${a}-I${i}${j + 1}`)) edge(a, `I${i}${j + 1}`, 'B', IN[i]); if (i < 3 && !SKIP.has(`${a}-I${i + 1}${j}`)) edge(a, `I${i + 1}${j}`, j === 2 ? 'A' : 'B', JN[j]); }
const LB = 'The Long Bridge', OB = 'Old Bridge';
export const longBridge = [edge('M43', 'L1', 'A', LB, 1), edge('L1', 'L2', 'A', LB, 1), edge('L2', 'L3', 'A', LB, 1), edge('L3', 'L4', 'A', LB, 1), edge('L4', 'I02', 'A', LB, 1)];
export const oldBridge = [edge('M40', 'O1', 'B', OB, 1), edge('O1', 'O2', 'B', OB, 1), edge('O2', 'O3', 'B', OB, 1), edge('O3', 'I00', 'B', OB, 1)];
for (const e of longBridge) e.base = [.92, .74]; for (const e of oldBridge) e.base = [.3, .28];
for (const e of edges) if (!e.bridge) e.base = e.t === 'A' ? [.4, .4] : [.14, .14];
for (const e of edges) { const d = district((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2); e.d = d; if (d.kind === 'market') e.base = [.5, .5]; if (d.kind === 'estate') e.base = [.05, .05]; e.jam = e.base.slice(); }

const outDir = (e, n) => (e.a === n ? [e.dx, e.dz] : [-e.dx, -e.dz]);
for (const n of nodes) {
  n.r = 0; const L = n.e.map(e => { const d = outDir(e, n); return { e, a: atan2(d[0], d[1]) }; }).sort((p, q) => p.a - q.a); n.sorted = L;
  L.forEach((p, i) => { let t = 1.2; if (L.length > 1) for (const q of [L[(i + 1) % L.length], L[(i + L.length - 1) % L.length]]) { const th = abs(wrap(q.a - p.a)); if (th < 2.75) t = max(t, (q.e.hw + p.e.hw * cos(th)) / sin(max(.5, th)) + 2.2); else t = max(t, 2.5); } t = min(t, 24); if (p.e.a === n) p.e.ta = t; else p.e.tb = t; n.r = max(n.r, t); });
  n.junction = L.length > 2; const a0 = L[0].a; for (const p of L) p.g = abs(sin(p.a - a0)) > .707 ? 1 : 0; n.phase = R() * 26;
}
export const E = i => edges[i];
export const heading = (e, d) => (d ? atan2(-e.dx, -e.dz) : e.ang);
// s runs along the direction of travel; off is metres right of the centre line.
export function along(e, d, s, off, o = {}) { const t = d ? e.len - s : s, sx = d ? -e.dx : e.dx, sz = d ? -e.dz : e.dz; o.x = e.a.x + e.dx * t - sz * off; o.z = e.a.z + e.dz * t + sx * off; o.y = lerp(e.a.y, e.b.y, t / e.len); return o; }
export const sStart = (e, d) => (d ? e.tb : e.ta), sEnd = (e, d) => e.len - (d ? e.ta : e.tb);
export const endNode = (e, d) => (d ? e.a : e.b), startNode = (e, d) => (d ? e.b : e.a);

// Every way through every junction, with the pairs that would collide marked.
for (const n of nodes) {
  for (const p of n.e) { const d = p.b === n ? 0 : 1; for (const q of n.e) { if (p === q) continue; const d2 = q.a === n ? 0 : 1; const turn = wrap(heading(q, d2) - heading(p, d)); const right = turn < -.5, left = turn > .5;
    for (let i = 0; i < p.n; i++) for (let j = 0; j < q.n; j++) {
      if (p.n > 1 && q.n > 1 && i !== j) continue; if (n.junction && p.n > 1 && ((right && i !== p.n - 1) || (left && i !== 0))) continue; if (n.junction && q.n > 1 && p.n === 1 && ((right && j !== q.n - 1) || (left && j !== 0))) continue;
      const A = along(p, d, sEnd(p, d), p.off[i]), B = along(q, d2, sStart(q, d2), q.off[j]), ha = heading(p, d), hb = heading(q, d2); const k = hypot(B.x - A.x, B.z - A.z) * (abs(turn) > .3 ? .48 : .4);
      const P1 = { x: A.x + sin(ha) * k, z: A.z + cos(ha) * k }, P2 = { x: B.x - sin(hb) * k, z: B.z - cos(hb) * k }, pts = []; let len = 0; for (let m = 0; m <= 8; m++) { const t = m / 8, u = 1 - t, x = u * u * u * A.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * B.x, z = u * u * u * A.z + 3 * u * u * t * P1.z + 3 * u * t * t * P2.z + t * t * t * B.z; if (m) len += hypot(x - pts[m - 1].x, z - pts[m - 1].z); pts.push({ x, z, l: len }); }
      n.turns.push({ n, id: n.turns.length, p, d, i, q, d2, j, pts, len: max(.1, len), turn, g: n.sorted.find(o => o.e === p).g, bad: new Set() });
    } } }
  for (const a of n.turns) for (const b of n.turns) if (a.id < b.id && a.p !== b.p) { let c = false; for (const u of a.pts) for (const v of b.pts) if (hypot(u.x - v.x, u.z - v.z) < 2.5) c = true; if (c) { a.bad.add(b.id); b.bad.add(a.id); } }
}
export const turnsFrom = (e, d, i) => endNode(e, d).turns.filter(t => t.p === e && t.d === d && (i == null || t.i === i));
export function turnAt(t, s, o = {}) { const P = t.pts; let i = 1; while (i < 8 && P[i].l < s) i++; const a = P[i - 1], b = P[i], k = clamp((s - a.l) / (b.l - a.l || 1), 0, 1); o.x = lerp(a.x, b.x, k); o.z = lerp(a.z, b.z, k); o.y = t.n.y; o.h = atan2(b.x - a.x, b.z - a.z); return o; }
export function green(n, g, time) { if (!n.junction) return true; const t = (time + n.phase) % 26; return g ? t > 13 && t < 24.4 : t < 11.4; }

const roadGrid = new Grid(40); for (const e of edges) roadGrid.add(e, min(e.a.x, e.b.x) - 14, min(e.a.z, e.b.z) - 14, max(e.a.x, e.b.x) + 14, max(e.a.z, e.b.z) + 14);
export function nearRoad(x, z, maxR = 60, ok) { let b = null, bd = maxR; for (let r = 40; r <= maxR + 40 && !b; r += 60) roadGrid.near(x, z, min(r, maxR), e => { if (ok && !ok(e)) return; const d = segDist(x, z, e.a.x, e.a.z, e.b.x, e.b.z); if (d < bd) { bd = d; b = e; } }); return b && { e: b, dist: bd, t: clamp((x - b.a.x) * b.dx + (z - b.a.z) * b.dz, 0, b.len) }; }
export const onRoad = (x, z, m = 0) => { let hit = null; for (const e of roadGrid.at(x, z)) if (segDist(x, z, e.a.x, e.a.z, e.b.x, e.b.z) < e.hw + m) { hit = e; break; } return hit; };

// ---- walkable heights: bridges, plank walkways, stunt ramps
export const decks = [], ramps = []; const deckGrid = new Grid(24);
export function ground(x, z, y = 99) {
  let g = onLandFast(x, z) ? 0 : WATER;
  for (const o of deckGrid.at(x, z)) {
    let h;
    if (o.e) { const e = o.e, t = (x - e.a.x) * e.dx + (z - e.a.z) * e.dz, u = abs((x - e.a.x) * e.dz - (z - e.a.z) * e.dx); if (t < -1.5 || t > e.len + 1.5 || u > e.hw + 1.2) continue; h = lerp(e.a.y, e.b.y, clamp(t / e.len, 0, 1)); }
    else { const dx = x - o.x, dz = z - o.z, u = dx * o.c - dz * o.s, v = dx * o.s + dz * o.c; if (abs(u) > o.hx || abs(v) > o.hz) continue; h = o.y1 == null ? o.y : lerp(o.y, o.y1, (v + o.hz) / (2 * o.hz)); }
    if (h > g && y > h - 1.6) g = h;
  } return g;
}
const LG = { w: 260, h: 390 }; const landMap = new Uint8Array(LG.w * LG.h); for (let j = 0; j < LG.h; j++) for (let i = 0; i < LG.w; i++) { const x = BOUNDS.x0 + (i + .5) * 4, z = BOUNDS.z0 + (j + .5) * 4; let c = 0; for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) c += onLand(x + a, z + b); landMap[j * LG.w + i] = c === 4 ? 1 : c ? 2 : 0; }
function onLandFast(x, z) { const i = floor((x - BOUNDS.x0) / 4), j = floor((z - BOUNDS.z0) / 4); if (i < 0 || j < 0 || i >= LG.w || j >= LG.h) return false; const v = landMap[j * LG.w + i]; return v === 2 ? onLand(x, z) : v === 1; }
for (const e of edges) if (e.bridge) deckGrid.add({ e }, min(e.a.x, e.b.x) - 11, min(e.a.z, e.b.z) - 11, max(e.a.x, e.b.x) + 11, max(e.a.z, e.b.z) + 11);
const addDeck = o => { const r = hypot(o.hx, o.hz); deckGrid.add(o, o.x - r, o.z - r, o.x + r, o.z + r); return o; };

// ---- solid things
export const solids = new Grid(16), buildings = [], walls = [], props = [], zones = [];
const putSolid = b => { const r = hypot(b.hx, b.hz); solids.add(b, b.x - r, b.z - r, b.x + r, b.z + r); return b; };
const wall = (x0, z0, x1, z1, h = 2.3, k = 'wall', y = 0) => { const l = hypot(x1 - x0, z1 - z0); if (l < .3) return; const b = putSolid(obb((x0 + x1) / 2, (z0 + z1) / 2, k === 'rail' ? .22 : .16, l / 2, atan2(x1 - x0, z1 - z0), { h: y + h, y, k, wall: 1 })); walls.push(b); return b; };
const prop = (t, x, z, a = 0, o) => { const p = { t, x, z, a, y: 0, ...o }; props.push(p); return p; };
for (const br of [longBridge, oldBridge]) for (const sd of [-1, 1]) { for (const e of br) { const n = max(1, ceil(e.len / 30)); for (let i = 0; i < n; i++) { const f = t => { const o = along(e, 0, t, sd * (e.hw + .75)); return o; }, a = f(e.len * i / n), b = f(e.len * (i + 1) / n); wall(a.x, a.z, b.x, b.z, .95 + abs(a.y - b.y), 'rail', min(a.y, b.y)); } } }

const roadClear = (b, m) => { for (const e of edges) { if (e.bridge && !(e === longBridge[0] || e === oldBridge[0] || e === longBridge[4] || e === oldBridge[3])) continue; const L = e.len / 2, r = obb((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2, e.hw + (e.bridge ? 3 : e.sw) + m, L + 1, e.ang); if (hypot(r.x - b.x, r.z - b.z) < L + 12 + hypot(b.hx, b.hz) && boxHit(b, r)) return false; } return true; };
const lots = new Grid(24);
const lotClearOf = (b, Z) => { let ok = true; lots.near(b.x, b.z, hypot(b.hx, b.hz), o => { if (o !== Z && boxHit(b, o, -.1)) { ok = false; return true; } }); return ok; }, lotClear = (b, m) => { let ok = true; lots.near(b.x, b.z, hypot(b.hx, b.hz) + m, o => { if (boxHit(b, o, m)) { ok = false; return true; } }); return ok; };
const addLot = b => { const r = hypot(b.hx, b.hz); lots.add(b, b.x - r, b.z - r, b.x + r, b.z + r); return b; };
const landClear = (b, m) => corners(b, m).every(c => onLand(c[0], c[1]));

// Open places, kept free of buildings.
const zone = (k, x, z, hx, hz, a = 0) => { const o = addLot(obb(x, z, hx, hz, a, { k })); zones.push(o); return o; };
export const PARK = zone('park', -321, -588, 47, 42, .06), MARKET = zone('market', -172, -347, 58, 44, -.02), PITCH = zone('pitch', 292, -578, 56, 40, .02);

// ---- named places. The door point is where the marker sits.
export const places = {};
const PL = [ // id, name, edge from-to, along 0..1, side (1 = right of a->b), width, depth, floors, look
  ['home', 'Your place', 'M10', 'M20', .3, 1, 13, 11, 2, { sign: 'home', tint: 0xf0c987 }], ['buka', "Mama Risi's Buka", 'M21', 'M22', .22, -1, 17, 11, 1, { sign: 'buka', tint: 0xe4572e }],
  ['garage', "Bisi Wires' Garage", 'M22', 'M23', .4, 1, 20, 13, 1, { sign: 'garage', tint: 0x2f8f9d, open: 1 }], ['spray1', 'Sharp Respray', 'M34', 'M35', .5, 1, 16, 12, 1, { sign: 'spray', tint: 0xd7263d, open: 1 }], ['spray2', 'Sharp Respray', 'I21', 'I22', .5, -1, 16, 12, 1, { sign: 'spray', tint: 0xd7263d, open: 1 }],
  ['clinic1', 'Mercy Clinic', 'M02', 'M03', .55, 1, 20, 13, 2, { sign: 'clinic', tint: 0xf4f4ee }], ['clinic2', 'Island Clinic', 'I11', 'I12', .5, 1, 20, 13, 3, { sign: 'clinic', tint: 0xf4f4ee }],
  ['police1', 'Task Force Post', 'M13', 'M14', .5, -1, 22, 14, 2, { sign: 'police', tint: 0x2c4a7c }], ['police2', 'Task Force HQ', 'I22', 'I23', .5, 1, 24, 16, 4, { sign: 'police', tint: 0x2c4a7c }],
  ['guns1', 'Back Market', 'M30', 'M31', .45, -1, 12, 10, 1, { sign: 'guns', tint: 0x5f5a4a }], ['guns2', 'Black Tide Marine', 'I32', 'I33', .45, 1, 14, 11, 1, { sign: 'guns', tint: 0x5f5a4a }],
  ['cloth', 'Agbada Republic', 'M22', 'M32', .5, -1, 14, 11, 2, { sign: 'cloth', tint: 0xb03a8c }], ['kiosk', 'POS & Cold Drinks', 'M12', 'M13', .3, 1, 11, 9, 1, { sign: 'pos', tint: 0x3aa655, buy: 6000, inc: 450 }], ['barber', 'Low Cut Barbers', 'M32', 'M33', .6, -1, 12, 10, 1, { sign: 'barber', tint: 0xf2b705, buy: 14000, inc: 1100 }],
  ['wash', 'Oke Car Wash', 'M23', 'M24', .55, -1, 20, 12, 1, { sign: 'wash', tint: 0x33a1fd, buy: 30000, inc: 2500, open: 1 }], ['fleet', 'Danfo Fleet Office', 'M00', 'M01', .5, 1, 16, 10, 2, { sign: 'fleet', tint: 0xf6b800, buy: 55000, inc: 4800 }],
  ['lounge', 'Lagoon Lounge', 'M43', 'M44', .5, -1, 20, 14, 3, { sign: 'lounge', tint: 0x7b2d8b, buy: 110000, inc: 9500 }], ['flats', 'Seaside Flats', 'I33', 'I34', .5, 1, 22, 15, 6, { sign: 'flats', tint: 0xf5e6c8, buy: 220000, inc: 19000 }],
  ['tower', 'Reclaim Tower One', 'I13', 'I14', .5, 1, 26, 24, 24, { sign: 'tower', tint: 0xbfd7e6, buy: 600000, inc: 52000, glass: 1 }], ['site', 'Reclaim Site Office', 'I23', 'I24', .5, 1, 16, 10, 1, { sign: 'site', tint: 0xf08a24 }],
];
for (const [id, name, a, b, t, side, w, d, f, o] of PL) {
  let e = edges.find(e => (e.a === N[a] && e.b === N[b])); if (!e) throw Error('no road for ' + id); let done = null;
  for (let k = 0; k < 24 && !done; k++) { const tt = clamp(t + (k % 2 ? 1 : -1) * ceil(k / 2) * .03, .12, .88) * e.len, off = side * (e.hw + e.sw + .5 + d / 2), p = along(e, 0, tt, off), B = obb(p.x, p.z, w / 2, d / 2, e.ang + (side > 0 ? PI / 2 : -PI / 2)); if (roadClear(B, 0) && lotClear(B, .3) && landClear(B, 1)) done = { B, tt }; }
  if (!done) throw Error('no room for ' + id); const { B, tt } = done, door = along(e, 0, tt, side * (e.hw + e.sw * .55)), kerb = along(e, 0, tt, side * (e.hw + .95));
  Object.assign(B, { h: f * 3.3 + .5, floors: f, kind: 'place', place: id, roof: f > 2 ? 'flat' : 'zinc', shop: true, seed: R.i(0, 1e6), ...o }); buildings.push(putSolid(addLot(B)));
  places[id] = { id, name, x: door.x, z: door.z, a: B.a, b: B, kerb: { x: kerb.x, z: kerb.z, h: heading(e, side > 0 ? 0 : 1) }, e, side, ...o };
}
// Chief Goldcoast's compound
export const MANSION = (() => { const e = edges.find(e => e.a === N.I10 && e.b === N.I11), c = along(e, 0, e.len * .5, -(e.hw + e.sw + 22)), Z = zone('mansion', c.x, c.z, 34, 20, e.ang - PI / 2 + PI); const at = (u, v) => [Z.x + u * Z.c + v * Z.s, Z.z - u * Z.s + v * Z.c]; const h = at(0, -5), B = obb(h[0], h[1], 14, 8, Z.a, { h: 10.4, floors: 3, kind: 'mansion', roof: 'hip', tint: 0xfff3da, seed: 7 }); buildings.push(putSolid(B)); const C = [[-34, -20], [34, -20], [34, 20], [5, 20], [-5, 20], [-34, 20]].map(p => at(...p)); wall(...C[0], ...C[1], 3); wall(...C[1], ...C[2], 3); wall(...C[2], ...C[3], 3); wall(...C[4], ...C[5], 3); wall(...C[5], ...C[0], 3); const g = at(0, 23), y = at(0, 12), k = at(14, 11); places.mansion = { id: 'mansion', name: "Chief Goldcoast's House", x: g[0], z: g[1], a: Z.a, yard: { x: y[0], z: y[1] }, park: { x: k[0], z: k[1], h: Z.a + PI / 2 } }; return Z; })();

// ---- buildings along every street, then infill behind them
const LOOK = {
  park: { w: [10, 16], d: [9, 13], f: [1, 3], g: [.3, 1.6], s: [.3, 1.4], shop: .6 }, housing: { w: [9, 16], d: [9, 14], f: [1, 3], g: [.3, 1.4], s: [.3, 1.4], shop: .4 }, market: { w: [8, 14], d: [9, 13], f: [2, 4], g: [0, .5], s: [.2, .8], shop: 1 },
  commercial: { w: [12, 20], d: [12, 17], f: [2, 6], g: [.2, 1.5], s: [.3, 2], shop: .9 }, waterfront: { w: [13, 20], d: [11, 15], f: [2, 5], g: [.8, 4], s: [.5, 2.5], shop: .5 }, campus: { w: [22, 36], d: [11, 15], f: [2, 4], g: [5, 12], s: [4, 8], shop: 0 },
  cbd: { w: [18, 27], d: [17, 25], f: [7, 21], g: [1, 5], s: [1, 3], shop: .7, glass: .5 }, estate: { w: [17, 23], d: [13, 17], f: [2, 3], g: [5, 8], s: [5, 6], shop: 0, wall: 1 }, reclaim: { w: [20, 28], d: [20, 26], f: [10, 27], g: [12, 26], s: [4, 8], shop: .3, glass: .85 }, beach: { w: [9, 13], d: [8, 10], f: [1, 2], g: [8, 22], s: [1, 3], shop: .8 },
};
const WARM = [0xf3e3c3, 0xe9c98f, 0xf0b67f, 0xd98c5f, 0xe8a598, 0xc9d8b6, 0xa8c9c0, 0xb8cfe0, 0xf7ecd9, 0xd9b36c, 0xe6d3b1, 0xcf7f56, 0x9fbfa8, 0xf2d16b, 0xdcb8c4], COOL = [0xe9ecec, 0xd5dde0, 0xc7d3da, 0xf1ece2, 0xb9c9cf, 0xe2d8c8];
const PC = { housing: WARM, market: WARM, park: WARM, commercial: [...WARM, ...COOL], waterfront: WARM, campus: [0xf1e3c6, 0xe4c79c, 0xeadfcb], cbd: COOL, estate: [0xfff6e6, 0xf6ead2, 0xefe3dc, 0xe8eee8], reclaim: COOL, beach: [0x57b8c9, 0xf2b84b, 0xe9724c, 0xf3e3c3] };
for (const e of edges) { if (e.bridge) continue; for (const side of [1, -1]) {
  let s = e.ta + 2; const end = e.len - e.tb - 2;
  while (s < end - 7) { const mid = along(e, 0, s, side * (e.hw + 12)), D = district(mid.x, mid.z), K = LOOK[D.kind] || LOOK.housing; let w = R.r(...K.w); const g = R.r(...K.g), set = R.r(...K.s); if (s + w > end) w = end - s; if (w < 7) break; let ok = null;
    for (const k of [1, .8, .62]) { const d = max(7, R.r(...K.d) * k), p = along(e, 0, s + w / 2, side * (e.hw + e.sw + set + d / 2)), B = obb(p.x, p.z, w / 2, d / 2, e.ang + (side > 0 ? PI / 2 : -PI / 2)); if (roadClear(B, 0) && lotClear(B, .15) && landClear(B, 2)) { ok = B; break; } }
    if (!ok) { s += 4; continue; }
    if (R() < (D.kind === 'reclaim' ? .25 : D.kind === 'beach' ? .4 : .045)) { ok.k = 'plot'; zones.push(addLot(ok)); s += w + g; continue; }
    let f = R.i(...K.f); if (D.kind === 'commercial' && R() < .12) f += 3; const roof = f <= 2 && D.kind !== 'cbd' && D.kind !== 'campus' ? (D.kind === 'estate' ? 'hip' : R() < .85 ? 'zinc' : 'flat') : f === 3 && R() < .45 && D.kind !== 'cbd' ? (D.kind === 'estate' ? 'hip' : 'zinc') : 'flat';
    Object.assign(ok, { floors: f, h: f * 3.3 + .5, kind: D.kind, roof, shop: R() < K.shop, glass: R() < (K.glass || 0), tint: R.pick(PC[D.kind] || WARM), seed: R.i(0, 1e6), side, eid: e.id }); buildings.push(putSolid(addLot(ok)));
    if (K.wall) { const c = corners(obb(ok.x, ok.z, ok.hx + g / 2 - .1, ok.hz, ok.a)), f0 = set - .4, q = ([x, z], m) => [x + ok.s * m, z + ok.c * m]; const A = q(c[3], f0), B = q(c[2], f0), M = (k) => [lerp(A[0], B[0], k), lerp(A[1], B[1], k)]; wall(...A, ...M(.6), 2.2); wall(...M(.82), ...B, 2.2); wall(...c[0], ...A, 2.2); }
    s += w + g;
  } } }
for (let i = 0; i < 5200; i++) { // infill
  const L = R() < .55 ? 0 : 1, x = R.r(-440, 440), z = L ? R.r(285, 700) : R.r(-705, -110), D = district(x, z); if (!LOOK[D.kind] || D.kind === 'beach' || D.kind === 'reclaim' || D.kind === 'campus') continue; if (!onLand(x, z)) continue; const nr = nearRoad(x, z, 80); if (!nr) continue; const big = D.kind === 'cbd', w = big ? R.r(12, 20) : R.r(6, 12), d = big ? R.r(12, 18) : R.r(6, 11), B = obb(x, z, w / 2, d / 2, nr.e.ang + R.i(0, 3) * PI / 2);
  if (!roadClear(B, 1.5) || !lotClear(B, 1.9) || !landClear(B, 4)) continue; const f = big ? R.i(3, 9) : R.i(1, D.kind === 'estate' ? 2 : 3); Object.assign(B, { floors: f, h: f * 3.3 + .4, kind: D.kind, roof: f < 3 ? (D.kind === 'estate' ? 'hip' : 'zinc') : 'flat', shop: false, tint: R.pick(PC[D.kind]), seed: R.i(0, 1e6), back: 1 }); buildings.push(putSolid(addLot(B)));
}

// ---- street furniture
const at = (Z, u, v) => ({ x: Z.x + u * Z.c + v * Z.s, z: Z.z - u * Z.s + v * Z.c }), clear = (x, z, r) => { let ok = !onRoad(x, z, .4); if (ok) lots.near(x, z, r + 1, o => { if (!zones.includes(o) && boxHit(obb(x, z, r, r, 0), o)) { ok = false; return true; } }); return ok; };
export const poles = [], signals = [];
for (const e of edges) {
  if (e.t === 'A') { const n = floor((e.len - e.ta - e.tb) / 32); for (let i = 0; i < n; i++) { const p = along(e, 0, e.ta + (i + .5) * (e.len - e.ta - e.tb) / n, 0); prop('lamp2', p.x, p.z, e.ang, { y: p.y, r: .22, brk: 1 }); } }
  else if (e.bridge) { const n = floor(e.len / 34); for (let i = 0; i < n; i++) { const sd = i % 2 ? 1 : -1, p = along(e, 0, (i + .5) * e.len / n, sd * (e.hw + .5)); prop('lamp1', p.x, p.z, e.ang + (sd > 0 ? -PI / 2 : PI / 2) + PI, { y: p.y, r: .2 }); } }
  else { const n = max(2, floor((e.len - e.ta - e.tb) / 30)), side = e.id % 2 ? 1 : -1, line = []; for (let i = 0; i <= n; i++) { const p = along(e, 0, e.ta + 1 + i * (e.len - e.ta - e.tb - 2) / n, side * (e.hw + .7)); prop('pole', p.x, p.z, e.ang + (side > 0 ? PI / 2 : -PI / 2), { r: .2, brk: 1 }); line.push(p); } poles.push(line);
    for (let i = 0; i < n; i++) { const p = along(e, 0, e.ta + 14 + i * 30, -side * (e.hw + .6)); if (e.ta + 14 + i * 30 < e.len - e.tb - 4) prop('lamp1', p.x, p.z, e.ang + (side > 0 ? -PI / 2 : PI / 2), { r: .2, brk: 1 }); } }
  if (e.bridge) continue;
  for (const side of [1, -1]) for (let s = e.ta + 5; s < e.len - e.tb - 5; s += R.r(5, 13)) { // pavements
    const o = side * (e.hw + R.r(1.6, 2.3)), p = along(e, 0, s, o), D = district(p.x, p.z).kind, q = R(), face = e.ang + (side > 0 ? -PI / 2 : PI / 2); let near = false; for (const id in places) if (hypot(places[id].x - p.x, places[id].z - p.z) < 8) near = true; if (near) continue;
    if (D === 'market') { if (q < .8) prop('stall', p.x, p.z, face, { r: .95, brk: 1, v: R.i(0, 5) }); }
    else if (D === 'housing' || D === 'park' || D === 'commercial' || D === 'waterfront') { if (q < .16) prop('stall', p.x, p.z, face, { r: .95, brk: 1, v: R.i(0, 5) }); else if (q < .24) prop('kiosk', p.x, p.z, face, { r: 1.05, brk: 1, v: R.i(0, 5) }); else if (q < .36) prop('chair', p.x, p.z, R.r(0, 6), { r: .3, brk: 1, v: R.i(0, 3) }); else if (q < .44) prop('bin', p.x, p.z, R.r(0, 6), { r: .32, brk: 1 }); else if (q < .5) prop('gen', p.x, p.z, face, { r: .45, brk: 1 }); else if (q < .56) prop('tyres', p.x, p.z, R.r(0, 6), { r: .5, brk: 1 }); else if (q < .62) prop('crate', p.x, p.z, R.r(0, 6), { r: .5, brk: 1 }); else if (q < .7) prop('tree', p.x, p.z, R.r(0, 6), { r: .3, s: R.r(.7, 1) }); }
    else if (D === 'cbd' || D === 'reclaim') { if (q < .3) prop('palm', p.x, p.z, R.r(0, 6), { r: .25, s: R.r(.9, 1.2) }); else if (q < .4) prop('bin', p.x, p.z, 0, { r: .32, brk: 1 }); }
    else if (D === 'estate') { if (q < .5) prop(R() < .5 ? 'palm' : 'tree', p.x, p.z, R.r(0, 6), { r: .28, s: R.r(.8, 1.15) }); }
    else if (D === 'campus' && q < .5) prop('tree', p.x, p.z, R.r(0, 6), { r: .3, s: R.r(1, 1.5) }); else if (D === 'beach' && q < .5) prop('palm', p.x, p.z, R.r(0, 6), { r: .25, s: R.r(.9, 1.3) });
  }
  if (e.len > 90 && R() < .75) { const side = R() < .5 ? 1 : -1, p = along(e, 0, e.len * R.r(.35, .65), side * (e.hw + 1.9)); prop('stop', p.x, p.z, e.ang + (side > 0 ? -PI / 2 : PI / 2), { r: .1 }); }
}
for (const n of nodes) if (n.junction) for (const p of n.sorted) { const e = p.e, d = e.a === n ? 1 : 0, q = along(e, d, sEnd(e, d) - .5, e.hw + .5); if (n.e.length > 2 && (e.t === 'A' || n.e.some(x => x.t === 'A'))) { prop('signal', q.x, q.z, heading(e, d) + PI, { r: .18, n, g: p.g }); } }
for (const [z, x, w] of [[-60, 98, 0], [250, -45, 0], [-445, 78, 1], [-560, -72, 1], [-330, 82, 1], [420, 26, 1], [600, -40, 1], [-420, -200, 1], [-250, 380, 1], [500, 330, 1], [-600, 78, 1], [-385, 130, 1]]) { const nr = nearRoad(x, z, 70); if (nr && w) { const s = (x - nr.e.a.x) * nr.e.dz - (z - nr.e.a.z) * nr.e.dx > 0 ? -1 : 1, p = along(nr.e, 0, clamp(nr.t, nr.e.ta + 6, nr.e.len - nr.e.tb - 6), s * (nr.e.hw + 1.5)); prop('board', p.x, p.z, nr.e.ang + (R() < .5 ? 0 : PI), { r: .3, v: R.i(0, 7) }); } }
for (let i = 0; i < 900; i++) { const x = R.r(-440, 440), z = R() < .5 ? R.r(-700, -115) : R.r(290, 765); if (!onLand(x, z) || !clear(x, z, 1.6) || onRoad(x, z, 4)) continue; const D = district(x, z).kind; if (R() < (D === 'market' || D === 'cbd' ? .2 : .75)) prop(D === 'beach' || D === 'reclaim' || R() < .35 ? 'palm' : 'tree', x, z, R.r(0, 6), { r: .3, s: R.r(.8, 1.4) }); }
for (let u = -50; u <= 50; u += 6.2) for (let v = -36; v <= 36; v += 7.4) { if (abs(u) < 4 || abs(v) < 3 || R() < .1) continue; const p = at(MARKET, u + R.r(-.8, .8), v + R.r(-.7, .7)); prop('stall', p.x, p.z, MARKET.a + (R() < .5 ? 0 : PI) + R.r(-.15, .15), { r: .95, brk: 1, v: R.i(0, 5) }); if (R() < .3) { const q = at(MARKET, u + 2.4, v + 1.5); prop(R() < .5 ? 'crate' : 'chair', q.x, q.z, R.r(0, 6), { r: .4, brk: 1, v: R.i(0, 3) }); } }
for (let i = 0; i < 26; i++) { const p = { x: R.r(-330, 330), z: R.r(712, 742) }; if (onLand(p.x, p.z)) prop(i % 3 ? 'parasol' : 'palm', p.x, p.z, R.r(0, 6), { r: .15, brk: i % 3 ? 1 : 0, v: R.i(0, 5), s: 1 }); }
// containers at the yard corners, a wrecked bus, the danfo ranks
export const ranks = []; for (let i = 0; i < 6; i++) for (const v of [-22, 0, 22]) { const p = at(PARK, -30 + i * 11, v); ranks.push({ x: p.x, z: p.z, h: PARK.a + PI / 2 * 0 + (v ? 0 : PI) }); }
for (const [u, v, a] of [[-40, 34, 0], [-33, 34, 0], [40, -34, 1.57], [18, 36, 1.5]]) { const p = at(PARK, u, v), b = putSolid(obb(p.x, p.z, 1.25, 3, PARK.a + a, { h: 2.6, kind: 'container', tint: R.pick([0xb23a2e, 0x2a6f97, 0x3f7d4e, 0xd08c2a]) })); buildings.push(b); b.box = 1; }
for (const o of zones) if (o.k === 'plot') { const D = district(o.x, o.z).kind; if (D === 'reclaim' && R() < .6) prop('crane', o.x, o.z, R.r(0, 6), { r: 1.2 }); for (let i = 0; i < 4; i++) { const p = at(o, R.r(-1, 1) * (o.hx - 1), R.r(-1, 1) * (o.hz - 1)); prop(R.pick(['crate', 'tyres', 'barrel', 'tree', 'crate']), p.x, p.z, R.r(0, 6), { r: .5, brk: 1, s: .8 }); } }
// Stiltside: planks and houses over the water
export const huts = []; { const walk = (x0, z0, x1, z1, w = 1.5) => { const o = obb((x0 + x1) / 2, (z0 + z1) / 2, w, hypot(x1 - x0, z1 - z0) / 2 + w, atan2(x1 - x0, z1 - z0), { y: .15 }); decks.push(addDeck(o)); }; walk(-205, -118, -200, -30); walk(-250, -62, -135, -58); walk(-235, -30, -130, -28); walk(-150, -112, -150, -60);
  for (const [x, z] of [[-222, -88], [-182, -84], [-240, -46], [-218, -45], [-180, -44], [-160, -43], [-140, -44], [-228, -14], [-206, -12], [-184, -13], [-160, -12], [-140, -13], [-166, -80], [-134, -78], [-262, -76]]) { const B = obb(x, z, R.r(3.4, 5), R.r(3, 4.2), R.r(-.08, .08), { h: 4, y: .15, kind: 'hut', floors: 1, roof: 'zinc', tint: R.pick([0x8c6b4f, 0xa9805a, 0x6f8f8a, 0xb0563a, 0x7a7f86]), seed: R.i(0, 1e6) }); huts.push(putSolid(B)); decks.push(addDeck(obb(x, z, B.hx + 1.1, B.hz + 1.1, B.a, { y: .15 }))); } }
export const boats = []; for (let i = 0; i < 16; i++) boats.push({ x: R.r(-280, -110), z: R.r(-105, 15), a: R.r(0, 6), v: R.i(0, 3) }); for (let i = 0; i < 10; i++) boats.push({ x: R.r(-440, 440), z: R.r(20, 240), a: R.r(0, 6), v: R.i(0, 3) });
// stunt ramps, each with a clear run-up and somewhere to land
for (const [x, z] of [[-60, -560], [-320, -350], [130, -240], [290, -560], [330, -470], [-215, 610], [200, 620], [60, 640], [-250, 735], [90, 738], [230, 735], [20, -590]]) { let best = null; for (let k = 0; k < 420 && !best; k++) { const px = x + R.r(-65, 65), pz = z + R.r(-50, 50), a = R.r(-PI, PI), B = obb(px, pz, 2, 3.4, a), run = obb(px - sin(a) * 20, pz - cos(a) * 20, 1.8, 17, a), land = obb(px + sin(a) * 17, pz + cos(a) * 17, 2, 13, a); if (!landClear(B, 3) || !landClear(run, 1) || !landClear(land, 1) || !roadClear(B, 1)) continue; let ok = true; for (const L of [B, run, land]) lots.near(L.x, L.z, hypot(L.hx, L.hz) + 1, o => { if (o.k !== 'pitch' && o.k !== 'park' && o.k !== 'plot' && boxHit(L, o, .4)) { ok = false; return true; } }); if (ok) for (const w of walls) for (const L of [B, run, land]) if (hypot(w.x - L.x, w.z - L.z) < 40 && boxHit(L, w, .3)) ok = false; if (ok) best = { B, run, land }; } if (best) { const o = { ...best.B, y: 0, y1: 1.75 }; ramps.push(addDeck(o)); addLot(best.B); for (let i = props.length; i--;) { const p = props[i], c = obb(p.x, p.z, .6, .6, 0); if (['signal', 'lamp2'].includes(p.t)) continue; if (boxHit(c, best.B, .5) || boxHit(c, best.run, 0) || boxHit(c, best.land, 0)) props.splice(i, 1); } } }
// Oke Market, filled in. Uses its own dice, so nothing else in the city moves.
{ const Q = rng(2611), Z = MARKET, put = (u, v) => at(Z, u, v), rows = [];
  for (const [side, half, off] of [[0, Z.hx, Z.hz], [1, Z.hz, Z.hx], [2, Z.hx, Z.hz], [3, Z.hz, Z.hx]]) { // lock-up shops, wherever the back of a building faces the market
    const a = Z.a + [PI, -PI / 2, 0, PI / 2][side], P = (t, d) => (side === 0 ? put(t, off - d) : side === 1 ? put(off - d, t) : side === 2 ? put(-t, -off + d) : put(-off + d, -t)), backed = t => { const q = P(t, -4.5), B = obb(q.x, q.z, 1.2, 4, a); return buildings.some(b => boxHit(B, b)); };
    for (let t = -half + 2.4; t < half - 5; ) { let n = 0; const m = Q.i(3, 5); while (n < m && t + (n + 1) * 3.2 < half - 2 && backed(t + (n + .5) * 3.2) && (t + (n + 1) * 3.2 < -5 || t + n * 3.2 > 5)) n++; if (n > 1) { const q = P(t + n * 1.6, 1.6), b = obb(q.x, q.z, n * 1.6, 1.4, a, { kind: 'lockup', floors: 1, h: 2.9, n, tint: Q.pick(WARM), seed: Q.i(1, 1e6) }); if (!onRoad(q.x, q.z, 3) && lotClearOf(b, Z)) rows.push(b); t += n * 3.2 + Q.r(2.4, 4.2); } else t += 2; } }
  for (const b of rows) { buildings.push(putSolid(b)); const B = obb(b.x + sin(b.a) * .9, b.z + cos(b.a) * .9, b.hx + .7, b.hz + 1.5, b.a); for (let i = props.length - 1; i >= 0; i--) { const p = props[i]; if (abs(p.x - b.x) < 14 && abs(p.z - b.z) < 14 && boxHit(obb(p.x, p.z, p.r || .4, p.r || .4, 0), B)) props.splice(i, 1); } }
  for (let u = -48.5; u <= 48; u += 6.2) for (let v = -32.3; v <= 34; v += 7.4) { if (abs(u) < 4.6 || abs(v) < 3.6 || hypot(u, v) < 13 || Q() < .16) continue; const p = put(u + Q.r(-.6, .6), v + Q.r(-.6, .6)); if (props.some(q => hypot(q.x - p.x, q.z - p.z) < 2.5) || rows.some(b => boxHit(obb(p.x, p.z, 1.8, 1.8, 0), b))) continue; prop('stall', p.x, p.z, Z.a + (Q() < .5 ? 0 : PI) + Q.r(-.2, .2), { r: .95, brk: 1, v: Q.i(0, 5) }); } }
for (const p of props) if (p.r) { p.solid = true; solids.add(p, p.x - p.r, p.z - p.r, p.x + p.r, p.z + p.r); }

// ---- finding the way
export function route(ax, az, bx, bz, opt = {}) { // shortest path over the road graph; `slow` weighs in the go-slow
  const A = nearRoad(ax, az, 200), B = nearRoad(bx, bz, 200); if (!A || !B) return []; const D = new Float32Array(nodes.length).fill(1e9), P = new Array(nodes.length).fill(null), done = new Uint8Array(nodes.length), cost = (e, d) => e.len * (opt.slow ? 1 + e.jam[d] * 3 : 1) * (e.closed && !opt.any ? 6 : 1);
  if (A.e === B.e) return [{ x: ax, z: az }, ...line(A.e, A.t, B.t), { x: bx, z: bz }];
  D[A.e.a.id] = A.t; D[A.e.b.id] = A.e.len - A.t; for (;;) { let u = -1, m = 1e9; for (let i = 0; i < D.length; i++) if (!done[i] && D[i] < m) { m = D[i]; u = i; } if (u < 0) break; done[u] = 1; const n = nodes[u]; for (const e of n.e) { const v = e.a === n ? e.b : e.a, c = m + cost(e, e.a === n ? 0 : 1); if (c < D[v.id]) { D[v.id] = c; P[v.id] = n; } } }
  let n = D[B.e.a.id] + B.t < D[B.e.b.id] + B.e.len - B.t ? B.e.a : B.e.b; const L = []; while (n) { L.unshift({ x: n.x, z: n.z, n }); n = P[n.id]; } const p0 = along(A.e, 0, A.t, 0), p1 = along(B.e, 0, B.t, 0); return [{ x: p0.x, z: p0.z }, ...L, { x: p1.x, z: p1.z }, { x: bx, z: bz }];
}
const line = (e, a, b) => [along(e, 0, a, 0), along(e, 0, b, 0)];
export const routeLen = L => { let s = 0; for (let i = 1; i < L.length; i++) s += hypot(L[i].x - L[i - 1].x, L[i].z - L[i - 1].z); return s; };
// Can a see b? Buildings block, low walls and props do not.
export function sees(ax, az, bx, bz) { const d = hypot(bx - ax, bz - az), n = ceil(d / 14); solids.q = (solids.q || 0) + 1; for (let i = 0; i <= n; i++) { const t = i / n; for (const o of solids.at(lerp(ax, bx, t), lerp(az, bz, t))) { if (o._s === solids.q || o.solid || (o.h || 0) - (o.y || 0) < 1.8) continue; o._s = solids.q; if (segBox(ax, az, bx, bz, o) >= 0) return false; } } return true; }
export const randomRoadSpot = (rand, ok) => { for (let i = 0; i < 80; i++) { const e = edges[floor(rand() * edges.length)]; if (e.bridge || (ok && !ok(e))) continue; const d = rand() < .5 ? 0 : 1, p = along(e, d, lerp(sStart(e, d) + 4, sEnd(e, d) - 4, rand()), e.hw + .95); return { x: p.x, z: p.z, h: heading(e, d), e, d }; } return null; };
