// Weapon stats and procedurally built gun models. Convention: barrel points -Z and the
// sight line sits at y = 0, so aiming down sights just means centring the model.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEX } from './textures.js';
import { GEN_WEAPONS, gunParts, iconSVG, levelGuns, crateGuns, PALETTES, FAMILIES } from './gunsmith.js';
export { levelGuns, crateGuns, FAMILIES };

// legacy hand-made guns (kept while the procedural arsenal is integrated) + the 400 generated ones (g001..g400)
export const WEAPONS = {
  p9: { name: 'P9 Sidearm', cost: 0, dmg: 48, rpm: 400, auto: false, mag: 8, reserve: 80, reload: 1.45, hip: 0.028, adsS: 0.004, pen: 1, head: 3.5, range: 40,
    rec: { up: 1.5, side: 0.5, back: 0.9, rot: 9, shake: 0.07 }, snd: { crack: 1, body: 0.7, thump: 0.7, pitch: 1.2, len: 0.18 },
    hipPos: [0.12, -0.11, -0.31], adsPos: [0, 0, -0.27], adsFov: 0.85, chalk: { len: 0.45 }, moveMul: 1 },
  carbine: { name: 'Ridgeback Carbine', cost: 500, dmg: 95, rpm: 520, auto: true, mag: 20, reserve: 160, reload: 2.1, hip: 0.035, adsS: 0.0015, pen: 3, head: 3.5, range: 80,
    rec: { up: 2.1, side: 0.6, back: 1.2, rot: 10, shake: 0.12 }, snd: { crack: 1.2, body: 1, thump: 1, pitch: 0.95, len: 0.28 },
    hipPos: [0.15, -0.14, -0.36], adsPos: [0, 0, -0.17], adsFov: 0.72, chalk: { len: 1, stock: 1, mag: 30 }, moveMul: 0.97 },
  hornet: { name: 'Hornet SMG', cost: 1000, dmg: 44, rpm: 850, auto: true, mag: 32, reserve: 224, reload: 2.0, hip: 0.035, adsS: 0.012, pen: 1, head: 3, range: 35,
    rec: { up: 0.7, side: 0.45, back: 0.5, rot: 4.5, shake: 0.04 }, snd: { crack: 0.8, body: 0.75, thump: 0.6, pitch: 1.25, len: 0.14 },
    hipPos: [0.14, -0.13, -0.33], adsPos: [0, 0, -0.2], adsFov: 0.8, chalk: { len: 0.7, stock: 1, mag: 44 }, moveMul: 1.03 },
  breacher: { name: 'Breacher 12G', cost: 1500, dmg: 52, pellets: 8, rpm: 72, auto: false, mag: 6, reserve: 54, shells: true, hip: 0.085, adsS: 0.06, pen: 1, head: 2, range: 18,
    rec: { up: 4.5, side: 1.2, back: 2.2, rot: 18, shake: 0.35 }, snd: { crack: 1.2, body: 1.4, thump: 1.5, pitch: 0.7, len: 0.4, tf: 0.8 },
    hipPos: [0.15, -0.14, -0.37], adsPos: [0, 0, -0.2], adsFov: 0.85, chalk: { len: 1.05, stock: 1 }, moveMul: 0.97 },
  warden: { name: 'Warden AR', cost: 1200, dmg: 72, rpm: 620, auto: true, mag: 30, reserve: 240, reload: 2.3, hip: 0.032, adsS: 0.005, pen: 2, head: 3.5, range: 60,
    rec: { up: 1.0, side: 0.5, back: 0.7, rot: 6, shake: 0.06 }, snd: { crack: 1.1, body: 1, thump: 0.9, pitch: 1, len: 0.22 },
    hipPos: [0.15, -0.14, -0.36], adsPos: [0, 0, -0.17], adsFov: 0.75, chalk: { len: 0.95, stock: 1, mag: 40 }, moveMul: 0.98 },
  grinder: { name: 'Grinder LMG', cost: 0, dmg: 88, rpm: 700, auto: true, mag: 100, reserve: 400, reload: 4.2, hip: 0.045, adsS: 0.012, pen: 3, head: 3, range: 70,
    rec: { up: 1.05, side: 0.7, back: 0.8, rot: 6, shake: 0.08 }, snd: { crack: 1.2, body: 1.2, thump: 1.2, pitch: 0.85, len: 0.26 },
    hipPos: [0.17, -0.16, -0.4], adsPos: [0, 0, -0.2], adsFov: 0.78, moveMul: 0.86 },
  longreach: { name: 'Longreach .50', cost: 0, dmg: 650, rpm: 60, auto: false, mag: 5, reserve: 45, reload: 3.0, hip: 0.09, adsS: 0, pen: 8, head: 5, range: 200, boltAction: true,
    rec: { up: 5, side: 1, back: 2, rot: 16, shake: 0.3 }, snd: { crack: 1.6, body: 1.5, thump: 1.6, pitch: 0.7, len: 0.55, verb: 0.9 },
    hipPos: [0.16, -0.13, -0.38], adsPos: [0, 0.025, -0.2], adsFov: 0.28, scope: true, moveMul: 0.92 },
  judge: { name: 'Judge Revolver', cost: 0, dmg: 280, rpm: 170, auto: false, mag: 6, reserve: 60, reload: 2.6, hip: 0.02, adsS: 0.003, pen: 3, head: 3.5, range: 50,
    rec: { up: 4, side: 0.8, back: 1.5, rot: 22, shake: 0.25 }, snd: { crack: 1.4, body: 1.3, thump: 1.4, pitch: 0.8, len: 0.35 },
    hipPos: [0.13, -0.12, -0.32], adsPos: [0, 0, -0.26], adsFov: 0.82, moveMul: 1 },
  arc: { name: 'Arc Caster', cost: 0, dmg: 0, rpm: 85, auto: false, mag: 4, reserve: 24, reload: 3.0, hip: 0.02, adsS: 0.01, pen: 0, special: 'arc',
    rec: { up: 2, side: 0.5, back: 1.4, rot: 8, shake: 0.2 },
    hipPos: [0.15, -0.14, -0.36], adsPos: [0, 0, -0.2], adsFov: 0.8, moveMul: 0.97 },
  ...GEN_WEAPONS,
};
export const BOX_POOL = [['carbine', 1], ['hornet', 1], ['breacher', 1], ['warden', 1], ['grinder', 1], ['longreach', 1], ['judge', 1], ['arc', 0.55]];

