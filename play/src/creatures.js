// Creature bodies: every species and every boss is its own procedural body plan with its own gait and death.
// Geometry and base materials are shared; each Zombie instance builds a body plan lazily the first time it
// spawns as that kind and keeps it (detached) for reuse. Front of every body is -Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V3, rand, pick, clamp, damp, lerp, smooth, G } from './util.js';
import { TEX } from './textures.js';

const PI = Math.PI;
let _s = 1; const sr = (a = 0, b = 1) => { _s = (_s * 16807) % 2147483647; return a + (b - a) * ((_s - 1) / 2147483646); };
const seed = (n) => { _s = ((n * 7919 + 13) % 2147483647) || 1; };

// ---------- geometry helpers ----------
const GC = new Map(); const gc = (k, f) => { let g = GC.get(k); if (!g) GC.set(k, (g = f())); return g; };
// tapered capsule hanging down from the origin, sphere centres at 0 and -len
export function capsule(r, len, r2 = r, cs = 4, rs = 10) {
  const g = new THREE.CapsuleGeometry(r, len, cs, rs); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); const t = clamp((len / 2 - y) / len, 0, 1); const k = (r + (r2 - r) * t) / r; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.translate(0, -len / 2, 0); g.computeVertexNormals(); return g;
}
const cap = (r, len, r2 = r) => gc(`c${r}_${len}_${r2}`, () => capsule(r, len, r2));
const capUp = (r, len, r2 = r) => gc(`u${r}_${len}_${r2}`, () => capsule(r, len, r2).rotateX(PI));
const lathe = (pts, depth = 1, seg = 18) => { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.scale(1, 1, depth); g.computeVertexNormals(); return g; };
const T = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));
const _up = new V3(0, 1, 0);
const Td = (p, dir, sx = 1, sy = 1, sz = sx) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(_up, dir.clone().normalize()), new V3(sx, sy, sz));
function merge(list) {
  return mergeGeometries(list.map(([g, m]) => {
    const c = g.index ? g.toNonIndexed() : g.clone(); if (m) c.applyMatrix4(m);
    for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') c.deleteAttribute(k);
    return c;
  }));
}
// lumpy sphere
function blob(r, { lumps = 0, amt = 0.12, w = 0.06, sd = 1, sx = 1, sy = 1, sz = 1, ws = 20, hs = 14 } = {}) {
  const g = new THREE.SphereGeometry(r, ws, hs); seed(sd); const L = [];
  for (let i = 0; i < lumps; i++) { const u = sr(-1, 1), th = sr(0, 2 * PI), s = Math.sqrt(1 - u * u); L.push([s * Math.cos(th), u, s * Math.sin(th), sr(0.3, 1) * amt]); }
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const l = Math.hypot(x, y, z) || 1; const nx = x / l, ny = y / l, nz = z / l; let k = 1;
    for (const [a, b, c, h] of L) k += h * Math.exp(-(1 - (nx * a + ny * b + nz * c)) / w);
    p.setXYZ(i, nx * r * k * sx, ny * r * k * sy, nz * r * k * sz);
  }
  g.computeVertexNormals(); return g;
}
const spike = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg).translate(0, h / 2, 0);
// tapered tube through points (horns, antlers, tails)
function tube(pts, r, r2 = r * 0.12, ts = 10, rs = 6) {
  const path = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p)));
  const g = new THREE.TubeGeometry(path, ts, r, rs, false); const p = g.attributes.position; const c = new V3();
  for (let i = 0; i <= ts; i++) {
    const t = i / ts; path.getPointAt(t, c); const k = lerp(1, r2 / r, t);
    for (let j = 0; j <= rs; j++) { const n = i * (rs + 1) + j; p.setXYZ(n, c.x + (p.getX(n) - c.x) * k, c.y + (p.getY(n) - c.y) * k, c.z + (p.getZ(n) - c.z) * k); }
  }
  g.computeVertexNormals(); return g;
}
// rib arcs around the front of a torso at heights ys with radii rs
function ribs(ys, rs, depth, thick = 0.012, arc = 0.85) {
  return merge(ys.map((y, i) => [new THREE.TorusGeometry(rs[i], thick, 4, 12, PI * arc), T(0, y, 0, -PI / 2, PI * (1 - arc) / 2, 0, 1, 1, 1).multiply(T(0, 0, 0, 0, 0, 0, 1, 1, 1)).premultiply(T(0, 0, 0, 0, 0, 0, 1, 1, depth))]));
}

// ---------- materials ----------
const std = (color, roughness = 0.7, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
const fleshM = (color, o = {}) => std(color, 0.6, { map: TEX.skin, normalMap: TEX.skinN, normalScale: new THREE.Vector2(0.6, 0.6), ...o });
const clothM = (color, i = 0, o = {}) => std(color, 0.95, { map: TEX.cloth[i % TEX.cloth.length], normalMap: TEX.clothN, normalScale: new THREE.Vector2(0.6, 0.6), ...o });
const GLC = new Map();
export const glowM = (hex, k = 2.6) => { const key = hex + '_' + k; let m = GLC.get(key); if (!m) GLC.set(key, (m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) }))); return m; };
const SPC = new Map();
const glowS = (hex, op = 0.6) => { const key = hex + '_' + op; let m = SPC.get(key); if (!m) SPC.set(key, (m = new THREE.SpriteMaterial({ map: TEX.glow, color: hex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }))); return m; };
const MAT = {
  bone: std(0xc9bc98, 0.55), boneDark: std(0x7a6d55, 0.6), chitin: std(0x2a2026, 0.35, { metalness: 0.25 }),
  metal: std(0x55585c, 0.42, { metalness: 0.6 }), rust: std(0x5a3a28, 0.75, { metalness: 0.35 }), dark: std(0x1c1a18, 0.6),
  gore: std(0x5a0a0a, 0.28), mouth: std(0x1a0606, 0.4), teeth: std(0x9a9068, 0.5), claw: std(0x1e1a16, 0.4), shoe: std(0x241e18, 0.7),
  rag: clothM(0x3a3328, 0), apron: std(0x4a3a2e, 0.55), sack: clothM(0x8a7a58, 1), robe: clothM(0x221f1c, 2, { side: THREE.DoubleSide }),
  fur: std(0xa8a49a, 1.0), membrane: std(0x3a262c, 0.65, { side: THREE.DoubleSide }), stitch: std(0x141010, 0.6),
};
const SKIN = {
  ghoul: fleshM(0x939d9a), brute: fleshM(0x8a6a62), bloater: fleshM(0xa4b060), spitter: fleshM(0xc2b884), crawler: fleshM(0x99a08a),
  hound: fleshM(0x5e5048), butcher: fleshM(0xa88a7a), jugg: fleshM(0x6a6460), wendigo: fleshM(0x8c8a86), grave: fleshM(0x7a8676),
  furnace: fleshM(0x5a4440), amalgam: fleshM(0xc8b4a4), worm: fleshM(0x8a5a5a), jackal: fleshM(0x6a4a3a), yeti: fleshM(0x7a8088), queen: fleshM(0x7a6070),
};
const HITM = new THREE.MeshBasicMaterial({ visible: false });
const boxG = (w, h, d) => gc(`b${w}_${h}_${d}`, () => new THREE.BoxGeometry(w, h, d));

// ---------- the human head (walkers and humanoid species) ----------
function headShape(x, y, z) {
  const r = Math.hypot(x, y, z) || 1; const nx = x / r, ny = y / r, nz = z / r; let rr = 1;
  if (ny < -0.25) { const k = -ny - 0.25; x *= 1 - k * 0.38; z *= 1 - k * 0.1; }
  if (nz > 0.2) rr += 0.06 * (nz - 0.2);
  if (nz < -0.45) {
    for (const ex of [-0.36, 0.36]) { const d2 = (nx - ex) ** 2 + ((ny - 0.13) / 0.8) ** 2; rr -= 0.16 * Math.exp(-d2 / 0.012); }
    rr += 0.07 * Math.exp(-(nx * nx) / 0.25 - ((ny - 0.32) ** 2) / 0.006);
    rr += 0.2 * Math.exp(-(nx * nx) / 0.012 - ((ny + 0.02) ** 2) / 0.03) * (ny < 0.15 ? 1 : 0.3);
    for (const cx of [-0.48, 0.48]) rr += 0.05 * Math.exp(-((nx - cx) ** 2) / 0.02 - ((ny + 0.06) ** 2) / 0.01);
    rr -= 0.05 * Math.exp(-(nx * nx) / 0.04 - ((ny + 0.36) ** 2) / 0.006);
  }
  return [x * rr * 0.92, y * rr * 1.12, z * rr * 1.02];
}
const HEAD_R = 0.112, HEAD_Y = 0.13;
const headPoint = (nx, ny) => { const nz = -Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)); const [x, y, z] = headShape(nx * HEAD_R, ny * HEAD_R, nz * HEAD_R); return new V3(x, y + HEAD_Y, z); };
const HG = (() => {
  const head = new THREE.SphereGeometry(HEAD_R, 28, 20); const p = head.attributes.position;
  for (let i = 0; i < p.count; i++) { const [x, y, z] = headShape(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, x, y, z); }
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const r = Math.hypot(x, y, z) || 1; const nx = x / r, ny = y / r, nz = z / r; let k = 1;
    if (nz < -0.35) {
      for (const ex of [-0.33, 0.33]) k -= 0.75 * Math.exp(-(((nx - ex) ** 2) + ((ny - 0.12) / 0.75) ** 2) / 0.02);
      k -= 0.6 * Math.exp(-(nx * nx) / 0.05 - ((ny + 0.36) ** 2) / 0.004);
      k -= 0.3 * Math.exp(-(nx * nx) / 0.02 - ((ny + 0.14) ** 2) / 0.004);
    }
    if (ny < -0.6) k -= 0.25 * (-ny - 0.6) / 0.4;
    k = Math.max(0.12, k); col[i * 3] = k; col[i * 3 + 1] = k * 0.96; col[i * 3 + 2] = k * 0.96;
  }
  head.setAttribute('color', new THREE.BufferAttribute(col, 3));
  head.translate(0, HEAD_Y, 0); head.computeVertexNormals();
  const hair = new THREE.SphereGeometry(HEAD_R * 1.05, 20, 10, 0, PI * 2, 0, 1.45); const hp = hair.attributes.position;
  for (let i = 0; i < hp.count; i++) { const [x, y, z] = headShape(hp.getX(i), hp.getY(i), hp.getZ(i)); hp.setXYZ(i, x * 1.03, y * 1.02 + 0.004, z * 1.03 + 0.004); }
  hair.translate(0, HEAD_Y, 0); hair.computeVertexNormals();
  const hand = merge([
    [new THREE.SphereGeometry(1, 10, 7), T(0, -0.04, 0, 0, 0, 0, 0.042, 0.05, 0.02)],
    ...[-0.024, -0.008, 0.008, 0.024].map((x, i) => [capsule(0.0085, 0.045 - Math.abs(i - 1.5) * 0.006, 0.0085, 2, 6), T(x, -0.08, -0.004, 0.55)]),
    [capsule(0.009, 0.035, 0.009, 2, 6), T(-0.035, -0.035, -0.01, 0.4, 0, 0.9)],
  ]); hand.computeVertexNormals();
  const claw = merge([ // long bony fingers with hooked nails
    [new THREE.SphereGeometry(1, 10, 7), T(0, -0.04, 0, 0, 0, 0, 0.045, 0.055, 0.022)],
    ...[-0.027, -0.009, 0.009, 0.027].map((x, i) => [capsule(0.008, 0.1 - Math.abs(i - 1.5) * 0.01, 0.004, 2, 5), T(x, -0.085, -0.01, 0.5)]),
    ...[-0.027, -0.009, 0.009, 0.027].map((x, i) => [spike(0.006, 0.05, 4), T(x, -0.175 + Math.abs(i - 1.5) * 0.01, -0.06, PI * 0.82)]),
    [capsule(0.009, 0.06, 0.005, 2, 5), T(-0.04, -0.04, -0.01, 0.4, 0, 0.9)],
  ]);
  const fist = blob(0.1, { lumps: 6, amt: 0.15, sd: 4, sx: 1, sy: 0.9, sz: 1.1 });
  const shoe = new THREE.SphereGeometry(1, 14, 8); shoe.scale(0.058, 0.048, 0.125); shoe.translate(0, 0, -0.045);
  { const sp = shoe.attributes.position; for (let i = 0; i < sp.count; i++) if (sp.getY(i) < -0.01) sp.setY(i, -0.01 + (sp.getY(i) + 0.01) * 0.25); shoe.computeVertexNormals(); }
  const bareFoot = merge([[new THREE.SphereGeometry(1, 12, 8), T(0, -0.01, -0.06, 0, 0, 0, 0.05, 0.035, 0.13)], ...[-0.03, -0.01, 0.01, 0.03].map((x) => [spike(0.009, 0.06, 4), T(x, -0.02, -0.18, -PI / 2 - 0.3)])]);
  return {
    head, hair, hand, claw, fist, shoe, bareFoot,
    torso: lathe([[0.001, -0.03], [0.148, -0.03], [0.155, 0.06], [0.142, 0.18], [0.158, 0.3], [0.178, 0.41], [0.188, 0.5], [0.176, 0.565], [0.13, 0.615], [0.06, 0.65], [0.001, 0.655]], 0.64),
    pelvis: lathe([[0.001, -0.15], [0.1, -0.14], [0.152, -0.07], [0.158, 0.02], [0.15, 0.08], [0.001, 0.08]], 0.7),
    neck: capsule(0.048, 0.07, 0.052).translate(0, 0.07, 0),
    upperArm: capsule(0.052, 0.24, 0.042), sleeve: capsule(0.064, 0.09, 0.06), foreArm: capsule(0.042, 0.22, 0.033),
    thigh: capsule(0.075, 0.36, 0.058), shin: capsule(0.056, 0.34, 0.044),
    eye: new THREE.SphereGeometry(0.0135, 8, 6), mouth: new THREE.SphereGeometry(1, 12, 8).scale(0.033, 0.014, 0.012),
    teeth: new THREE.SphereGeometry(1, 10, 6).scale(0.028, 0.006, 0.008), ear: new THREE.SphereGeometry(1, 8, 6).scale(0.012, 0.03, 0.019),
    earPoint: spike(0.022, 0.09, 5).scale(0.5, 1, 1),
  };
})();

