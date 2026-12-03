// The ten level themes: what each place is built from (room styles, furniture, outdoor scenery, sky and weather).
// Everything is made of simple shapes; finalizeLevel() in world.js merges it all into a few meshes afterwards.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { srand as R, V3 } from './util.js';
import { TEX, tex } from './textures.js';
import { levelRoot, M, getM, addBox, addCollider, addBlink } from './world.js';

// ---------- cached materials ----------
const mc = new Map();
const memo = (k, make) => { let m = mc.get(k); if (!m) mc.set(k, (m = make())); return m; };
const C = (hex, rough = 0.8, metal = 0) => memo('c' + hex + '|' + rough + '|' + metal, () => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal }));
const E = (hex, k = 1.6) => memo('e' + hex + '|' + k, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) })); // glowing bits
const T = (name, hex) => memo('t' + name + hex, () => { const m = getM(name).clone(); m.color.set(hex); return m; }); // tinted surface
const fabric = (hex) => memo('f' + hex, () => new THREE.MeshStandardMaterial({ map: TEX.cloth[0], normalMap: TEX.clothN, color: hex, roughness: 0.95 }));
const glass = () => C(0x0b0f14, 0.12, 0.7), tire = () => C(0x0c0c0d, 0.9), steel = () => C(0x8a9096, 0.4, 0.8), rust = () => T('metal', 0xb08a70);
const PAINT = [0x6a1c18, 0x1c3a5a, 0x4a4d50, 0x8a8d8f, 0x2c4a32, 0x7a6a3a, 0x1a1a1c, 0x8a5a20];

// ---------- shape helpers: everything is added to the prop being built (cur) ----------
let cur = null, ceilH = 3.6;
const put = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cur.userData.cast !== false; m.receiveShadow = true;
  m.userData.st = true; m.userData.solid = cur.userData.solid !== false; cur.add(m); return m;
};
const bx = (w, h, d, mat, x, y, z, rx, ry, rz) => put(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
const rb = (w, h, d, mat, x, y, z, r, rx, ry, rz) => put(new RoundedBoxGeometry(w, h, d, 2, r ?? Math.min(w, h, d) * 0.22), mat, x, y, z, rx, ry, rz);
const cy = (r1, r2, h, mat, x, y, z, rx, ry, rz, seg = 14) => put(new THREE.CylinderGeometry(r1, r2, h, seg), mat, x, y, z, rx, ry, rz);
const sp = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = put(new THREE.SphereGeometry(r, 14, 10), mat, x, y, z); m.scale.set(sx, sy, sz); return m; };
const cone = (r, h, mat, x, y, z, seg = 10, ry = 0) => put(new THREE.ConeGeometry(r, h, seg), mat, x, y, z, 0, ry, 0);
const tor = (rad, r, mat, x, y, z, rx, ry, rz) => put(new THREE.TorusGeometry(rad, r, 8, 16), mat, x, y, z, rx, ry, rz);
const HP = Math.PI / 2;

export const glowMat = E;
// per-level foliage tint for pines (autumn, burnt...): set by levels.js before the scenery is built
let leafHex = null;
export function setFoliage(hex) { leafHex = hex ?? null; }
// materials that blink (police / ambulance light bars, generator LEDs); one per colour, registered per level
const blinkMat = (k) => memo('blink' + k, () => new THREE.MeshBasicMaterial({ color: 0xffffff }));
const sub = (fn, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const s = cur, g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(rx, ry, rz); s.add(g); cur = g; fn(); cur = s; };
const lightBar = (y, z) => { const r = blinkMat('r'), b = blinkMat('b'); addBlink(r, new THREE.Color(0xff2010).multiplyScalar(3), 0x200404, 1.6, 0); addBlink(b, new THREE.Color(0x2050ff).multiplyScalar(3), 0x040420, 1.6, Math.PI); bx(1.1, 0.1, 0.24, C(0x1a1a1c, 0.5, 0.5), 0, y, z); bx(0.48, 0.12, 0.2, r, -0.28, y + 0.06, z); bx(0.48, 0.12, 0.2, b, 0.28, y + 0.06, z); };
function chunk(r, x, z, mat) {
  const g = new THREE.IcosahedronGeometry(r, 0); const p = g.attributes.position;
  const ph = R.f(0, 50); for (let k = 0; k < p.count; k++) { const f = 0.75 + 0.5 * (0.5 + 0.5 * Math.sin(p.getX(k) * 13.1 + p.getY(k) * 7.7 + p.getZ(k) * 9.3 + ph)); p.setXYZ(k, p.getX(k) * f, p.getY(k) * f * 0.7, p.getZ(k) * f); }
  g.computeVertexNormals(); put(g, mat, x, r * 0.35, z, R.f(0, 3), R.f(0, 3), R.f(0, 3));
}

// ---------- shared pieces ----------
function car(snow, paintHex) {
  const paint = C(paintHex ?? R.pick(PAINT), 0.35, 0.55), bump = C(0x1a1a1c, 0.6, 0.5);
  rb(1.85, 0.6, 4.3, paint, 0, 0.62, 0, 0.16); rb(1.62, 0.52, 2.1, glass(), 0, 1.14, -0.15, 0.2); rb(1.66, 0.08, 1.9, paint, 0, 1.4, -0.15, 0.03);
  for (const sx of [-1, 1]) for (const sz of [-1.35, 1.35]) cy(0.33, 0.33, 0.24, tire(), sx * 0.86, 0.33, sz, 0, 0, HP, 16);
  for (const sx of [-0.6, 0.6]) { bx(0.36, 0.14, 0.04, C(0xc8c2a8, 0.25, 0.3), sx, 0.7, 2.15); bx(0.36, 0.12, 0.04, C(0x5a0a08, 0.4), sx, 0.72, -2.15); }
  bx(1.8, 0.16, 0.12, bump, 0, 0.4, 2.14); bx(1.8, 0.16, 0.12, bump, 0, 0.4, -2.14);
  if (snow) { rb(1.7, 0.18, 2.0, getM('snow'), 0, 1.5, -0.15, 0.08); rb(1.8, 0.14, 1.0, getM('snow'), 0, 0.97, 1.55, 0.06); rb(1.8, 0.12, 0.8, getM('snow'), 0, 0.96, -1.7, 0.05); }
}
function barrel(x, z, hex, lying) {
  const m = C(hex, 0.55, 0.5);
  if (lying) { cy(0.3, 0.3, 0.9, m, x, 0.3, z, 0, 0, HP); return; }
  cy(0.3, 0.3, 0.9, m, x, 0.45, z); for (const y of [0.25, 0.65]) cy(0.315, 0.315, 0.04, m, x, y, z); cy(0.27, 0.27, 0.02, C(0x15171a, 0.6, 0.5), x, 0.9, z);
}
function crateAt(x, y, z, s, ry = 0, mat = M.crate) { bx(s, s, s, mat, x, y + s / 2, z, 0, ry, 0); }
function pine(h, snow) {
  const bark = T('wood', 0x4a3a2c), leaf = C(snow ? 0x1c2a22 : leafHex ?? 0x15251a, 1);
  cy(0.14, 0.28, h * 0.5, bark, 0, h * 0.25, 0, 0, 0, 0, 8);
  for (let k = 0; k < 4; k++) { const t = k / 4, r = (1 - t * 0.7) * h * 0.22, y = h * (0.3 + t * 0.18), ch = h * 0.34; cone(r, ch, leaf, 0, y + ch / 2, 0, 9, k); if (snow) cone(r * 0.72, ch * 0.5, getM('snow'), 0, y + ch * 0.75, 0, 9, k); }
}
function deadTree(h, r) { // recursive bent, tapered branches merged into one mesh
  const parts = [];
  const branch = (base, dir, len, rad, depth) => {
    const pts = []; const p = base.clone(); const d = dir.clone();
    for (let k = 0; k <= 4; k++) { pts.push(p.clone()); d.x += R.f(-0.18, 0.18); d.z += R.f(-0.18, 0.18); d.y += 0.04; d.normalize(); p.addScaledVector(d, len / 4); }
    const curve = new THREE.CatmullRomCurve3(pts); const g = new THREE.TubeGeometry(curve, 6, rad, 7, false);
    const pos = g.attributes.position, c = new V3(), o = new V3();
    for (let k = 0; k < pos.count; k++) { const seg = Math.floor(k / 8) / 6; curve.getPointAt(seg, c); o.set(pos.getX(k), pos.getY(k), pos.getZ(k)).sub(c).multiplyScalar(1 - seg * 0.65); pos.setXYZ(k, c.x + o.x, c.y + o.y, c.z + o.z); }
    g.computeVertexNormals(); parts.push(g);
    if (depth <= 0) return;
    for (let k = 0, n = depth > 1 ? 3 : 2; k < n; k++) branch(curve.getPointAt(R.f(0.45, 0.95)), d.clone().add(new V3(R.f(-1, 1), R.f(0.1, 0.6), R.f(-1, 1))).normalize(), len * R.f(0.45, 0.65), rad * 0.55, depth - 1);
  };
  branch(new V3(0, -0.3, 0), new V3(R.f(-0.1, 0.1), 1, R.f(-0.1, 0.1)).normalize(), h, r, 2);
  const geo = mergeGeometries(parts); for (const g of parts) g.dispose();
  put(geo, T('wood', 0x54463a));
}
function rock(r) {
  const g = new THREE.IcosahedronGeometry(r, 1); const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) { const f = 0.8 + ((Math.sin(p.getX(k) * 9.1 + p.getY(k) * 7.3 + p.getZ(k) * 5.7 + r * 40) + 1) / 2) * 0.4; p.setXYZ(k, p.getX(k) * f, p.getY(k) * f * 0.62, p.getZ(k) * f); }
  g.computeVertexNormals(); put(g, T('concrete', 0xb0b0aa), 0, r * 0.2, 0, 0, R.f(0, 6), 0);
}
function gravestone(x, z, ry = 0) {
  const st = getM('stone'), k = R.i(0, 2), h = R.f(0.7, 1.05), tilt = R.f(-0.12, 0.12);
  if (k === 0) { rb(0.6, h, 0.16, st, x, h / 2, z, 0.07, tilt, ry, 0); }
  else if (k === 1) { bx(0.55, h * 0.8, 0.16, st, x, h * 0.4, z, tilt, ry, 0); cy(0.275, 0.275, 0.16, st, x, h * 0.8, z, HP + tilt, 0, 0, 14); }
  else { bx(0.16, h * 1.3, 0.14, st, x, h * 0.65, z, tilt, ry, 0); bx(0.56, 0.15, 0.14, st, x, h * 0.95, z, tilt, ry, 0); }
  bx(0.7, 0.1, 0.34, st, x, 0.05, z, 0, ry, 0);
}
function tent(w, len, hex) { // triangular prism, apex up
  const r = w / 1.73, g = new THREE.CylinderGeometry(r, r, len, 3, 1); g.rotateY(Math.PI); g.rotateX(HP);
  put(g, fabric(hex), 0, r / 2, 0); bx(0.5, r * 0.9, 0.03, C(0x0a0a0a, 1), 0, r * 0.45, len / 2 + 0.01);
}

