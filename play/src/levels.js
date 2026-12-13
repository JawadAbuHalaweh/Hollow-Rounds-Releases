// Seeded level generator: level n -> a theme, a layout of rooms joined by doors, windows the zombies climb through,
// furniture, lights, the buy stations, outdoor scenery, sky and weather. The same n always builds the same place.
// Every level also has its own recipe (themes.js LEVELS): a name, a layout archetype, the time of day / mood, weather,
// palette, landmarks, burning drums, floor dressing and scenery, so two neighbouring levels never look alike.
import * as THREE from 'three';
import { srand as R } from './util.js';
import {
  colliders, rooms, windows, doors, lamps, level, clearLevel, collectLights, addBox, finalizeLevel, wallLine, addGround, lamp,
  buildProps, buildNav, computeFlow, flowDist, setSky, setWeather, getM, levelRoot, addBlink, WT, WALL_H,
} from './world.js';
import { THEMES, SKIES, PROPS, LAMP_MOODS, placeProp, snowCap, fencePost, setFoliage, SCENERY } from './themes.js';
import { TEX } from './textures.js';

export const LEVEL_COUNT = 100;
export const themeOf = (n) => THEMES[Math.floor((n - 1) / 10) % THEMES.length];
const recipeOf = (n) => themeOf(n).levels?.[(n - 1) % 10] || null;
const DEFAULT_WB = ['carbine', 'hornet', 'warden', 'breacher'];

const SIDES = { N: { axis: 'x', out: [0, -1] }, S: { axis: 'x', out: [0, 1] }, W: { axis: 'z', out: [-1, 0] }, E: { axis: 'z', out: [1, 0] } };
const OPP = { N: 'S', S: 'N', W: 'E', E: 'W' };
const WIN_W = 1.6, DOOR_W = 2.0;
const half = (v) => Math.round(v * 2) / 2;
const ceilMats = new Map();
const ceilMat = (hex) => { let m = ceilMats.get(hex); if (!m) ceilMats.set(hex, (m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.95 }))); return m; };
let beamMat = null;
const tinted = new Map(); // wall surface recoloured for one level's palette (kept: a handful at most)
const wallMat = (name, tint) => { if (!tint) return getM(name); const k = name + '|' + tint; let m = tinted.get(k); if (!m) { m = getM(name).clone(); m.color.set(tint); tinted.set(k, m); } return m; };

// side geometry of a room: the fixed coordinate and the range along the wall
function sideLine(r, s) {
  if (s === 'N') return { fixed: r.minZ, a: r.minX, b: r.maxX };
  if (s === 'S') return { fixed: r.maxZ, a: r.minX, b: r.maxX };
  if (s === 'W') return { fixed: r.minX, a: r.minZ, b: r.maxZ };
  return { fixed: r.maxX, a: r.minZ, b: r.maxZ };
}
const at = (axis, fixed, c) => (axis === 'x' ? [c, fixed] : [fixed, c]);
const overlaps = (a, b, pad = 0) => a.minX < b.maxX + pad && a.maxX > b.minX - pad && a.minZ < b.maxZ + pad && a.maxZ > b.minZ - pad;
const rect = (x0, z0, x1, z1) => ({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) });
const rectC = (x, z, w, d) => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
const rectDist = (r, x, z) => Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));

function pickW(list, w = (x) => x[1]) { let tot = 0; for (const x of list) tot += w(x); let k = R.f(0, tot); for (const x of list) { k -= w(x); if (k <= 0) return x; } return list[list.length - 1]; }

// ---------- layout archetypes ----------
// rooms: [min, max] count; first: the start room's kind and size; kind(i): kind of the extra rooms (null = the theme's weights);
// sizeIn / sizeOut: [min, max] long side; thin: corridor-like rooms strung end to end; lastP: chance a room hangs off the newest one
const ARCH = {
  classic: { rooms: null, lastP: 0.55 },
  compact: { rooms: [3, 3], sizeIn: [9, 12], sizeOut: [12, 16], lastP: 0.4 },
  sprawl: { rooms: [4, 5], sizeIn: [10, 15], sizeOut: [16, 22], lastP: 0.3 },
  hall: { rooms: [2, 3], first: { kind: 'in', size: [20, 24], short: [15, 19] }, sizeIn: [9, 12], sizeOut: [12, 16], lastP: 0.2 },
  chain: { rooms: [4, 5], thin: [7, 9], long: [14, 20], lastP: 1 },
  cells: { rooms: [5, 5], kind: () => 'in', first: { kind: 'in', size: [9, 11] }, sizeIn: [7, 10], lastP: 0.5 },
  yard: { rooms: [3, 4], first: { kind: 'out', size: [22, 27], short: [17, 22] }, kind: () => 'out', sizeOut: [14, 20], lastP: 0.5 },
  court: { rooms: [3, 4], first: { kind: 'out', size: [22, 27], short: [18, 23] }, kind: () => 'in', sizeIn: [10, 14], lastP: 0 },
};
export const LAYOUTS = Object.keys(ARCH);

// a theme style with the level's palette swapped in (memoised so identical styles stay identical)
function restyler(V) {
  const memo = new Map(), pal = V?.pal || {};
  return (st) => {
    if (!V) return st; let s = memo.get(st); if (s) return s;
    s = { ...st };
    if (st.kind === 'in') { if (pal.in) s.wall = pal.in; if (pal.floor) s.floor = pal.floor; if (pal.ceil != null) s.ceil = pal.ceil; if (V.h) s.h = V.h; }
    else if (pal.out) s.wall = pal.out;
    memo.set(st, s); return s;
  };
}