// ---------- body base ----------
class Body {
  constructor(z) { this.z = z; this.g = new THREE.Group(); this.parts = []; this.mats = []; this.glows = []; this.j = {}; this.size = 1; this.chestY = 1.25; this.fall = 'fwd'; this.cad = 3.4; this.st = {}; }
  jt(p, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); (p || this.g).add(g); return g; }
  m(geo, mat, p, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sh = true) { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = sh; o.receiveShadow = sh; (p || this.g).add(o); return o; }
  gl(geo, mat, p, x = 0, y = 0, z = 0) { const o = this.m(geo, mat, p, x, y, z, 0, 0, 0, false); this.glows.push(o); return o; }
  hit(w, h, d, p, part, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(boxG(w, h, d), HITM); o.position.set(x, y, z); o.userData = { zombie: this.z, part }; p.add(o); this.parts.push(o); return o; }
  own(mat) { const c = mat.clone(); this.mats.push(c); return c; }
  spr(mat, p, x, y, z, s) { const o = new THREE.Sprite(mat); o.position.set(x, y, z); o.scale.setScalar(s); p.add(o); this.glows.push(o); return o; }
  // segments hanging down: [[r, len, r2, mat], ...] -> joints
  chain(p, x, y, z, segs, hitPart = 'limb') {
    const js = [];
    for (const [r, len, r2, mat] of segs) {
      const j = this.jt(p, x, y, z); this.m(cap(r, len, r2), mat, j);
      if (hitPart) this.hit(Math.max(r, r2) * 2.4, len + r, Math.max(r, r2) * 2.4, j, hitPart, 0, -len / 2, 0);
      js.push(j); p = j; x = 0; y = -len; z = 0;
    }
    return js;
  }
}
// glowing eye pair on a human-style head
function face(b, p, skin, o = {}) {
  const hg = b.jt(p); hg.scale.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
  const fm = skin.clone(); fm.vertexColors = true; b.mats.push(fm);
  b.m(HG.head, fm, hg);
  if (o.ears === 'point') for (const sx of [-1, 1]) b.m(HG.earPoint, skin, hg, sx * 0.1, HEAD_Y + 0.02, 0.02, -0.4, 0, -sx * 1.1, false);
  else if (o.ears !== false) for (const sx of [-1, 1]) b.m(HG.ear, skin, hg, sx * 0.1, HEAD_Y + 0.005, 0.005, 0, 0, 0, false);
  if (o.eye) for (const ex of [-0.36, 0.36]) { const q = headPoint(ex, 0.13); const e = b.gl(HG.eye, o.eye, hg, q.x, q.y, q.z + 0.012); e.scale.setScalar(o.eyeS ?? 1); }
  const mp = headPoint(0, -0.36); const mouth = b.m(HG.mouth, MAT.mouth, hg, mp.x, mp.y, mp.z + 0.006, 0, 0, 0, false);
  b.m(HG.teeth, MAT.teeth, hg, mp.x, mp.y + 0.008, mp.z + 0.002, 0, 0, 0, false);
  if (o.mouthS) mouth.scale.set(o.mouthS, 1, 1);
  b.mouthMesh = mouth; return hg;
}

// ---------- generic biped ----------
// o: hipY, legX, thigh, shin [r,len,r2], foot geo/mat, pelvis geo/mat, torso geo/mat, hitTorso [w,h,d,y,z], neckAt, neck [[r,len,r2]..],
//    head(b, joint), hitHead [w,h,d,y,z], arms [{x,y,z,upper,fore,hand,handMat,mat}], skin
function biped(b, o) {
  const j = b.j, S = o.skin;
  j.hips = b.jt(b.g, 0, o.hipY, 0);
  if (o.pelvis) b.m(o.pelvis, o.pelvisMat || S, j.hips);
  j.torso = b.jt(j.hips);
  b.m(o.torso, o.torsoMat || S, j.torso);
  const ht = o.hitTorso; b.hit(ht[0], ht[1], ht[2], j.torso, 'torso', 0, ht[3], ht[4] || 0);
  let p = j.torso, [nx, ny, nz] = o.neckAt; j.necks = [];
  for (const [r, len, r2] of o.neck) { const n = b.jt(p, nx, ny, nz); b.m(capUp(r, len, r2), o.neckMat || S, n); j.necks.push(n); p = n; nx = 0; ny = len; nz = 0; }
  j.neck = j.necks[0]; j.head = b.jt(p, nx, ny, nz);
  o.head(b, j.head);
  const hh = o.hitHead; b.hit(hh[0], hh[1], hh[2], j.head, 'head', 0, hh[3], hh[4] || 0);
  j.arms = []; j.elbows = []; j.hands = [];
  for (const a of o.arms) {
    const [sh, el] = b.chain(j.torso, a.x, a.y, a.z || 0, [[...a.upper, a.mat || S], [...a.fore, a.foreMat || a.mat || S]]);
    const h = b.m(a.hand || HG.hand, a.handMat || S, el, 0, -a.fore[1], 0, 0, 0, 0, false); h.scale.set(Math.sign(a.x) * (a.hs || 1), a.hs || 1, a.hs || 1);
    j.arms.push(sh); j.elbows.push(el); j.hands.push(h);
  }
  j.legs = []; j.knees = []; j.feet = [];
  for (const sx of [-1, 1]) {
    const [hp, kn] = b.chain(j.hips, sx * o.legX, 0, 0, [[...o.thigh, o.legMat || S], [...o.shin, o.shinMat || o.legMat || S]]);
    j.feet.push(b.m(o.foot || HG.shoe, o.footMat || MAT.shoe, kn, 0, -o.shin[1] - 0.01, 0, 0, 0, 0, false));
    j.legs.push(hp); j.knees.push(kn);
  }
  b.headNode = j.head; b.neckNode = j.neck;
  return j;
}

// shared biped animation driven by b.st (style)
function bipedAnim(b, z, dt, a) {
  const j = b.j, S = b.st, amp = a.amp, ph = z.phase, s = Math.sin(ph), c = Math.cos(ph), run = a.run ? 1 : 0;
  b.fours = damp(b.fours || 0, z.fours ? 1 : 0, 5, dt); const f = b.fours;
  const legA = lerp(S.leg, S.legRun ?? S.leg * 1.6, run) * amp, kA = lerp(S.knee, S.kneeRun ?? S.knee * 1.6, run) * amp;
  const limp = z.quirk ? z.quirk.limp : 0;
  const lb = f * 0.55 + (S.thighBase || 0);
  j.legs[0].rotation.x = lb + s * legA; j.legs[1].rotation.x = lb - s * legA * (1 - limp);
  const kb = 0.08 + f * 1.0 + (S.kneeBase || 0);
  j.knees[0].rotation.x = -(kb + kA * Math.max(0, c)); j.knees[1].rotation.x = -(kb + kA * Math.max(0, -c));
  j.hips.position.y = S.hipY * (1 - f * 0.32) + Math.abs(c) * S.bob * amp;
  j.hips.rotation.z = limp * Math.max(0, s) * 0.25 * amp + s * (S.waddle || 0) * amp;
  let lean = lerp(S.lean, S.leanRun ?? S.lean, run); lean = lerp(lean, S.foursLean ?? 1.2, f) + z.flinch * 0.6;
  if (a.atk >= 0 && S.atk === 'slam') lean += a.atk < a.wind ? -0.25 * (a.atk / a.wind) : 0.35;
  j.torso.rotation.x = damp(j.torso.rotation.x, -lean, 12, dt);
  j.torso.rotation.z = Math.sin(ph * 0.5) * S.sway + (z.quirk ? z.quirk.lean : 0) + (z.electro > 0 ? rand(-0.2, 0.2) : 0);
  j.torso.rotation.y = s * (S.twist || 0) * amp;
  const nk = lean * (S.headComp ?? 0.6) + (S.neckX || 0) - z.flinch * 0.6;
  for (const n of j.necks) n.rotation.x = nk / j.necks.length;
  j.neck.rotation.z = (z.quirk ? z.quirk.headTilt : 0) + Math.sin(ph * 0.31 + z.seed) * (S.headWobble ?? 0.12);
  if (S.headBob || S.headX) j.head.rotation.x = (S.headX || 0) + Math.sin(ph * 2) * (S.headBob || 0) * amp;
  // arms
  const t = G.time, n = j.arms.length;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, pair = i >> 1, osc = side * s;
    let ax, el, rz = 0;
    if (a.atk >= 0) {
      const k = a.atk, w = a.wind, hitArm = S.atk !== 'swipe' || i % 2 === (z.atkSide | 0);
      if (S.atk === 'slam') { ax = k < w ? lerp(1.3, 3.0, k / w) : lerp(3.0, 0.5, Math.min(1, (k - w) / 0.12)); el = k < w ? 0.5 : 0.05; }
      else if (S.atk === 'swipe') { ax = hitArm ? (k < w ? 1.2 + (k / w) * 1.0 : 1.4) : 0.6; rz = hitArm ? side * (k < w ? 1.0 : -0.6) : 0; el = hitArm ? (k < w ? 1.2 : 0.2) : 0.6; }
      else { ax = k < w ? 1.4 + (k / w) * 1.2 : 2.6 - Math.min(1, (k - w) / 0.15) * 2.0; el = k < w ? 1.3 : 0.15; }
      ax += pair * 0.25;
    } else if (a.tear) { ax = lean + 1.7 + Math.sin(t * 9 + i * 2) * 0.5; el = 0.9 + Math.sin(t * 9 + 1 + i * 2) * 0.5; }
    else if (a.climb) { ax = lean + 1.9; el = 0.7; }
    else if (f > 0.5) { ax = lean + 0.15 - osc * 0.75 * amp; el = 0.1 + Math.max(0, osc) * 0.5; }
    else {
      const mode = S.arms;
      if (mode === 'swing' || (mode === 'reach' && run && S.runSwing)) { ax = 0.3 + lean * 0.4 - osc * 0.9 * amp; el = 1.2 - osc * 0.25; }
      else if (mode === 'knuckle') { ax = lean + (S.knuckleBase ?? 0.25) - osc * 0.55 * amp; el = 0.12 + Math.max(0, -osc) * 0.4 * amp; }
      else if (mode === 'drag') { ax = lean * 0.9 + 0.1 - osc * 0.3 * amp; el = 0.25 + Math.sin(ph + i) * 0.1; }
      else if (mode === 'weapon') { if (i === 1) { ax = 0.8 + osc * 0.15; el = 1.3; } else { ax = lean * 0.8 + 0.2 - osc * 0.3 * amp; el = 0.4; } }
      else if (mode === 'writhe') { ax = 0.9 + pair * 0.2 + Math.sin(t * 2.3 + i * 1.7) * 0.5; rz = side * (0.35 + pair * 0.25 + Math.sin(t * 1.7 + i) * 0.3); el = 0.6 + Math.sin(t * 3 + i) * 0.4; }
      else { ax = 1.35 + Math.sin(ph + 1 + i * 1.5) * 0.15; el = 0.35 + Math.sin(ph * 0.7 + i * 2) * 0.15; }
      if (S.droop && z.quirk && z.quirk.droop === i) { ax = 0.15 + s * 0.1; el = 0.1; }
    }
    j.arms[i].rotation.x = damp(j.arms[i].rotation.x, ax, 18, dt);
    j.arms[i].rotation.z = damp(j.arms[i].rotation.z, side * (S.armOut ?? 0.1) * (1 + pair * 0.8) + rz, 14, dt);
    j.elbows[i].rotation.x = damp(j.elbows[i].rotation.x, el, 14, dt);
  }
  jaw(b, z, dt, a);
  if (S.heavy) footfall(b, z, s);
}
function jaw(b, z, dt, a) {
  const open = a.atk >= 0 ? 1 : z.spitT >= 0 ? 1 : z.groanT < 0.6 ? 0.8 : 0.25 + Math.sin(G.time * 2.3 + z.seed) * 0.12;
  z.mouthOpen = damp(z.mouthOpen, open, 10, dt);
  if (b.mouthMesh) b.mouthMesh.scale.y = 0.6 + z.mouthOpen * 1.8;
  if (b.j.jaw) b.j.jaw.rotation.x = (b.jawRest || 0) + (b.jawDir || 1) * z.mouthOpen * (b.jawAmp || 0.5);
}
function footfall(b, z, s) {
  const sg = s < 0; if (b.lastS !== undefined && sg !== b.lastS && Math.hypot(z.vel.x, z.vel.z) > 0.5) z.step();
  b.lastS = sg;
}
function bipedDeath(b, z, dt, t) {
  const j = b.j;
  j.arms.forEach((a, i) => { a.rotation.x = damp(a.rotation.x, i % 2 ? 2.2 : 2.6, 4, dt); });
  j.elbows.forEach((e) => (e.rotation.x = damp(e.rotation.x, 0.2, 4, dt)));
  if (b.fall === 'kneel') {
    const k = smooth(clamp(t / 0.8, 0, 1));
    j.hips.position.y = damp(j.hips.position.y, b.st.hipY * (1 - 0.5 * k), 8, dt);
    for (const l of j.legs) l.rotation.x = damp(l.rotation.x, 1.3 * k, 6, dt);
    for (const kn of j.knees) kn.rotation.x = damp(kn.rotation.x, -2.1 * k, 6, dt);
    j.torso.rotation.x = damp(j.torso.rotation.x, -0.5, 3, dt);
  } else {
    j.legs[0].rotation.x = damp(j.legs[0].rotation.x, 0.2, 4, dt); j.legs[1].rotation.x = damp(j.legs[1].rotation.x, -0.15, 4, dt);
    j.knees[0].rotation.x = damp(j.knees[0].rotation.x, -0.5, 4, dt);
  }
  if (b.j.jaw) b.j.jaw.rotation.x = damp(b.j.jaw.rotation.x, (b.jawRest || 0) + (b.jawDir || 1) * (b.jawAmp || 0.5), 3, dt);
}
const bipedBody = (b) => { b.anim = (z, dt, a) => bipedAnim(b, z, dt, a); b.death = (z, dt, t) => bipedDeath(b, z, dt, t); return b; };