const std = (color, metalness, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, envMapIntensity: 1.0, roughnessMap: TEX.grain, normalMap: TEX.grainN, normalScale: new THREE.Vector2(0.15, 0.15), ...extra });
const base = {
  metal: std(0x3c3f45, 0.8, 0.42), steel: std(0x5a5e66, 0.9, 0.3), poly: std(0x26272b, 0.1, 0.7), wood: std(0x6e4524, 0, 0.6),
  olive: std(0x4a5033, 0.1, 0.8), tan: std(0x7a6648, 0.1, 0.8), brass: std(0xb08a3a, 0.9, 0.3),
  dot: new THREE.MeshBasicMaterial({ color: 0x7dff6a }), glow: new THREE.MeshBasicMaterial({ color: 0x66ccff }),
  glove: std(0x2c2824, 0, 0.85, { normalMap: TEX.clothN, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: null }),
  sleeve: std(0x5d6448, 0, 1, { map: TEX.cloth[0], normalMap: TEX.clothN, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: null }),
  skin: std(0xb08a70, 0, 0.6, { map: TEX.skin, normalMap: TEX.skinN, normalScale: new THREE.Vector2(0.3, 0.3), roughnessMap: null }), lens: new THREE.MeshBasicMaterial({ color: 0x223a55 }),
};
const upgraded = { ...base,
  metal: std(0x3a2050, 0.85, 0.3, { emissive: 0x2a0845, emissiveIntensity: 0.6 }), steel: std(0x6a4a8a, 0.9, 0.25, { emissive: 0x3a0a5a, emissiveIntensity: 0.4 }),
  poly: std(0x1a1024, 0.2, 0.6), wood: std(0x3a1d4a, 0.2, 0.5), dot: new THREE.MeshBasicMaterial({ color: 0xff5af0 }), glow: new THREE.MeshBasicMaterial({ color: 0xd38bff }),
};
export const GUN_MATS = base;