// ---------- layout: rooms placed edge to edge ----------
function makeLayout(theme, n, A, restyle) {
  const k = (n - 1) % 10;
  const want = A.rooms ? R.i(A.rooms[0], A.rooms[1]) : k < 3 ? 3 : k < 7 ? R.i(3, 4) : 4;
  const ofKind = (kind) => { const l = theme.styles.filter((s) => s.kind === kind); return l.length ? l : theme.styles; };
  const style = (kind) => restyle(pickW(kind ? ofKind(kind) : theme.styles, (s) => s.wt ?? 1));
  const size = (st) => {
    const lim = st.kind === 'out' ? A.sizeOut : A.sizeIn;
    const [lo, hi] = lim || st.size || (st.kind === 'out' ? [16, 24] : [10, 16]); const L = R.i(lo, hi); const S = R.i(Math.max(7, Math.round(L * 0.6)), L);
    return R.chance(0.5) ? [L, S] : [S, L];
  };
  let st0, w0, d0;
  if (A.first) { st0 = style(A.first.kind); const L = R.i(...A.first.size), S = A.first.short ? R.i(...A.first.short) : R.i(Math.round(L * 0.75), L); [w0, d0] = R.chance(0.5) ? [L, S] : [S, L]; }
  else { st0 = theme.styles[0].kind === 'in' || R.chance(0.6) ? restyle(theme.styles[0]) : style(); [w0, d0] = A.thin ? [R.i(...A.thin) + 3, R.i(...A.long)] : size(st0); }
  const list = [{ id: 'r0', ...rect(-half(w0 / 2), -half(d0 / 2), -half(w0 / 2) + w0, -half(d0 / 2) + d0), style: st0, depth: 0 }];
  const edges = [];
  for (let i = 1; i < want; i++) {
    let ok = false;
    for (let tries = 0; tries < 60 && !ok; tries++) {
      const par = R.chance(A.lastP) ? list[list.length - 1] : R.pick(list), side = R.pick(['N', 'S', 'W', 'E']);
      const st = style(A.kind ? A.kind(i) : null); let w, d;
      if (A.thin) { const t = R.i(...A.thin), l = R.i(...A.long); [w, d] = SIDES[side].axis === 'x' ? [t, l] : [l, t]; } // runs away from its parent
      else [w, d] = size(st);
      const L = sideLine(par, side);
      const along = SIDES[side].axis === 'x' ? w : d; const lo = L.a - along + 4.5, hi = L.b - 4.5; if (hi < lo) continue;
      const a0 = Math.round(R.f(lo, hi));
      let r;
      if (side === 'N') r = rect(a0, par.minZ - d, a0 + w, par.minZ);
      else if (side === 'S') r = rect(a0, par.maxZ, a0 + w, par.maxZ + d);
      else if (side === 'W') r = rect(par.minX - w, a0, par.minX, a0 + d);
      else r = rect(par.maxX, a0, par.maxX + w, a0 + d);
      if (list.some((q) => overlaps(q, r, -0.01))) continue;
      const all = [...list, r]; const ext = Math.max(Math.max(...all.map((q) => q.maxX)) - Math.min(...all.map((q) => q.minX)), Math.max(...all.map((q) => q.maxZ)) - Math.min(...all.map((q) => q.minZ)));
      if (ext > 78) continue;
      const room = { id: 'r' + i, ...r, style: st, depth: par.depth + 1 }; list.push(room); edges.push({ a: par, b: room, side }); ok = true;
    }
    if (!ok) break;
  }
  return { list, edges };
}