// =====================================================================
// SPECIES
// =====================================================================
const SHIRT = [0x8a8574, 0x50627e, 0x7a5a44, 0x5e6844, 0x9a9486, 0x7a3a36, 0x3f524e, 0xb0a890];
const PANTS = [0x3a3c42, 0x34425c, 0x4e4030, 0x44463a, 0x5c5244];
const WSKIN = [0x9fae8c, 0xa9b39a, 0x8f9f86, 0xb3b098, 0x96a39c, 0xa6ad8a];
const hairMats = [0x1c1712, 0x2a2018, 0x3a3328, 0x4a4a46].map((c) => std(c, 0.95, { alphaMap: TEX.hair, alphaTest: 0.45 }));
export const eyeMats = [glowM(0xffb030, 2.6), glowM(0xff3a1a, 3), glowM(0x7aff40, 2.6)];
const eyeSpr = [glowS(0xffa030, 0.55), glowS(0xff3010, 0.55), glowS(0x70ff30, 0.55)];

// --- walker: the classic shambler, per-instance clothes and quirks ---
function buildWalker(z) {
  const b = new Body(z); b.kind = 'walker';
  const skin = b.own(fleshM(pick(WSKIN))), shirt = b.own(clothM(pick(SHIRT), (Math.random() * 3) | 0)), pants = b.own(clothM(pick(PANTS), (Math.random() * 3) | 0));
  const longSleeve = Math.random() < 0.4, torn = Math.random() < 0.3;
  const j = b.j;
  j.hips = b.jt(b.g, 0, 0.92, 0); b.m(HG.pelvis, pants, j.hips);
  j.torso = b.jt(j.hips); b.m(HG.torso, shirt, j.torso); b.hit(0.42, 0.62, 0.27, j.torso, 'torso', 0, 0.31, 0);
  j.neck = b.jt(j.torso, 0, 0.6, 0.01); j.necks = [j.neck]; b.m(HG.neck, skin, j.neck);
  j.head = b.jt(j.neck, 0, 0.06, 0);
  const hg = face(b, j.head, skin, { eye: null });
  b.hit(0.23, 0.28, 0.25, j.head, 'head', 0, 0.14, -0.01);
  if (Math.random() < 0.7) b.m(HG.hair, pick(hairMats), hg, 0, 0, 0, 0, 0, 0, false);
  b.eyes = []; b.sprites = [];
  for (const ex of [-0.36, 0.36]) {
    const q = headPoint(ex, 0.13); b.eyes.push(b.gl(HG.eye, eyeMats[0], hg, q.x, q.y, q.z + 0.012));
    b.sprites.push(b.spr(eyeSpr[0], hg, q.x, q.y, q.z - 0.004, 0.07));
  }
  j.arms = []; j.elbows = [];
  for (const sx of [-1, 1]) {
    const sh = b.jt(j.torso, sx * 0.215, 0.54, 0);
    b.m(HG.upperArm, longSleeve ? shirt : skin, sh); b.m(HG.sleeve, shirt, sh); b.hit(0.13, 0.62, 0.13, sh, 'limb', 0, -0.3, 0);
    const el = b.jt(sh, 0, -0.25, 0); b.m(HG.foreArm, longSleeve ? shirt : skin, el);
    const h = b.m(HG.hand, skin, el, 0, -0.235, 0, 0, 0, 0, false); h.scale.x = sx;
    j.arms.push(sh); j.elbows.push(el);
  }
  j.legs = []; j.knees = [];
  for (const sx of [-1, 1]) {
    const hp = b.jt(j.hips, sx * 0.092, 0, 0); b.m(HG.thigh, pants, hp); b.hit(0.17, 0.9, 0.19, hp, 'limb', 0, -0.45, 0);
    const kn = b.jt(hp, 0, -0.42, 0); b.m(HG.shin, torn && sx > 0 ? skin : pants, kn); b.m(HG.shoe, MAT.shoe, kn, 0, -0.395, 0);
    j.legs.push(hp); j.knees.push(kn);
  }
  b.headNode = j.head; b.neckNode = j.neck; b.chestY = 1.25;
  b.st = { hipY: 0.92, leg: 0.55, legRun: 0.95, knee: 0.75, kneeRun: 1.25, lean: 0.12, leanRun: 0.38, bob: 0.05, sway: 0.1, arms: 'reach', runSwing: true, headComp: 0, neckX: 0.15, armOut: 0.1, droop: true, headWobble: 0.15 };
  b.setEye = (k) => { b.eyes.forEach((e) => (e.material = eyeMats[k])); b.sprites.forEach((s) => (s.material = eyeSpr[k])); };
  return bipedBody(b);
}

// --- ghoul (runner): emaciated, hunched, elongated arms, drops to all fours ---
const GHOUL = () => gc('ghoul', () => {
  const torso = lathe([[0.001, -0.02], [0.1, -0.02], [0.105, 0.08], [0.098, 0.18], [0.125, 0.3], [0.145, 0.4], [0.148, 0.47], [0.12, 0.53], [0.06, 0.57], [0.001, 0.58]], 0.62, 16);
  const bones = merge([[ribs([0.3, 0.34, 0.38, 0.42, 0.46], [0.128, 0.138, 0.146, 0.15, 0.146], 0.66, 0.011)], ...[0.1, 0.18, 0.26, 0.34, 0.42, 0.5].map((y) => [new THREE.SphereGeometry(0.018, 6, 4), T(0, y, 0.075 + y * 0.03)])]);
  const rag = lathe([[0.001, -0.17], [0.11, -0.16], [0.125, -0.06], [0.12, 0.04], [0.001, 0.04]], 0.75, 12);
  return { torso, bones, rag };
});
function buildGhoul(z) {
  const b = new Body(z); b.kind = 'runner'; const S = b.own(SKIN.ghoul), Gm = GHOUL();
  const j = biped(b, {
    skin: S, hipY: 0.95, legX: 0.08, thigh: [0.06, 0.42, 0.042], shin: [0.042, 0.44, 0.03], foot: HG.bareFoot, footMat: S,
    pelvis: Gm.rag, pelvisMat: MAT.rag, torso: Gm.torso, hitTorso: [0.34, 0.58, 0.26, 0.29],
    neckAt: [0, 0.54, -0.01], neck: [[0.032, 0.1, 0.028]],
    head: (b, p) => { face(b, p, S, { sx: 0.9, sy: 1.06, sz: 1.14, ears: 'point', eye: eyeMats[1], eyeS: 1.2, mouthS: 1.4 }); },
    hitHead: [0.22, 0.27, 0.26, 0.13, -0.01],
    arms: [-1, 1].map((sx) => ({ x: sx * 0.165, y: 0.5, upper: [0.038, 0.36, 0.03], fore: [0.03, 0.38, 0.021], hand: HG.claw, hs: 1.25 })),
  });
  b.m(Gm.bones, MAT.bone, j.torso);
  b.chestY = 1.2;
  b.st = { hipY: 0.95, leg: 0.7, legRun: 1.05, knee: 0.9, kneeRun: 1.45, lean: 0.55, leanRun: 0.75, foursLean: 1.25, bob: 0.07, sway: 0.06, arms: 'swing', headComp: 0.75, armOut: 0.18, twist: 0.15 };
  return bipedBody(b);
}

// --- abomination (brute): massive shoulders and forearms, tiny sunk head, bone and scrap armour, knuckle-walks ---
const BRUTE = () => gc('brute', () => {
  const torso = merge([
    [lathe([[0.001, -0.05], [0.22, -0.05], [0.25, 0.1], [0.3, 0.3], [0.37, 0.48], [0.4, 0.6], [0.35, 0.7], [0.22, 0.77], [0.001, 0.79]], 0.78, 18)],
    [blob(0.28, { lumps: 8, amt: 0.18, sd: 11 }), T(0, 0.66, 0.16, 0, 0, 0, 1.2, 0.8, 0.9)], // hump
    [blob(0.21, { lumps: 5, amt: 0.15, sd: 12 }), T(-0.36, 0.6, 0.02)], [blob(0.21, { lumps: 5, amt: 0.15, sd: 13 }), T(0.36, 0.6, 0.02)],
  ]);
  const plates = merge([ // bone growing through the skin: shoulder shells, collar ridge, back spikes
    ...[-1, 1].map((s) => [blob(0.17, { lumps: 5, amt: 0.2, sd: 14 + s }), T(s * 0.42, 0.7, 0.04, 0, 0, s * -0.5, 1.1, 0.55, 1.0)]),
    ...[0, 1, 2, 3].map((i) => [spike(0.035, 0.12), T(-0.15 + i * 0.1, 0.62, -0.22, -0.9, 0, 0)]),
    ...[0, 1, 2, 3, 4].map((i) => [spike(0.05, 0.22 - i * 0.025), T((i % 2 ? 1 : -1) * 0.08, 0.8 - i * 0.1, 0.3 + i * 0.01, 0.9 + i * 0.1)]),
  ]);
  const scrapPlates = merge([ // scrap metal strapped to chest and belly
    [new THREE.BoxGeometry(0.42, 0.26, 0.04), T(0, 0.42, -0.31, 0.25)], [new THREE.BoxGeometry(0.3, 0.2, 0.035), T(0.04, 0.17, -0.27, 0.12, 0, 0.08)],
    ...[0, 1].map((i) => [new THREE.TorusGeometry(0.3 - i * 0.02, 0.018, 4, 16), T(0, 0.3 - i * 0.17, 0, PI / 2, 0, 0, 1, 1, 0.8)]),
  ]);
  const scrap = merge([[new THREE.BoxGeometry(0.22, 0.18, 0.03), T(0.12, 0.28, -0.3, 0.2, 0.3, 0.1)], [new THREE.BoxGeometry(0.16, 0.24, 0.03), T(-0.2, 0.18, -0.24, 0.1, -0.5, -0.15)]]);
  const fore = capsule(0.13, 0.4, 0.165, 4, 12), bracer = merge([[new THREE.CylinderGeometry(0.17, 0.18, 0.18, 10, 1, true), T(0, -0.25, 0)], ...[0, 1, 2].map((k) => [spike(0.03, 0.12), T(0, -0.2 - k * 0.07, 0.17, PI / 2)])]);
  const pelvis = lathe([[0.001, -0.15], [0.18, -0.14], [0.25, -0.06], [0.25, 0.04], [0.2, 0.1], [0.001, 0.1]], 0.8);
  return { torso, plates, scrapPlates, scrap, fore, bracer, pelvis };
});
function buildBrute(z, o = {}) {
  const b = new Body(z); b.kind = 'brute'; const S = b.own(o.skin || SKIN.brute), Bm = BRUTE();
  const j = biped(b, {
    skin: S, hipY: 0.74, legX: 0.19, thigh: [0.13, 0.32, 0.11], shin: [0.11, 0.3, 0.09], foot: HG.fist, footMat: S,
    pelvis: Bm.pelvis, pelvisMat: o.pelvisMat || MAT.rag, torso: Bm.torso, hitTorso: [0.9, 0.85, 0.7, 0.42, 0.05],
    neckAt: [0, 0.6, -0.2], neck: [[0.09, 0.05, 0.08]],
    head: (b, p) => (o.head ? o.head(b, p) : face(b, p, S, { sx: 0.85, sy: 0.8, sz: 0.85, ears: false, eye: eyeMats[1], eyeS: 1.4, mouthS: 1.3 })),
    hitHead: [0.22, 0.22, 0.24, 0.11, -0.02],
    arms: [-1, 1].map((sx) => ({ x: sx * 0.46, y: 0.58, upper: [0.12, 0.36, 0.11], fore: [0.13, 0.4, 0.165], hand: HG.fist, hs: 1.7 })),
  });
  if (!o.noPlates) { b.m(Bm.plates, MAT.boneDark, j.torso); b.m(Bm.scrapPlates, MAT.rust, j.torso); b.m(Bm.scrap, MAT.metal, j.torso); for (const e of j.elbows) b.m(Bm.bracer, MAT.rust, e); }
  for (const h of j.hands) h.position.y -= 0.05;
  b.chestY = 1.25; b.cad = 2.6;
  b.st = { hipY: 0.74, leg: 0.45, legRun: 0.6, knee: 0.6, kneeRun: 0.8, lean: 0.6, leanRun: 0.7, bob: 0.09, sway: 0.12, arms: 'knuckle', knuckleBase: 0.2, headComp: 0.85, armOut: 0.18, twist: 0.12, heavy: true, atk: 'slam', thighBase: 0.15, kneeBase: 0.2 };
  return bipedBody(b);
}