// ---------- furniture and cover: name -> { w, d (footprint on x / z), b (build), cols? (custom colliders [x,z,w,d]), one? } ----------
export const PROPS = {
  // house
  sofa: { w: 2.1, d: 0.95, b() { const f = fabric(R.pick([0x6a4a3a, 0x3a4a5a, 0x5a5a48, 0x6a3030])); rb(2.1, 0.42, 0.95, f, 0, 0.3, 0); rb(2.1, 0.6, 0.24, f, 0, 0.72, -0.36); for (const s of [-1, 1]) { rb(0.24, 0.62, 0.95, f, s * 0.93, 0.46, 0); rb(0.78, 0.14, 0.6, f, s * 0.42, 0.56, 0.08, 0.06); } } },
  armchair: { w: 0.95, d: 0.95, b() { const f = fabric(R.pick([0x5a4030, 0x40504a, 0x6a3030])); rb(0.95, 0.42, 0.95, f, 0, 0.3, 0); rb(0.95, 0.65, 0.24, f, 0, 0.75, -0.36); for (const s of [-1, 1]) rb(0.2, 0.6, 0.95, f, s * 0.38, 0.46, 0); } },
  table: { w: 1.6, d: 0.9, b() { bx(1.6, 0.06, 0.9, M.board, 0, 0.76, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) cy(0.035, 0.03, 0.74, M.board, sx * 0.7, 0.37, sz * 0.36, 0, 0, 0, 8); cy(0.09, 0.07, 0.16, C(0x8a8a80, 0.5), R.f(-0.4, 0.4), 0.87, R.f(-0.2, 0.2), 0, 0, 0, 10); rb(0.3, 0.03, 0.22, C(0x9a9280, 0.9), R.f(-0.5, 0.5), 0.8, R.f(-0.2, 0.2), 0.01, 0, R.f(0, 3), 0); } },
  bed: { w: 1.2, d: 2.1, b() { bx(1.2, 0.3, 2.1, M.board, 0, 0.25, 0); rb(1.12, 0.22, 2.0, fabric(0x8a8674), 0, 0.5, 0, 0.08); rb(1.14, 0.1, 1.2, fabric(R.pick([0x4a2a2a, 0x2a3a4a, 0x4a4a36])), 0, 0.62, 0.38, 0.04); rb(0.62, 0.13, 0.4, fabric(0xa8a496), 0, 0.67, -0.75, 0.06); bx(1.2, 0.95, 0.08, M.board, 0, 0.62, -1.05); } },
  bookcase: { w: 1.4, d: 0.45, b() { bx(1.4, 2.0, 0.45, M.board, 0, 1.0, 0); for (let k = 0; k < 4; k++) { bx(1.26, 0.03, 0.4, M.dark, 0, 0.3 + k * 0.46, 0.04); let x = -0.6; while (x < 0.55) { const w = R.f(0.04, 0.09), h = R.f(0.22, 0.34); bx(w, h, 0.26, C(R.pick([0x5a2018, 0x1c3a4a, 0x3a3a20, 0x4a3a2a, 0x202a20]), 0.9), x + w / 2, 0.32 + k * 0.46 + h / 2, 0.11); x += w + 0.005; if (R.chance(0.12)) x += 0.2; } } } },
  cabinet: { w: 1.2, d: 0.55, b() { rb(1.2, 0.9, 0.55, M.board, 0, 0.45, 0, 0.03); for (let k = 0; k < 3; k++) { bx(1.08, 0.24, 0.02, T('wood', 0x8a7458), 0, 0.2 + k * 0.27, 0.275); cy(0.02, 0.02, 0.05, steel(), 0, 0.2 + k * 0.27, 0.3, HP, 0, 0, 8); } cy(0.12, 0.09, 0.28, C(0x6a7a8a, 0.4), R.f(-0.3, 0.3), 1.04, 0, 0, 0, 0, 10); } },
  counter: { w: 2.2, d: 0.65, b() { bx(2.2, 0.86, 0.6, C(0x8a8c84, 0.7), 0, 0.43, 0); bx(2.26, 0.05, 0.66, C(0x2a2a2c, 0.35, 0.2), 0, 0.89, 0); bx(0.6, 0.12, 0.45, steel(), -0.6, 0.86, 0); cy(0.015, 0.015, 0.3, steel(), -0.6, 1.05, -0.2, 0, 0, 0, 6); for (const x of [-0.55, 0, 0.55]) bx(0.5, 0.7, 0.02, C(0x74766e, 0.7), x, 0.43, 0.31); } },
  fridge: { w: 0.75, d: 0.75, b() { rb(0.75, 1.8, 0.75, C(0x9a9c98, 0.4, 0.2), 0, 0.9, 0, 0.04); bx(0.7, 0.012, 0.01, M.dark, 0, 1.25, 0.376); bx(0.03, 0.4, 0.04, steel(), 0.28, 0.95, 0.39); bx(0.03, 0.25, 0.04, steel(), 0.28, 1.45, 0.39); } },
  shed: { w: 2.4, d: 2.0, b() { bx(2.4, 2.1, 2.0, getM('planks'), 0, 1.05, 0); bx(2.7, 0.1, 2.3, getM('corrugated'), 0, 2.2, 0, 0.12, 0, 0); bx(0.8, 1.7, 0.04, T('planks', 0x8a7a6a), 0.3, 0.85, 1.01); } },
  // street
  car: { w: 1.9, d: 4.4, b() { car(false); } },
  van: { w: 2.1, d: 5.0, b() { const p = C(R.pick([0x8a8d8f, 0x2c3a4a, 0x7a6a4a, 0x5a2420]), 0.4, 0.4); rb(2.0, 1.75, 3.4, p, 0, 1.25, -0.75, 0.12); rb(2.0, 1.05, 1.5, p, 0, 0.9, 1.7, 0.14); rb(1.8, 0.6, 0.7, glass(), 0, 1.55, 1.25, 0.1, -0.35, 0, 0); for (const sx of [-1, 1]) for (const sz of [-1.6, 1.6]) cy(0.36, 0.36, 0.26, tire(), sx * 0.92, 0.36, sz, 0, 0, HP, 16); bx(1.96, 0.18, 0.12, C(0x1a1a1c, 0.6, 0.5), 0, 0.42, 2.46); } },
  dumpster: { w: 1.9, d: 1.1, b() { const g = C(0x1f3a2a, 0.6, 0.4); bx(1.9, 1.05, 1.1, g, 0, 0.65, 0); bx(1.96, 0.06, 1.16, C(0x15171a, 0.7, 0.3), 0, 1.24, 0, 0.1, 0, 0); for (const sx of [-0.8, 0.8]) for (const sz of [-0.4, 0.4]) cy(0.07, 0.07, 0.06, tire(), sx, 0.07, sz, 0, 0, HP, 8); bx(0.08, 0.5, 1.2, g, -0.98, 0.9, 0); bx(0.08, 0.5, 1.2, g, 0.98, 0.9, 0); } },
  jersey: { w: 2.4, d: 0.6, b() { bx(2.4, 0.3, 0.6, M.concrete, 0, 0.15, 0); bx(2.4, 0.62, 0.26, M.concrete, 0, 0.6, 0); bx(2.4, 0.2, 0.42, M.concrete, 0, 0.36, 0); bx(0.5, 0.5, 0.27, C(0xa87a18, 0.8), R.f(-0.7, 0.7), 0.6, 0); } },
  barrels: { w: 1.4, d: 1.3, b() { const cs = [0x7a2a1c, 0x1c3a5a, 0x3a3d40, 0x8a6a1c]; barrel(-0.35, -0.3, R.pick(cs)); barrel(0.36, -0.25, R.pick(cs)); barrel(0, 0.36, R.pick(cs)); } },
  crates: { w: 1.35, d: 1.35, b() { crateAt(0, 0, 0, 1.2, R.f(-0.15, 0.15)); crateAt(R.f(-0.15, 0.15), 1.2, R.f(-0.15, 0.15), 0.8, R.f(0, 1)); } },
  tires: { w: 0.95, d: 0.95, b() { for (let k = 0; k < 4; k++) tor(0.3, 0.13, tire(), R.f(-0.04, 0.04), 0.13 + k * 0.25, R.f(-0.04, 0.04), HP, 0, 0); } },
  busStop: { w: 3.2, d: 1.3, b() { const f = C(0x2a2d30, 0.5, 0.6); for (const sx of [-1.5, 1.5]) cy(0.05, 0.05, 2.5, f, sx, 1.25, -0.55, 0, 0, 0, 8); bx(3.3, 0.08, 1.4, f, 0, 2.52, 0); bx(3.0, 1.6, 0.04, C(0x1a2630, 0.1, 0.5), 0, 1.45, -0.58); bx(2.2, 0.06, 0.4, M.board, 0, 0.5, -0.3); for (const sx of [-0.9, 0.9]) bx(0.06, 0.5, 0.36, f, sx, 0.25, -0.3); bx(0.9, 1.3, 0.05, E(0x9fc8ff, 0.5), 1.0, 1.4, -0.55); }, cols: [[0, -0.5, 3.2, 0.3]] },
  // forest
  tent: { w: 2.3, d: 2.6, b() { tent(2.3, 2.6, R.pick([0x4a5a3a, 0x6a5a3a, 0x3a4a5a])); } },
  logPile: { w: 2.0, d: 1.1, b() { const bk = T('wood', 0x5a4636); for (const [y, zs] of [[0.2, [-0.4, 0, 0.4]], [0.55, [-0.2, 0.2]], [0.9, [0]]]) for (const z of zs) { cy(0.2, 0.2, 2.0, bk, 0, y, z, 0, 0, HP, 10); } } },
  bigTree: { w: 1.0, d: 1.0, b() { pine(R.f(9, 13), false); } },
  deadTreeIn: { w: 0.8, d: 0.8, b() { deadTree(R.f(4.5, 7), R.f(0.22, 0.3)); } },
  boulder: { w: 1.9, d: 1.7, b() { rock(1.05); } },
  stump: { w: 0.9, d: 0.9, b() { const bk = T('wood', 0x5a4636); cy(0.36, 0.44, 0.55, bk, 0, 0.27, 0, 0, 0, 0, 12); cy(0.34, 0.34, 0.02, T('wood', 0xc0a078), 0, 0.555, 0, 0, 0, 0, 12); bx(0.06, 0.5, 0.2, steel(), 0.1, 0.8, 0, 0, 0, 0.5); bx(0.05, 0.6, 0.05, M.board, 0.3, 0.95, 0, 0, 0, 0.5); } },
  // cemetery
  graveRow: { w: 2.8, d: 0.6, b() { for (const x of [-1, 0, 1]) gravestone(x, R.f(-0.05, 0.05)); } },
  tomb: { w: 1.2, d: 2.3, b() { const st = getM('stone'); bx(1.2, 0.25, 2.3, st, 0, 0.125, 0); rb(0.95, 0.6, 2.0, st, 0, 0.55, 0, 0.05); bx(1.06, 0.1, 2.12, st, 0, 0.9, R.f(-0.05, 0.25), 0, R.f(-0.1, 0.1), 0); bx(0.12, 0.02, 0.9, M.dark, 0, 0.96, 0); bx(0.5, 0.02, 0.12, M.dark, 0, 0.96, -0.2); } },
  obelisk: { w: 1.0, d: 1.0, b() { const st = getM('stone'); bx(1.0, 0.4, 1.0, st, 0, 0.2, 0); bx(0.7, 0.3, 0.7, st, 0, 0.55, 0); cy(0.2, 0.33, 2.6, st, 0, 2.0, 0, 0, Math.PI / 4, 0, 4); cone(0.28, 0.4, st, 0, 3.5, 0, 4, Math.PI / 4); } },
  angel: { w: 1.0, d: 1.0, b() { const st = T('stone', 0xc8c8c0); bx(0.95, 0.9, 0.95, getM('stone'), 0, 0.45, 0); cy(0.14, 0.3, 1.15, st, 0, 1.47, 0, 0, 0, 0, 12); sp(0.14, st, 0, 2.18, 0); sp(0.2, st, 0, 1.85, 0, 1.2, 0.8, 0.8); for (const s of [-1, 1]) { sp(0.42, st, s * 0.34, 1.95, -0.14, 0.5, 1.2, 0.16).rotation.z = -s * 0.35; cy(0.045, 0.04, 0.5, st, s * 0.16, 1.62, 0.16, -0.9, 0, 0, 8); } } },
  mausoleum: { w: 2.8, d: 2.8, one: true, b() { const st = getM('stone'); bx(2.8, 0.2, 2.8, st, 0, 0.1, 0); bx(2.5, 2.3, 2.5, st, 0, 1.35, 0); bx(2.9, 0.2, 2.9, st, 0, 2.6, 0); cone(2.0, 0.9, st, 0, 3.15, 0, 4, Math.PI / 4); bx(0.9, 1.7, 0.05, C(0x0a0a0c, 0.6, 0.4), 0, 1.05, 1.26); for (const s of [-1, 1]) cy(0.13, 0.15, 2.3, st, s * 0.75, 1.35, 1.32, 0, 0, 0, 10); } },
  // factory
  machine: { w: 2.2, d: 1.4, b() { const g = C(R.pick([0x2c4a3a, 0x3a4250, 0x50482c]), 0.5, 0.5); rb(2.2, 1.5, 1.4, g, 0, 0.75, 0, 0.05); bx(1.2, 0.5, 1.0, g, -0.4, 1.75, 0); bx(0.6, 0.5, 0.06, C(0x101214, 0.4, 0.5), 0.6, 1.1, 0.71); for (let k = 0; k < 3; k++) bx(0.07, 0.07, 0.02, E(R.pick([0xff3020, 0x30ff50, 0xffb020]), 1.4), 0.45 + k * 0.15, 1.22, 0.745); cy(0.11, 0.11, ceilH - 2.0, rust(), -0.4, 2.0 + (ceilH - 2.0) / 2, 0, 0, 0, 0, 10); cy(0.3, 0.3, 0.5, steel(), 0.5, 1.6, -0.1, HP, 0, 0, 14); bx(2.3, 0.1, 1.5, C(0x15171a, 0.7, 0.4), 0, 0.05, 0); } },
  tank: { w: 1.7, d: 1.7, b() { const s = C(0x70767c, 0.45, 0.7); cy(0.78, 0.78, 2.2, s, 0, 1.5, 0, 0, 0, 0, 20); sp(0.78, s, 0, 2.6, 0, 1, 0.4, 1); sp(0.78, s, 0, 0.4, 0, 1, 0.4, 1); for (let k = 0; k < 4; k++) { const a = k * HP + 0.78; cy(0.05, 0.05, 0.7, rust(), Math.cos(a) * 0.62, 0.35, Math.sin(a) * 0.62, 0, 0, 0, 8); } for (const y of [0.9, 2.1]) cy(0.795, 0.795, 0.07, rust(), 0, y, 0, 0, 0, 0, 20); cy(0.07, 0.07, 1.0, rust(), 0.5, 3.1, 0, 0, 0, 0, 8); bx(0.3, 0.3, 0.04, E(0xffb020, 0.9), 0, 1.5, 0.79); } },
  conveyor: { w: 4.0, d: 0.95, b() { const f = C(0x2a2d30, 0.5, 0.6); bx(4.0, 0.08, 0.7, C(0x0e0e10, 0.95), 0, 0.88, 0); for (const sz of [-0.42, 0.42]) bx(4.0, 0.16, 0.06, C(0x8a6a14, 0.6, 0.4), 0, 0.88, sz); for (let x = -1.8; x <= 1.8; x += 0.6) cy(0.06, 0.06, 0.76, steel(), x, 0.8, 0, HP, 0, 0, 8); for (const sx of [-1.8, 0, 1.8]) for (const sz of [-0.36, 0.36]) bx(0.07, 0.84, 0.07, f, sx, 0.42, sz); crateAt(R.f(-1.5, 1.5), 0.92, 0, 0.45, R.f(0, 1), C(0x8a7250, 0.9)); } },
  pallet: { w: 1.3, d: 1.1, b() { bx(1.3, 0.14, 1.1, M.board, 0, 0.07, 0); const cb = C(0x8a7250, 0.9); for (let k = 0, n = R.i(1, 3); k < n; k++) for (const sx of [-0.32, 0.32]) bx(0.58, 0.44, 0.9, cb, sx + R.f(-0.02, 0.02), 0.36 + k * 0.45, R.f(-0.03, 0.03)); } },
  pillar: { w: 0.8, d: 0.8, b() { bx(0.8, ceilH, 0.8, M.concrete, 0, ceilH / 2, 0); bx(0.86, 1.0, 0.86, C(0xa87a18, 0.8), 0, 0.5, 0); bx(0.98, 0.25, 0.98, M.concrete, 0, ceilH - 0.12, 0); } },
  forklift: { w: 1.3, d: 2.6, b() { const y = C(0xb08a14, 0.5, 0.4), d = C(0x1a1a1c, 0.6, 0.5); rb(1.2, 0.7, 1.7, y, 0, 0.6, -0.35, 0.08); rb(1.0, 0.5, 0.6, d, 0, 0.6, -1.0, 0.1); for (const sx of [-0.5, 0.5]) for (const sz of [-0.7, 0.3]) cy(0.03, 0.03, 1.3, d, sx, 1.6, sz - 0.2, 0, 0, 0, 6); bx(1.15, 0.05, 1.2, d, 0, 2.25, -0.4); rb(0.5, 0.1, 0.5, C(0x101012, 0.9), 0, 1.0, -0.5, 0.03); for (const sx of [-0.4, 0.4]) { bx(0.08, 2.1, 0.1, d, sx, 1.05, 0.6); bx(0.1, 0.05, 1.0, steel(), sx, 0.12, 1.15); } for (const sx of [-0.62, 0.62]) for (const sz of [-0.9, 0.2]) cy(0.26, 0.26, 0.2, tire(), sx, 0.26, sz, 0, 0, HP, 14); } },
  rack: { w: 2.6, d: 0.8, b() { const f = C(0x2c4a6a, 0.5, 0.6); for (const sx of [-1.25, 1.25]) for (const sz of [-0.35, 0.35]) bx(0.07, 2.6, 0.07, f, sx, 1.3, sz); for (const y of [0.15, 1.0, 1.85]) { bx(2.6, 0.06, 0.8, C(0xa85a14, 0.6, 0.4), 0, y, 0); let x = -1.05; while (x < 0.9) { const w = R.f(0.3, 0.6), h = R.f(0.25, 0.6); if (R.chance(0.75)) bx(w, h, 0.6, C(R.pick([0x8a7250, 0x6a5a40, 0x3a4250]), 0.9), x + w / 2, y + 0.03 + h / 2, 0); x += w + 0.06; } } } },
  // hospital
  hospBed: { w: 1.0, d: 2.1, b() { const f = steel(), sh = fabric(0xb4b8b0); for (const sx of [-0.42, 0.42]) for (const sz of [-0.95, 0.95]) { cy(0.02, 0.02, 0.55, f, sx, 0.33, sz, 0, 0, 0, 6); cy(0.05, 0.05, 0.04, tire(), sx, 0.05, sz, 0, 0, HP, 8); } bx(0.92, 0.05, 2.0, f, 0, 0.6, 0); rb(0.88, 0.14, 1.3, sh, 0, 0.7, 0.33, 0.05); rb(0.88, 0.14, 0.7, sh, 0, 0.82, -0.66, 0.05, 0.35, 0, 0); rb(0.5, 0.1, 0.3, fabric(0xd0d2cc), 0, 0.98, -0.78, 0.04, 0.35, 0, 0); for (const sx of [-0.46, 0.46]) { bx(0.02, 0.02, 1.0, f, sx, 0.95, 0.2); for (const sz of [-0.3, 0.7]) bx(0.02, 0.28, 0.02, f, sx, 0.82, sz); } cy(0.015, 0.015, 1.9, f, 0.6, 0.95, -0.8, 0, 0, 0, 6); rb(0.12, 0.2, 0.05, C(0x8a2a20, 0.3), 0.6, 1.75, -0.74, 0.02); if (R.chance(0.5)) sp(0.3, fabric(0x7a1a14), R.f(-0.2, 0.2), 0.78, 0.3, 1, 0.08, 1.4); }, cols: [[0, 0, 1.0, 2.1]] },
  curtain: { w: 2.2, d: 0.35, b() { const f = steel(); for (const sx of [-1.05, 1.05]) { cy(0.02, 0.02, 1.9, f, sx, 0.95, 0, 0, 0, 0, 6); bx(0.04, 0.03, 0.35, f, sx, 0.02, 0); } bx(2.1, 0.02, 0.02, f, 0, 1.88, 0); const c = fabric(R.pick([0x5a7a6a, 0x6a7a88, 0x8a8a78])); for (let k = 0; k < 7; k++) cy(0.15, 0.15, 1.55, c, -0.9 + k * 0.3, 1.08, 0, 0, 0, 0, 8).scale.z = 0.22; } },
  medCabinet: { w: 1.0, d: 0.5, b() { rb(1.0, 1.9, 0.5, C(0xa8aca6, 0.5, 0.2), 0, 0.95, 0, 0.03); bx(0.86, 0.8, 0.02, C(0x1a2a30, 0.1, 0.4), 0, 1.4, 0.25); bx(0.012, 1.8, 0.01, M.dark, 0, 0.95, 0.256); for (const y of [1.2, 1.5]) for (let k = 0; k < 4; k++) cy(0.035, 0.035, 0.12, C(R.pick([0x8a5a20, 0x9a9a90, 0x3a5a7a]), 0.4), -0.3 + k * 0.2, y, 0.18, 0, 0, 0, 8); } },
  desk: { w: 2.6, d: 0.9, b() { bx(2.6, 1.0, 0.12, C(0x9a9e98, 0.6), 0, 0.5, 0.39); bx(2.6, 0.05, 0.9, C(0x4a4038, 0.5), 0, 0.78, 0); bx(2.6, 0.05, 0.3, C(0x4a4038, 0.5), 0, 1.05, 0.39); for (const sx of [-1.26, 1.26]) bx(0.08, 0.78, 0.9, C(0x9a9e98, 0.6), sx, 0.39, 0); rb(0.5, 0.36, 0.05, C(0x101214, 0.3, 0.4), -0.5, 1.08, -0.1, 0.02, -0.15, 0, 0); bx(0.44, 0.3, 0.01, E(0x7fb0c8, 0.35), -0.5, 1.08, -0.07, -0.15, 0, 0); cy(0.03, 0.06, 0.14, M.dark, -0.5, 0.86, -0.12, 0, 0, 0, 8); bx(0.35, 0.03, 0.26, C(0xb0b0a8, 0.9), 0.5, 0.82, -0.1, 0, 0.3, 0); } },
  gurney: { w: 0.8, d: 2.0, b() { const f = steel(); for (const sx of [-0.32, 0.32]) for (const sz of [-0.85, 0.85]) { cy(0.02, 0.02, 0.7, f, sx, 0.4, sz, 0, 0, 0, 6); cy(0.06, 0.06, 0.04, tire(), sx, 0.06, sz, 0, 0, HP, 8); } bx(0.74, 0.05, 1.95, f, 0, 0.78, 0); rb(0.68, 0.1, 1.85, fabric(0x9aa098), 0, 0.85, 0, 0.04); const s = fabric(0xb8bab0); sp(0.3, s, 0, 0.98, 0.1, 0.95, 0.42, 2.3); sp(0.17, s, 0, 1.0, -0.75, 1, 0.8, 1); sp(0.2, s, 0, 0.98, 0.86, 1.1, 0.6, 0.7); if (R.chance(0.6)) sp(0.2, fabric(0x7a1a14), R.f(-0.1, 0.1), 1.07, R.f(-0.2, 0.4), 1, 0.2, 1.3); } },
  chairs: { w: 2.3, d: 0.6, b() { const f = steel(), s = C(R.pick([0x2c4a6a, 0x6a3a2a, 0x3a5a4a]), 0.6); bx(2.2, 0.05, 0.06, f, 0, 0.38, 0); for (const sx of [-0.95, 0.95]) { bx(0.05, 0.38, 0.05, f, sx, 0.19, 0); bx(0.05, 0.03, 0.5, f, sx, 0.015, 0); } for (let k = 0; k < 4; k++) { const x = -0.82 + k * 0.55; rb(0.46, 0.05, 0.44, s, x, 0.44, 0.02, 0.02); rb(0.46, 0.42, 0.05, s, x, 0.72, -0.2, 0.02, -0.12, 0, 0); } } },
  // metro
  column: { w: 0.8, d: 0.8, b() { bx(0.8, ceilH, 0.8, getM('whiteTile'), 0, ceilH / 2, 0); bx(0.84, 0.25, 0.84, C(R.pick([0x1c3a6a, 0x7a2a1c, 0x1c5a3a]), 0.5), 0, 1.6, 0); bx(0.86, 0.14, 0.86, M.dark, 0, 0.07, 0); } },
  bench: { w: 2.0, d: 0.6, b() { const f = C(0x1a1a1c, 0.5, 0.6); for (let k = 0; k < 4; k++) bx(2.0, 0.04, 0.1, M.board, 0, 0.46, -0.2 + k * 0.13); for (let k = 0; k < 3; k++) bx(2.0, 0.1, 0.03, M.board, 0, 0.62 + k * 0.14, -0.28); for (const sx of [-0.85, 0.85]) { bx(0.06, 0.46, 0.5, f, sx, 0.23, 0); bx(0.06, 0.55, 0.06, f, sx, 0.72, -0.3); } } },
  train: { w: 2.9, d: 9.0, one: true, b() { const body = C(R.pick([0x8a8d8f, 0x70767c, 0x5a6068]), 0.4, 0.6), band = C(R.pick([0x1c3a6a, 0x7a2a1c, 0xa87a18]), 0.5, 0.3); rb(2.9, 2.5, 9.0, body, 0, 1.7, 0, 0.3); bx(2.94, 0.3, 9.02, band, 0, 1.1, 0); for (const s of [-1, 1]) { for (let k = 0; k < 4; k++) bx(0.03, 0.8, 1.3, glass(), s * 1.46, 2.1, -3.3 + k * 2.2); for (const z of [-2.2, 2.2]) bx(0.03, 1.9, 1.1, C(0x3a3d40, 0.5, 0.6), s * 1.465, 1.55, z); } bx(2.0, 0.8, 0.03, glass(), 0, 2.1, 4.51); bx(2.0, 0.8, 0.03, glass(), 0, 2.1, -4.51); for (const sx of [-0.7, 0.7]) { bx(0.3, 0.14, 0.03, E(0xfff0c0, 0.7), sx, 0.95, 4.515); bx(0.3, 0.14, 0.03, E(0xff2010, 0.6), sx, 0.95, -4.515); } for (const z of [-3, 3]) { bx(2.4, 0.4, 2.0, M.dark, 0, 0.3, z); for (const sx of [-1.15, 1.15]) for (const dz of [-0.6, 0.6]) cy(0.32, 0.32, 0.12, steel(), sx, 0.32, z + dz, 0, 0, HP, 14); } } },
  ticket: { w: 0.9, d: 0.6, b() { rb(0.9, 1.75, 0.6, C(R.pick([0x1c3a6a, 0x7a2a1c, 0x3a3d40]), 0.5, 0.3), 0, 0.875, 0, 0.04); bx(0.5, 0.4, 0.02, E(0x6fc0ff, 0.6), 0, 1.3, 0.305); bx(0.5, 0.25, 0.02, C(0x101214, 0.4, 0.5), 0, 0.9, 0.305); bx(0.3, 0.06, 0.03, M.dark, 0, 0.6, 0.31); } },
  turnstile: { w: 2.6, d: 1.1, b() { const s = steel(); for (let k = 0; k < 3; k++) { const x = -1.1 + k * 1.1; rb(0.3, 1.0, 1.1, s, x, 0.5, 0, 0.05); bx(0.2, 0.02, 0.3, E(k % 2 ? 0x30ff50 : 0xff3020, 0.9), x, 1.01, 0.3); if (k < 2) for (const a of [0, 2.1, 4.2]) cy(0.02, 0.02, 0.6, s, x + 0.42, 0.85, 0, 0, a, 1.1, 6); } }, cols: [[-1.1, 0, 0.3, 1.1], [0, 0, 0.3, 1.1], [1.1, 0, 0.3, 1.1]] },
  bin: { w: 0.6, d: 0.6, b() { cy(0.26, 0.22, 0.8, C(0x2a2d30, 0.6, 0.5), 0, 0.4, 0, 0, 0, 0, 14); cy(0.28, 0.28, 0.05, steel(), 0, 0.82, 0, 0, 0, 0, 14); } },
  kiosk: { w: 2.2, d: 1.6, b() { const c = C(R.pick([0x2c4a3a, 0x6a2a1c, 0x1c3a5a]), 0.6, 0.2); bx(2.2, 1.0, 1.6, c, 0, 0.5, 0); bx(2.3, 0.06, 1.7, M.dark, 0, 1.03, 0); for (const sx of [-1.05, 1.05]) for (const sz of [-0.75, 0.75]) bx(0.08, 1.2, 0.08, c, sx, 1.6, sz); bx(2.4, 0.4, 1.8, c, 0, 2.4, 0); bx(1.8, 0.25, 0.02, E(0xffc860, 0.8), 0, 2.4, 0.91); bx(2.1, 1.2, 0.05, M.dark, 0, 1.6, -0.76); } },
  // desert gas station
  pump: { w: 1.7, d: 0.9, b() { bx(1.7, 0.15, 0.9, M.concrete, 0, 0.075, 0); const c = C(R.pick([0x8a1c14, 0x1c4a7a, 0xa87a18]), 0.45, 0.3); rb(0.8, 1.5, 0.45, c, 0, 0.9, 0, 0.05); bx(0.6, 0.3, 0.02, E(0xc8d8c0, 0.45), 0, 1.3, 0.23); bx(0.6, 0.3, 0.02, E(0xc8d8c0, 0.45), 0, 1.3, -0.23); bx(0.9, 0.22, 0.5, C(0xa8a8a0, 0.5), 0, 1.76, 0); tor(0.2, 0.025, tire(), 0.42, 0.9, 0, 0, HP, 0); cy(0.03, 0.03, 0.22, steel(), 0.42, 1.12, 0, 0, 0, 0, 6); }, cols: [[0, 0, 0.8, 0.45]] },
  canopy: { w: 7.0, d: 5.0, one: true, b() { const w = C(0xb0b0a8, 0.5, 0.2); for (const sx of [-3, 3]) for (const sz of [-2, 2]) { bx(0.3, 4.2, 0.3, w, sx, 2.1, sz); bx(0.5, 0.5, 0.5, C(0xa87a18, 0.8), sx, 0.25, sz); } bx(7.4, 0.4, 5.4, w, 0, 4.4, 0); bx(7.44, 0.14, 5.44, C(0x8a1c14, 0.5), 0, 4.4, 0); for (const sx of [-1.8, 1.8]) bx(1.4, 0.04, 0.3, E(0xfff2d0, 1.3), sx, 4.18, 0); const s = cur; for (const sx of [-1.5, 1.5]) { const g = new THREE.Group(); g.position.set(sx, 0, 0); g.rotation.y = HP; s.add(g); cur = g; PROPS.pump.b(); } cur = s; }, cols: [[-3, -2, 0.4, 0.4], [3, -2, 0.4, 0.4], [-3, 2, 0.4, 0.4], [3, 2, 0.4, 0.4], [-1.5, 0, 0.45, 0.8], [1.5, 0, 0.45, 0.8]] },
  vending: { w: 1.0, d: 0.8, b() { rb(1.0, 1.85, 0.8, C(R.pick([0x8a1c14, 0x1c4a7a]), 0.4, 0.3), 0, 0.925, 0, 0.05); bx(0.62, 1.2, 0.02, E(0xbfd8ff, 0.5), -0.12, 1.1, 0.405); bx(0.16, 0.5, 0.02, M.dark, 0.36, 1.2, 0.405); bx(0.6, 0.16, 0.03, M.dark, -0.12, 0.3, 0.405); } },
  cactus: { w: 0.7, d: 0.7, b() { const g = C(0x3a5a34, 0.85); const h = R.f(1.8, 3); cy(0.2, 0.22, h, g, 0, h / 2, 0, 0, 0, 0, 10); sp(0.2, g, 0, h, 0); for (const s of [-1, 1]) if (R.chance(0.8)) { const y = R.f(0.7, h * 0.6), l = R.f(0.5, 1); cy(0.11, 0.11, 0.45, g, s * 0.3, y, 0, 0, 0, HP, 8); cy(0.11, 0.11, l, g, s * 0.5, y + l / 2, 0, 0, 0, 0, 8); sp(0.11, g, s * 0.5, y + l, 0); sp(0.11, g, s * 0.5, y, 0); } } },
  // snow village
  woodpile: { w: 2.0, d: 1.1, b() { PROPS.logPile.b(); rb(2.0, 0.2, 1.0, getM('snow'), 0, 1.08, 0, 0.09); rb(2.1, 0.16, 0.5, getM('snow'), 0, 0.06, 0.7, 0.07); } },
  snowCar: { w: 1.9, d: 4.4, b() { car(true); } },
  well: { w: 1.7, d: 1.7, b() { const st = getM('stone'); const g = new THREE.CylinderGeometry(0.8, 0.8, 0.9, 16, 1, true); put(g, st, 0, 0.45, 0).material.side = THREE.DoubleSide; tor(0.76, 0.09, st, 0, 0.9, 0, HP, 0, 0); cy(0.7, 0.7, 0.02, C(0x05080c, 0.2, 0.5), 0, 0.3, 0, 0, 0, 0, 16); for (const s of [-1, 1]) bx(0.12, 2.2, 0.12, M.board, s * 0.72, 1.1, 0); cy(0.06, 0.06, 1.5, M.board, 0, 1.9, 0, 0, 0, HP, 8); cone(1.25, 0.7, getM('planks'), 0, 2.55, 0, 4, Math.PI / 4); cone(1.0, 0.5, getM('snow'), 0, 2.75, 0, 4, Math.PI / 4); } },
  cart: { w: 1.5, d: 2.6, b() { bx(1.3, 0.08, 2.0, M.board, 0, 0.7, 0); for (const s of [-1, 1]) { bx(0.06, 0.4, 2.0, M.board, s * 0.65, 0.92, 0); tor(0.42, 0.05, M.board, s * 0.74, 0.46, 0.2, 0, HP, 0); for (let k = 0; k < 3; k++) bx(0.03, 0.8, 0.04, M.board, s * 0.74, 0.46, 0.2, k * 1.05, 0, 0); bx(0.06, 0.06, 1.3, M.board, s * 0.4, 0.55, 1.6, 0.25, 0, 0); } bx(1.3, 0.4, 0.06, M.board, 0, 0.92, -1.0); rb(1.1, 0.25, 1.7, getM('snow'), 0, 0.9, 0, 0.1); } },
  snowman: { w: 0.95, d: 0.95, b() { const s = getM('snow'); sp(0.42, s, 0, 0.36, 0, 1, 0.9, 1); sp(0.3, s, 0, 0.95, 0); sp(0.21, s, 0, 1.38, 0); cone(0.035, 0.22, C(0xc85a14, 0.7), 0, 1.38, 0.3, 6).rotation.x = HP; for (const sx of [-0.07, 0.07]) sp(0.022, M.dark, sx, 1.45, 0.19); for (const sg of [-1, 1]) cy(0.012, 0.012, 0.6, M.board, sg * 0.5, 1.05, 0, 0, 0, sg * 1.1, 5); cy(0.16, 0.16, 0.18, M.dark, 0, 1.64, 0, 0, 0, 0, 10); cy(0.24, 0.24, 0.02, M.dark, 0, 1.56, 0, 0, 0, 0, 10); } },
  snowPine: { w: 1.0, d: 1.0, b() { pine(R.f(8, 12), true); } },
  // military base
  sandbags: { w: 2.6, d: 0.75, b() { const sb = getM('sandbag'); for (let r = 0; r < 4; r++) for (let k = 0; k < (r % 2 ? 3 : 4); k++) rb(0.64, 0.24, 0.4 + (r === 0 ? 0.3 : 0), sb, -0.96 + k * 0.64 + (r % 2 ? 0.32 : 0), 0.12 + r * 0.22, R.f(-0.03, 0.03), 0.1, 0, R.f(-0.08, 0.08), 0); } },
  hesco: { w: 1.4, d: 1.4, b() { bx(1.4, 1.35, 1.4, getM('sandbag'), 0, 0.675, 0); for (const s of [-0.7, 0.7]) { bx(0.03, 1.4, 1.44, steel(), s, 0.7, 0); bx(1.44, 1.4, 0.03, steel(), 0, 0.7, s); } sp(0.66, M.dirt, 0, 1.33, 0, 1, 0.22, 1); } },
  truck: { w: 2.4, d: 6.2, b() { const o = C(0x3a4230, 0.7, 0.2), cv = fabric(0x4a5038); rb(2.2, 1.5, 1.7, o, 0, 1.55, 2.15, 0.12); rb(2.0, 0.55, 0.6, glass(), 0, 1.95, 2.9, 0.08, -0.25, 0, 0); rb(2.2, 0.7, 1.0, o, 0, 1.15, 2.7, 0.1); bx(2.3, 0.25, 4.0, o, 0, 1.0, -1.0); const g = new THREE.CylinderGeometry(1.15, 1.15, 3.9, 14, 1, false, 0, Math.PI); g.rotateZ(HP); g.rotateY(HP); put(g, cv, 0, 1.75, -1.0); bx(2.3, 0.7, 3.9, cv, 0, 1.45, -1.0); for (const sx of [-1, 1]) for (const sz of [2.2, -0.6, -2.2]) cy(0.5, 0.5, 0.32, tire(), sx * 1.0, 0.5, sz, 0, 0, HP, 16); bx(2.3, 0.22, 0.14, C(0x1a1a1c, 0.6, 0.5), 0, 0.75, 3.05); for (const sx of [-0.8, 0.8]) bx(0.26, 0.2, 0.04, C(0xc8c2a8, 0.25, 0.3), sx, 1.25, 3.2); } },
  ammo: { w: 1.6, d: 1.0, b() { const o = C(0x3a4230, 0.75, 0.1), y = C(0xa8901c, 0.8); for (const [x, yy, z, ry] of [[-0.38, 0, 0, 0], [0.4, 0, 0.05, 0.1], [0, 0.42, 0, -0.15]]) { bx(0.74, 0.4, 0.9, o, x, yy + 0.2, z, 0, ry, 0); bx(0.75, 0.06, 0.91, y, x, yy + 0.3, z, 0, ry, 0); bx(0.2, 0.03, 0.03, steel(), x, yy + 0.2, z + 0.46, 0, ry, 0); } } },
  hedgehog: { w: 1.5, d: 1.5, b() { const r = rust(); bx(0.14, 2.0, 0.14, r, 0, 0.7, 0, 0.78, 0, 0); bx(0.14, 2.0, 0.14, r, 0, 0.7, 0, -0.78, HP, 0.0); bx(0.14, 2.0, 0.14, r, 0, 0.7, 0, 0, 0, 0.95); }, cols: [[0, 0, 0.9, 0.9]] },
  tentMil: { w: 3.2, d: 4.0, one: true, b() { tent(3.2, 4.0, 0x3a4230); } },
  // ---- landmarks / set dressing (placed first by a level's recipe, see LEVELS) ----
  wreck: { w: 2.2, d: 4.6, b() { sub(() => car(false, R.pick([0x2a2420, 0x3a2a22, 0x22201e])), 0, 0.08, 0, R.f(-0.05, 0.05), R.f(-0.15, 0.15), R.pick([-0.14, 0.14])); bx(1.5, 0.04, 1.0, C(0x050505, 1), 0, 0.03, 0); rb(1.2, 0.3, 0.9, C(0x2a1c14, 1), 0.4, 0.15, 1.9, 0.08, 0.2, 0.5, 0.3); } },
  barricade: { w: 2.6, d: 0.8, b() { const sb = getM('sandbag'); for (let k = 0; k < 4; k++) rb(0.64, 0.26, 0.5, sb, -0.96 + k * 0.64, 0.13, 0.12, 0.1, 0, R.f(-0.1, 0.1), 0); for (const sx of [-1.1, 1.1]) bx(0.12, 1.5, 0.12, M.board, sx, 0.75, -0.2); for (const s of [-1, 1]) bx(2.6, 0.22, 0.06, M.board, 0, 0.95, -0.2, 0, 0, s * 0.42); bx(2.5, 0.2, 0.06, M.board, 0, 1.35, -0.2, 0, 0, R.f(-0.06, 0.06)); }, cols: [[0, 0, 2.6, 0.8]] },
  rubble: { w: 2.2, d: 1.9, b() { const c1 = T('concrete', 0x9a968c), c2 = M.brick; for (let k = 0; k < 9; k++) chunk(R.f(0.18, 0.5), R.f(-0.8, 0.8), R.f(-0.65, 0.65), k % 3 ? c1 : c2); for (let k = 0; k < 4; k++) cy(0.02, 0.02, R.f(0.8, 1.6), rust(), R.f(-0.6, 0.6), 0.4, R.f(-0.5, 0.5), R.f(-0.9, 0.9), 0, R.f(-0.9, 0.9), 5); bx(1.4, 0.12, 0.9, M.concrete, 0.2, 0.3, -0.2, 0.3, 0.6, 0.1); } },
  generator: { w: 1.8, d: 1.1, one: true, b() { const y = C(0xb08a14, 0.55, 0.4), d = C(0x1a1a1c, 0.6, 0.5); bx(1.8, 0.12, 1.1, d, 0, 0.06, 0); rb(1.6, 0.95, 0.9, y, 0, 0.6, 0, 0.06); bx(0.6, 0.5, 0.02, C(0x101214, 0.4, 0.5), -0.35, 0.65, 0.46); cy(0.07, 0.07, 0.8, rust(), 0.6, 1.4, -0.2, 0, 0, 0, 8); for (let k = 0; k < 5; k++) bx(0.04, 0.5, 0.02, d, 0.2 + k * 0.1, 0.6, 0.46); const led = blinkMat('g'); addBlink(led, new THREE.Color(0x30ff50).multiplyScalar(3), 0x041004, 0.8, 1); bx(0.08, 0.08, 0.03, led, -0.55, 0.95, 0.46); cy(0.05, 0.05, 2.2, d, -0.75, 0.1, 0.6, HP, 0.6, 0, 6); } },
  policeCar: { w: 1.9, d: 4.4, b() { car(false, 0x16181c); for (const s of [-1, 1]) bx(0.02, 0.5, 1.8, C(0xd8d8d4, 0.4, 0.3), s * 0.93, 0.68, 0.1); lightBar(1.5, -0.15); } },
  ambulance: { w: 2.1, d: 5.0, b() { const w = C(0xd8d8d0, 0.45, 0.3); rb(2.0, 1.85, 3.4, w, 0, 1.3, -0.75, 0.12); rb(2.0, 1.05, 1.5, w, 0, 0.9, 1.7, 0.14); rb(1.8, 0.6, 0.7, glass(), 0, 1.55, 1.25, 0.1, -0.35, 0, 0); for (const s of [-1, 1]) bx(0.02, 0.25, 3.3, C(0x9a1a14, 0.5), s * 1.005, 1.3, -0.75); for (const sx of [-1, 1]) for (const sz of [-1.6, 1.6]) cy(0.36, 0.36, 0.26, tire(), sx * 0.92, 0.36, sz, 0, 0, HP, 16); lightBar(2.3, 0.85); } },
  hay: { w: 2.4, d: 1.3, b() { const h = T('sandbag', 0xd8b050); for (const sx of [-0.6, 0.6]) rb(1.15, 0.6, 1.2, h, sx, 0.3, R.f(-0.05, 0.05), 0.08, 0, R.f(-0.1, 0.1), 0); rb(1.15, 0.6, 1.2, h, R.f(-0.3, 0.3), 0.9, 0, 0.08, 0, R.f(-0.3, 0.3), 0); } },
  standingStone: { w: 1.2, d: 1.0, b() { const st = getM('stone'); const g = new THREE.BoxGeometry(0.9, R.f(2.2, 3.2), 0.6, 2, 3, 2); const p = g.attributes.position; const ph = R.f(0, 6); for (let k = 0; k < p.count; k++) { const f = 0.95 + 0.12 * Math.sin(p.getY(k) * 2.3 + ph) - 0.15 * Math.max(0, p.getY(k) / g.parameters.height); p.setXYZ(k, p.getX(k) * f, p.getY(k), p.getZ(k) * f); } g.computeVertexNormals(); put(g, st, 0, g.parameters.height / 2 - 0.1, 0, R.f(-0.06, 0.06), R.f(0, 3), R.f(-0.06, 0.06)); } },
};