// ---------- plan: walls, openings, props, lights and stations as plain data ----------
// lay: layout archetype name; V: the level recipe (or null); WB: the wall-buy weapon ids
function plan(theme, n, attempt, lay, V, WB) {
  R.seed(n * 7919 + attempt * 104729 + 17);
  const A = ARCH[lay] || ARCH.classic;
  const { list, edges } = makeLayout(theme, n, A, restyler(V));
  if (list.length < 2 || (A.rooms && lay !== 'classic' && list.length < A.rooms[0])) return null;
  for (const r of list) r.h = r.style.h ?? (r.style.kind === 'in' ? WALL_H : 2.8);
  const P = { rooms: list, lines: [], props: [], lamps: [], items: { wallBuys: [], perks: [], crate: null, forge: null, supplies: [] }, occ: [], wins: [], doors: [], fences: [], lay };
  const reserve = (r, room) => P.occ.push({ ...r, room });
  const free = (r) => !P.occ.some((o) => overlaps(o, r));

  // doors on the edges of the room tree, cost rising with depth
  const doorCost = (i) => Math.round((750 + i * 250 + Math.floor((n - 1) / 10) * 50) / 50) * 50;
  edges.forEach((e, i) => {
    const L = sideLine(e.a, e.side), M2 = sideLine(e.b, OPP[e.side]);
    const o0 = Math.max(L.a, M2.a), o1 = Math.min(L.b, M2.b);
    const c = half(R.f(o0 + 1.8, o1 - 1.8)); const axis = SIDES[e.side].axis; const [x, z] = at(axis, L.fixed, c);
    const d = { axis, fixed: L.fixed, c, x, z, id: 'd' + i, cost: doorCost(i), opens: e.b.id, a: e.a, b: e.b, out: SIDES[e.side].out };
    P.doors.push(d);
    reserve(rect(x - (axis === 'x' ? 1.6 : 2.8), z - (axis === 'z' ? 1.6 : 2.8), x + (axis === 'x' ? 1.6 : 2.8), z + (axis === 'z' ? 1.6 : 2.8)));
  });

  // every wall line: shared stretches are built once (by the lower room), outer stretches get windows
  const sharedWith = (r, s) => {
    const L = sideLine(r, s); const res = [];
    for (const q of list) { if (q === r) continue; const Q = sideLine(q, OPP[s]); if (Math.abs(Q.fixed - L.fixed) > 0.01) continue; const a = Math.max(L.a, Q.a), b = Math.min(L.b, Q.b); if (b - a > 0.01) res.push({ q, a, b }); }
    return res.sort((p, q) => p.a - q.a);
  };
  const continues = (r, s, end) => list.some((q) => q !== r && Math.abs(sideLine(q, s).fixed - sideLine(r, s).fixed) < 0.01 && Math.abs((end ? sideLine(q, s).a : sideLine(q, s).b) - (end ? sideLine(r, s).b : sideLine(r, s).a)) < 0.01);
  for (const r of list) for (const s of ['N', 'S', 'W', 'E']) {
    const L = sideLine(r, s), axis = SIDES[s].axis; const sh = sharedWith(r, s);
    let cur = L.a;
    const outer = (a, b) => { if (b - a < 0.05) return; P.lines.push({ room: r, side: s, axis, fixed: L.fixed, a, b, from: a - (a === L.a && !continues(r, s, false) ? WT / 2 : 0), to: b + (b === L.b && !continues(r, s, true) ? WT / 2 : 0), openings: [], h: r.h, wall: r.style.wall, outerWall: true }); };
    for (const x of sh) {
      outer(cur, x.a); cur = Math.max(cur, x.b);
      if (list.indexOf(x.q) > list.indexOf(r)) { // shared wall, built once
        const ln = { room: r, side: s, axis, fixed: L.fixed, a: x.a, b: x.b, from: x.a, to: x.b, openings: [], h: Math.max(r.h, x.q.h), wall: r.style.kind === 'in' ? r.style.wall : x.q.style.wall, outerWall: false };
        for (const d of P.doors) if (d.axis === axis && Math.abs(d.fixed - L.fixed) < 0.01 && d.c > x.a && d.c < x.b) ln.openings.push({ c: d.c, w: DOOR_W, k: 'door', id: d.id, cost: d.cost, opens: d.opens });
        P.lines.push(ln);
      }
    }
    outer(cur, L.b);
  }

  // windows: on outer walls only, with a clear run-up outside for the zombies
  const corridor = (x, z, out, axis) => { const [ox, oz] = out; const px = axis === 'x' ? 1 : 0, pz = axis === 'x' ? 0 : 1; return rect(x + ox * 0.3 - px * 3.6, z + oz * 0.3 - pz * 3.6, x + ox * 10.5 + px * 3.6, z + oz * 10.5 + pz * 3.6); };
  for (const r of list) {
    const want = list.length >= 5 ? R.i(1, 2) : R.i(2, 3); const cands = [];
    for (const ln of P.lines) {
      if (ln.room !== r || !ln.outerWall) continue; const out = SIDES[ln.side].out;
      for (let c = ln.a + 1.6; c <= ln.b - 1.6; c += 0.5) { const [x, z] = at(ln.axis, ln.fixed, c); const cor = corridor(x, z, out, ln.axis); if (list.some((q) => overlaps(q, cor))) continue; cands.push({ ln, c, x, z, out }); }
    }
    R.shuffle(cands); let got = 0;
    for (const w of cands) {
      if (got >= (r.depth === 0 ? Math.max(2, want) : want)) break;
      if (P.wins.some((o) => o.ln === w.ln && Math.abs(o.c - w.c) < 3.2)) continue;
      const [ox, oz] = w.out; const zone = rect(w.x - (w.ln.axis === 'x' ? 1.3 : 0), w.z - (w.ln.axis === 'z' ? 1.3 : 0), w.x - ox * 2.6 + (w.ln.axis === 'x' ? 1.3 : 0), w.z - oz * 2.6 + (w.ln.axis === 'z' ? 1.3 : 0));
      if (!free(zone)) continue;
      reserve(zone, r); w.ln.openings.push({ c: w.c, w: WIN_W, k: 'win', out: w.out, room: r.id }); P.wins.push({ ...w, room: r }); got++;
    }
    if (r.depth === 0 && got < 2) return null;
    if (got < 1) return null;
  }

  // player start
  const r0 = list[0]; P.spawn = { x: (r0.minX + r0.maxX) / 2, z: (r0.minZ + r0.maxZ) / 2 }; reserve(rectC(P.spawn.x, P.spawn.z, 3, 3), r0);

  // a free floor spot in room r for a w x d footprint kept `pad` clear all round
  const spot = (r, w, d, pad, m = 1.4) => {
    for (let t = 0; t < 40; t++) {
      if (r.maxX - r.minX < w + 2 * m || r.maxZ - r.minZ < d + 2 * m) return null;
      const x = R.f(r.minX + m + w / 2, r.maxX - m - w / 2), z = R.f(r.minZ + m + d / 2, r.maxZ - m - d / 2);
      if (free(rectC(x, z, w + pad * 2, d + pad * 2))) return { x, z };
    }
    return null;
  };
  const outs = list.filter((r) => r.style.kind === 'out');

  // lights
  for (const r of list) {
    const st = r.style, w = r.maxX - r.minX, d = r.maxZ - r.minZ;
    if (st.kind === 'in') {
      const nx = Math.max(1, Math.min(3, Math.round(w / 7.5))), nz = Math.max(1, Math.min(3, Math.round(d / 7.5)));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) P.lamps.push({ x: r.minX + (w * (i + 0.5)) / nx, z: r.minZ + (d * (j + 0.5)) / nz, o: { ...st.lamp, h: r.h }, room: r });
    } else {
      const n2 = w * d > 380 ? 3 : 2; let got = 0;
      for (let t = 0; t < 40 && got < n2; t++) {
        const s = R.pick(['N', 'S', 'W', 'E']), L = sideLine(r, s), c = R.f(L.a + 1.5, L.b - 1.5), out = SIDES[s].out; const [x0, z0] = at(SIDES[s].axis, L.fixed, c); const x = x0 - out[0] * 1.0, z = z0 - out[1] * 1.0;
        if (!free(rectC(x, z, 1.2, 1.2)) || P.lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 7)) continue;
        reserve(rectC(x, z, 1.0, 1.0), r); P.lamps.push({ x, z, o: { ...st.lamp }, room: r }); got++;
      }
      if (st.fire && !V?.fires) for (let t = 0; t < 30; t++) { const x = R.f(r.minX + 3, r.maxX - 3), z = R.f(r.minZ + 3, r.maxZ - 3); if (!free(rectC(x, z, 3.2, 3.2))) continue; reserve(rectC(x, z, 2.4, 2.4), r); P.lamps.push({ x, z, o: { kind: 'fire', color: 0xff8a3a, int: 24 }, room: r }); break; }
    }
  }
  // the recipe's campfires (yards only) and burning oil drums (anywhere)
  for (let i = 0; i < (V?.fires || 0) && outs.length; i++) { const r = outs[i % outs.length], p = spot(r, 2.4, 2.4, 0.5, 3); if (p) { reserve(rectC(p.x, p.z, 2.4, 2.4), r); P.lamps.push({ x: p.x, z: p.z, o: { kind: 'fire', color: 0xff8a3a, int: 24 }, room: r }); } }
  for (let i = 0; i < (V?.barrels || 0); i++) { const r = outs.length && i % 3 !== 2 ? outs[i % outs.length] : list[(i + 1) % list.length], p = spot(r, 0.9, 0.9, 0.7); if (p) { reserve(rectC(p.x, p.z, 0.9, 0.9), r); P.lamps.push({ x: p.x, z: p.z, o: { kind: 'barrel', color: 0xff8030, int: 16 }, room: r }); } }
  const flame = (o) => o.kind === 'fire' || o.kind === 'barrel';
  if (P.lamps.length > 11) { P.lamps.sort((a, b) => (flame(a.o) ? -1 : 0) - (flame(b.o) ? -1 : 0)); P.lamps.length = 11; }
  { const seen = new Set(); let sh = 0; for (const l of P.lamps) { l.o.shadow = !flame(l.o) && !seen.has(l.room) && sh < 4; if (l.o.shadow) { seen.add(l.room); sh++; } } }

  // buy stations against inside walls
  const slots = (r, depth, width) => { // spots on the inside of r's walls
    const res = [];
    for (const s of ['N', 'S', 'W', 'E']) {
      const L = sideLine(r, s), axis = SIDES[s].axis, out = SIDES[s].out, inX = -out[0], inZ = -out[1];
      const ops = P.lines.filter((ln) => ln.axis === axis && Math.abs(ln.fixed - L.fixed) < 0.01).flatMap((ln) => ln.openings);
      for (let c = L.a + width / 2 + 0.6; c <= L.b - width / 2 - 0.6; c += 0.5) {
        if (ops.some((o) => Math.abs(o.c - c) < o.w / 2 + width / 2 + 0.5)) continue;
        const [x, z] = at(axis, L.fixed, c); const fx = x + inX * WT / 2, fz = z + inZ * WT / 2;
        const zone = rect(fx - (axis === 'x' ? width / 2 + 0.2 : 0), fz - (axis === 'z' ? width / 2 + 0.2 : 0), fx + inX * (depth + 1.4) + (axis === 'x' ? width / 2 + 0.2 : 0), fz + inZ * (depth + 1.4) + (axis === 'z' ? width / 2 + 0.2 : 0));
        res.push({ x: fx, z: fz, face: [inX, inZ], zone });
      }
    }
    return R.shuffle(res);
  };
  const place = (r, depth, width, make) => { for (const s of slots(r, depth, width)) if (free(s.zone)) { reserve(s.zone, r); make(s); return true; } return false; };
  const order = [r0, ...list.slice(1)];
  const roomFor = (i) => order[Math.min(order.length - 1, i)];
  // preferred room first, then any other room with space
  const placeAny = (pref, depth, width, make) => { for (const r of [pref, ...order.filter((o) => o !== pref)]) if (place(r, depth, width, (s) => make(s, r))) return true; return false; };
  WB.forEach((id, i) => placeAny(roomFor(i % order.length), 0.05, 1.8, (s, r) => P.items.wallBuys.push({ id, x: s.x, z: s.z, face: s.face, room: r.id })));
  // big stations before the perks so they always find a wall
  placeAny(roomFor(1), 0.85, 1.9, (s, r) => { P.items.crate = { x: s.x + s.face[0] * 0.42, z: s.z + s.face[1] * 0.42, face: s.face, room: r.id }; });
  placeAny(order[order.length - 1], 1.05, 1.5, (s, r) => { P.items.forge = { x: s.x + s.face[0] * 0.52, z: s.z + s.face[1] * 0.52, face: s.face, room: r.id }; });
  ['quickhand', 'rapidfire', 'ironhide', 'thirdhand'].forEach((id, i) => placeAny(roomFor((i + 1) % order.length), 0.85, 1.3, (s, r) => P.items.perks.push({ id, x: s.x + s.face[0] * 0.42, z: s.z + s.face[1] * 0.42, face: s.face, room: r.id })));
  if (!P.items.crate || !P.items.forge || P.items.wallBuys.length < WB.length || P.items.perks.length < 4) return null; // missing a station: try another layout

  // one prop in room r: back to a wall (wallChance) or free-standing; returns true when placed
  const used = new Set();
  const putProp = (r, name, wallChance, padFree = 0.75) => {
    const p = PROPS[name]; if (!p || (p.one && used.has(name))) return false;
    const w = r.maxX - r.minX, d = r.maxZ - r.minZ;
    let rot, x, z, fw, fd, wallSide = null;
    if (R.chance(wallChance)) {
      wallSide = R.pick(['N', 'S', 'W', 'E']); rot = { N: 0, S: 2, W: 1, E: 3 }[wallSide];
      fw = rot % 2 ? p.d : p.w; fd = rot % 2 ? p.w : p.d; const L = sideLine(r, wallSide), axis = SIDES[wallSide].axis, out = SIDES[wallSide].out;
      const depth = axis === 'x' ? fd : fw, along = axis === 'x' ? fw : fd; if (L.b - L.a < along + 1.2) return false;
      const c = R.f(L.a + along / 2 + 0.5, L.b - along / 2 - 0.5); const off = WT / 2 + depth / 2 + 0.06;
      if (axis === 'x') { x = c; z = L.fixed - out[1] * off; } else { x = L.fixed - out[0] * off; z = c; }
    } else {
      rot = R.i(0, 3); fw = rot % 2 ? p.d : p.w; fd = rot % 2 ? p.w : p.d;
      const m = 1.3; if (w < fw + 2 * m || d < fd + 2 * m) return false;
      x = R.f(r.minX + m + fw / 2, r.maxX - m - fw / 2); z = R.f(r.minZ + m + fd / 2, r.maxZ - m - fd / 2);
    }
    const foot = rectC(x, z, fw, fd); if (foot.minX < r.minX + WT / 2 || foot.maxX > r.maxX - WT / 2 || foot.minZ < r.minZ + WT / 2 || foot.maxZ > r.maxZ - WT / 2) return false;
    const pad = wallSide ? 0.45 : padFree; if (!free(rectC(x, z, fw + pad * 2, fd + pad * 2))) return false;
    reserve(foot, r); P.props.push({ name, x, z, rot, h: r.h }); used.add(name); return true;
  };

  // landmarks first (vehicles and big set pieces prefer the open yards), then the ordinary furniture / cover
  const BIG = new Set(['car', 'van', 'wreck', 'policeCar', 'ambulance', 'train', 'tank', 'canopy', 'truck', 'snowCar', 'mausoleum', 'tent', 'hay', 'standingStone', 'boulder']);
  P.land = [];
  for (const name of V?.land || []) {
    const pref = BIG.has(name) && outs.length ? [...R.shuffle([...outs]), ...list] : R.shuffle([...list]);
    for (const r of pref) { let okp = false; for (let t = 0; t < 40 && !okp; t++) okp = putProp(r, name, 0.2, 0.95); if (okp) { P.land.push(name); break; } }
  }
  const dens = V?.clutter ?? 1;
  for (const r of list) {
    const st = r.style, w = r.maxX - r.minX, d = r.maxZ - r.minZ; const target = Math.round((w * d) / st.dens * dens * (attempt > 3 ? 0.5 : 1));
    let got = 0;
    for (let t = 0; t < target * 30 && got < target; t++) { const [name] = pickW(st.props); if (putProp(r, name, st.kind === 'in' ? 0.65 : 0.3)) got++; }
  }
  // wall cabinets (medkit, grenades) last, in whatever wall space is left, so the rest of the level stays as it was
  ['med', 'nade'].forEach((kind, i) => placeAny(roomFor(i === 0 ? 1 : 0), 0.3, 1.0, (s, r) => P.items.supplies.push({ kind, x: s.x, z: s.z, face: s.face, room: r.id })));
  if (P.items.supplies.length < 2) return null;
  return P;
}