// --- bloater: grotesque swollen sac on stubby legs, glowing pustules ---
const BLOAT = () => gc('bloat', () => {
  const belly = blob(0.52, { lumps: 14, amt: 0.14, w: 0.05, sd: 21, ws: 26, hs: 18, sy: 0.95, sz: 1.05 });
  seed(22); const pus = [];
  for (let i = 0; i < 18; i++) { const u = sr(-0.6, 0.85), th = sr(0, 2 * PI), s = Math.sqrt(1 - u * u); const r = sr(0.035, 0.085); pus.push([new THREE.SphereGeometry(r, 8, 6), T(s * Math.cos(th) * 0.53, u * 0.5, s * Math.sin(th) * 0.55, 0, 0, 0, 1, 0.8, 1)]); }
  const top = lathe([[0.001, -0.05], [0.2, -0.05], [0.22, 0.05], [0.18, 0.15], [0.1, 0.2], [0.001, 0.21]], 0.8);
  const veins = merge([0, 1, 2, 3, 4, 5].map((i) => [tube([[0, 0.45, 0], [Math.cos(i) * 0.38, 0.25, Math.sin(i) * 0.4], [Math.cos(i + 0.4) * 0.53, -0.05, Math.sin(i + 0.4) * 0.55], [Math.cos(i + 0.7) * 0.4, -0.38, Math.sin(i + 0.7) * 0.42]], 0.012, 0.006, 10, 4)]));
  return { belly, pus: merge(pus), top, veins };
});
function buildBloater(z) {
  const b = new Body(z); b.kind = 'bloater'; const S = b.own(SKIN.bloater), Bm = BLOAT(), j = b.j;
  j.hips = b.jt(b.g, 0, 0.42, 0);
  j.torso = b.jt(j.hips);
  j.belly = b.jt(j.torso, 0, 0.42, -0.04);
  b.m(Bm.belly, S, j.belly); b.gl(Bm.pus, glowM(0xc8ff40, 1.7), j.belly); b.m(Bm.veins, MAT.gore, j.belly);
  b.spr(glowS(0xa0ff30, 0.5), j.belly, 0.2, 0.1, -0.45, 0.55); b.spr(glowS(0xa0ff30, 0.4), j.belly, -0.25, -0.15, -0.4, 0.45);
  b.hit(1.0, 0.95, 1.0, j.belly, 'torso');
  const upper = b.jt(j.torso, 0, 0.86, 0.04); b.m(Bm.top, S, upper);
  j.neck = b.jt(upper, 0, 0.13, -0.04); j.necks = [j.neck];
  j.head = b.jt(j.neck, 0, 0.0, 0); face(b, j.head, S, { sx: 0.95, sy: 0.88, sz: 0.95, eye: eyeMats[2], eyeS: 1.3, mouthS: 1.2 });
  b.hit(0.24, 0.25, 0.25, j.head, 'head', 0, 0.13, -0.01);
  j.arms = []; j.elbows = [];
  for (const sx of [-1, 1]) { const [sh, el] = b.chain(upper, sx * 0.21, 0.08, 0, [[0.06, 0.2, 0.05, S], [0.05, 0.17, 0.04, S]]); const h = b.m(HG.hand, S, el, 0, -0.17, 0, 0, 0, 0, false); h.scale.set(sx * 1.1, 1.1, 1.1); j.arms.push(sh); j.elbows.push(el); }
  j.legs = []; j.knees = [];
  for (const sx of [-1, 1]) { const [hp, kn] = b.chain(j.hips, sx * 0.21, 0.05, 0, [[0.1, 0.2, 0.085, S], [0.085, 0.17, 0.07, S]]); b.m(HG.bareFoot, S, kn, 0, -0.2, 0, 0, 0, 0, false).scale.setScalar(1.4); j.legs.push(hp); j.knees.push(kn); }
  b.headNode = j.head; b.neckNode = j.neck; b.chestY = 0.9; b.cad = 5; b.fall = 'flat';
  b.anim = (z, dt, a) => {
    const ph = z.phase, s = Math.sin(ph), amp = a.amp, t = G.time;
    j.legs[0].rotation.x = s * 0.5 * amp; j.legs[1].rotation.x = -s * 0.5 * amp;
    j.knees[0].rotation.x = -(0.1 + 0.6 * amp * Math.max(0, Math.cos(ph))); j.knees[1].rotation.x = -(0.1 + 0.6 * amp * Math.max(0, -Math.cos(ph)));
    j.hips.position.y = 0.42 + Math.abs(Math.cos(ph)) * 0.04 * amp;
    j.torso.rotation.z = s * 0.15 * amp + Math.sin(t * 1.3 + z.seed) * 0.04; j.torso.rotation.x = -0.08 + z.flinch * 0.4;
    const pulse = 1 + Math.sin(t * 3.1 + z.seed) * 0.035; j.belly.scale.set(pulse, 1 / pulse, pulse);
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1;
      const ax = a.tear ? 1.6 + Math.sin(t * 8 + i * 2) * 0.5 : 0.5 + Math.sin(ph + i * PI) * 0.4 * amp;
      j.arms[i].rotation.x = damp(j.arms[i].rotation.x, ax, 12, dt); j.arms[i].rotation.z = sd * (0.9 + Math.sin(t * 2 + i) * 0.15);
      j.elbows[i].rotation.x = 0.5;
    }
    j.neck.rotation.z = Math.sin(ph * 0.4 + z.seed) * 0.15;
    jaw(b, z, dt, a);
  };
  b.death = (z, dt, t) => {
    const k = clamp(t / 0.1, 0, 1); j.belly.scale.setScalar(1 + k * 0.4); if (t > 0.1) j.belly.visible = false;
    j.hips.position.y = damp(j.hips.position.y, 0.12, 4, dt); j.torso.rotation.x = damp(j.torso.rotation.x, -1.2, 3, dt);
  };
  b.reset = () => { j.belly.visible = true; j.belly.scale.setScalar(1); };
  return b;
}

// --- stalker (spitter): tall spindly thing, long neck, distended jaw, glowing acid throat sac ---
const SPIT = () => gc('spit', () => {
  const torso = lathe([[0.001, -0.02], [0.09, -0.02], [0.095, 0.1], [0.082, 0.22], [0.105, 0.36], [0.125, 0.46], [0.118, 0.54], [0.07, 0.6], [0.001, 0.61]], 0.6, 16);
  const bones = merge([[ribs([0.34, 0.39, 0.44, 0.49], [0.11, 0.12, 0.125, 0.12], 0.62, 0.01)], ...[0.08, 0.17, 0.26, 0.35, 0.44, 0.53].map((y) => [spike(0.02, 0.06, 4), T(0, y, 0.065, PI / 2 - 0.4)])]);
  const skull = blob(0.1, { lumps: 4, amt: 0.08, sd: 31, sx: 0.85, sy: 0.9, sz: 1.5 });
  const jaw = merge([[capsule(0.045, 0.2, 0.025, 3, 8), T(0, 0, 0, PI / 2)], ...[-1, 1].flatMap((s) => [0, 1, 2, 3].map((k) => [spike(0.008, 0.04, 4), T(s * 0.03, 0.015, -0.04 - k * 0.04)]))]);
  const upperTeeth = merge([-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((k) => [spike(0.008, 0.045, 4), T(s * 0.035, -0.02, -0.06 - k * 0.035, PI)])));
  return { torso, bones, skull, jaw, upperTeeth, sac: new THREE.SphereGeometry(0.085, 14, 10) };
});
function buildSpitter(z) {
  const b = new Body(z); b.kind = 'spitter'; const S = b.own(SKIN.spitter), Sm = SPIT();
  const j = biped(b, {
    skin: S, hipY: 1.3, legX: 0.085, thigh: [0.05, 0.62, 0.034], shin: [0.034, 0.62, 0.022], foot: HG.bareFoot, footMat: S,
    pelvis: GHOUL().rag, pelvisMat: MAT.rag, torso: Sm.torso, hitTorso: [0.3, 0.6, 0.24, 0.3],
    neckAt: [0, 0.58, 0], neck: [[0.035, 0.2, 0.031], [0.031, 0.2, 0.027]],
    head: (b, p) => {
      b.m(Sm.skull, S, p, 0, 0.06, -0.05); b.m(Sm.upperTeeth, MAT.teeth, p, 0, 0.06, -0.02, 0, 0, 0, false);
      for (const sx of [-1, 1]) b.gl(HG.eye, eyeMats[2], p, sx * 0.045, 0.1, -0.15).scale.setScalar(1.3);
      b.j.jaw = b.jt(p, 0, 0.01, -0.02); b.m(Sm.jaw, S, b.j.jaw, 0, 0, 0, 0, 0, 0, false); b.jawRest = -0.25; b.jawDir = -1; b.jawAmp = 0.7;
      b.mouthNode = b.jt(b.j.jaw, 0, 0.03, -0.2);
    },
    hitHead: [0.2, 0.2, 0.34, 0.05, -0.08],
    arms: [-1, 1].map((sx) => ({ x: sx * 0.13, y: 0.5, upper: [0.028, 0.52, 0.024], fore: [0.024, 0.52, 0.018], hand: HG.claw, hs: 1.3 })),
  });
  b.m(Sm.bones, MAT.bone, j.torso);
  b.sac = b.gl(Sm.sac, glowM(0x9cff40, 1.5), j.necks[1], 0, 0.06, -0.05); b.spr(glowS(0x8cff30, 0.35), j.necks[1], 0, 0.08, -0.12, 0.26);
  b.chestY = 1.65; b.cad = 2.6;
  b.st = { hipY: 1.3, leg: 0.42, legRun: 0.6, knee: 0.9, kneeRun: 1.2, lean: 0.2, leanRun: 0.3, bob: 0.05, sway: 0.08, arms: 'drag', headComp: 0.2, neckX: -0.7, headX: 0.75, armOut: 0.15, headWobble: 0.25, headBob: 0.12, atk: 'swipe' };
  const base = b.anim = (z, dt, a) => {
    bipedAnim(b, z, dt, a);
    const sp = z.spitT >= 0 ? z.spitT / 0.55 : -1;
    if (sp >= 0) { const back = sp < 0.75 ? sp / 0.75 : 1 - (sp - 0.75) / 0.25 * 2; for (const n of j.necks) n.rotation.x += back * 0.35; }
    const sw = sp >= 0 ? 1 + sp * 0.9 : 1 + Math.sin(G.time * 4 + z.seed) * 0.08; b.sac.scale.setScalar(sw);
  };
  b.death = (z, dt, t) => { bipedDeath(b, z, dt, t); for (const n of j.necks) n.rotation.x = damp(n.rotation.x, 0.8, 3, dt); };
  return b;
}