// ---------- outdoor scenery (not solid, never blocks a zombie's way to a window) ----------
// c: { out(n, r0, r1, clear, fn(x, z)), yard(n, fn(x, z)) } from levels.js; fn runs with a fresh group at (x, z)
const deco = (c, n, r0, r1, clear, fn, opts) => c.out(n, r0, r1, clear, (x, z) => { cur = new THREE.Group(); cur.position.set(x, 0, z); cur.rotation.y = R.f(0, 6.28); cur.userData.solid = false; if (opts && opts.cast === false) cur.userData.cast = false; levelRoot.add(cur); fn(x, z); });
const S = {
  deadTrees: (c, n) => deco(c, n, 3, 34, 1.5, () => deadTree(R.f(4, 8), R.f(0.18, 0.32))),
  pines: (c, n, snow) => deco(c, n, 3, 38, 2, () => pine(R.f(7, 14), snow)),
  rocks: (c, n) => deco(c, n, 1, 26, 0.6, () => rock(R.f(0.2, 0.75))),
  graves: (c, n) => deco(c, n, 2, 24, 0.8, () => gravestone(0, 0)),
  cacti: (c, n) => deco(c, n, 3, 34, 1, () => PROPS.cactus.b()),
  dunes: (c, n, mat = 'sand') => deco(c, n, 16, 70, 14, () => { const r = R.f(9, 22); sp(r, getM(mat), 0, -r * 0.05, 0, 1, R.f(0.1, 0.2), R.f(0.6, 1)); }, { cast: false }),
  drifts: (c, n) => deco(c, n, 1, 30, 1.5, () => { const r = R.f(1, 3); sp(r, getM('snow'), 0, 0, 0, 1, 0.22, R.f(0.6, 1)); }, { cast: false }),
  buildings: (c, n) => c.out(n, 12, 60, 11, (x, z) => { const w = R.f(9, 16), h = R.f(8, 26), d = R.f(9, 16); addBox(x, h / 2, z, w, h, d, memo('bldg', () => new THREE.MeshStandardMaterial({ map: tex('facade'), emissiveMap: tex('windowsLit'), emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.9 })), { collide: false, solid: false, uv: 0.09 }); }),
  cabins: (c, n) => deco(c, n, 12, 46, 6, () => { cur.rotation.y = R.i(0, 3) * HP; bx(6, 2.8, 5, getM('logs'), 0, 1.4, 0); const g = new THREE.CylinderGeometry(3.6, 3.6, 5.4, 3, 1); g.rotateY(Math.PI); g.rotateX(HP); put(g, getM('snow'), 0, 2.8 + 1.8, 0).scale.y = 0.6; for (const sx of [-1.6, 1.6]) bx(0.9, 0.8, 0.05, E(0xffc070, 1.1), sx, 1.6, 2.51); bx(0.6, 2.2, 0.6, getM('stone'), 2, 4.6, -1); }),
  towers: (c, n) => deco(c, n, 10, 30, 3, () => { cur.rotation.y = R.i(0, 3) * HP; const f = C(0x2a2d30, 0.6, 0.5); for (const sx of [-1.2, 1.2]) for (const sz of [-1.2, 1.2]) bx(0.16, 6, 0.16, f, sx, 3, sz); bx(3, 0.14, 3, f, 0, 6, 0); for (const s of [-1.45, 1.45]) { bx(0.06, 1.1, 3, getM('corrugated'), s, 6.6, 0); bx(3, 1.1, 0.06, getM('corrugated'), 0, 6.6, s); } bx(3.4, 0.1, 3.4, getM('corrugated'), 0, 8.2, 0); for (const sx of [-1.4, 1.4]) for (const sz of [-1.4, 1.4]) bx(0.08, 1.1, 0.08, f, sx, 7.65, sz); sp(0.22, E(0xfff6e0, 2), 0, 7.2, 1.5); }),
  chimneys: (c, n) => deco(c, n, 20, 60, 6, () => { const h = R.f(18, 34); cy(1.1, 1.8, h, M.brick, 0, h / 2, 0, 0, 0, 0, 12); sp(0.25, E(0xff2010, 2), 0, h + 0.2, 0); bx(8, 6, 7, M.concrete, R.f(-6, 6), 3, R.f(4, 8)); }),
  poles: (c, n) => deco(c, n, 4, 40, 1.5, () => { const w = T('wood', 0x54463a); cy(0.1, 0.13, 8, w, 0, 4, 0, 0, 0, 0, 8); bx(2.0, 0.1, 0.1, w, 0, 7.4, 0); for (const sx of [-0.9, 0.9]) cy(0.03, 0.03, 0.14, steel(), sx, 7.52, 0, 0, 0, 0, 6); }),
  wrecks: (c, n) => deco(c, n, 3, 26, 3.5, () => car(false)),
  burnt: (c, n) => deco(c, n, 3, 26, 3.5, () => PROPS.wreck.b()),
  // broad-leaf tree; leaf colour from setFoliage (autumn orange, summer green...)
  trees: (c, n) => deco(c, n, 3, 34, 2, () => { const h = R.f(5, 8), bark = T('wood', 0x3e3226), lc = leafHex ?? 0x2c4a20; cy(0.16, 0.3, h * 0.6, bark, 0, h * 0.3, 0, R.f(-0.06, 0.06), 0, R.f(-0.06, 0.06), 8);
    for (let k = 0; k < 5; k++) sp(R.f(1.1, 1.9), C(new THREE.Color(lc).offsetHSL(0, 0, R.pick([-0.05, 0, 0.05])).getHex(), 1), R.f(-1, 1), h * R.f(0.62, 0.9), R.f(-1, 1), 1, R.f(0.7, 0.9), 1); }),
  // still water: dark, glossy, catches the lamp light
  ponds: (c, n, hex = 0x0a141a) => deco(c, n, 6, 40, 4, () => { const m = memo('water' + hex, () => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.06, metalness: 0.7 })); const g = new THREE.CircleGeometry(R.f(3, 7), 24); g.rotateX(-HP); put(g, m, 0, 0.015, 0).scale.set(1, 1, R.f(0.5, 0.9)); }, { cast: false }),
  stones: (c, n) => deco(c, n, 4, 20, 2, () => PROPS.standingStone.b()),
  hay: (c, n) => deco(c, n, 4, 24, 2.5, () => PROPS.hay.b()),
  grass(c, n, hex = 0xffffff) { // instanced tufts, also inside open-air zones (c.grass: level override, 0 = none)
    if (c.grass === 0) return; if (c.grass != null) hex = c.grass;
    const gt = memo('grassTex', () => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'); for (let i = 0; i < 70; i++) { const x = 10 + Math.random() * 108; g.strokeStyle = 'rgb(' + ((40 + Math.random() * 35) | 0) + ',' + ((50 + Math.random() * 30) | 0) + ',' + ((25 + Math.random() * 15) | 0) + ')'; g.lineWidth = 1 + Math.random() * 1.5; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x - 10 + Math.random() * 20, 60 + Math.random() * 30, x - 25 + Math.random() * 50, 10 + Math.random() * 60); g.stroke(); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; });
    const gm = memo('grassMat' + hex, () => new THREE.MeshStandardMaterial({ map: gt, color: hex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }));
    const tuft = mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(0.7, 0.45).translate(0, 0.22, 0).rotateY((k * Math.PI) / 3)));
    const pts = []; c.out(Math.round(n * 0.7), 0.4, 26, 0, (x, z) => pts.push([x, z])); c.yard(Math.round(n * 0.3), (x, z) => pts.push([x, z]));
    if (!pts.length) { tuft.dispose(); return; }
    const im = new THREE.InstancedMesh(tuft, gm, pts.length); const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0);
    pts.forEach(([x, z], i) => { const sc = R.f(0.6, 1.5); q.setFromAxisAngle(up, R.f(0, 6)); mtx.compose(new V3(x, 0, z), q, new V3(sc, sc * R.f(0.7, 1.3), sc)); im.setMatrixAt(i, mtx); });
    im.receiveShadow = true; levelRoot.add(im);
  },
};