const boxCache = new Map();
function roundBox(w, h, d) {
  const key = w + ',' + h + ',' + d; let g = boxCache.get(key); if (g) return g;
  const r = Math.min(w, h, d) * 0.32; g = new RoundedBoxGeometry(w, h, d, 3, r); boxCache.set(key, g); return g;
}
function bevelEnds(geo, len) { geo.computeVertexNormals(); } // smooth shading is enough at these sizes

// First-person arm: tapered sleeve, cuff, gloved hand with fingers wrapped around a grip.
const armGeo = (() => {
  const fingers = [0, 1, 2, 3].map((i) => new THREE.CapsuleGeometry(0.0105, 0.032 - (i === 3 ? 0.008 : 0), 4, 10).rotateZ(Math.PI / 2).translate(-0.004, 0.026 - i * 0.02, -0.034));
  const knuckles = [0, 1, 2, 3].map((i) => new THREE.SphereGeometry(0.0115, 10, 8).translate(0.02, 0.026 - i * 0.02, -0.03));
  const palm = new RoundedBoxGeometry(0.036, 0.085, 0.07, 3, 0.014).translate(0.03, -0.004, 0.0);
  const thumb = new THREE.CapsuleGeometry(0.011, 0.04, 4, 10).rotateX(1.2).rotateZ(0.3).translate(-0.022, 0.025, -0.012);
  const strip = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; };
  const hand = mergeGeometries([palm, thumb, ...fingers, ...knuckles].map(strip)); hand.computeVertexNormals();
  const sleeve = new THREE.CylinderGeometry(0.052, 0.04, 0.42, 20, 4); sleeve.rotateX(Math.PI / 2);
  { const p = sleeve.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); const w = 1 + Math.sin(z * 40) * 0.04 + (Math.random() - 0.5) * 0.03; p.setX(i, p.getX(i) * w); p.setY(i, p.getY(i) * w); } sleeve.computeVertexNormals(); }
  const cuff = new THREE.CylinderGeometry(0.043, 0.043, 0.035, 20); cuff.rotateX(Math.PI / 2);
  const wrist = new THREE.CylinderGeometry(0.03, 0.035, 0.06, 16); wrist.rotateX(Math.PI / 2);
  return { hand, sleeve, cuff, wrist };
})();
export function buildArm(side, Mt = base) {
  const arm = new THREE.Group();
  const hand = new THREE.Mesh(armGeo.hand, Mt.glove); hand.scale.x = side; arm.add(hand);
  const fore = new THREE.Group(); fore.position.set(side * 0.05, -0.07, 0.22); fore.rotation.set(0.35, side * 0.3, 0); arm.add(fore);
  fore.add(new THREE.Mesh(armGeo.sleeve, Mt.sleeve));
  const cuff = new THREE.Mesh(armGeo.cuff, Mt.sleeve); cuff.position.z = -0.2; fore.add(cuff);
  const wrist = new THREE.Mesh(armGeo.wrist, Mt.glove); wrist.position.z = -0.235; fore.add(wrist);
  return arm;
}