// --- crawler: legless torso dragging itself with its arms, very low ---
function buildCrawler(z) {
  const b = new Body(z); b.kind = 'crawler'; const S = b.own(SKIN.crawler), j = b.j;
  const shirt = b.own(clothM(pick(SHIRT), (Math.random() * 3) | 0));
  j.hips = b.jt(b.g, 0, 0.16, 0.3);
  j.torso = b.jt(j.hips); j.torso.rotation.x = -PI / 2; // spine runs forward along -Z, back up
  b.m(HG.torso, shirt, j.torso, 0, 0, 0); b.hit(0.42, 0.66, 0.28, j.torso, 'torso', 0, 0.3, 0);
  const guts = gc('guts', () => merge([[capsule(0.05, 0.3, 0.03, 3, 8), T(0.02, 0, 0, 0.3)], [blob(0.07, { lumps: 4, sd: 41 }), T(-0.06, -0.08, 0)], [blob(0.05, { lumps: 3, sd: 42 }), T(0.07, -0.22, 0.02)], [capsule(0.025, 0.45, 0.01, 3, 6), T(-0.03, -0.05, 0.01, 0.15, 0, 0.3)]]));
  b.m(guts, MAT.gore, j.torso, 0, 0.0, 0.02);
  const spine = gc('spineTail', () => merge([0, 1, 2, 3, 4].map((k) => [new THREE.SphereGeometry(0.022 - k * 0.003, 6, 4), T(0, -0.04 - k * 0.055, 0.05)])));
  b.m(spine, MAT.bone, j.torso);
  j.neck = b.jt(j.torso, 0, 0.62, 0.02); j.necks = [j.neck]; b.m(HG.neck, S, j.neck);
  j.head = b.jt(j.neck, 0, 0.06, 0); j.head.rotation.x = PI / 2 - 0.45; // face forward again
  face(b, j.head, S, { eye: eyeMats[0], eyeS: 1.3, mouthS: 1.3 }); if (Math.random() < 0.5) b.m(HG.hair, pick(hairMats), j.head, 0, 0, 0, 0, 0, 0, false);
  b.hit(0.26, 0.3, 0.28, j.head, 'head', 0, 0.14, -0.01);
  j.arms = []; j.elbows = [];
  for (const sx of [-1, 1]) {
    const base = b.jt(j.torso, sx * 0.2, 0.5, 0.02); (j.sb || (j.sb = [])).push(base);
    const [sh, el] = b.chain(base, 0, 0, 0, [[0.05, 0.26, 0.042, S], [0.042, 0.25, 0.033, S]]);
    const h = b.m(HG.claw, S, el, 0, -0.25, 0, 0, 0, 0, false); h.scale.set(sx * 1.1, 1.1, 1.1);
    j.arms.push(sh); j.elbows.push(el);
  }
  b.headNode = j.head; b.neckNode = j.neck; b.chestY = 0.3; b.cad = 4.2; b.fall = 'flat';
  // shoulders sit on bases that undo the torso's pitch, so arm angles read like a standing body's: x swings forward, z swings out
  b.anim = (z, dt, a) => {
    const ph = z.phase, t = G.time;
    j.torso.rotation.x = -PI / 2 + 0.3 + (a.atk >= 0 ? (a.atk < a.wind ? 0.3 : 0.05) : 0) + z.flinch * 0.3;
    for (const sb of j.sb) sb.rotation.x = -j.torso.rotation.x;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, p = ph + i * PI, s = Math.sin(p), c = Math.cos(p);
      let ax, el, out = 0.5;
      if (a.atk >= 0) { const hitArm = i === (z.atkSide | 0); const k = a.atk / a.wind; ax = hitArm ? (k < 1 ? 1.6 + k * 0.6 : 1.0) : 0.4; el = hitArm ? (k < 1 ? 0.6 : 0.1) : 1.3; out = 0.35; }
      else if (a.tear || a.climb) { ax = 1.4 + Math.sin(t * 8 + i * 2) * 0.4; el = 0.6 + Math.sin(t * 8 + i) * 0.4; }
      else { ax = 0.45 + s * 0.45 * Math.max(0.4, a.amp); el = 1.2 + c * 0.3; out = 0.55 - Math.max(0, c) * 0.15; } // reach, plant, drag
      j.arms[i].rotation.x = damp(j.arms[i].rotation.x, ax, 14, dt);
      j.arms[i].rotation.z = damp(j.arms[i].rotation.z, sd * out, 14, dt);
      j.elbows[i].rotation.x = damp(j.elbows[i].rotation.x, el, 14, dt);
    }
    const s2 = Math.sin(ph * 2);
    j.hips.position.y = 0.14 + Math.max(0, s2) * 0.04 * a.amp + (a.atk >= 0 ? 0.06 : 0);
    j.torso.rotation.z = Math.sin(ph) * 0.12;
    j.head.rotation.y = Math.sin(ph * 0.5 + z.seed) * 0.25;
    jaw(b, z, dt, a);
  };
  b.death = (z, dt) => {
    j.torso.rotation.x = damp(j.torso.rotation.x, -PI / 2 + 0.02, 4, dt); for (const sb of j.sb) sb.rotation.x = -j.torso.rotation.x;
    j.arms.forEach((ar, i) => { ar.rotation.x = damp(ar.rotation.x, 1.45, 3, dt); ar.rotation.z = damp(ar.rotation.z, (i ? 1 : -1) * 0.9, 3, dt); });
    j.elbows.forEach((e) => (e.rotation.x = damp(e.rotation.x, 0.2, 3, dt)));
    j.hips.position.y = damp(j.hips.position.y, 0.1, 3, dt); j.head.rotation.x = damp(j.head.rotation.x, PI / 2 + 0.3, 3, dt);
  };
  return b;
}

// --- quadruped (hound, giant jackal) ---
const HOUND = () => gc('hound', () => {
  const torso = lathe([[0.001, 0], [0.12, 0.02], [0.14, 0.12], [0.11, 0.3], [0.13, 0.45], [0.17, 0.6], [0.17, 0.7], [0.12, 0.8], [0.001, 0.83]], 1.25, 16).rotateX(-PI / 2).scale(0.85, 1, 1);
  const bones = merge([
    ...[0.42, 0.5, 0.58, 0.66].map((zz, i) => [new THREE.TorusGeometry(0.15 - i * 0.003, 0.011, 4, 12, PI * 1.4), T(0, 0, -zz, 0, 0, -PI * 0.2, 0.95, 1.3, 1)]),
    ...[0.1, 0.22, 0.34, 0.46, 0.58, 0.7].map((zz) => [spike(0.02, 0.05, 4), T(0, 0.14 + (zz > 0.4 ? 0.04 : 0), -zz)]),
  ]);
  const head = merge([[blob(0.1, { lumps: 4, sd: 51, sx: 0.9, sy: 0.85, sz: 1.1 })], [capsule(0.06, 0.17, 0.035, 3, 8), T(0, -0.01, -0.06, PI / 2)], [spike(0.035, 0.11, 4), T(-0.06, 0.07, 0.02, -0.4, 0, 0.3)], [spike(0.035, 0.11, 4), T(0.06, 0.07, 0.02, -0.4, 0, -0.3)]]);
  const teeth = merge([-1, 1].flatMap((s) => [0, 1, 2, 3].map((k) => [spike(0.008, 0.03, 4), T(s * 0.028, -0.04, -0.1 - k * 0.03, PI)])));
  const jaw = merge([[capsule(0.04, 0.16, 0.025, 3, 6), T(0, 0, 0, PI / 2)], ...[-1, 1].flatMap((s) => [0, 1, 2].map((k) => [spike(0.007, 0.03, 4), T(s * 0.022, 0.02, -0.05 - k * 0.04)]))]);
  const tail = tube([[0, 0, 0], [0, -0.05, 0.15], [0, -0.2, 0.3]], 0.03, 0.008, 8, 5);
  const paw = blob(0.045, { sx: 1, sy: 0.6, sz: 1.4 });
  return { torso, bones, head, teeth, jaw, tail, paw };
});
function buildQuad(z, o) {
  const b = new Body(z); const S = b.own(o.skin), Hm = HOUND(), j = b.j;
  j.hips = b.jt(b.g, 0, 0.62, 0.32);
  j.body = b.jt(j.hips); b.m(Hm.torso, S, j.body); b.m(Hm.bones, MAT.bone, j.body);
  b.hit(0.34, 0.4, 0.9, j.body, 'torso', 0, 0, -0.38);
  j.chest = b.jt(j.body, 0, 0, -0.7);
  j.neck = b.jt(j.chest, 0, 0.08, -0.05); j.necks = [j.neck]; b.m(cap(0.07, 0.2, 0.055), S, j.neck, 0, 0, 0, 2.3);
  j.head = b.jt(j.neck, 0, 0.13, -0.15); b.m(Hm.head, S, j.head); b.m(Hm.teeth, MAT.teeth, j.head, 0, 0, 0, 0, 0, 0, false);
  for (const sx of [-1, 1]) b.gl(HG.eye, o.eye, j.head, sx * 0.05, 0.03, -0.08).scale.setScalar(1.5);
  j.jaw = b.jt(j.head, 0, -0.045, -0.02); b.m(Hm.jaw, S, j.jaw, 0, 0, 0, 0, 0, 0, false); b.jawDir = -1; b.jawAmp = 0.7; b.jawRest = 0;
  b.mouthNode = b.jt(j.jaw, 0, 0, -0.16);
  b.hit(0.2, 0.2, 0.34, j.head, 'head', 0, 0, -0.08);
  b.m(Hm.tail, S, j.body, 0, 0.08, 0.02);
  j.legs = [];
  for (const [zz, front] of [[-0.62, 1], [0.0, 0]]) for (const sx of [-1, 1]) {
    const segs = front ? [[0.055, 0.27, 0.04, S], [0.035, 0.26, 0.028, S]] : [[0.07, 0.25, 0.045, S], [0.04, 0.25, 0.03, S], [0.03, 0.17, 0.025, S]];
    const js = b.chain(j.body, sx * 0.12, -0.03, zz, segs);
    b.m(Hm.paw, S, js[js.length - 1], 0, -segs[segs.length - 1][1], -0.02, 0, 0, 0, false);
    j.legs.push({ js, front, sx });
  }
  if (o.extra) o.extra(b, j);
  b.headNode = j.head; b.neckNode = j.neck; b.chestY = 0.65; b.cad = 3.0; b.fall = 'side';
  b.anim = (z, dt, a) => quadAnim(b, z, dt, a);
  b.death = (z, dt, t) => { for (const l of j.legs) { l.js[0].rotation.x = damp(l.js[0].rotation.x, l.front ? 0.6 : -0.5, 5, dt); } j.jaw.rotation.x = damp(j.jaw.rotation.x, -0.6, 3, dt); j.neck.rotation.x = damp(j.neck.rotation.x, 0.4, 3, dt); };
  return b;
}
function quadAnim(b, z, dt, a) {
  const j = b.j, ph = z.phase, amp = a.amp, t = G.time;
  const gallop = clamp((Math.hypot(z.vel.x, z.vel.z) - 2.5) / 2, 0, 1);
  const lp = z.leapT >= 0 ? z.leapT / z.leapDur : -1;
  for (const l of j.legs) {
    const off = l.front ? (l.sx > 0 ? 0.35 : 0) : PI + (l.sx > 0 ? 0.35 : 0);
    const trot = l.front ? (l.sx > 0 ? 0 : PI) : (l.sx > 0 ? PI : 0);
    const p = ph + lerp(trot, off, gallop); const s = Math.sin(p), c = Math.cos(p);
    let r0, r1, r2 = 0;
    if (lp >= 0) { if (l.front) { r0 = 1.1 - lp * 0.5; r1 = -0.2; } else { r0 = -0.9 + lp * 0.6; r1 = -0.3; r2 = 0.3; } }
    else if (a.tear && l.front) { r0 = 1.2 + Math.sin(t * 10 + l.sx * 2) * 0.45; r1 = -0.9; }
    else if (l.front) { r0 = s * 0.75 * amp; r1 = -(Math.max(0, c) * 1.1 * amp + 0.05); }
    else { r0 = 0.5 + s * 0.6 * amp; r1 = -1.1 - Math.max(0, -c) * 0.5 * amp; r2 = 0.6 + Math.max(0, c) * 0.4 * amp; }
    l.js[0].rotation.x = damp(l.js[0].rotation.x, r0, 20, dt); l.js[1].rotation.x = damp(l.js[1].rotation.x, r1, 20, dt); if (l.js[2]) l.js[2].rotation.x = damp(l.js[2].rotation.x, r2, 20, dt);
  }
  const s = Math.sin(ph);
  j.body.rotation.x = (lp >= 0 ? (0.3 - lp * 0.6) : s * 0.09 * gallop) + z.flinch * 0.3;
  j.hips.position.y = b.st.hipY + Math.abs(Math.cos(ph)) * 0.05 * amp - (a.tear ? 0.0 : 0);
  if (a.tear) j.body.rotation.x = -0.5;
  let nx = -0.15 + Math.sin(ph * 2) * 0.08 * amp;
  if (a.atk >= 0) nx = a.atk < a.wind ? 0.35 : -0.4;
  j.neck.rotation.x = damp(j.neck.rotation.x, nx, 14, dt); j.neck.rotation.y = Math.sin(t * 1.3 + z.seed) * 0.15;
  jaw(b, z, dt, a);
  if (b.st.heavy) footfall(b, z, s);
}
function buildHound(z) { const b = buildQuad(z, { skin: SKIN.hound, eye: eyeMats[1] }); b.kind = 'hound'; b.st = { hipY: 0.62 }; return b; }

// =====================================================================
// BOSSES (variant 1..10)
// =====================================================================
const finishBoss = (b, size, aura) => { b.size = size; b.aura = aura; b.boss = true; return b; };

// 1 The Butcher: obese giant in a leather apron, sack mask, cleaver and meat hook
function bossButcher(z) {
  const b = new Body(z); const S = b.own(SKIN.butcher);
  const torso = gc('butcherT', () => merge([[lathe([[0.001, -0.03], [0.2, -0.03], [0.26, 0.1], [0.29, 0.22], [0.28, 0.34], [0.24, 0.45], [0.22, 0.55], [0.17, 0.62], [0.06, 0.66], [0.001, 0.665]], 0.85, 18)], [blob(0.2, { sd: 61, lumps: 4 }), T(0, 0.18, -0.08, 0, 0, 0, 1.2, 0.9, 1)]]));
  const apron = gc('apron', () => new THREE.CylinderGeometry(0.3, 0.34, 0.7, 14, 1, true, PI * 0.66, PI * 0.68).translate(0, 0.0, 0));
  const j = biped(b, {
    skin: S, hipY: 0.9, legX: 0.13, thigh: [0.1, 0.4, 0.08], shin: [0.08, 0.38, 0.06],
    pelvis: HG.pelvis, pelvisMat: MAT.dark, torso, hitTorso: [0.6, 0.66, 0.5, 0.32],
    neckAt: [0, 0.62, 0], neck: [[0.08, 0.06, 0.08]],
    head: (b, p) => {
      b.m(gc('sack', () => blob(0.14, { lumps: 6, amt: 0.1, sd: 62, sy: 1.15 })), MAT.sack, p, 0, 0.13, 0);
      b.m(gc('sackTie', () => new THREE.TorusGeometry(0.1, 0.015, 5, 14).rotateX(PI / 2)), MAT.dark, p, 0, 0.0, 0);
      for (const sx of [-1, 1]) { b.gl(gc('holeEye', () => new THREE.SphereGeometry(0.022, 8, 6).scale(1.3, 0.8, 0.5)), glowM(0xff2010, 4), p, sx * 0.05, 0.17, -0.13); }
      b.mouthMesh = b.m(gc('sackMouth', () => new THREE.BoxGeometry(0.1, 0.012, 0.02)), MAT.stitch, p, 0, 0.07, -0.14, 0, 0, 0, false);
    },
    hitHead: [0.3, 0.34, 0.3, 0.13],
    arms: [-1, 1].map((sx) => ({ x: sx * 0.31, y: 0.54, upper: [0.09, 0.3, 0.08], fore: [0.08, 0.28, 0.065], hs: 1.7 })),
  });
  b.m(apron, MAT.apron, j.torso, 0, 0.12, -0.01); b.m(apron, MAT.apron, j.hips, 0, -0.3, 0).scale.set(0.95, 0.75, 1.05);
  // cleaver (right hand) with a glowing edge
  const cl = b.jt(j.elbows[1], 0, -0.34, 0); cl.rotation.set(-PI / 2, 0, 0);
  b.m(gc('cleaver', () => new THREE.BoxGeometry(0.025, 0.42, 0.34).translate(0, -0.22, -0.1)), MAT.metal, cl);
  b.gl(gc('cleaverEdge', () => new THREE.BoxGeometry(0.012, 0.42, 0.02).translate(0, -0.22, -0.27)), glowM(0xff3020, 3), cl);
  b.m(cap(0.02, 0.15), MAT.dark, cl, 0, 0.05, 0);
  // meat hook (left hand)
  b.m(gc('hook', () => new THREE.TorusGeometry(0.09, 0.012, 5, 12, PI * 1.4)), MAT.metal, j.elbows[0], 0, -0.42, 0, 0, PI / 2, 0);
  b.m(cap(0.01, 0.12), MAT.metal, j.elbows[0], 0, -0.3, 0);
  b.chestY = 1.3; b.cad = 3.2;
  b.st = { hipY: 0.9, leg: 0.45, knee: 0.6, lean: 0.1, bob: 0.06, sway: 0.12, waddle: 0.08, arms: 'weapon', headComp: 0.4, armOut: 0.3, heavy: true, atk: 'slam', twist: 0.1 };
  b.fall = 'kneel'; return finishBoss(bipedBody(b), 2.05, 0xff3018);
}