// ---------- skies ----------
export const SKIES = {
  night: { top: 0x04060c, hor: 0x121a2c, fog: 0x0a0c12, dens: 0.04, hemi: [0x7080a8, 0x30251a, 1.6], dir: 0x9aaee0, dirI: 1.25, sun: [-0.5, 0.75, -0.6], moon: 0xe8dcc8, halo: 0x9ab0ff, stars: 1, glow: 0.35, weather: 'motes' },
  dusk: { top: 0x161630, hor: 0xb85a34, fog: 0x2a1c1e, dens: 0.028, hemi: [0xa08878, 0x302018, 1.5], dir: 0xff9a5a, dirI: 2.1, sun: [-0.8, 0.3, -0.5], moon: 0xffb070, halo: 0xff8040, stars: 0.3, glow: 1.6, weather: 'motes' },
  fog: { top: 0x3c4448, hor: 0x687074, fog: 0x4a5256, dens: 0.062, hemi: [0x9aa4aa, 0x3a3a34, 1.9], dir: 0xcfd8e0, dirI: 0.7, sun: [0.4, 0.8, 0.3], moon: 0, stars: 0, glow: 0.2, weather: 'mist', exposure: 1.0 },
  blood: { top: 0x0a0406, hor: 0x3a0e10, fog: 0x140809, dens: 0.042, hemi: [0x8a6060, 0x2a1814, 1.5], dir: 0xff7060, dirI: 1.2, sun: [0.5, 0.6, -0.6], moon: 0xd03020, halo: 0xff2010, stars: 0.5, glow: 0.9, weather: 'ash' },
  storm: { top: 0x080a0e, hor: 0x1c2228, fog: 0x10141a, dens: 0.05, hemi: [0x6a7888, 0x24221e, 1.5], dir: 0x9ab0c8, dirI: 0.7, sun: [0.3, 0.8, 0.5], moon: 0, stars: 0, glow: 0.1, lightning: true, weather: 'rain' },
  snowNight: { top: 0x080e1c, hor: 0x26344c, fog: 0x161e2a, dens: 0.046, hemi: [0x90a8d0, 0x505868, 1.9], dir: 0xb0c8ff, dirI: 1.5, sun: [-0.4, 0.7, -0.6], moon: 0xe8eeff, halo: 0x9ab0ff, stars: 0.8, glow: 0.35, weather: 'snow' },
  blizzard: { top: 0x2a323c, hor: 0x56606c, fog: 0x3c4650, dens: 0.075, hemi: [0xa0b0c8, 0x505868, 2.0], dir: 0xcfd8e8, dirI: 0.6, sun: [0.3, 0.8, 0.4], moon: 0, stars: 0, glow: 0.1, weather: 'blizzard', exposure: 1.0 },
  desertDusk: { top: 0x1c1a34, hor: 0xd08040, fog: 0x3a2a22, dens: 0.022, hemi: [0xb09070, 0x4a3420, 1.6], dir: 0xffa860, dirI: 2.3, sun: [0.8, 0.28, 0.5], moon: 0xffc080, halo: 0xff9040, stars: 0.3, glow: 1.8, weather: 'motes' },
  sandstorm: { top: 0x5a4630, hor: 0x8a6c44, fog: 0x6a5436, dens: 0.07, hemi: [0xb09870, 0x4a3a24, 1.8], dir: 0xffd0a0, dirI: 0.8, sun: [0.5, 0.7, 0.3], moon: 0, stars: 0, glow: 0.3, weather: 'sand', exposure: 0.95 },
  under: { top: 0x020203, hor: 0x030304, fog: 0x030304, dens: 0.055, hemi: [0x485060, 0x1a1a1a, 1.1], dir: 0x000000, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'motes' },
  // ---- per-level moods. day: outdoor lamps stay dark; torch: player flashlight; lamps: how the level's lamps are changed (broken / red / green / sodium / cold); pulse: emergency throb ----
  noon: { top: 0x2f62a0, hor: 0xa9c2d4, fog: 0x9fb0bc, dens: 0.011, hemi: [0xd0e0f8, 0x5a5040, 2.3], dir: 0xfff2dc, dirI: 3.0, sun: [0.35, 0.9, 0.25], moon: 0xfff8e8, halo: 0xfff0c0, stars: 0, glow: 0.7, clouds: 0.45, cloudCol: 0xe6edf2, weather: 'motes', day: true, exposure: 0.92 },
  golden: { top: 0x26386a, hor: 0xe8985a, fog: 0x8a6a54, dens: 0.017, hemi: [0xd8a888, 0x4a3020, 2.0], dir: 0xffa456, dirI: 3.0, sun: [-0.85, 0.2, -0.45], moon: 0xffd090, halo: 0xff9a40, stars: 0, glow: 2.2, clouds: 0.35, cloudCol: 0x9a6458, weather: 'motes', day: true, exposure: 1.0 },
  dawn: { top: 0x34467a, hor: 0xd8a2a2, fog: 0x7a7284, dens: 0.022, hemi: [0xb8b0d0, 0x3a3440, 1.9], dir: 0xffc4a8, dirI: 2.0, sun: [0.8, 0.2, 0.45], moon: 0xffe4d8, halo: 0xffb0a0, stars: 0.15, glow: 1.5, clouds: 0.4, cloudCol: 0x9a8296, weather: 'motes', day: true, exposure: 1.05 },
  overcast: { top: 0x545a62, hor: 0x868c92, fog: 0x767c82, dens: 0.024, hemi: [0xb4bcc4, 0x4a4840, 2.2], dir: 0xd8dce0, dirI: 0.9, sun: [0.3, 0.9, 0.3], moon: 0, stars: 0, glow: 0.15, clouds: 0.95, cloudCol: 0x6a7076, weather: 'motes', day: true, exposure: 1.0 },
  moonlit: { top: 0x040a1a, hor: 0x1a2c4c, fog: 0x0c1526, dens: 0.03, hemi: [0x7c94cc, 0x202838, 1.9], dir: 0xa8c4ff, dirI: 1.9, sun: [-0.4, 0.6, -0.7], moon: 0xf2f6ff, halo: 0x9abaff, stars: 1, glow: 0.45, weather: 'motes', lamps: 'cold' },
  pitch: { top: 0x010102, hor: 0x030306, fog: 0x020203, dens: 0.085, hemi: [0x3a4258, 0x0c0c0c, 0.42], dir: 0x000000, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'motes', torch: true, lamps: 'broken', exposure: 1.15 },
  emergency: { top: 0x0a0204, hor: 0x2a0606, fog: 0x140304, dens: 0.048, hemi: [0x9a4040, 0x1a0a08, 1.0], dir: 0xff3020, dirI: 0.45, sun: [0.3, 0.8, -0.4], moon: 0, stars: 0.2, glow: 0.4, weather: 'motes', pulse: 0.7, lamps: 'red' },
  toxic: { top: 0x08120a, hor: 0x2a4a20, fog: 0x1a2c14, dens: 0.058, hemi: [0x94b884, 0x1a2010, 1.5], dir: 0xb4ff84, dirI: 0.6, sun: [0.4, 0.7, 0.3], moon: 0xc8ff90, halo: 0x80ff40, stars: 0, glow: 0.6, weather: 'spores', lamps: 'green' },
  swamp: { top: 0x10180e, hor: 0x3a4a30, fog: 0x283222, dens: 0.062, hemi: [0x94a484, 0x2a2418, 1.7], dir: 0xc8d8a0, dirI: 0.5, sun: [0.3, 0.8, 0.2], moon: 0xd8e0b0, halo: 0x90a070, stars: 0.2, glow: 0.25, weather: 'mist' },
  inferno: { top: 0x140604, hor: 0x8a2c0c, fog: 0x2a0e06, dens: 0.038, hemi: [0xc87454, 0x2a1008, 1.6], dir: 0xff6a2a, dirI: 1.6, sun: [0.6, 0.22, -0.5], moon: 0, stars: 0, glow: 1.8, clouds: 0.6, cloudCol: 0x2a0c06, weather: 'embers', lamps: 'sodium' },
  aurora: { top: 0x020816, hor: 0x0c2232, fog: 0x0a1620, dens: 0.03, hemi: [0x84c4b4, 0x303848, 1.8], dir: 0x94e4d4, dirI: 1.3, sun: [-0.3, 0.7, 0.6], moon: 0, stars: 1, glow: 0.3, aurora: 0x1a9a5a, weather: 'snow' },
  snowDay: { top: 0x5a88c0, hor: 0xc8d8e8, fog: 0xb4c4d4, dens: 0.02, hemi: [0xd8e8ff, 0x8090a0, 2.3], dir: 0xfff8f0, dirI: 2.8, sun: [0.4, 0.6, 0.5], moon: 0xffffff, halo: 0xfff8e0, stars: 0, glow: 0.7, clouds: 0.35, cloudCol: 0xf0f4f8, weather: 'snow', day: true, exposure: 0.82 },
  desertNoon: { top: 0x3a76bc, hor: 0xe0d0b0, fog: 0xc8b494, dens: 0.012, hemi: [0xf0e0c0, 0x8a6a40, 2.3], dir: 0xfff0c8, dirI: 3.4, sun: [0.2, 0.95, 0.2], moon: 0xffffff, halo: 0xfff0b0, stars: 0, glow: 0.9, weather: 'motes', day: true, exposure: 0.86 },
  // underground (metro): no sky, the fog and the lamps carry the mood
  underCold: { top: 0x020304, hor: 0x040608, fog: 0x04070a, dens: 0.05, hemi: [0x5a7494, 0x151a20, 1.2], dir: 0, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'drip', lamps: 'cold' },
  underRed: { top: 0x080102, hor: 0x0a0203, fog: 0x0e0203, dens: 0.05, hemi: [0x8a3434, 0x1a0808, 0.9], dir: 0, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'motes', pulse: 0.75, lamps: 'red' },
  underGreen: { top: 0x020402, hor: 0x040804, fog: 0x061006, dens: 0.06, hemi: [0x6a9a5a, 0x101808, 1.1], dir: 0, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'spores', lamps: 'green' },
  underDust: { top: 0x0a0806, hor: 0x14100c, fog: 0x1a140e, dens: 0.07, hemi: [0xa08c74, 0x201810, 1.3], dir: 0, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'dust', lamps: 'sodium' },
  underPitch: { top: 0x010101, hor: 0x010101, fog: 0x010102, dens: 0.09, hemi: [0x30384a, 0x080808, 0.35], dir: 0, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'motes', torch: true, lamps: 'broken' },
  underFire: { top: 0x0a0402, hor: 0x140804, fog: 0x160804, dens: 0.05, hemi: [0xa86444, 0x201008, 1.3], dir: 0, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'embers', lamps: 'sodium' },
  underSodium: { top: 0x040302, hor: 0x080604, fog: 0x0c0906, dens: 0.055, hemi: [0x9a8058, 0x1a140c, 1.2], dir: 0, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'steam', lamps: 'sodium' },
  underBlood: { top: 0x060102, hor: 0x0a0203, fog: 0x100304, dens: 0.05, hemi: [0x9a5050, 0x1a0a0a, 1.1], dir: 0, dirI: 0, sun: [0, 1, 0], moon: 0, stars: 0, glow: 0, weather: 'ash' },
};
// how a mood recolours the level's lamps
export const LAMP_MOODS = {
  broken: { keep: 0.35, flick: 'broken' },
  red: { color: 0xff2414, mult: 0.9, pulse: true },
  green: { color: 0xb8ff7a, mult: 0.85 },
  sodium: { color: 0xff9a3a, mult: 1.0 },
  cold: { color: 0xbcd4ff, mult: 0.95 },
  blood: { color: 0xff5a40, mult: 0.85 },
  day: { color: 0xfff6ea, mult: 0.7 },
};