// ---------- generated guns ----------
// materials per palette (+ glow colour for arc casters), cached; forge-upgraded set: darker, tinted toward the
// palette accent mixed with the forge violet, and glowing
const matCache = new Map();
const PALS = Object.fromEntries(PALETTES.map((p) => [p.id, p]));
function genMats(def, up) {
  const pal = PALS[def.palette]; const glowHex = def.look.glow ?? 0x66ccff; const key = pal.id + ':' + glowHex + (up ? ':up' : '');
  let M = matCache.get(key); if (M) return M;
  const C = (h) => new THREE.Color(h);
  if (!up) {
    M = { body: std(...pal.body), furn: std(...pal.furn), metal: std(...pal.metal), steel: std(...pal.steel), acc: std(pal.acc, 0.35, 0.45),
      glow: new THREE.MeshBasicMaterial({ color: C(glowHex).multiplyScalar(1.4) }), dot: base.dot, lens: base.lens };
  } else {
    const a = C(pal.acc).lerp(C(0xa040ff), 0.5); const g = def.look.glow ? C(glowHex).lerp(C(0xd38bff), 0.45) : a.clone();
    M = { body: std(C(pal.body[0]).lerp(C(0x22103a), 0.6), 0.85, 0.3, { emissive: a.clone().multiplyScalar(0.35), emissiveIntensity: 0.6 }),
      furn: std(C(pal.furn[0]).lerp(C(0x160c22), 0.55), 0.25, 0.5, { emissive: a.clone().multiplyScalar(0.12), emissiveIntensity: 1 }),
      metal: std(C(pal.metal[0]).lerp(a, 0.3), 0.9, 0.25, { emissive: a.clone().multiplyScalar(0.25), emissiveIntensity: 0.6 }),
      steel: std(C(pal.steel[0]).lerp(a, 0.4), 0.95, 0.2, { emissive: a.clone().multiplyScalar(0.3), emissiveIntensity: 0.6 }),
      acc: std(a, 0.5, 0.3, { emissive: a, emissiveIntensity: 1.3 }),
      glow: new THREE.MeshBasicMaterial({ color: g.multiplyScalar(1.6) }), dot: upgraded.dot, lens: base.lens };
  }
  matCache.set(key, M); return M;
}
const geoCache = new Map();
const qk = (v) => Math.round(v * 10000);
function partGeo(p) {
  if (p.t === 'b') return roundBox(qk(p.w) / 10000, qk(p.h) / 10000, qk(p.d) / 10000);
  const key = p.t + [p.r, p.r2, p.len, p.R].map((v) => (v === undefined ? '' : qk(v))).join(',') + (p.seg || '') + (p.ax || '');
  let geo = geoCache.get(key); if (geo) return geo;
  if (p.t === 'o') geo = new THREE.TorusGeometry(p.R, p.r, 8, 24);
  else { geo = new THREE.CylinderGeometry(p.r, p.r2, p.len, p.seg); if (p.ax === 'z') geo.rotateX(Math.PI / 2); else if (p.ax === 'x') geo.rotateZ(Math.PI / 2); }
  geoCache.set(key, geo); return geo;
}
function buildGenerated(def, up, hands) {
  const M = genMats(def, up); const S = gunParts(def); const g = new THREE.Group(); const parts = {}; const groups = {};
  for (const name in S.groups) { const gr = new THREE.Group(); gr.position.fromArray(S.groups[name]); g.add(gr); groups[name] = gr; parts[name] = gr; }
  for (const p of S.P) {
    const mesh = new THREE.Mesh(partGeo(p), M[p.m]); mesh.position.set(p.x, p.y, p.z); if (p.t === 'b' && p.rx) mesh.rotation.x = p.rx;
    (p.g ? groups[p.g] : g).add(mesh);
    if (p.tag === 'cyl') parts.cyl = mesh;
    if (p.tag === 'coil') (parts.coils ||= []).push(mesh);
  }
  const muzzle = new THREE.Object3D(), eject = new THREE.Object3D();
  muzzle.position.fromArray(S.muzzle); eject.position.fromArray(S.eject); g.add(muzzle, eject);
  if (hands) {
    const mk = (pos, parent, side) => { const arm = buildArm(side, base); arm.position.fromArray(pos); parent.add(arm); };
    mk(S.hr, g, 1);
    if (S.hl) mk(S.hl, g, -1); else if (parts.pump) mk([0, -0.04, 0.02], parts.pump, -1);
  }
  for (const k of ['mag', 'bolt']) if (parts[k]) parts[k].userData.home = parts[k].position.clone();
  return { group: g, muzzle, eject, ...parts };
}
// side-view silhouette of a weapon as a self-contained SVG string (muzzle right, viewBox 0 0 128 48, body in currentColor
// plus one accent colour). opts: { mono: true } = everything currentColor, { accent: '#hex' } = override the accent.
export const LEGACY_FAM = { p9: 'pistol', carbine: 'ar', hornet: 'smg', breacher: 'shotgun', warden: 'ar', grinder: 'lmg', longreach: 'sniper', judge: 'revolver', arc: 'arc' };
export function gunIconSVG(id, opts = {}) {
  let def = WEAPONS[id];
  if (def && !def.look) { const fam = LEGACY_FAM[id]; def = Object.values(GEN_WEAPONS).find((d) => d.family === fam); }
  if (!def) return '';
  return iconSVG(def, opts);
}