// colliders a planned prop will add (mirrors placeProp)
function propCols(pp) {
  const p = PROPS[pp.name], odd = pp.rot % 2 === 1, cs = Math.round(Math.cos(pp.rot * Math.PI / 2)), sn = Math.round(Math.sin(pp.rot * Math.PI / 2));
  return (p.cols || [[0, 0, p.w, p.d]]).map(([cx, cz, cw, cd]) => rectC(pp.x + cx * cs + cz * sn, pp.z - cx * sn + cz * cs, odd ? cd : cw, odd ? cw : cd));
}

// Is every window, door and station reachable on foot from the start with all doors open?
function reachable(P) {
  colliders.length = 0; for (const k in rooms) delete rooms[k];
  for (const r of P.rooms) rooms[r.id] = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, open: true };
  const col = (r) => colliders.push({ ...r, on: true });
  for (const ln of P.lines) { // a wall blocks along its whole length except door gaps
    let cur = ln.from; const ds = ln.openings.filter((o) => o.k === 'door').sort((a, b) => a.c - b.c);
    const seg = (a, b) => { if (b - a > 0.01) col(ln.axis === 'x' ? rect(a, ln.fixed - WT / 2, b, ln.fixed + WT / 2) : rect(ln.fixed - WT / 2, a, ln.fixed + WT / 2, b)); };
    for (const o of ds) { seg(cur, o.c - o.w / 2); cur = o.c + o.w / 2; } seg(cur, ln.to);
  }
  for (const pp of P.props) for (const r of propCols(pp)) col(r);
  for (const l of P.lamps) if (l.o.kind === 'pole') col(rectC(l.x, l.z, 0.3, 0.3)); else if (l.o.kind === 'fire') col(rectC(l.x, l.z, 0.9, 0.9)); else if (l.o.kind === 'barrel') col(rectC(l.x, l.z, 0.7, 0.7));
  const it = P.items; for (const p of it.perks) col(rectC(p.x, p.z, 1.1, 1.1)); if (it.crate) col(rectC(it.crate.x, it.crate.z, 1.8, 1.8)); if (it.forge) col(rectC(it.forge.x, it.forge.z, 1.4, 1.4));
  buildNav(); computeFlow(P.spawn.x, P.spawn.z);
  const ok = (x, z) => flowDist(x, z) < 1e8;
  for (const w of P.wins) if (!ok(w.x - w.out[0] * 0.95, w.z - w.out[1] * 0.95)) return false;
  for (const d of P.doors) if (!ok(d.x + d.out[0] * 1.1, d.z + d.out[1] * 1.1) || !ok(d.x - d.out[0] * 1.1, d.z - d.out[1] * 1.1)) return false;
  for (const s of it.wallBuys) if (!ok(s.x + s.face[0] * 0.9, s.z + s.face[1] * 0.9)) return false;
  for (const s of [...it.perks, it.crate, it.forge].filter(Boolean)) if (!ok(s.x + s.face[0] * 1.4, s.z + s.face[1] * 1.4)) return false;
  for (const s of it.supplies || []) if (!ok(s.x + s.face[0] * 0.9, s.z + s.face[1] * 0.9)) return false;
  return true;
}