// ---------- the ten themes ----------
// style: kind 'in' (walls + ceiling) or 'out' (fenced yard); wall / floor surface names; lamp; props [[name, weight]]; dens = m2 of floor per prop; wt = how often it is picked for extra zones
const warm = { kind: 'hang', color: 0xffb070, int: 34 }, pole = (color = 0xffc890, int = 26) => ({ kind: 'pole', color, int }), tube = (color = 0xcfe6d8, int = 30) => ({ kind: 'tube', color, int });
export const THEMES = [
  { id: 'house', ground: 'grass', skies: ['night', 'storm', 'fog', 'night', 'dusk'],
    styles: [
      { kind: 'in', wall: 'wallpaper', floor: 'woodFloor', ceil: 0x3a3530, beams: true, lamp: warm, dens: 30, props: [['sofa', 3], ['table', 3], ['armchair', 2], ['bookcase', 2], ['cabinet', 2]] },
      { kind: 'in', wall: 'plaster', floor: 'woodFloor', ceil: 0x3a3530, lamp: { kind: 'hang', color: 0xffc890, int: 28 }, dens: 30, props: [['bed', 4], ['cabinet', 2], ['bookcase', 1], ['armchair', 1]] },
      { kind: 'in', wall: 'whiteTile', floor: 'tiles', ceil: 0x4a4a46, lamp: tube(0xe8f0e0, 26), dens: 32, props: [['counter', 3], ['fridge', 2], ['table', 3], ['cabinet', 1]] },
      { kind: 'out', wall: 'planks', floor: null, lamp: pole(), wt: 0.6, dens: 55, props: [['shed', 2], ['logPile', 2], ['barrels', 1], ['car', 1], ['deadTreeIn', 2]] },
    ],
    decor(c) { S.deadTrees(c, 26); S.rocks(c, 40); S.grass(c, 900, 0xc8d0b0); S.poles(c, 4); } },
  { id: 'street', ground: 'asphalt', skies: ['night', 'dusk', 'storm', 'night', 'fog'],
    styles: [
      { kind: 'out', wall: 'brick', h: 3.6, floor: null, lamp: pole(0xffc070, 30), dens: 50, size: [20, 28], props: [['car', 4], ['van', 1], ['dumpster', 2], ['jersey', 3], ['barrels', 2], ['busStop', 1], ['tires', 1], ['crates', 1]] },
      { kind: 'out', wall: 'concrete', h: 3.0, floor: null, lamp: pole(0xbfd8ff, 28), dens: 50, props: [['jersey', 4], ['car', 3], ['crates', 2], ['barrels', 2], ['dumpster', 1]] },
      { kind: 'in', wall: 'plaster', floor: 'tiles', ceil: 0x3a3a38, lamp: tube(), wt: 0.7, dens: 34, props: [['rack', 3], ['counter', 2], ['vending', 1], ['crates', 2]] },
    ],
    decor(c) { S.buildings(c, 16); S.wrecks(c, 5); S.poles(c, 5); S.rocks(c, 12); } },
  { id: 'forest', ground: 'grass', skies: ['night', 'fog', 'dusk', 'storm', 'night'],
    styles: [
      { kind: 'out', wall: 'logs', floor: null, lamp: pole(0xffb060, 22), fire: true, dens: 48, size: [20, 28], props: [['tent', 3], ['logPile', 2], ['bigTree', 4], ['boulder', 2], ['stump', 2], ['crates', 1], ['barrels', 1]] },
      { kind: 'in', wall: 'logs', floor: 'woodFloor', ceil: 0x2c241c, beams: true, lamp: warm, wt: 0.6, dens: 30, props: [['bed', 2], ['table', 3], ['cabinet', 2], ['crates', 2], ['armchair', 1]] },
    ],
    decor(c) { S.pines(c, 60, false); S.deadTrees(c, 10); S.rocks(c, 40); S.grass(c, 1300, 0xb8d0a0); } },
  { id: 'cemetery', ground: 'grass', skies: ['fog', 'blood', 'night', 'storm', 'fog'],
    styles: [
      { kind: 'out', wall: 'stone', h: 2.8, floor: null, lamp: pole(0xa8e0b8, 22), dens: 40, size: [20, 28], props: [['graveRow', 6], ['tomb', 3], ['obelisk', 2], ['angel', 2], ['deadTreeIn', 2], ['mausoleum', 1]] },
      { kind: 'in', wall: 'stone', floor: 'tiles', ceil: 0x2a2a2a, lamp: { kind: 'hang', color: 0xa8e0b8, int: 26 }, wt: 0.5, dens: 30, props: [['tomb', 4], ['angel', 1], ['pillar', 2], ['crates', 1]] },
    ],
    decor(c) { S.graves(c, 70); S.deadTrees(c, 26); S.rocks(c, 20); S.grass(c, 1000, 0xa0b098); } },
  { id: 'factory', ground: 'asphalt', skies: ['night', 'dusk', 'storm', 'blood', 'night'],
    styles: [
      { kind: 'in', wall: 'concrete', floor: 'concrete', ceil: 0x2a2c2e, beams: true, lamp: { kind: 'hang', color: 0xffd0a0, int: 38 }, dens: 34, size: [18, 26], props: [['machine', 4], ['tank', 2], ['conveyor', 2], ['pallet', 3], ['pillar', 2], ['forklift', 1], ['barrels', 2], ['rack', 2]] },
      { kind: 'in', wall: 'corrugated', floor: 'concrete', ceil: 0x2a2c2e, beams: true, lamp: tube(0xd8e8ff, 32), dens: 32, props: [['rack', 4], ['pallet', 4], ['crates', 2], ['forklift', 1], ['barrels', 2]] },
      { kind: 'out', wall: 'corrugated', h: 3.0, floor: null, lamp: pole(0xffc070, 28), wt: 0.4, dens: 50, props: [['van', 1], ['pallet', 3], ['barrels', 3], ['dumpster', 2], ['tank', 1]] },
    ],
    decor(c) { S.chimneys(c, 5); S.buildings(c, 6); S.rocks(c, 14); S.poles(c, 4); } },
  { id: 'hospital', ground: 'asphalt', skies: ['night', 'storm', 'blood', 'fog', 'night'],
    styles: [
      { kind: 'in', wall: 'whiteTile', floor: 'lino', ceil: 0x6a6e6a, lamp: tube(0xcfe8d8, 30), dens: 28, props: [['hospBed', 5], ['curtain', 3], ['medCabinet', 2], ['gurney', 2], ['chairs', 1]] },
      { kind: 'in', wall: 'plaster', floor: 'lino', ceil: 0x6a6e6a, lamp: tube(0xd8e8ff, 28), dens: 30, props: [['desk', 2], ['chairs', 4], ['vending', 1], ['medCabinet', 1], ['gurney', 1]] },
      { kind: 'out', wall: 'concrete', h: 3.0, floor: 'asphalt', lamp: pole(0xd8e8ff, 28), wt: 0.15, dens: 52, props: [['car', 3], ['jersey', 2], ['bench', 1], ['bin', 1], ['gurney', 1], ['dumpster', 1]] },
    ],
    decor(c) { S.buildings(c, 8); S.wrecks(c, 6); S.deadTrees(c, 10); S.poles(c, 4); } },
  { id: 'metro', ground: 'concrete', skies: ['under'],
    styles: [
      { kind: 'in', wall: 'whiteTile', floor: 'concrete', ceil: 0x2a2a2c, lamp: tube(0xe0e8d0, 30), dens: 30, size: [18, 28], props: [['column', 5], ['bench', 3], ['bin', 2], ['ticket', 2], ['train', 1], ['kiosk', 1]] },
      { kind: 'in', wall: 'concrete', floor: 'tiles', ceil: 0x2a2a2c, lamp: tube(0xffe0b0, 26), dens: 30, props: [['turnstile', 2], ['ticket', 3], ['bench', 2], ['column', 3], ['kiosk', 1], ['bin', 2]] },
    ],
    decor() {} },
  { id: 'desert', ground: 'sand', skies: ['desertDusk', 'night', 'sandstorm', 'desertDusk', 'blood'],
    styles: [
      { kind: 'out', wall: 'corrugated', h: 2.8, floor: 'asphalt', lamp: pole(0xffe0b0, 28), dens: 60, size: [22, 28], props: [['canopy', 2], ['car', 3], ['tires', 2], ['barrels', 2], ['vending', 1], ['crates', 1], ['cactus', 1]] },
      { kind: 'in', wall: 'plaster', floor: 'tiles', ceil: 0x4a4640, lamp: tube(0xfff0d0, 28), wt: 0.8, dens: 32, props: [['rack', 4], ['counter', 2], ['vending', 2], ['crates', 1]] },
      { kind: 'in', wall: 'corrugated', floor: 'concrete', ceil: 0x2a2c2e, beams: true, lamp: warm, wt: 0.6, dens: 36, props: [['car', 2], ['tires', 3], ['rack', 2], ['barrels', 2], ['pallet', 1]] },
    ],
    decor(c) { S.dunes(c, 14); S.cacti(c, 30); S.rocks(c, 40); S.poles(c, 7); S.wrecks(c, 3); } },
  { id: 'snow', ground: 'snow', skies: ['snowNight', 'blizzard', 'snowNight', 'dusk', 'snowNight'],
    styles: [
      { kind: 'out', wall: 'planks', h: 2.8, floor: null, lamp: pole(0xffb060, 26), fire: true, dens: 50, size: [20, 28], props: [['woodpile', 3], ['snowCar', 2], ['well', 1], ['cart', 2], ['snowman', 1], ['snowPine', 3], ['barrels', 1], ['crates', 1]] },
      { kind: 'in', wall: 'logs', floor: 'woodFloor', ceil: 0x2c241c, beams: true, lamp: warm, wt: 0.8, dens: 28, props: [['bed', 2], ['table', 3], ['sofa', 1], ['cabinet', 2], ['bookcase', 1], ['armchair', 2]] },
    ],
    decor(c) { S.pines(c, 46, true); S.cabins(c, 6); S.drifts(c, 40); S.rocks(c, 12); S.dunes(c, 8, 'snow'); },
    snow: true },
  { id: 'military', ground: 'dirt', skies: ['night', 'blood', 'storm', 'dusk', 'fog'],
    styles: [
      { kind: 'out', wall: 'concrete', h: 3.0, floor: null, lamp: pole(0xdfe8ff, 32), dens: 46, size: [22, 30], props: [['sandbags', 5], ['hesco', 3], ['truck', 2], ['ammo', 3], ['hedgehog', 2], ['tentMil', 1], ['barrels', 2], ['jersey', 2]] },
      { kind: 'in', wall: 'concrete', floor: 'concrete', ceil: 0x26282a, lamp: { kind: 'hang', color: 0xff5040, int: 26 }, wt: 0.7, dens: 30, props: [['ammo', 4], ['rack', 3], ['crates', 2], ['desk', 1], ['bed', 1], ['pillar', 1]] },
      { kind: 'in', wall: 'corrugated', floor: 'concrete', ceil: 0x26282a, beams: true, lamp: tube(0xd8e8ff, 30), wt: 0.5, dens: 36, props: [['truck', 1], ['ammo', 3], ['pallet', 2], ['barrels', 2], ['forklift', 1]] },
    ],
    decor(c) { S.towers(c, 4); S.rocks(c, 30); S.deadTrees(c, 12); S.wrecks(c, 2); S.grass(c, 400, 0x9a9a78); } },
];