export function buildGun(id, up = false, hands = false) {
  if (WEAPONS[id] && WEAPONS[id].look) return buildGenerated(WEAPONS[id], up, hands);
  const Mt = up ? upgraded : base; const g = new THREE.Group(); const parts = {};
  const B = (w, h, d, m, x, y, z, rx = 0, parent = g) => { const mesh = new THREE.Mesh(roundBox(w, h, d), m); mesh.position.set(x, y, z); mesh.rotation.x = rx; parent.add(mesh); return mesh; };
  const Cy = (r, len, m, x, y, z, parent = g, seg = 24) => { const geo = new THREE.CylinderGeometry(r, r, len, seg); geo.rotateX(Math.PI / 2); if (seg > 8) bevelEnds(geo, len); const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); parent.add(mesh); return mesh; };
  const rear = (z, y = -0.006) => { B(0.006, 0.014, 0.008, Mt.metal, -0.009, y, z); B(0.006, 0.014, 0.008, Mt.metal, 0.009, y, z); };
  const muzzle = new THREE.Object3D(), eject = new THREE.Object3D();
  let hr = [0, -0.12, 0.1], hl = [0, -0.1, -0.25];
  switch (id) {
    case 'p9':
      parts.bolt = B(0.032, 0.036, 0.2, Mt.metal, 0, -0.024, -0.02);
      B(0.03, 0.024, 0.16, Mt.poly, 0, -0.052, -0.025); B(0.03, 0.105, 0.048, Mt.poly, 0, -0.1, 0.05, 0.22);
      parts.mag = B(0.024, 0.03, 0.04, Mt.steel, 0, -0.155, 0.062, 0.22); B(0.006, 0.022, 0.05, Mt.poly, 0, -0.072, -0.005);
      B(0.006, 0.008, 0.006, Mt.dot, 0, -0.002, -0.11); rear(0.07, -0.003);
      muzzle.position.set(0, -0.026, -0.125); eject.position.set(0.018, -0.012, -0.01); hr = [0, -0.105, 0.055]; hl = [-0.012, -0.11, 0.035];
      break;
    case 'carbine':
      B(0.044, 0.05, 0.28, Mt.metal, 0, -0.05, -0.02); parts.bolt = B(0.012, 0.015, 0.06, Mt.steel, 0.026, -0.04, 0);
      Cy(0.011, 0.42, Mt.metal, 0, -0.04, -0.36); B(0.052, 0.045, 0.32, Mt.wood, 0, -0.07, -0.26);
      B(0.046, 0.075, 0.3, Mt.wood, 0, -0.085, 0.27, -0.08); B(0.04, 0.06, 0.1, Mt.wood, 0, -0.1, 0.1, 0.5);
      parts.mag = B(0.034, 0.1, 0.055, Mt.metal, 0, -0.12, -0.04, 0.1);
      B(0.005, 0.03, 0.005, Mt.metal, 0, -0.017, -0.54); B(0.004, 0.004, 0.004, Mt.dot, 0, -0.002, -0.54); rear(0.1);
      muzzle.position.set(0, -0.04, -0.58); eject.position.set(0.025, -0.03, 0); hr = [0, -0.12, 0.12]; hl = [0, -0.1, -0.25];
      break;
    case 'hornet':
      B(0.05, 0.07, 0.3, Mt.poly, 0, -0.055, -0.05); B(0.02, 0.01, 0.2, Mt.metal, 0, -0.016, -0.05);
      Cy(0.01, 0.12, Mt.metal, 0, -0.045, -0.26); parts.mag = B(0.03, 0.16, 0.04, Mt.metal, 0, -0.15, -0.11, -0.15);
      B(0.03, 0.09, 0.04, Mt.poly, 0, -0.12, 0.06, 0.25); B(0.012, 0.04, 0.2, Mt.metal, 0, -0.06, 0.2); B(0.04, 0.07, 0.015, Mt.poly, 0, -0.07, 0.3);
      parts.bolt = B(0.012, 0.02, 0.05, Mt.steel, 0.027, -0.04, -0.05);
      B(0.004, 0.022, 0.004, Mt.metal, 0, -0.015, -0.18); B(0.004, 0.004, 0.004, Mt.dot, 0, -0.002, -0.18); rear(0.08);
      muzzle.position.set(0, -0.045, -0.33); eject.position.set(0.028, -0.035, -0.04); hr = [0, -0.12, 0.06]; hl = [0, -0.17, -0.11];
      break;
    case 'breacher':
      B(0.05, 0.06, 0.22, Mt.metal, 0, -0.05, 0); Cy(0.013, 0.55, Mt.metal, 0, -0.035, -0.38); Cy(0.012, 0.45, Mt.metal, 0, -0.062, -0.33);
      parts.pump = new THREE.Group(); parts.pump.position.set(0, -0.065, -0.3); g.add(parts.pump); B(0.05, 0.045, 0.16, Mt.wood, 0, 0, 0, 0, parts.pump);
      B(0.045, 0.08, 0.3, Mt.wood, 0, -0.085, 0.25, -0.1); B(0.008, 0.008, 0.008, Mt.dot, 0, -0.014, -0.64); rear(0.08, -0.012);
      muzzle.position.set(0, -0.035, -0.66); eject.position.set(0.028, -0.04, 0); hr = [0, -0.11, 0.12]; hl = null;
      break;
    case 'warden':
      B(0.045, 0.06, 0.24, Mt.poly, 0, -0.07, 0); B(0.045, 0.045, 0.28, Mt.metal, 0, -0.035, -0.02); B(0.055, 0.055, 0.26, Mt.tan, 0, -0.045, -0.28);
      Cy(0.01, 0.2, Mt.metal, 0, -0.04, -0.48); parts.mag = B(0.032, 0.13, 0.06, Mt.metal, 0, -0.14, -0.05, 0.25);
      B(0.03, 0.09, 0.04, Mt.poly, 0, -0.13, 0.08, 0.3); B(0.04, 0.08, 0.22, Mt.poly, 0, -0.075, 0.25);
      parts.bolt = B(0.01, 0.014, 0.05, Mt.steel, 0.025, -0.03, 0);
      B(0.006, 0.035, 0.006, Mt.metal, 0, -0.02, -0.4); B(0.004, 0.004, 0.004, Mt.dot, 0, -0.002, -0.4); rear(0.1);
      muzzle.position.set(0, -0.04, -0.6); eject.position.set(0.025, -0.03, 0); hr = [0, -0.13, 0.08]; hl = [0, -0.085, -0.3];
      break;
    case 'grinder':
      B(0.07, 0.09, 0.42, Mt.metal, 0, -0.065, -0.05); Cy(0.015, 0.4, Mt.metal, 0, -0.05, -0.45); B(0.04, 0.03, 0.3, Mt.steel, 0, -0.03, -0.35);
      parts.mag = B(0.09, 0.1, 0.11, Mt.olive, -0.02, -0.17, -0.06); B(0.05, 0.09, 0.25, Mt.poly, 0, -0.08, 0.28); B(0.035, 0.1, 0.045, Mt.poly, 0, -0.15, 0.1, 0.3);
      B(0.01, 0.01, 0.2, Mt.metal, 0.02, -0.08, -0.5); B(0.006, 0.045, 0.006, Mt.metal, 0, -0.024, -0.55); B(0.004, 0.004, 0.004, Mt.dot, 0, -0.002, -0.55); rear(0.12);
      muzzle.position.set(0, -0.05, -0.66); eject.position.set(0.04, -0.05, -0.05); hr = [0, -0.15, 0.1]; hl = [0, -0.09, -0.3];
      break;
    case 'longreach':
      B(0.05, 0.06, 0.3, Mt.metal, 0, -0.08, 0); Cy(0.013, 0.6, Mt.metal, 0, -0.075, -0.45); B(0.05, 0.09, 0.35, Mt.olive, 0, -0.1, 0.28);
      Cy(0.022, 0.32, Mt.poly, 0, -0.025, -0.02); Cy(0.026, 0.05, Mt.poly, 0, -0.025, -0.18); Cy(0.024, 0.04, Mt.poly, 0, -0.025, 0.13);
      B(0.03, 0.03, 0.002, Mt.lens, 0, -0.025, -0.206); B(0.012, 0.03, 0.02, Mt.metal, 0, -0.05, -0.08); B(0.012, 0.03, 0.02, Mt.metal, 0, -0.05, 0.06);
      parts.bolt = B(0.045, 0.012, 0.012, Mt.steel, 0.04, -0.065, 0.08); parts.mag = B(0.035, 0.06, 0.06, Mt.metal, 0, -0.13, -0.04);
      muzzle.position.set(0, -0.075, -0.76); eject.position.set(0.03, -0.06, 0.02); hr = [0, -0.14, 0.12]; hl = [0, -0.11, -0.25];
      break;
    case 'judge':
      B(0.034, 0.05, 0.12, Mt.steel, 0, -0.035, 0); Cy(0.011, 0.18, Mt.steel, 0, -0.02, -0.15); B(0.012, 0.012, 0.18, Mt.steel, 0, -0.008, -0.15);
      parts.cyl = Cy(0.028, 0.07, Mt.steel, 0, -0.035, 0, g, 6); B(0.032, 0.1, 0.045, Mt.wood, 0, -0.1, 0.075, 0.35); B(0.008, 0.02, 0.015, Mt.steel, 0, -0.01, 0.07);
      B(0.005, 0.01, 0.006, Mt.dot, 0, -0.002, -0.23); rear(0.055, -0.004);
      muzzle.position.set(0, -0.02, -0.25); eject.position.set(0, -0.03, 0); hr = [0, -0.1, 0.08]; hl = [-0.012, -0.11, 0.06];
      break;
    case 'arc': {
      B(0.07, 0.08, 0.3, Mt.metal, 0, -0.07, 0); Cy(0.015, 0.3, Mt.glow, 0, -0.06, -0.25);
      parts.coils = [];
      for (const z of [-0.17, -0.24, -0.31]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 16), Mt.glow); t.position.set(0, -0.06, z); g.add(t); parts.coils.push(t); }
      B(0.008, 0.008, 0.14, Mt.steel, -0.025, -0.04, -0.42); B(0.008, 0.008, 0.14, Mt.steel, 0.025, -0.04, -0.42);
      parts.mag = B(0.04, 0.06, 0.08, Mt.glow, 0, -0.13, 0.02); B(0.03, 0.09, 0.04, Mt.poly, 0, -0.14, 0.1, 0.3); B(0.04, 0.07, 0.18, Mt.metal, 0, -0.08, 0.24);
      B(0.005, 0.028, 0.005, Mt.metal, 0, -0.016, -0.36); B(0.004, 0.004, 0.004, Mt.glow, 0, -0.002, -0.36); rear(0.1);
      muzzle.position.set(0, -0.06, -0.48); eject.position.set(0, -0.06, 0); hr = [0, -0.14, 0.1]; hl = [0, -0.11, -0.2];
      break;
    }
  }
  g.add(muzzle, eject);
  if (hands) {
    const mk = (p, parent, side) => { const arm = buildArm(side, base); arm.position.set(p[0], p[1], p[2]); parent.add(arm); };
    mk(hr, g, 1);
    if (hl) mk(hl, g, -1); else mk([0, -0.04, 0.02], parts.pump, -1);
  }
  for (const k of ['mag', 'bolt']) if (parts[k]) parts[k].userData.home = parts[k].position.clone();
  return { group: g, muzzle, eject, ...parts };
}