// ---------- floor and wall dressing (instanced, no colliders) ----------
const fxMats = {};
const fxMat = (k, make) => fxMats[k] || (fxMats[k] = make());
const V3 = THREE.Vector3;
function scatter(geo, mat, pts, { y = 0.012, flat = true, sc = [0.7, 1.4], cast = false } = {}) {
  if (!pts.length) { geo.dispose(); return; }
  if (flat) geo.rotateX(-Math.PI / 2);
  const im = new THREE.InstancedMesh(geo, mat, pts.length); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  pts.forEach((p, i) => {
    const s = R.f(sc[0], sc[1]);
    if (flat) e.set(0, R.f(0, 6.28), 0); else e.set(R.f(0, 6.28), R.f(0, 6.28), R.f(0, 6.28));
    q.setFromEuler(e); m4.compose(new V3(p[0], p[2] ?? y + (i % 50) * 0.0003, p[1]), q, new V3(s, s * (p[3] ?? 1), s)); im.setMatrixAt(i, m4);
  });
  im.receiveShadow = true; im.castShadow = cast; levelRoot.add(im);
}
function floorPts(P, cnt, perArea = true, kinds = null) {
  const pts = []; const rs = P.rooms.filter((r) => !kinds || kinds.includes(r.style.kind)); if (!rs.length) return pts;
  for (const r of rs) {
    const k = perArea ? Math.round(((r.maxX - r.minX) * (r.maxZ - r.minZ)) / 100 * cnt) : cnt;
    for (let i = 0; i < k; i++) pts.push([R.f(r.minX + 0.6, r.maxX - 0.6), R.f(r.minZ + 0.6, r.maxZ - 0.6)]);
  }
  return pts;
}
function dressing(P, V) {
  const fx = V?.fx || []; if (!fx.length) return;
  const count = (k) => fx.filter((x) => x === k).length;
  const plane = (w, h) => new THREE.PlaneGeometry(w, h);
  if (count('puddles')) scatter(plane(2.2, 2.2), fxMat('puddle', () => new THREE.MeshStandardMaterial({ color: 0x0a0c0f, roughness: 0.04, metalness: 0.75, alphaMap: TEX.puddle, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), floorPts(P, 1.4 * count('puddles')), { sc: [0.6, 1.8], y: 0.014 });
  if (count('blood')) scatter(plane(1.4, 1.4), fxMat('blood', () => new THREE.MeshStandardMaterial({ map: TEX.blood, color: 0x8a1010, roughness: 0.35, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), floorPts(P, 0.9 * count('blood'), true, ['in']).concat(floorPts(P, 0.4 * count('blood'), true, ['out'])), { sc: [0.6, 1.6], y: 0.016 });
  if (count('scorch')) scatter(plane(3, 3), fxMat('scorch', () => new THREE.MeshBasicMaterial({ color: 0x050403, alphaMap: TEX.puddle, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), floorPts(P, 0.8 * count('scorch')), { sc: [0.7, 2.0], y: 0.013 });
  if (count('papers')) scatter(plane(0.22, 0.3), fxMat('paper', () => new THREE.MeshStandardMaterial({ color: 0xcfc8b4, roughness: 0.9, side: THREE.DoubleSide })), floorPts(P, 4 * count('papers')), { sc: [0.8, 1.3], y: 0.018 });
  if (count('leaves')) {
    const pts = floorPts(P, 10 * count('leaves')); for (let i = 0; i < 260; i++) { const r = R.pick(P.rooms), a = R.f(0, 6.28), d = R.f(1, 14); pts.push([(r.minX + r.maxX) / 2 + Math.cos(a) * ((r.maxX - r.minX) / 2 + d), (r.minZ + r.maxZ) / 2 + Math.sin(a) * ((r.maxZ - r.minZ) / 2 + d)]); }
    scatter(plane(0.16, 0.2), fxMat('leaf' + (V.foliage ?? 0), () => new THREE.MeshStandardMaterial({ map: TEX.leaf, color: V.foliage ?? 0x9a5a1c, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 })), pts, { sc: [0.7, 1.4], y: 0.02 });
  }
  if (count('debris')) {
    const g = new THREE.DodecahedronGeometry(0.12, 0); const pts = floorPts(P, 7 * count('debris')).map((p) => [p[0], p[1], 0.04, R.f(0.4, 0.9)]);
    scatter(g, fxMat('debris', () => getM('concrete').clone()), pts, { flat: false, sc: [0.5, 1.6] });
  }
  if (count('grass')) SCENERY.grass({ out() {}, yard: (cnt, fn) => { for (let k = 0; k < cnt; k++) { const r = R.pick(P.rooms); fn(R.f(r.minX + 0.6, r.maxX - 0.6), R.f(r.minZ + 0.6, r.maxZ - 0.6)); } }, grass: V.grass }, 520 * count('grass'), 0xa8b890);
  if (count('vines') || count('neon')) {
    const vine = fxMat('vine', () => new THREE.MeshStandardMaterial({ map: TEX.vine, color: 0x5a7a3a, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }));
    const vp = []; const neon = [];
    for (const ln of P.lines) {
      const len = ln.to - ln.from; if (len < 3) continue;
      for (let c = ln.from + 1; c < ln.to - 1; c += R.f(1.4, 3.2)) {
        if (ln.openings.some((o) => Math.abs(o.c - c) < o.w / 2 + 0.4)) continue;
        for (const sd of ln.outerWall ? [-1, 1] : [-1, 1]) {
          const [x, z] = at(ln.axis, ln.fixed, c); const nx = ln.axis === 'x' ? 0 : sd, nz = ln.axis === 'x' ? sd : 0;
          if (count('vines') && R.chance(0.35 * count('vines'))) { const hgt = R.f(1.2, ln.h * 0.9); vp.push({ x: x + nx * (WT / 2 + 0.02), z: z + nz * (WT / 2 + 0.02), y: ln.h - hgt / 2, h: hgt, ry: ln.axis === 'x' ? 0 : Math.PI / 2 }); }
        }
      }
      if (count('neon') && ln.outerWall && R.chance(0.45)) { const sd = SIDES[ln.side].out; const c = R.f(ln.from + 1, ln.to - 1); if (!ln.openings.some((o) => Math.abs(o.c - c) < o.w / 2 + 1.2)) neon.push({ ln, c, out: sd }); }
    }
    if (vp.length) {
      const im = new THREE.InstancedMesh(plane(0.7, 1), vine, vp.length); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      vp.forEach((v, i) => { q.setFromAxisAngle(new V3(0, 1, 0), v.ry); m4.compose(new V3(v.x, v.y, v.z), q, new V3(R.f(0.8, 1.4), v.h, 1)); im.setMatrixAt(i, m4); }); levelRoot.add(im);
    }
    const NEON = [0xff2a8a, 0x2af0ff, 0xffd02a, 0x8a3aff];
    neon.slice(0, 8).forEach((s, i) => {
      const hex = NEON[i % NEON.length]; const m = fxMat('neon' + hex + (i < 4 ? '' : 'b'), () => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(2.2) }));
      const [x, z] = at(s.ln.axis, s.ln.fixed, s.c); const len = R.f(1.2, 2.6), y = Math.min(s.ln.h - 0.3, R.f(2.2, 2.9)); const off = WT / 2 + 0.05;
      const px = x + s.out[0] * off, pz = z + s.out[1] * off;
      if (s.ln.axis === 'x') { addBox(px, y, pz, len, 0.09, 0.06, m, { collide: false, solid: false, cast: false }); addBox(px, y - 0.32, pz, len * 0.7, 0.09, 0.06, m, { collide: false, solid: false, cast: false }); }
      else { addBox(px, y, pz, 0.06, 0.09, len, m, { collide: false, solid: false, cast: false }); addBox(px, y - 0.32, pz, 0.06, 0.09, len * 0.7, m, { collide: false, solid: false, cast: false }); }
      if (i === 1 || i === 5) addBlink(m, new THREE.Color(hex).multiplyScalar(2.2), new THREE.Color(hex).multiplyScalar(0.25), 0.7, i);
    });
  }
}

// the lamp colour a mood implies when neither the recipe nor the sky names one
const SKY_LAMP = { storm: 'cold', fog: 'cold', moonlit: 'cold', snowNight: 'cold', blizzard: 'cold', aurora: 'cold', underCold: 'cold', blood: 'blood', underBlood: 'blood', toxic: 'green', swamp: 'green', inferno: 'sodium', noon: 'day', desertNoon: 'day', snowDay: 'day', overcast: 'day' };

// ---------- level info for menus and banners ----------
const TIME = { noon: 'day', desertNoon: 'day', snowDay: 'day', overcast: 'day', golden: 'sunset', dusk: 'sunset', desertDusk: 'sunset', dawn: 'dawn' };
const timeOf = (key) => TIME[key] || (key.startsWith('under') ? 'underground' : 'night');
const skyKeyOf = (n, V) => (V && SKIES[V.sky] ? V.sky : themeOf(n).skies[(n - 1) % themeOf(n).skies.length]);
const weatherOf = (n, V) => (V ? V.wx.split('+') : [SKIES[skyKeyOf(n, V)].weather]).filter((w) => w && w !== 'none');
// { n, theme, name:{en,ar}, desc:{en,ar}, time ('day'|'sunset'|'dawn'|'night'|'underground'), mood (sky key), weather [...], layout, tags [...] }
export function levelInfo(n) {
  n = Math.max(1, Math.min(LEVEL_COUNT, n | 0)); const theme = themeOf(n), V = recipeOf(n);
  const mood = skyKeyOf(n, V), sky = SKIES[mood], weather = weatherOf(n, V), layout = V?.lay || 'classic';
  const tags = [timeOf(mood), mood, ...weather, layout];
  if (sky.torch) tags.push('dark'); if (sky.pulse) tags.push('alarm'); if (sky.lightning) tags.push('lightning');
  if (theme.snow || V?.snow) tags.push('snow'); if (V?.barrels || V?.fires) tags.push('fire');
  for (const l of new Set(V?.land || [])) tags.push(l);
  return {
    n, theme: theme.id,
    name: V ? { ...V.name } : { en: 'Level ' + n, ar: 'المرحلة ' + n },
    desc: V ? { ...V.desc } : { en: '', ar: '' },
    time: timeOf(mood), mood, weather, layout, tags: [...new Set(tags)],
  };
}

// ---------- build ----------
// gate (optional): { perks: {id: bool}, crate: bool, forge: bool } leaves out stations the level has not unlocked yet
// wallIds (optional): the 3 or 4 weapon ids to sell on the walls (default: carbine, hornet, warden, breacher)
export function buildLevel(n, WEAPONS, gate = null, wallIds = null) {
  n = Math.max(1, Math.min(LEVEL_COUNT, n | 0)); const theme = themeOf(n), V = recipeOf(n);
  const WB = Array.isArray(wallIds) && wallIds.length ? wallIds.filter((id) => WEAPONS[id]).slice(0, 4) : []; if (!WB.length) WB.push(...DEFAULT_WB);
  clearLevel();
  let P = null;
  for (let attempt = 0; attempt < 16 && !P; attempt++) { // the recipe's archetype first, the classic layout as a fallback
    const lay = V && attempt < 10 ? V.lay : 'classic';
    let p = null; try { p = plan(theme, n, attempt, lay, attempt < 13 ? V : null, WB); } catch (e) { p = null; }
    if (p && reachable(p)) P = p;
  }
  if (!P) throw new Error('level ' + n + ': no valid layout');
  const R2 = P.lay; // archetype actually used
  colliders.length = 0; for (const k in rooms) delete rooms[k];
  R.seed(n * 31337 + 5);
  const snowy = theme.snow || V?.snow;
  setFoliage(V?.foliage ?? null);

  const roofs = [];
  for (const r of P.rooms) {
    rooms[r.id] = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, open: r.depth === 0, start: r.depth === 0, kind: r.style.kind };
    const w = r.maxX - r.minX, d = r.maxZ - r.minZ, cx = (r.minX + r.maxX) / 2, cz = (r.minZ + r.maxZ) / 2;
    if (r.style.floor) addBox(cx, -0.015, cz, w, 0.05, d, getM(r.style.floor), { collide: false, cast: false });
    if (r.style.kind === 'in') {
      addBox(cx, r.h + 0.1, cz, w + WT, 0.2, d + WT, ceilMat(r.style.ceil ?? 0x3a3a38), { collide: false });
      roofs.push({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, a: w * d });
      if (r.style.beams) {
        beamMat = beamMat || (() => { const m = getM('wood').clone(); m.color.set(0x6a5644); return m; })();
        const alongX = w < d, span = alongX ? w : d, len = alongX ? d : w;
        for (let t = 2.2; t < len - 1; t += 2.6) { if (alongX) addBox(cx, r.h - 0.16, r.minZ + t, span, 0.3, 0.22, beamMat, { collide: false }); else addBox(r.minX + t, r.h - 0.16, cz, 0.22, 0.3, span, beamMat, { collide: false }); }
      }
      if (snowy) snowCap(cx, cz, w + WT, d + WT, r.h + 0.2);
    }
  }
  const tint = V?.pal?.tint;
  for (const ln of P.lines) {
    wallLine(ln.axis, ln.fixed, ln.from, ln.to, ln.openings, wallMat(ln.wall, tint), ln.h);
    const len = ln.to - ln.from, mid = (ln.from + ln.to) / 2; const [x, z] = at(ln.axis, ln.fixed, mid);
    if (snowy) snowCap(x, z, ln.axis === 'x' ? len : WT + 0.1, ln.axis === 'x' ? WT + 0.1 : len, ln.h);
    if (ln.outerWall && ln.room.style.kind === 'out') { // posts along fences and yard walls
      for (let c = ln.from + 0.26; c <= ln.to - 0.2; c += 3) { if (ln.openings.some((o) => Math.abs(o.c - c) < o.w / 2 + 0.3)) continue; const [px, pz] = at(ln.axis, ln.fixed, c); fencePost(px, pz, ln.h, wallMat(ln.wall, tint)); }
    }
  }
  for (const pp of P.props) placeProp(pp.name, pp.x, pp.z, pp.rot, pp.h);

  // sky first: its mood decides how the lamps burn
  const skyName = skyKeyOf(n, V); const sky = SKIES[skyName];
  const mood = LAMP_MOODS[V?.lamp || sky.lamps || SKY_LAMP[skyName]] || null;
  let lit = 0;
  P.lamps.forEach((l, i) => {
    const o = l.o; if (o.kind === 'fire' || o.kind === 'barrel') { lamp(l.x, l.z, o); return; }
    if (sky.day && o.kind === 'pole') o.off = true; // daylight: street lights are off
    if (mood) {
      if (mood.color) o.color = mood.color; if (mood.mult) o.int *= mood.mult; if (mood.flick) o.flick = mood.flick;
      if (mood.keep != null && R.f(0, 1) > mood.keep && !(i === P.lamps.length - 1 && !lit)) o.off = true;
      if (mood.pulse) o.pulse = R.f(0.5, 6.2);
    }
    if (!o.off) lit++;
    lamp(l.x, l.z, o);
  });
  const items = !gate ? P.items : { ...P.items, perks: P.items.perks.filter((q) => gate.perks?.[q.id]), crate: gate.crate ? P.items.crate : null, forge: gate.forge ? P.items.forge : null };
  buildProps(WEAPONS, items);

  // outdoor scenery, kept out of the rooms and out of the zombies' run-up to each window
  const keepOut = P.wins.map((w) => { const [ox, oz] = w.out, a = w.ln.axis; return rect(w.x - (a === 'x' ? 4 : 0), w.z - (a === 'z' ? 4 : 0), w.x + ox * 11 + (a === 'x' ? 4 : 0), w.z + oz * 11 + (a === 'z' ? 4 : 0)); });
  const c = {
    grass: V?.grass, // tuft tint override (0 = no grass)
    out(cnt, r0, r1, clear, fn) {
      const B = { minX: Math.min(...P.rooms.map((r) => r.minX)), maxX: Math.max(...P.rooms.map((r) => r.maxX)), minZ: Math.min(...P.rooms.map((r) => r.minZ)), maxZ: Math.max(...P.rooms.map((r) => r.maxZ)) };
      for (let k = 0, got = 0; k < cnt * 8 && got < cnt; k++) {
        const x = R.f(B.minX - r1, B.maxX + r1), z = R.f(B.minZ - r1, B.maxZ + r1);
        const dmin = Math.min(...P.rooms.map((r) => rectDist(r, x, z))); if (dmin < Math.max(r0, clear + 0.5) || dmin > r1) continue;
        if (keepOut.some((q) => rectDist(q, x, z) < clear)) continue;
        fn(x, z); got++;
      }
    },
    yard(cnt, fn) {
      const yards = P.rooms.filter((r) => r.style.kind === 'out'); if (!yards.length) return;
      for (let k = 0; k < cnt; k++) { const r = R.pick(yards); fn(R.f(r.minX + 0.5, r.maxX - 0.5), R.f(r.minZ + 0.5, r.maxZ - 0.5)); }
    },
  };
  if (V?.deco) V.deco(c); else theme.decor(c);
  if (V?.more) V.more(c);
  dressing(P, V);
  addGround(V?.ground || theme.ground);
  finalizeLevel();
  setFoliage(null);

  // sky and weather
  const B = { minX: Math.min(...P.rooms.map((r) => r.minX)), maxX: Math.max(...P.rooms.map((r) => r.maxX)), minZ: Math.min(...P.rooms.map((r) => r.minZ)), maxZ: Math.max(...P.rooms.map((r) => r.maxZ)) };
  setSky(sky, (B.minX + B.maxX) / 2, (B.minZ + B.maxZ) / 2, Math.max(B.maxX - B.minX, B.maxZ - B.minZ) / 2 + 8);
  const [wx1, wx2] = V ? V.wx.split('+') : [sky.weather];
  roofs.sort((a, b) => b.a - a.a); setWeather(wx1, roofs.slice(0, 8), wx2 || null);

  collectLights();
  buildNav();
  level.spawn = { x: P.spawn.x, z: P.spawn.z, yaw: 0 };
  level.spec = { n, theme: theme.id, sky: skyName, name: V ? V.name : null, layout: R2, weather: V ? V.wx : sky.weather, rooms: P.rooms.length, windows: windows.length, doors: doors.length, lamps: lamps.length, props: P.props.length, landmarks: P.land.length };
  computeFlow(level.spawn.x, level.spawn.z);
  return level.spec;
}