// Build one prop at (x, z); rot is in quarter turns. Adds its colliders.
export function placeProp(name, x, z, rot, h) {
  const p = PROPS[name]; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot * HP; levelRoot.add(g); cur = g; ceilH = h;
  p.b();
  const odd = rot % 2 === 1, cs = Math.round(Math.cos(rot * HP)), sn = Math.round(Math.sin(rot * HP));
  for (const [cx, cz, cw, cd] of p.cols || [[0, 0, p.w, p.d]]) addCollider(x + cx * cs + cz * sn, z - cx * sn + cz * cs, odd ? cd : cw, odd ? cw : cd);
}
// snow resting on top of a wall (snow theme)
export function snowCap(cx, cz, w, d, y) { cur = levelRoot; const m = put(new RoundedBoxGeometry(w, 0.22, d, 2, 0.1), getM('snow'), cx, y + 0.06, cz); m.userData.solid = false; }
// a post standing on a fence line
export function fencePost(x, z, h, mat) { addBox(x, (h + 0.3) / 2, z, 0.52, h + 0.3, 0.52, mat, { collide: false, solid: false, uv: 0.5 }); }

// ---------- the 100 levels: every level is its own place inside its theme ----------
// V(name en, name ar, line en, line ar, mood (SKIES key), weather ('a' or 'a+b'), layout archetype (levels.js), options)
// options: ground, pal {in, out, floor, tint, ceil}, land [props placed first], barrels / fires (burning drums / campfires), fx [floor + wall dressing],
//          clutter (furniture density x), foliage (tree colour), grass (tuft tint, 0 = none), snow (snow caps), lamp (LAMP_MOODS key), h (indoor ceiling height),
//          deco(c) (replaces the theme scenery), more(c) (adds to it)
const V = (en, ar, den, dar, sky, wx, lay, o = {}) => ({ name: { en, ar }, desc: { en: den, ar: dar }, sky, wx, lay, ...o });
const AUTUMN = 0x8a4416, DEAD = 0x2a2818, BURNT = 0x141210, LUSH = 0x2a5420;
const snowDeco = (c) => { S.pines(c, 40, true); S.drifts(c, 40); S.rocks(c, 10); S.dunes(c, 6, 'snow'); };
export const LEVELS = {
  house: [
    V('Abandoned Farmhouse', 'المزرعة المهجورة', 'Golden light over a farm left to rot. The leaves are still falling.', 'ضوء ذهبي فوق مزرعة تُركت للخراب، وأوراق الخريف ما زالت تتساقط.', 'golden', 'leaves', 'court', { land: ['hay', 'hay'], fx: ['leaves'], foliage: AUTUMN, more(c) { S.trees(c, 14); S.hay(c, 6); } }),
    V('Flooded Basement', 'القبو الغارق', 'No power, ankle-deep water, and something splashing in the dark.', 'لا كهرباء، والماء يغمر الكاحل، وشيء ما يخوض في الظلام.', 'pitch', 'drip', 'cells', { pal: { in: 'concrete', floor: 'concrete', ceil: 0x1e1e1e }, fx: ['puddles', 'puddles', 'debris'], h: 3.0 }),
    V('Burnt Suburb Home', 'بيت الضاحية المحترق', 'The fire took the street. Embers still drift through the ribs of the house.', 'النار التهمت الشارع، والجمر ما زال يتطاير بين أضلاع البيت.', 'inferno', 'embers+ashfall', 'sprawl', { pal: { in: 'charred', floor: 'charred', ceil: 0x141210, tint: 0x8a8078 }, ground: 'dirt', barrels: 2, fx: ['scorch', 'debris'], foliage: BURNT, grass: 0, deco(c) { S.deadTrees(c, 30); S.burnt(c, 4); S.rocks(c, 30); } }),
    V('Storm Night Cottage', 'كوخ ليلة العاصفة', 'Rain hammers the roof. Every lightning strike shows more of them.', 'المطر يطرق السقف، وكل ومضة برق تكشف المزيد منهم.', 'storm', 'rain+mist', 'chain', { ground: 'mud', fx: ['puddles'], grass: 0x8a9a70, pal: { in: 'planks' } }),
    V('Quiet Cul-de-sac', 'الحي الهادئ', 'High noon on a dead-end street. Too bright, too quiet.', 'ظهيرة على شارع مسدود؛ الضوء ساطع والهدوء مريب.', 'noon', 'motes', 'yard', { land: ['car', 'wreck'], fx: ['papers'], foliage: LUSH, more(c) { S.trees(c, 12); S.wrecks(c, 3); } }),
    V('Fog-bound Manor', 'القصر الغارق في الضباب', 'A great hall swallowed by fog. You hear them long before you see them.', 'قاعة كبيرة ابتلعها الضباب؛ تسمعهم قبل أن تراهم بكثير.', 'fog', 'mist', 'hall', { pal: { in: 'brick', floor: 'stone', tint: 0xb0a090 }, fx: ['blood'], clutter: 1.2 }),
    V('Snowed-in Cabin', 'الكوخ المحاصر بالثلج', 'The drifts reach the windows. So do the dead.', 'الثلج يبلغ النوافذ، والموتى كذلك.', 'snowNight', 'snow', 'compact', { pal: { in: 'logs', out: 'planks' }, ground: 'snow', snow: true, grass: 0, deco: snowDeco }),
    V('Blackout Townhouse', 'منزل الانقطاع', 'The grid is down. Only the backup generator\'s red lamps are left.', 'الكهرباء مقطوعة، ولم يبقَ إلا ضوء المولّد الأحمر.', 'emergency', 'none', 'cells', { land: ['generator'], pal: { in: 'plaster' }, fx: ['blood', 'papers'] }),
    V('Overgrown Homestead', 'البيت الريفي المهجور', 'Grey drizzle. Weeds have pushed through the floorboards.', 'رذاذ رمادي، والأعشاب شقّت طريقها بين ألواح الأرضية.', 'overcast', 'drizzle', 'sprawl', { pal: { in: 'plaster', floor: 'lino', tint: 0x9aa890 }, fx: ['grass', 'vines', 'leaves'], foliage: LUSH, more(c) { S.trees(c, 16); } }),
    V('Last Stand Mansion', 'قصر الصمود الأخير', 'Blood-red sky, burning drums and every door barricaded. Hold the line.', 'سماء حمراء كالدم، وبراميل مشتعلة، وكل باب محصّن. اصمد.', 'blood', 'ash', 'hall', { land: ['barricade', 'barricade'], barrels: 3, fx: ['blood', 'debris'], pal: { in: 'wallpaper', floor: 'tiles', tint: 0xa07070 } }),
  ],
  street: [
    V('Gridlocked Avenue', 'الشارع المختنق', 'Everyone tried to leave at once. Grey dust settles on the jam.', 'حاول الجميع الهرب في آنٍ واحد، والغبار الرمادي يكسو الزحام.', 'overcast', 'dust', 'yard', { land: ['wreck', 'car', 'van'], fx: ['debris', 'papers'], clutter: 1.3 }),
    V('Neon Alley', 'زقاق النيون', 'Rain on wet asphalt, flickering signs, nowhere to run.', 'مطر فوق إسفلت مبلل، ولافتات ترتعش، ولا مهرب.', 'night', 'rain', 'chain', { fx: ['puddles', 'neon'], lamp: 'sodium' }),
    V('Burning Intersection', 'التقاطع المشتعل', 'A tanker went up an hour ago. The crossroads are still burning.', 'انفجرت صهريجة قبل ساعة، والتقاطع ما زال يحترق.', 'inferno', 'embers+ashfall', 'sprawl', { land: ['wreck', 'barricade'], barrels: 3, fx: ['scorch', 'debris'], more(c) { S.burnt(c, 5); } }),
    V('Police Checkpoint', 'حاجز الشرطة', 'The cruisers are still flashing. The officers are not.', 'أضواء الدوريات ما زالت تومض، أما رجال الشرطة فلا.', 'moonlit', 'mist', 'court', { land: ['policeCar', 'barricade', 'barricade'], fx: ['papers'] }),
    V('Collapsed Block', 'المبنى المنهار', 'Half the block came down. Noon sun through the dust.', 'نصف المبنى انهار، وشمس الظهيرة تخترق الغبار.', 'noon', 'dust', 'compact', { land: ['rubble', 'rubble', 'rubble'], ground: 'gravel', fx: ['debris', 'debris'], pal: { tint: 0xc8c0b0 } }),
    V('Shuttered Shopping Street', 'شارع المتاجر المغلقة', 'Every shop is dark. Bring the light with you.', 'كل المتاجر مظلمة؛ احمل نورك معك.', 'pitch', 'motes', 'cells', { fx: ['papers', 'blood'] }),
    V('Rainy Bus Depot', 'موقف الحافلات الممطر', 'A storm over the depot. The last bus never left.', 'عاصفة فوق الموقف، والحافلة الأخيرة لم تغادر قط.', 'storm', 'rain', 'hall', { land: ['busStop', 'van'], fx: ['puddles'] }),
    V('Golden Hour Boulevard', 'جادّة الغروب', 'Long shadows, falling leaves, and a long walk to nowhere.', 'ظلال طويلة وأوراق تتساقط وطريق طويل إلى لا مكان.', 'golden', 'leaves', 'yard', { foliage: AUTUMN, fx: ['leaves'], more(c) { S.trees(c, 18); } }),
    V('Barricaded Square', 'الساحة المحصّنة', 'Red flares and burning drums. The last stand of the city watch.', 'مشاعل حمراء وبراميل مشتعلة؛ آخر صمود لحرس المدينة.', 'emergency', 'ash', 'court', { land: ['barricade', 'barricade', 'policeCar'], barrels: 3, fx: ['blood'] }),
    V('Ghost Avenue', 'شارع الأشباح', 'Fog so thick the streetlights are only halos.', 'ضباب كثيف حتى صارت أعمدة الإنارة مجرد هالات.', 'fog', 'mist', 'chain', { fx: ['papers'] }),
  ],
  forest: [
    V('Lakeside Campground', 'مخيم البحيرة', 'Sunset over the lake. The campfire is the only warm thing left.', 'غروب فوق البحيرة، ونار المخيم آخر ما تبقّى من دفء.', 'golden', 'motes', 'court', { fires: 1, more(c) { S.ponds(c, 4); } }),
    V('Midnight Pine Woods', 'غابة الصنوبر الليلية', 'Fireflies between the pines. Not everything that glows is friendly.', 'يراعات بين أشجار الصنوبر، وليس كل ما يضيء صديقًا.', 'moonlit', 'fireflies', 'yard', { clutter: 1.2 }),
    V('Ranger Station in the Rain', 'محطة الحرّاس تحت المطر', 'The radio is dead and the trail is mud.', 'اللاسلكي معطّل والممر صار وحلًا.', 'storm', 'rain+mist', 'chain', { ground: 'mud', fx: ['puddles'], grass: 0x8a9a70 }),
    V('Autumn Hollow', 'الوادي الخريفي', 'A valley of red leaves under a grey sky.', 'وادٍ من الأوراق الحمراء تحت سماء رمادية.', 'overcast', 'leaves', 'sprawl', { ground: 'leafLitter', foliage: AUTUMN, fx: ['leaves'], grass: 0xc8a070, more(c) { S.trees(c, 20); } }),
    V('Burning Forest', 'الغابة المحترقة', 'The whole ridge is on fire. Ash falls like snow.', 'السلسلة كلها تحترق، والرماد يتساقط كالثلج.', 'inferno', 'embers+ashfall', 'yard', { ground: 'dirt', foliage: BURNT, fires: 2, fx: ['scorch'], grass: 0, deco(c) { S.pines(c, 40, false); S.deadTrees(c, 30); S.rocks(c, 30); } }),
    V('Foggy Swamp', 'المستنقع الضبابي', 'Green mist over black water. They rise out of it.', 'ضباب أخضر فوق ماء أسود، ومنه يخرجون.', 'swamp', 'mist+fireflies', 'compact', { ground: 'mud', fx: ['puddles', 'puddles'], foliage: DEAD, grass: 0x7a8a50, more(c) { S.ponds(c, 8, 0x0a120c); S.deadTrees(c, 16); } }),
    V('Logging Camp at Dawn', 'معسكر الحطّابين فجرًا', 'Pink dawn over stacked timber and a sputtering generator.', 'فجر وردي فوق أكوام الخشب ومولّد يتقطّع.', 'dawn', 'motes', 'sprawl', { land: ['logPile', 'logPile', 'generator'], ground: 'gravel' }),
    V('Hunter\'s Lodge Blackout', 'نُزل الصيادين المظلم', 'Trophies on the walls, no light in the halls.', 'رؤوس الطرائد على الجدران، ولا ضوء في الممرات.', 'pitch', 'motes', 'cells', { pal: { in: 'logs' }, fx: ['blood'] }),
    V('First Snow Ridge', 'تلّة الثلج الأول', 'The first snow, bright and silent. Footprints everywhere.', 'الثلج الأول، ساطع وصامت، وآثار أقدام في كل مكان.', 'snowDay', 'snow', 'yard', { ground: 'snow', snow: true, grass: 0, deco: snowDeco }),
    V('Heart of the Woods', 'قلب الغابة', 'A ring of old stones under a blood moon. This is where it started.', 'دائرة من الحجارة القديمة تحت قمر دامٍ؛ هنا بدأ كل شيء.', 'blood', 'ash+fireflies', 'court', { land: ['standingStone', 'standingStone', 'standingStone'], fires: 2, foliage: DEAD, more(c) { S.stones(c, 8); } }),
  ],
  cemetery: [
    V('Village Churchyard', 'مقبرة الكنيسة', 'Dusk over the parish graves, leaves skittering between stones.', 'الغسق فوق قبور الأبرشية، والأوراق تتقافز بين الشواهد.', 'dusk', 'leaves', 'compact', { foliage: AUTUMN, fx: ['leaves'], more(c) { S.trees(c, 8); } }),
    V('Moonlit Mausoleum Row', 'صف الأضرحة تحت القمر', 'A clear night, a full moon and rows of open tombs.', 'ليلة صافية وقمر مكتمل وصفوف من القبور المفتوحة.', 'moonlit', 'none', 'yard', { land: ['mausoleum', 'tomb', 'tomb'] }),
    V('Rain-flooded Graves', 'القبور الغارقة', 'The storm washed the graves open.', 'العاصفة جرفت التراب عن القبور.', 'storm', 'rain', 'sprawl', { ground: 'mud', fx: ['puddles', 'puddles'], grass: 0x7a8a60 }),
    V('Crypt Catacombs', 'سراديب الموتى', 'Narrow stone vaults under the chapel. Pitch black.', 'أقبية حجرية ضيقة تحت الكنيسة، وظلام دامس.', 'pitch', 'motes', 'cells', { pal: { in: 'stone', floor: 'stone' }, fx: ['debris'] }),
    V('Fog Hill Cemetery', 'مقبرة تلّة الضباب', 'The hill disappears into fog after ten paces.', 'التلّة تختفي في الضباب بعد عشر خطوات.', 'fog', 'mist', 'yard', { clutter: 1.2 }),
    V('Blood Moon Ossuary', 'مستودع العظام', 'Bones stacked to the ceiling, lit by a red moon.', 'عظام مكدّسة حتى السقف، يضيئها قمر أحمر.', 'blood', 'ash', 'hall', { fx: ['blood', 'debris'] }),
    V('Winter Graveyard', 'مقبرة الشتاء', 'Snow on every headstone. The ground is too hard to stay buried.', 'الثلج على كل شاهد، والأرض أقسى من أن تبقيهم مدفونين.', 'snowNight', 'snow', 'court', { ground: 'snow', snow: true, grass: 0, deco(c) { S.graves(c, 60); S.pines(c, 20, true); S.drifts(c, 30); } }),
    V('Overgrown Pauper Field', 'حقل الفقراء المنسي', 'Unmarked graves lost in the weeds, under a grey drizzle.', 'قبور بلا أسماء ضاعت بين الأعشاب تحت رذاذ رمادي.', 'overcast', 'drizzle', 'sprawl', { fx: ['grass', 'vines'], foliage: LUSH, more(c) { S.trees(c, 10); } }),
    V('Chapel Under Siege', 'الكنيسة المحاصرة', 'Red flares, barricaded pews and burning drums.', 'مشاعل حمراء ومقاعد متراصّة كمتاريس وبراميل مشتعلة.', 'emergency', 'ash', 'hall', { land: ['barricade', 'barricade'], barrels: 2, fx: ['blood'] }),
    V('Necropolis Gate', 'بوابة مدينة الموتى', 'A sickly green haze hangs over the city of the dead.', 'ضباب أخضر عليل يخيّم على مدينة الموتى.', 'swamp', 'spores', 'chain', { land: ['obelisk', 'angel'], fx: ['puddles'], foliage: DEAD }),
  ],
  factory: [
    V('Steel Mill Night Shift', 'مصنع الصلب: نوبة الليل', 'Sparks still fly from the cooling line. The shift never clocked out.', 'الشرر ما زال يتطاير من خط التبريد، والنوبة لم تنتهِ.', 'night', 'embers', 'hall', { barrels: 2, lamp: 'sodium' }),
    V('Flooded Pump Station', 'محطة الضخ الغارقة', 'The pumps failed. So did the lights.', 'تعطّلت المضخات، وتعطّلت الأضواء معها.', 'pitch', 'drip', 'cells', { fx: ['puddles', 'puddles'] }),
    V('Chemical Plant Leak', 'تسرّب مصنع الكيماويات', 'Something green is leaking, and it is in the air now.', 'شيء أخضر يتسرّب، وقد صار في الهواء الآن.', 'toxic', 'spores', 'sprawl', { fx: ['puddles'], land: ['barrels', 'barrels'] }),
    V('Loading Docks at Noon', 'أرصفة التحميل ظهرًا', 'Hot sun on the loading yard. Nowhere to hide.', 'شمس حارقة على ساحة التحميل، ولا مكان للاختباء.', 'noon', 'dust', 'yard', { land: ['van', 'forklift'], ground: 'gravel' }),
    V('Red Alert Assembly Line', 'خط التجميع: إنذار أحمر', 'Alarm lights spin over a line that will never stop.', 'أضواء الإنذار تدور فوق خط لن يتوقف أبدًا.', 'emergency', 'steam', 'chain', { clutter: 1.2 }),
    V('Rusted Warehouse', 'المستودع الصدئ', 'Rain pours through the holes in the roof.', 'المطر ينهمر من ثقوب السقف.', 'storm', 'rain', 'hall', { pal: { in: 'corrugated' }, fx: ['puddles'] }),
    V('Furnace Hall', 'قاعة الأفران', 'The furnaces were never shut down.', 'الأفران لم تُطفأ قط.', 'inferno', 'embers', 'compact', { barrels: 3, fx: ['scorch'] }),
    V('Dusty Cement Works', 'مصنع الإسمنت المغبر', 'Everything is coated in grey powder.', 'كل شيء مكسوّ بالغبار الرمادي.', 'overcast', 'dust', 'sprawl', { land: ['rubble', 'rubble'], fx: ['debris'], ground: 'gravel', pal: { tint: 0xd0ccc4 } }),
    V('Power Plant Blackout', 'محطة الكهرباء المظلمة', 'The turbines are silent. Steam hisses in the dark.', 'التوربينات صامتة، والبخار يفحّ في الظلام.', 'pitch', 'steam', 'cells', { land: ['generator'] }),
    V('Smokestack Yard', 'ساحة المداخن', 'Golden smog over the stacks at sundown.', 'ضباب ذهبي فوق المداخن عند الغروب.', 'golden', 'ashfall', 'court', { barrels: 1 }),
  ],
  hospital: [
    V('Emergency Ward', 'قسم الطوارئ', 'Triage never ended. The patients got up on their own.', 'الفرز لم ينتهِ، والمرضى نهضوا وحدهم.', 'night', 'none', 'compact', { fx: ['blood', 'blood'] }),
    V('Quarantine Wing', 'جناح الحجر الصحي', 'Sealed doors, green haze, and the seals are failing.', 'أبواب مختومة وضباب أخضر، والأختام بدأت تنهار.', 'toxic', 'spores', 'cells', { land: ['barricade'], fx: ['puddles'] }),
    V('Blackout Surgery', 'غرفة العمليات المظلمة', 'The lights died mid-operation.', 'انطفأت الأضواء في منتصف العملية.', 'pitch', 'motes', 'chain', { fx: ['blood', 'blood'] }),
    V('Ambulance Bay', 'موقف الإسعاف', 'Rain on the ambulances, sirens still turning.', 'مطر فوق سيارات الإسعاف، وأضواؤها ما زالت تدور.', 'storm', 'rain', 'yard', { land: ['ambulance', 'policeCar'], fx: ['puddles'] }),
    V('Psychiatric Annex', 'الملحق النفسي', 'Padded rooms under red emergency lighting.', 'غرف مبطّنة تحت إنارة الطوارئ الحمراء.', 'emergency', 'none', 'cells', { fx: ['papers', 'blood'] }),
    V('Morning Clinic', 'العيادة الصباحية', 'Sunlight through the blinds. It almost looks normal.', 'ضوء الشمس يتسلّل من الستائر؛ يبدو المكان طبيعيًا تقريبًا.', 'noon', 'motes', 'sprawl', { fx: ['papers'] }),
    V('Flooded Morgue', 'المشرحة الغارقة', 'Cold water on the tiles. The drawers are open.', 'ماء بارد على البلاط، والأدراج مفتوحة.', 'moonlit', 'drip', 'compact', { fx: ['puddles', 'puddles'], lamp: 'cold', clutter: 1.2 }),
    V('Fog-bound Sanatorium', 'المصحّة في الضباب', 'An old sanatorium, half reclaimed by ivy and fog.', 'مصحّة قديمة استعاد نصفها اللبلابُ والضباب.', 'fog', 'mist', 'hall', { fx: ['vines', 'grass'], pal: { in: 'plaster' } }),
    V('Burning Pharmacy Wing', 'جناح الصيدلية المحترق', 'Shelves of pills in flames.', 'رفوف الأدوية تلتهمها النيران.', 'inferno', 'embers', 'chain', { barrels: 2, fx: ['scorch', 'debris'] }),
    V('Patient Zero Lab', 'مختبر المريض صفر', 'Where it all began. Spores in a blood-red dark.', 'هنا بدأ كل شيء؛ أبواغ في ظلام أحمر كالدم.', 'blood', 'spores', 'court', { fx: ['blood', 'puddles'], land: ['generator'] }),
  ],
  metro: [
    V('Central Concourse', 'الردهة المركزية', 'A grand hall under the city, lights still humming.', 'قاعة كبرى تحت المدينة، وأضواؤها ما زالت تطنّ.', 'under', 'motes', 'hall', { fx: ['papers'] }),
    V('Flooded Platform', 'الرصيف الغارق', 'Water drips from cracked ceilings onto the tracks.', 'الماء يقطر من الأسقف المتشققة على السكك.', 'underCold', 'drip', 'chain', { fx: ['puddles', 'puddles'] }),
    V('Emergency Tunnel', 'نفق الطوارئ', 'Red lights throb along the service tunnel.', 'أضواء حمراء تنبض على طول نفق الخدمة.', 'underRed', 'steam', 'compact', { fx: ['debris'] }),
    V('Blackout Line', 'الخط المظلم', 'The whole line is dark. Only your light.', 'الخط كله مظلم، ولا ضوء إلا ضوءك.', 'underPitch', 'motes', 'sprawl', { fx: ['papers'] }),
    V('Maintenance Depot', 'مستودع الصيانة', 'Choking dust and sodium lamps.', 'غبار خانق ومصابيح صوديوم.', 'underDust', 'dust', 'cells', { fx: ['debris', 'debris'], land: ['rubble'] }),
    V('Abandoned Ticket Hall', 'صالة التذاكر المهجورة', 'Roots have broken through the tiles. Cold light, no people.', 'الجذور شقّت البلاط؛ ضوء بارد ولا أحد.', 'underCold', 'none', 'hall', { fx: ['vines', 'grass', 'papers'] }),
    V('Steam Pipe Junction', 'تقاطع أنابيب البخار', 'Burst pipes fill the tunnels with hot steam.', 'أنابيب منفجرة تملأ الأنفاق ببخار حار.', 'underSodium', 'steam', 'chain', { fx: ['puddles'] }),
    V('Toxic Sewer Link', 'ممر المجاري السام', 'The sewer connection glows a sick green.', 'وصلة المجاري تتوهّج بأخضر عليل.', 'underGreen', 'spores', 'cells', { fx: ['puddles', 'puddles'] }),
    V('Burning Train Wreck', 'حطام القطار المشتعل', 'A derailed train still burning in the dark.', 'قطار خرج عن سكّته وما زال يحترق في الظلام.', 'underFire', 'embers', 'sprawl', { land: ['train'], barrels: 3, fx: ['scorch', 'debris'] }),
    V('Deep Terminal', 'المحطة العميقة', 'The deepest station. Ash falls from somewhere above.', 'أعمق محطة، والرماد يتساقط من مكان ما في الأعلى.', 'underBlood', 'ash', 'hall', { fx: ['blood', 'debris'] }),
  ],
  desert: [
    V('Route 66 Gas Stop', 'محطة الوقود على الطريق', 'The last gas for a hundred miles, glowing in the dusk.', 'آخر محطة وقود لمئة ميل، تتوهّج في الغسق.', 'desertDusk', 'motes', 'court', { land: ['canopy'] }),
    V('High Noon Motel', 'نُزل الظهيرة', 'A row of motel rooms baking in the sun.', 'صف من غرف النُزل يغلي تحت الشمس.', 'desertNoon', 'dust', 'cells', { fx: ['papers'] }),
    V('Sandstorm Junkyard', 'مقبرة السيارات', 'Rusting cars in a howling sandstorm.', 'سيارات صدئة في عاصفة رملية تعوي.', 'sandstorm', 'sand', 'yard', { land: ['wreck', 'wreck', 'tires'], more(c) { S.burnt(c, 6); } }),
    V('Starlit Canyon Outpost', 'مخفر الوادي', 'A clear desert night with a million stars.', 'ليلة صحراوية صافية بمليون نجمة.', 'moonlit', 'none', 'compact', { land: ['boulder', 'boulder'] }),
    V('Dry Lake Airstrip', 'مدرج البحيرة الجافة', 'A hangar on a cracked lake bed at dawn.', 'حظيرة طائرات على قاع بحيرة متشقق عند الفجر.', 'dawn', 'motes', 'hall', { ground: 'gravel', pal: { in: 'corrugated' } }),
    V('Burning Oil Field', 'حقل النفط المشتعل', 'The derricks are torches. The sky is black.', 'أبراج الحفر تحوّلت مشاعل، والسماء سوداء.', 'inferno', 'embers+ashfall', 'sprawl', { land: ['tank', 'tank'], barrels: 3, fx: ['scorch'] }),
    V('Ghost Town Saloon', 'حانة مدينة الأشباح', 'Dust devils sweep a wooden ghost town.', 'زوابع الغبار تجتاح بلدة خشبية مهجورة.', 'golden', 'dust', 'chain', { pal: { in: 'planks', out: 'planks' } }),
    V('Mine Entrance', 'مدخل المنجم', 'Timber-propped tunnels into the rock.', 'أنفاق مدعّمة بالخشب داخل الصخر.', 'pitch', 'dust', 'cells', { pal: { in: 'stone', floor: 'dirt' }, fx: ['debris'] }),
    V('Desert Storm Night', 'ليلة العاصفة الصحراوية', 'Rare rain on the sand, and lightning over the mesas.', 'مطر نادر فوق الرمال، وبرق فوق الهضاب.', 'storm', 'rain', 'yard', { fx: ['puddles'] }),
    V('Scorched Border Post', 'مركز الحدود المحترق', 'A burned-out checkpoint under a merciless sun.', 'حاجز محترق تحت شمس لا ترحم.', 'desertNoon', 'ash', 'court', { land: ['barricade', 'policeCar', 'wreck'], fx: ['scorch'] }),
  ],
  snow: [
    V('Frozen Village Square', 'ساحة القرية المتجمّدة', 'Snow falls on the square. A bonfire keeps the dark back.', 'الثلج يتساقط على الساحة، ونار كبيرة تصدّ الظلام.', 'snowNight', 'snow', 'court', { fires: 1 }),
    V('Blizzard Pass', 'ممر العاصفة الثلجية', 'A narrow pass in a whiteout.', 'ممر ضيق في عاصفة بيضاء.', 'blizzard', 'blizzard', 'chain', {}),
    V('Sunlit Ski Lodge', 'نُزل التزلّج المشمس', 'Blinding sun on fresh snow and a lodge full of the dead.', 'شمس تعمي فوق ثلج جديد، ونُزل مليء بالموتى.', 'snowDay', 'none', 'hall', {}),
    V('Northern Lights Camp', 'مخيم الشفق القطبي', 'Green ribbons of light dance over the camp.', 'شرائط من الضوء الأخضر ترقص فوق المخيم.', 'aurora', 'snow', 'yard', { fires: 1, land: ['tent', 'tent'] }),
    V('Frozen Lake Huts', 'أكواخ البحيرة المتجمّدة', 'Fishing huts on grey ice.', 'أكواخ صيد فوق جليد رمادي.', 'overcast', 'snow', 'compact', { ground: 'ice', more(c) { S.ponds(c, 3, 0x2a3a48); } }),
    V('Avalanche Hamlet', 'القرية المدفونة', 'The avalanche buried half the hamlet. Red flares mark the survivors.', 'الانهيار دفن نصف القرية، ومشاعل حمراء تدل على الناجين.', 'emergency', 'snow', 'sprawl', { land: ['rubble', 'rubble'], fx: ['debris'] }),
    V('Frostbitten Lumber Mill', 'منشرة الأخشاب المتجمّدة', 'A cold pink dawn over the saws.', 'فجر وردي بارد فوق المناشير.', 'dawn', 'snow', 'hall', { land: ['logPile', 'woodpile'] }),
    V('Snowbound Chapel', 'كنيسة الثلج', 'A little chapel glowing gold at sundown.', 'كنيسة صغيرة تتوهّج ذهبًا عند الغروب.', 'golden', 'snow', 'cells', { pal: { in: 'stone' } }),
    V('Dark Polar Station', 'المحطة القطبية المظلمة', 'The station lost power in the storm.', 'المحطة فقدت الكهرباء في العاصفة.', 'pitch', 'blizzard', 'chain', { pal: { in: 'corrugated' } }),
    V('Wolf Moon Ridge', 'قمّة قمر الذئب', 'A blood moon over the frozen ridge.', 'قمر دامٍ فوق القمّة المتجمّدة.', 'blood', 'snow', 'yard', { fires: 1 }),
  ],
  military: [
    V('Forward Operating Base', 'قاعدة العمليات المتقدمة', 'Sandbags and dust under the midday sun.', 'أكياس رمل وغبار تحت شمس الظهيرة.', 'noon', 'dust', 'court', { ground: 'gravel' }),
    V('Night Watch Perimeter', 'محيط الحراسة الليلية', 'Floodlights cut through the night mist.', 'الكشّافات تشقّ ضباب الليل.', 'moonlit', 'mist', 'yard', {}),
    V('Rain-swept Barracks', 'الثكنات تحت المطر', 'Bunks and lockers, rain on the tin roofs.', 'أسرّة وخزائن، ومطر على أسقف الصفيح.', 'storm', 'rain', 'cells', { fx: ['puddles'], ground: 'mud' }),
    V('Red Alert Bunker', 'المخبأ: إنذار أحمر', 'Blast doors, red lights and a long concrete corridor.', 'أبواب مصفّحة وأضواء حمراء وممر خرساني طويل.', 'emergency', 'none', 'chain', { fx: ['papers'] }),
    V('Burning Motor Pool', 'مرآب الآليات المشتعل', 'The trucks are burning. So is the fuel dump.', 'الشاحنات تحترق، وكذلك مستودع الوقود.', 'inferno', 'embers', 'sprawl', { barrels: 3, land: ['wreck'], fx: ['scorch'], more(c) { S.burnt(c, 3); } }),
    V('Dust Storm Airfield', 'المطار في العاصفة الترابية', 'A hangar in a brown-out.', 'حظيرة طائرات في عاصفة ترابية.', 'sandstorm', 'sand', 'hall', { ground: 'sand' }),
    V('Snowy Radar Station', 'محطة الرادار الثلجية', 'A radar post on a frozen hill.', 'موقع رادار فوق تلّة متجمّدة.', 'snowNight', 'snow', 'compact', { ground: 'snow', snow: true, grass: 0, deco(c) { S.towers(c, 3); snowDeco(c); } }),
    V('Blackout Armory', 'مستودع السلاح المظلم', 'Racks of weapons in total darkness.', 'رفوف من الأسلحة في ظلام دامس.', 'pitch', 'motes', 'cells', {}),
    V('Chemical Weapons Depot', 'مستودع الأسلحة الكيماوية', 'Leaking canisters, green haze.', 'عبوات تسرّب، وضباب أخضر.', 'toxic', 'spores', 'court', { fx: ['puddles'] }),
    V('Ground Zero', 'نقطة الصفر', 'The end of everything. Hold out to the last wave.', 'نهاية كل شيء؛ اصمد حتى الموجة الأخيرة.', 'blood', 'ashfall+embers', 'sprawl', { barrels: 3, land: ['rubble', 'wreck'], fx: ['debris', 'scorch', 'blood'] }),
  ],
};
for (const t of THEMES) t.levels = LEVELS[t.id];
export { S as SCENERY };