// 2 The Juggernaut: walking riot armour, glowing visor slit
function bossJuggernaut(z) {
  const b = new Body(z); const S = b.own(SKIN.jugg); const A = b.own(MAT.metal);
  const j = biped(b, {
    skin: S, hipY: 0.88, legX: 0.14, thigh: [0.11, 0.38, 0.09], shin: [0.09, 0.36, 0.08], footMat: A,
    pelvis: HG.pelvis, pelvisMat: A, torso: gc('juggT', () => lathe([[0.001, -0.03], [0.2, -0.03], [0.23, 0.1], [0.24, 0.3], [0.3, 0.45], [0.32, 0.55], [0.27, 0.63], [0.12, 0.68], [0.001, 0.69]], 0.8, 16)), torsoMat: A,
    hitTorso: [0.62, 0.7, 0.48, 0.34], neckAt: [0, 0.64, 0], neck: [[0.09, 0.04, 0.09]],
    head: (b, p) => {
      b.m(gc('helm', () => new THREE.SphereGeometry(0.16, 16, 12).scale(1, 1.05, 1.1)), A, p, 0, 0.12, 0);
      b.gl(gc('visor', () => new THREE.BoxGeometry(0.2, 0.025, 0.05)), glowM(0xffa020, 4), p, 0, 0.14, -0.15);
      b.m(gc('grill', () => new THREE.BoxGeometry(0.2, 0.08, 0.06)), MAT.dark, p, 0, 0.05, -0.14);
    },
    hitHead: [0.32, 0.34, 0.34, 0.12],
    arms: [-1, 1].map((sx) => ({ x: sx * 0.36, y: 0.56, upper: [0.1, 0.3, 0.09], fore: [0.1, 0.3, 0.1], mat: A, hand: HG.fist, handMat: A, hs: 1.3 })),
  });
  const plates = gc('juggP', () => merge([
    ...[-1, 1].map((s) => [new THREE.SphereGeometry(0.24, 14, 8, 0, PI * 2, 0, 1.2), T(s * 0.36, 0.6, 0, 0, 0, s * -0.45, 1.1, 0.9, 1.1)]),
    [new THREE.BoxGeometry(0.5, 0.34, 0.08), T(0, 0.38, -0.2, 0.12)], [new THREE.BoxGeometry(0.42, 0.18, 0.08), T(0, 0.1, -0.18, -0.05)],
    ...[0, 1, 2, 3].map((k) => [new THREE.CylinderGeometry(0.03, 0.03, 0.05, 6), T(-0.18 + k * 0.12, 0.5, -0.25, PI / 2)]),
  ]));
  b.m(plates, A, j.torso);
  b.gl(gc('juggSeam', () => merge([[new THREE.BoxGeometry(0.44, 0.012, 0.02), T(0, 0.22, -0.24)], [new THREE.BoxGeometry(0.012, 0.3, 0.02), T(0, 0.38, -0.25)]])), glowM(0xffa020, 3), j.torso);
  for (const k of j.knees) b.m(gc('kneePad', () => new THREE.SphereGeometry(0.1, 10, 6, 0, PI * 2, 0, 1.3).rotateX(-PI / 2)), A, k, 0, 0, -0.05);
  for (const l of j.legs) b.m(gc('cuisse', () => new THREE.CylinderGeometry(0.15, 0.12, 0.34, 10).translate(0, -0.2, 0)), A, l);
  for (const k of j.knees) b.m(gc('greave', () => new THREE.CylinderGeometry(0.12, 0.1, 0.3, 10).translate(0, -0.2, 0)), A, k);
  for (const e of j.elbows) b.m(gc('gaunt', () => new THREE.CylinderGeometry(0.13, 0.12, 0.26, 10).translate(0, -0.16, 0)), A, e);
  b.chestY = 1.3; b.cad = 3.0;
  b.st = { hipY: 0.88, leg: 0.4, knee: 0.55, lean: 0.18, bob: 0.05, sway: 0.06, arms: 'drag', headComp: 0.5, armOut: 0.28, heavy: true, atk: 'slam' };
  b.fall = 'kneel'; return finishBoss(bipedBody(b), 2.1, 0xffa020);
}

// 3 The Wendigo: gaunt, towering, deer skull with antlers, endless arms
function bossWendigo(z) {
  const b = new Body(z); const S = b.own(SKIN.wendigo);
  const j = biped(b, {
    skin: S, hipY: 1.12, legX: 0.09, thigh: [0.055, 0.56, 0.04], shin: [0.04, 0.56, 0.03], foot: HG.bareFoot, footMat: S,
    pelvis: GHOUL().rag, pelvisMat: MAT.rag, torso: GHOUL().torso, hitTorso: [0.32, 0.58, 0.24, 0.29],
    neckAt: [0, 0.55, 0], neck: [[0.04, 0.14, 0.035]],
    head: (b, p) => {
      b.m(gc('deerSkull', () => merge([[blob(0.09, { sd: 71, lumps: 3, sx: 0.9, sz: 1.2 }), T(0, 0.07, 0)], [capsule(0.055, 0.16, 0.03, 3, 8), T(0, 0.04, -0.07, PI / 2 - 0.25)]])), MAT.bone, p);
      b.m(gc('antlers', () => merge([-1, 1].flatMap((s) => [
        [tube([[s * 0.05, 0.12, 0], [s * 0.18, 0.3, 0.05], [s * 0.3, 0.5, 0.0], [s * 0.36, 0.72, -0.05]], 0.022, 0.006)],
        [tube([[s * 0.2, 0.33, 0.05], [s * 0.18, 0.45, -0.08], [s * 0.15, 0.55, -0.12]], 0.013, 0.004, 6, 4)],
        [tube([[s * 0.3, 0.52, 0.0], [s * 0.42, 0.6, 0.06], [s * 0.5, 0.64, 0.1]], 0.012, 0.004, 6, 4)],
        [tube([[s * 0.12, 0.22, 0.03], [s * 0.26, 0.24, -0.05], [s * 0.34, 0.3, -0.1]], 0.012, 0.004, 6, 4)],
      ]))), MAT.boneDark, p);
      for (const sx of [-1, 1]) b.gl(HG.eye, glowM(0x80d8ff, 4), p, sx * 0.04, 0.09, -0.07).scale.setScalar(1.6);
      b.spr(glowS(0x80d8ff, 0.5), p, 0, 0.09, -0.1, 0.3);
    },
    hitHead: [0.2, 0.22, 0.3, 0.08, -0.04],
    arms: [-1, 1].map((sx) => ({ x: sx * 0.16, y: 0.5, upper: [0.035, 0.5, 0.03], fore: [0.03, 0.56, 0.022], hand: HG.claw, hs: 2.0 })),
  });
  b.m(GHOUL().bones, MAT.bone, j.torso);
  b.chestY = 1.5; b.cad = 2.6;
  b.st = { hipY: 1.12, leg: 0.5, knee: 0.9, lean: 0.35, bob: 0.06, sway: 0.1, arms: 'drag', headComp: 0.7, armOut: 0.12, headWobble: 0.2, atk: 'swipe', twist: 0.2 };
  b.fall = 'kneel'; return finishBoss(bipedBody(b), 1.8, 0x60c0ff);
}

// 4 The Gravelord: six-armed skeletal horror, bone crown, a green soul burning in its ribcage, tattered robe
function bossGravelord(z) {
  const b = new Body(z); const S = b.own(SKIN.grave);
  const arms = [];
  for (let p = 0; p < 3; p++) for (const sx of [-1, 1]) arms.push({ x: sx * (0.2 - p * 0.02), y: 0.52 - p * 0.13, z: p * 0.03, upper: [0.04 - p * 0.006, 0.34 - p * 0.03, 0.033 - p * 0.005], fore: [0.033 - p * 0.005, 0.34 - p * 0.03, 0.024], hand: HG.claw, hs: 1.6 - p * 0.2 });
  const j = biped(b, {
    skin: S, hipY: 1.0, legX: 0.1, thigh: [0.05, 0.48, 0.04], shin: [0.04, 0.5, 0.03], foot: HG.bareFoot, footMat: S,
    torso: GHOUL().torso, hitTorso: [0.36, 0.6, 0.26, 0.29], neckAt: [0, 0.55, 0], neck: [[0.035, 0.1, 0.03]],
    head: (b, p) => {
      b.m(gc('skull', () => blob(0.11, { sd: 81, lumps: 3, sy: 1.15, sz: 1.05 })), MAT.bone, p, 0, 0.12, 0);
      b.m(gc('crown', () => merge(Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * PI * 2; return [spike(0.018, 0.12 + (i % 2) * 0.08, 4), T(Math.sin(a) * 0.1, 0.2, Math.cos(a) * 0.1, Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3)]; }))), MAT.boneDark, p);
      for (const sx of [-1, 1]) b.gl(HG.eye, glowM(0x50ff80, 4.5), p, sx * 0.04, 0.13, -0.095).scale.setScalar(1.6);
      b.mouthMesh = b.m(HG.mouth, MAT.mouth, p, 0, 0.06, -0.1, 0, 0, 0, false);
    },
    hitHead: [0.24, 0.3, 0.26, 0.12],
    arms,
  });
  b.m(GHOUL().bones, MAT.bone, j.torso);
  b.gl(gc('soul', () => new THREE.SphereGeometry(0.09, 12, 8)), glowM(0x50ff80, 3), j.torso, 0, 0.38, -0.02); b.spr(glowS(0x50ff80, 0.5), j.torso, 0, 0.38, -0.12, 0.45);
  b.m(gc('robe', () => new THREE.CylinderGeometry(0.17, 0.42, 1.0, 14, 3, true).translate(0, -0.45, 0)), MAT.robe, j.hips, 0, 0.1, 0);
  b.chestY = 1.4; b.cad = 3.0;
  b.st = { hipY: 1.0, leg: 0.4, knee: 0.7, lean: 0.25, bob: 0.04, sway: 0.08, arms: 'writhe', headComp: 0.6, armOut: 0.25, atk: 'lunge' };
  b.fall = 'kneel'; return finishBoss(bipedBody(b), 2.0, 0x40ff70);
}

// 5 The Furnace: knuckle-walking hulk with a molten core and smoking chimneys on its back
function bossFurnace(z) {
  const b = buildBrute(z, {
    skin: SKIN.furnace, noPlates: true, pelvisMat: MAT.rust,
    head: (b, p) => {
      b.m(gc('furnHead', () => blob(0.12, { sd: 91, lumps: 4, sx: 1.1, sy: 0.8 })), MAT.rust, p, 0, 0.1, 0);
      b.gl(gc('furnEyes', () => new THREE.BoxGeometry(0.16, 0.03, 0.04)), glowM(0xff7a10, 4), p, 0, 0.12, -0.11);
      b.mouthMesh = b.m(gc('furnJaw', () => new THREE.BoxGeometry(0.18, 0.05, 0.12)), MAT.metal, p, 0, 0.02, -0.06, 0, 0, 0, false);
    },
  });
  const j = b.j;
  b.m(gc('furnRing', () => new THREE.TorusGeometry(0.18, 0.05, 8, 16)), MAT.rust, j.torso, 0, 0.42, -0.28, -0.2);
  b.gl(gc('core', () => new THREE.SphereGeometry(0.16, 14, 10)), glowM(0xff6a10, 3.2), j.torso, 0, 0.42, -0.24); b.spr(glowS(0xff7a20, 0.8), j.torso, 0, 0.42, -0.4, 1.0);
  b.gl(gc('cracks', () => merge(Array.from({ length: 8 }, (_, i) => { const a = i * 0.8; return [new THREE.BoxGeometry(0.02, 0.22, 0.02), T(Math.sin(a) * 0.3, 0.3 + (i % 3) * 0.12, -Math.abs(Math.cos(a)) * 0.22 - 0.05, 0.3, a, 0.5)]; }))), glowM(0xff5a10, 2.6), j.torso);
  b.m(gc('chimneys', () => merge([[-0.18, 0.95, 0.2], [0.18, 0.85, 0.25], [0, 1.05, 0.12]].map(([x, h, zz]) => [new THREE.CylinderGeometry(0.07, 0.09, h * 0.6, 8), T(x, 0.6 + h * 0.3, zz + 0.12, 0.25)]))), MAT.rust, j.torso);
  b.gl(gc('chimTop', () => merge([[-0.18, 0.95, 0.2], [0.18, 0.85, 0.25], [0, 1.05, 0.12]].map(([x, h, zz]) => [new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8), T(x + 0, 0.6 + h * 0.6 + 0.0, zz + 0.12 + h * 0.15, 0.25)]))), glowM(0xff5a10, 3.5), j.torso);
  for (const e of j.elbows) b.m(BRUTE().bracer, MAT.rust, e);
  b.kind = 'boss'; b.fall = 'fwd';
  return finishBoss(b, 1.9, 0xff6a10);
}