// family of any weapon id (generated guns carry it, the hand-made ones map to the nearest family)
export const famOf = (id) => (WEAPONS[id] && WEAPONS[id].family) || LEGACY_FAM[id] || 'ar';
export const isSideArm = (id) => FAMILIES[famOf(id)]?.slot === 'side';

// ---------- weapon parts bought in the lobby, mounted on the first-person model ----------
const partMats = {
  dot: new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }),
  lens: new THREE.MeshBasicMaterial({ color: 0xfff1c8, toneMapped: false }),
  hood: new THREE.MeshStandardMaterial({ color: 0x1d1e22, metalness: 0.35, roughness: 0.65, side: THREE.DoubleSide }),
  body: new THREE.MeshStandardMaterial({ color: 0x24262b, metalness: 0.4, roughness: 0.6 }),
};
// lv = { scope, mag, supp, grip, laser, light } levels (0 = not fitted). Built once per model.
export function addParts(model, def, lv, id) {
  const g = model.group, mz = model.muzzle.position.clone(); const side = isSideArm(id);
  const cyl = (r, len, m, x, y, z, seg = 18) => { const geo = new THREE.CylinderGeometry(r, r, len, seg); geo.rotateX(Math.PI / 2); const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); g.add(mesh); return mesh; };
  const box = (w, h, d, m, x, y, z) => { const mesh = new THREE.Mesh(roundBox(w, h, d), m); mesh.position.set(x, y, z); g.add(mesh); return mesh; };
  if (lv.supp) { // suppressor: a can on the muzzle, the flash moves to its tip
    const len = 0.08 + 0.025 * lv.supp, r = side ? 0.016 : 0.019;
    cyl(r, len, partMats.body, mz.x, mz.y, mz.z - len / 2 + 0.005, 20);
    model.muzzle.position.z -= len;
  }
  if (lv.scope && !def.scope) { // red-dot sight on the sight line (y = 0): look through it when aiming
    const z = Math.min(-0.03, mz.z * (side ? 0.3 : 0.32)), r = side ? 0.016 : 0.021;
    const hg = new THREE.CylinderGeometry(r + 0.002, r + 0.002, 0.03 + 0.005 * lv.scope, 24, 1, true); hg.rotateX(Math.PI / 2); // open tube: you see through it
    const hood = new THREE.Mesh(hg, partMats.hood); hood.position.set(0, 0, z); g.add(hood);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r + 0.002, 0.0035, 8, 28), partMats.body); rim.position.set(0, 0, z - 0.017); g.add(rim);
    box(0.016, 0.022, 0.03, partMats.body, 0, -r - 0.01, z);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0011, 8, 6), partMats.dot); dot.position.set(0, 0, z - 0.012); g.add(dot);
  }
  if (lv.grip && !side) { // vertical foregrip under the front
    const gz = mz.z * 0.55; const gr = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.065, 14), partMats.body); gr.position.set(0, mz.y - 0.065, gz); g.add(gr);
  }
  const both = lv.laser && lv.light;
  if (lv.laser) { // laser box with a red lens
    const x = side ? (both ? 0.012 : 0) : 0.03, y = side ? mz.y - 0.028 : mz.y - 0.004, z = mz.z * (side ? 0.62 : 0.6);
    box(0.016, 0.016, 0.055, partMats.body, x, y, z);
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.005, 10), partMats.dot); l.position.set(x, y, z - 0.0285); l.rotation.y = Math.PI; g.add(l);
  }
  if (lv.light) { // flashlight tube with a bright lens
    const x = side ? (both ? -0.012 : 0) : -0.03, y = side ? mz.y - 0.03 : mz.y - 0.004, z = mz.z * (side ? 0.6 : 0.58);
    cyl(0.011, 0.055, partMats.body, x, y, z, 16); cyl(0.013, 0.012, partMats.body, x, y, z - 0.03, 16);
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.0105, 16), partMats.lens); l.position.set(x, y, z - 0.0365); l.rotation.y = Math.PI; g.add(l);
  }
  if (lv.mag && model.mag) model.mag.scale.y = 1 + 0.14 * lv.mag;
}