// 9 The Behemoth: shaggy frost giant with horns and glowing ice crystals growing from its back
function bossBehemoth(z) {
  const b = buildBrute(z, {
    skin: SKIN.yeti, noPlates: true, pelvisMat: MAT.fur,
    head: (b, p) => {
      face(b, p, b.mats[0], { sx: 1.1, sy: 0.9, sz: 1.0, ears: false, eye: glowM(0x80e8ff, 4.5), eyeS: 1.6, mouthS: 1.5 });
      b.m(gc('yetiHorns', () => merge([-1, 1].map((s) => [tube([[s * 0.08, 0.2, 0.02], [s * 0.2, 0.26, 0.06], [s * 0.26, 0.16, -0.06], [s * 0.2, 0.08, -0.14]], 0.035, 0.006)]))), MAT.boneDark, p);
    },
  });
  const j = b.j;
  const fur = (key, r, n, y0, y1, sd) => gc(key, () => { seed(sd); return merge(Array.from({ length: n }, () => { const a = sr(0, 2 * PI), y = sr(y0, y1); const d = new V3(Math.sin(a) * 0.5, -1, Math.cos(a) * 0.4 + 0.1); return [spike(0.06, sr(0.16, 0.28), 4), Td(new V3(Math.sin(a) * r, y, Math.cos(a) * r * 0.8), d, 1, 1, 0.45)]; })); });
  b.m(fur('furT', 0.38, 120, 0.05, 0.8, 101), MAT.fur, j.torso);
  for (const a of j.arms) b.m(fur('furA', 0.12, 30, -0.35, 0, 102), MAT.fur, a);
  for (const l of j.legs) b.m(fur('furL', 0.13, 24, -0.3, 0, 103), MAT.fur, l);
  b.gl(gc('ice', () => { seed(104); return merge(Array.from({ length: 9 }, (_, i) => [new THREE.OctahedronGeometry(0.08, 0), T(sr(-0.25, 0.25), 0.55 + sr(0, 0.3), 0.28 + sr(0, 0.12), sr(-0.5, 0.5), sr(0, 3), sr(-0.4, 0.4), 0.8, sr(2, 3.6), 0.8)])); }), glowM(0x70d8ff, 2.4), j.torso);
  b.spr(glowS(0x70d8ff, 0.5), j.torso, 0, 0.8, 0.35, 1.2);
  b.kind = 'boss'; b.fall = 'fwd';
  return finishBoss(b, 2.15, 0x60c8ff);
}

// spider-legged base shared by the Amalgam and the Hive Queen
function spiderLegs(b, p, n, o) {
  const legs = [], half = n / 2;
  for (let i = 0; i < n; i++) {
    const side = i < half ? -1 : 1, k = i % half, u = half > 1 ? k / (half - 1) : 0.5;
    const yaw = b.jt(p, side * o.rx, 0, lerp(-o.zs, o.zs, u)); const baseYaw = side * lerp(0.6, -0.6, u);
    yaw.rotation.y = baseYaw;
    const up = b.jt(yaw); b.m(cap(o.r1, o.L1, o.r1 * 0.8), o.mat, up); b.hit(o.r1 * 2.5, o.L1, o.r1 * 2.5, up, 'limb', 0, -o.L1 / 2, 0);
    const kn = b.jt(up, 0, -o.L1, 0); b.m(cap(o.r1 * 0.8, o.L2, o.r2), o.mat2 || o.mat, kn);
    if (o.foot) b.m(o.foot, o.mat2 || o.mat, kn, 0, -o.L2, 0, 0, 0, 0, false).scale.set(side * o.fs, o.fs, o.fs);
    legs.push({ yaw, up, kn, side, baseYaw, grp: (k + (side > 0 ? 1 : 0)) % 2 });
  }
  return legs;
}
function spiderAnim(legs, z, dt, amp, dead = 0) {
  const ph = z.phase;
  for (const l of legs) {
    const p = ph + l.grp * PI, s = Math.sin(p), c = Math.cos(p);
    const lift = dead ? 0 : Math.max(0, s) * 0.35 * amp;
    l.yaw.rotation.y = l.baseYaw + (dead ? 0 : l.side * c * 0.3 * amp);
    l.up.rotation.z = l.side * (PI / 2 + 0.55 + lift - dead * 0.9);
    l.kn.rotation.z = l.side * (-1.85 + lift * 0.5 + dead * 0.6);
  }
}

// 6 The Amalgam: stitched-together patients on six arm-legs, two heads, IV bags glowing green
function bossAmalgam(z) {
  const b = new Body(z); const S = b.own(SKIN.amalgam), j = b.j;
  j.hips = b.jt(b.g, 0, 1.0, 0.2);
  j.body = b.jt(j.hips);
  b.m(gc('amBody', () => blob(0.5, { lumps: 10, amt: 0.18, sd: 111, sx: 1.0, sy: 0.65, sz: 1.3 })), S, j.body);
  b.m(gc('stitches', () => { seed(112); return merge(Array.from({ length: 7 }, () => [new THREE.TorusGeometry(sr(0.25, 0.45), 0.008, 3, 20, PI * 0.8), T(0, sr(-0.05, 0.25), sr(-0.4, 0.5), sr(-0.3, 0.3) - PI / 2, sr(0, 3), 0, 1, 1, 0.7)])); }), MAT.stitch, j.body);
  b.hit(1.0, 0.7, 1.3, j.body, 'torso');
  j.legs = spiderLegs(b, j.body, 6, { rx: 0.35, zs: 0.45, r1: 0.06, L1: 0.95, L2: 1.45, r2: 0.04, mat: S, foot: HG.hand, fs: 3.2 });
  // upper torso rising from the front
  j.torso = b.jt(j.body, 0, 0.15, -0.45);
  b.m(HG.torso, S, j.torso).scale.setScalar(1.3); b.hit(0.55, 0.8, 0.36, j.torso, 'torso', 0, 0.4, 0);
  j.neck = b.jt(j.torso, 0, 0.78, 0); j.necks = [j.neck]; b.m(HG.neck, S, j.neck).scale.setScalar(1.3);
  j.head = b.jt(j.neck, 0, 0.08, 0); face(b, j.head, S, { sx: 1.3, sy: 1.3, sz: 1.3, eye: glowM(0x9cff60, 4), eyeS: 1.3, mouthS: 1.4 });
  b.hit(0.3, 0.36, 0.32, j.head, 'head', 0, 0.18, 0);
  const h2 = b.jt(j.torso, 0.26, 0.72, 0.05); h2.rotation.set(0.3, -0.5, -1.0); face(b, h2, S, { sx: 1.1, sy: 1.1, sz: 1.1, eye: glowM(0x9cff60, 4), eyeS: 1.1 });
  j.arms = []; j.elbows = [];
  for (const sx of [-1, 1]) {
    const [sh, el] = b.chain(j.torso, sx * 0.3, 0.68, 0, [[0.06, 0.38, 0.05, S], [0.05, 0.38, 0.035, S]]);
    b.m(gc('scalpel', () => new THREE.BoxGeometry(0.01, 0.3, 0.06).translate(0, -0.15, 0)), MAT.metal, el, 0, -0.42, 0);
    j.arms.push(sh); j.elbows.push(el);
  }
  for (const [x, zz] of [[-0.3, 0.3], [0.32, 0.0], [0.05, 0.55]]) { const bag = b.jt(j.body, x, 0.55, zz); b.gl(gc('ivbag', () => new THREE.BoxGeometry(0.12, 0.18, 0.05)), glowM(0x80ff40, 1.8), bag); b.m(cap(0.006, 0.4), MAT.stitch, bag, 0, -0.08, 0); }
  b.spr(glowS(0x80ff40, 0.5), j.body, 0, 0.6, 0.2, 1.2);
  b.headNode = j.head; b.neckNode = j.neck; b.chestY = 1.6; b.cad = 2.4; b.fall = 'flat';
  b.anim = (z, dt, a) => {
    spiderAnim(j.legs, z, dt, a.amp); const t = G.time, ph = z.phase;
    j.hips.position.y = 1.0 + Math.sin(ph * 2) * 0.04 * a.amp; j.body.rotation.z = Math.sin(ph) * 0.05;
    j.torso.rotation.x = damp(j.torso.rotation.x, (a.atk >= 0 ? (a.atk < a.wind ? 0.3 : -0.6) : -0.15 + Math.sin(t * 0.9) * 0.08) + z.flinch * 0.5, 10, dt);
    j.torso.rotation.z = Math.sin(t * 0.7 + z.seed) * 0.12;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1; let ax = 1.1 + Math.sin(t * 2 + i * 2) * 0.4, el = 0.8;
      if (a.atk >= 0) { ax = a.atk < a.wind ? 2.6 : 0.8; el = a.atk < a.wind ? 0.9 : 0.1; }
      j.arms[i].rotation.x = damp(j.arms[i].rotation.x, ax, 12, dt); j.arms[i].rotation.z = sd * 0.35; j.elbows[i].rotation.x = damp(j.elbows[i].rotation.x, el, 12, dt);
    }
    h2.rotation.z = -1.0 + Math.sin(t * 1.4) * 0.2;
    jaw(b, z, dt, a); footfall(b, z, Math.sin(ph));
  };
  b.death = (z, dt, t) => { const k = smooth(clamp(t / 1.2, 0, 1)); spiderAnim(j.legs, z, dt, 0, k); j.hips.position.y = damp(j.hips.position.y, 0.35, 3, dt); j.torso.rotation.x = damp(j.torso.rotation.x, -1.2, 2, dt); };
  return finishBoss(b, 1.5, 0x80ff40);
}

// 10 The Hive Queen: insect legs, a pulsing egg-sac abdomen, four arms, a spined crown and leathery wings
function bossQueen(z) {
  const b = new Body(z); const S = b.own(SKIN.queen), C = MAT.chitin, j = b.j;
  j.hips = b.jt(b.g, 0, 1.1, 0);
  j.body = b.jt(j.hips);
  b.m(gc('thorax', () => blob(0.3, { lumps: 6, sd: 121, sx: 1, sy: 0.8, sz: 1.2 })), C, j.body);
  j.abd = b.jt(j.body, 0, 0.1, 0.4);
  b.m(gc('abdomen', () => blob(0.75, { lumps: 12, amt: 0.1, sd: 122, sx: 0.9, sy: 0.75, sz: 1.3, ws: 24, hs: 16 }).translate(0, 0, 0.75)), S, j.abd);
  b.gl(gc('eggs', () => { seed(123); return merge(Array.from({ length: 16 }, () => { const a = sr(-1.2, 1.2), y = sr(-0.3, 0.45), zz = sr(0.3, 1.5); return [new THREE.SphereGeometry(sr(0.06, 0.12), 8, 6), T(Math.sin(a) * 0.66 * Math.sin(zz / 1.5 * PI * 0.9 + 0.3), y, zz)]; })); }), glowM(0xd060ff, 2.6), j.abd);
  b.spr(glowS(0xc050ff, 0.6), j.abd, 0, 0.3, 0.8, 1.8);
  b.hit(1.3, 1.1, 1.9, j.abd, 'torso', 0, 0, 0.75);
  j.legs = spiderLegs(b, j.body, 4, { rx: 0.2, zs: 0.2, r1: 0.05, L1: 1.1, L2: 1.75, r2: 0.012, mat: C, foot: gc('qClaw', () => spike(0.03, 0.2, 4).rotateX(PI)), fs: 1 });
  j.torso = b.jt(j.body, 0, 0.15, -0.2);
  b.m(gc('qTorso', () => lathe([[0.001, -0.02], [0.13, -0.02], [0.12, 0.15], [0.15, 0.35], [0.2, 0.5], [0.18, 0.6], [0.08, 0.66], [0.001, 0.67]], 0.7, 16)), S, j.torso);
  b.m(gc('qPlates', () => merge([[new THREE.SphereGeometry(0.22, 12, 8, 0, PI * 2, 0, 1.1), T(0, 0.45, -0.04, -1.3, 0, 0, 1, 1, 0.6)], ...[-1, 1].map((s) => [spike(0.05, 0.3), T(s * 0.2, 0.55, 0.05, 0.3, 0, -s * 0.9)])])), C, j.torso);
  b.hit(0.42, 0.68, 0.3, j.torso, 'torso', 0, 0.33, 0);
  j.neck = b.jt(j.torso, 0, 0.64, 0); j.necks = [j.neck]; b.m(capUp(0.05, 0.08), S, j.neck);
  j.head = b.jt(j.neck, 0, 0.08, 0);
  b.m(gc('qHead', () => blob(0.12, { sd: 124, sy: 1.2, sz: 1.2 })), C, j.head, 0, 0.1, 0);
  b.m(gc('qCrown', () => merge(Array.from({ length: 7 }, (_, i) => { const a = (i / 6 - 0.5) * 2.2; return [spike(0.025, 0.3 + (i === 3 ? 0.15 : 0)), T(Math.sin(a) * 0.08, 0.18, 0.03, -0.5, 0, -a * 0.8)]; }))), C, j.head);
  b.m(gc('mandibles', () => merge([-1, 1].map((s) => [tube([[s * 0.04, 0.02, -0.08], [s * 0.08, -0.04, -0.14], [s * 0.03, -0.08, -0.2]], 0.015, 0.003, 6, 4)]))), MAT.boneDark, j.head);
  for (const [x, y] of [[-0.045, 0.13], [0.045, 0.13], [-0.03, 0.17], [0.03, 0.17]]) b.gl(HG.eye, glowM(0xe070ff, 4.5), j.head, x, y, -0.11).scale.setScalar(1.3);
  b.hit(0.26, 0.3, 0.28, j.head, 'head', 0, 0.12, 0);
  j.arms = []; j.elbows = [];
  for (let p = 0; p < 2; p++) for (const sx of [-1, 1]) {
    const [sh, el] = b.chain(j.torso, sx * 0.2, 0.55 - p * 0.18, 0, [[0.04, 0.4 - p * 0.05, 0.03, C], [0.03, 0.45, 0.012, C]]);
    j.arms.push(sh); j.elbows.push(el);
  }
  const wingGeo = gc('wing', () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.5, 0.5); s.lineTo(1.3, 0.75); s.lineTo(1.9, 0.5); s.lineTo(1.6, 0.1); s.lineTo(1.35, -0.25); s.lineTo(1.0, 0.0); s.lineTo(0.75, -0.45); s.lineTo(0.45, -0.1); s.lineTo(0.2, -0.35); s.lineTo(0, 0); return new THREE.ShapeGeometry(s); });
  const boneG = gc('wingBone', () => merge([[tube([[0, 0, 0], [0.5, 0.5, 0], [1.3, 0.75, 0], [1.9, 0.5, 0]], 0.03, 0.01)], [tube([[0.5, 0.5, 0], [1.0, 0.0, 0]], 0.015, 0.006, 4, 4)], [tube([[1.3, 0.75, 0], [1.35, -0.25, 0]], 0.015, 0.006, 4, 4)]]));
  j.wings = [];
  for (const sx of [-1, 1]) { const w = b.jt(j.torso, sx * 0.1, 0.55, 0.12); const inner = b.jt(w); inner.scale.set(sx, 1, 1); b.m(wingGeo, MAT.membrane, inner, 0, 0, 0, 0, 0, 0, false); b.m(boneG, C, inner, 0, 0, 0, 0, 0, 0, false); j.wings.push(w); }
  b.headNode = j.head; b.neckNode = j.neck; b.chestY = 1.8; b.cad = 2.2; b.fall = 'flat';
  b.anim = (z, dt, a) => {
    spiderAnim(j.legs, z, dt, a.amp); const t = G.time, ph = z.phase;
    j.hips.position.y = 1.1 + Math.sin(ph * 2) * 0.05 * a.amp;
    j.abd.rotation.x = 0.1 + Math.sin(t * 1.2) * 0.05; const pul = 1 + Math.sin(t * 2.4) * 0.04; j.abd.scale.set(pul, pul, 1);
    j.torso.rotation.x = damp(j.torso.rotation.x, (a.atk >= 0 ? (a.atk < a.wind ? 0.35 : -0.5) : -0.05) + z.flinch * 0.5, 10, dt);
    for (let i = 0; i < 4; i++) {
      const sd = i % 2 ? 1 : -1; let ax = 0.9 + (i >> 1) * 0.3 + Math.sin(t * 2.2 + i * 1.3) * 0.35, el = 1.0 + Math.sin(t * 3 + i) * 0.3;
      if (a.atk >= 0) { ax = a.atk < a.wind ? 2.8 : 0.9; el = a.atk < a.wind ? 1.2 : 0.1; }
      j.arms[i].rotation.x = damp(j.arms[i].rotation.x, ax, 12, dt); j.arms[i].rotation.z = sd * (0.3 + (i >> 1) * 0.3); j.elbows[i].rotation.x = damp(j.elbows[i].rotation.x, el, 12, dt);
    }
    const flap = Math.sin(t * (a.atk >= 0 ? 9 : 2.2)) * (a.atk >= 0 ? 0.5 : 0.25);
    j.wings.forEach((w, i) => { const sd = i ? 1 : -1; w.rotation.set(0.3, sd * -0.9, sd * (0.25 + flap)); });
    jaw(b, z, dt, a); footfall(b, z, Math.sin(ph));
  };
  b.death = (z, dt, t) => { const k = smooth(clamp(t / 1.2, 0, 1)); spiderAnim(j.legs, z, dt, 0, k); j.hips.position.y = damp(j.hips.position.y, 0.4, 3, dt); j.torso.rotation.x = damp(j.torso.rotation.x, -1.1, 2, dt); j.wings.forEach((w, i) => (w.rotation.z = damp(w.rotation.z, (i ? 1 : -1) * -0.6, 2, dt))); };
  return finishBoss(b, 1.6, 0xc050ff);
}

// 7 The Maw: a rearing tunnel worm, a ring of teeth around a burning throat
function bossMaw(z) {
  const b = new Body(z); const S = b.own(SKIN.worm), j = b.j, N = 9, GAP = 0.42;
  const segG = gc('wseg', () => blob(0.5, { lumps: 5, amt: 0.08, sd: 131, sx: 1, sy: 0.92, sz: 0.85 }));
  const plateG = gc('wplate', () => merge([[new THREE.SphereGeometry(0.53, 14, 8, 0, PI * 2, 0, 1.0), T(0, 0.02, 0, -0.15)], [spike(0.06, 0.25), T(0, 0.48, 0.05, -0.4)]]));
  const legsG = gc('wlegs', () => merge([-1, 1].map((s) => [capsule(0.035, 0.35, 0.015, 3, 5), T(s * 0.42, -0.2, 0, 0.3, 0, s * 0.9)])));
  j.segs = [];
  for (let i = 0; i < N; i++) {
    const g = b.jt(b.g); g.rotation.order = 'YXZ'; const sc = 1 - i * 0.055; const inner = b.jt(g); inner.scale.setScalar(sc);
    b.m(segG, S, inner); b.m(plateG, MAT.chitin, inner); b.m(legsG, MAT.chitin, inner, 0, 0, 0, 0, 0, 0, false);
    if (i > 0) b.hit(0.95, 0.9, 0.9, inner, i < 4 ? 'torso' : 'limb');
    j.segs.push(g);
  }
  const head = j.segs[0]; j.head = b.jt(head, 0, 0, -0.25); j.head.scale.setScalar(1.15);
  b.m(gc('lip', () => new THREE.TorusGeometry(0.34, 0.09, 8, 20)), MAT.gore, j.head, 0, 0, -0.18);
  b.m(gc('teethRing', () => merge(Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * PI * 2; const r = i % 2 ? 0.26 : 0.32; return [spike(0.035, 0.16, 4), T(Math.cos(a) * r, Math.sin(a) * r, -0.2, 0, 0, a + PI / 2).multiply(T(0, 0, 0, 0.6))]; }))), MAT.teeth, j.head);
  b.gl(gc('throat', () => new THREE.CircleGeometry(0.24, 18)), glowM(0xff4010, 3.2), j.head, 0, 0, -0.05).rotation.y = PI;
  b.spr(glowS(0xff5010, 0.8), j.head, 0, 0, -0.35, 1.3);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2 + 0.3; b.gl(HG.eye, glowM(0xffa030, 4), j.head, Math.cos(a) * 0.48, Math.sin(a) * 0.48, -0.08).scale.setScalar(2.2); }
  b.hit(1.05, 1.05, 0.8, j.head, 'head', 0, 0, -0.1);
  b.mouthNode = j.head; b.headNode = null; b.neckNode = j.segs[1]; b.chestY = 1.6; b.fixedHeight = 2.8; b.cad = 2.0; b.fall = 'flat';
  const P = j.segs.map(() => new V3());
  // the spine follows a quarter circle up to the head (radius grows with rear), then runs along the ground
  const _d = new V3();
  const pose = (z, dt, rear, amp, lunge) => {
    const ph = z.phase, R = 0.15 + 1.5 * rear, L = R * PI / 2;
    for (let i = 0; i < N; i++) {
      const sArc = i * GAP, r = 0.5 * (1 - i * 0.055);
      if (sArc < L) {
        const an = sArc / R, w = 1 - an / (PI / 2);
        P[i].set(Math.sin(G.time * 1.3 - i * 0.6) * 0.12 * w, r + R * Math.cos(an) + Math.sin(G.time * 1.6) * 0.05 * w * rear - lunge * 0.9 * w, R * Math.sin(an) - lunge * 1.3 * w);
      } else {
        const g = sArc - L; P[i].set(Math.sin(ph - i * 0.8) * 0.28 * amp, r, R + g);
      }
    }
    for (let i = 0; i < N; i++) {
      const g = j.segs[i]; g.position.copy(P[i]);
      if (i === 0) _d.subVectors(P[0], P[1]); else _d.subVectors(P[i - 1], P[i]);
      if (i === 0) { _d.normalize(); _d.y -= 0.55 * rear + lunge * 0.6; } // the head looks forward and down at its prey
      g.rotation.set(Math.atan2(_d.y, Math.hypot(_d.x, _d.z)), Math.atan2(-_d.x, -_d.z), 0);
    }
  };
  b.rear = 1;
  b.anim = (z, dt, a) => {
    const lunge = a.atk >= 0 ? (a.atk < a.wind ? -0.25 * (a.atk / a.wind) : Math.max(0, 1 - (a.atk - a.wind) / 0.4)) : 0;
    b.rear = damp(b.rear, a.climb ? 0.1 : 1, 4, dt);
    pose(z, dt, b.rear, Math.max(0.35, a.amp), lunge);
    const open = a.atk >= 0 ? 1.25 : 1 + Math.sin(G.time * 3) * 0.06; j.head.scale.set(1.15 * open, 1.15 * open, 1.15);
    footfall(b, z, Math.sin(z.phase));
  };
  b.death = (z, dt, t) => { b.rear = damp(b.rear, 0, 2.5, dt); pose(z, dt, b.rear, 0.1, 0); };
  return finishBoss(b, 1.25, 0xff4a10);
}

// 8 The Jackal: a giant bone-armoured hound with a spined back
function bossJackal(z) {
  const b = buildQuad(z, {
    skin: SKIN.jackal, eye: glowM(0xffa020, 5),
    extra: (b, j) => {
      b.m(gc('jSpines', () => merge(Array.from({ length: 9 }, (_, i) => [spike(0.03, 0.14 + Math.sin((i / 8) * PI) * 0.16, 4), T(0, 0.13, -0.05 - i * 0.08, -0.5)]))), MAT.boneDark, j.body);
      b.m(gc('jPlates', () => merge([[new THREE.SphereGeometry(0.2, 12, 8, 0, PI * 2, 0, 1.0), T(0, 0.04, -0.6, 0, 0, 0, 0.9, 0.7, 1.2)], [new THREE.SphereGeometry(0.17, 12, 8, 0, PI * 2, 0, 1.0), T(0, 0.04, -0.12, 0, 0, 0, 0.9, 0.7, 1.4)]])), MAT.bone, j.body);
      b.m(gc('jSkull', () => merge([[blob(0.11, { sd: 141, sx: 0.95, sy: 0.7, sz: 1.2 }), T(0, 0.03, -0.02)], ...[-1, 1].map((s) => [tube([[s * 0.06, 0.06, 0.04], [s * 0.12, 0.16, 0.12], [s * 0.1, 0.22, 0.24]], 0.025, 0.004, 6, 4)])])), MAT.bone, j.head);
      b.spr(glowS(0xff9020, 0.5), j.head, 0, 0.03, -0.12, 0.35);
    },
  });
  b.st = { hipY: 0.62, heavy: true }; b.fall = 'side';
  return finishBoss(b, 2.4, 0xff9020);
}

// ---------- registry ----------
const BUILD = { walker: buildWalker, runner: buildGhoul, brute: (z) => { const b = buildBrute(z); b.kind = 'brute'; return b; }, bloater: buildBloater, spitter: buildSpitter, crawler: buildCrawler, hound: buildHound };
const BOSS_BUILD = [bossButcher, bossJuggernaut, bossWendigo, bossGravelord, bossFurnace, bossAmalgam, bossMaw, bossJackal, bossBehemoth, bossQueen];
export function buildBody(z, kind, variant) {
  const b = kind === 'boss' ? BOSS_BUILD[(variant - 1) % 10](z) : (BUILD[kind] || BUILD.walker)(z);
  b.g.updateMatrixWorld(true); b.height = b.fixedHeight || new THREE.Box3().setFromObject(b.g).max.y;
  b.g.traverse((o) => { if (o.isMesh && !o.material.visible) o.castShadow = o.receiveShadow = false; });
  return b;
}
