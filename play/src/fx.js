// Particles, decals, tracers, gibs, lightning: the visual "juice".
import * as THREE from 'three';
import { V3, rand, pick } from './util.js';
import { scene, solids } from './world.js';
import { TEX } from './textures.js';

class Particles {
  constructor(max, size, { additive = false, opacity = 1 } = {}) {
    this.max = max; this.i = 0; this.additive = additive;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.base = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.ml = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    for (let k = 0; k < max; k++) this.pos[k * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.mat = new THREE.PointsMaterial({ size, map: TEX.glow, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    this.pts = new THREE.Points(geo, this.mat); this.pts.frustumCulled = false; scene.add(this.pts);
    this.alive = 0;
  }
  emit(p, n, o) {
    const cols = Array.isArray(o.color) ? o.color : [o.color];
    for (let k = 0; k < n; k++) {
      const i = this.i; this.i = (this.i + 1) % this.max; const j = i * 3;
      const jit = o.jitter || 0;
      this.pos[j] = p.x + rand(-jit, jit); this.pos[j + 1] = p.y + rand(-jit, jit); this.pos[j + 2] = p.z + rand(-jit, jit);
      let vx = rand(-1, 1), vy = rand(-1, 1), vz = rand(-1, 1);
      if (o.dir) { const s = o.spread ?? 0.5; vx = o.dir.x + vx * s; vy = o.dir.y + vy * s; vz = o.dir.z + vz * s; }
      const l = Math.hypot(vx, vy, vz) || 1; const sp = rand(o.speed[0], o.speed[1]);
      this.vel[j] = (vx / l) * sp; this.vel[j + 1] = (vy / l) * sp + (o.up || 0); this.vel[j + 2] = (vz / l) * sp;
      const c = pick(cols); const f = rand(0.7, 1.1);
      this.base[j] = c.r * f; this.base[j + 1] = c.g * f; this.base[j + 2] = c.b * f;
      this.life[i] = this.ml[i] = rand(o.life[0], o.life[1]); this.grav[i] = o.grav ?? 9.8; this.drag[i] = o.drag ?? 0;
    }
    this.alive = this.max;
  }
  update(dt) {
    if (!this.alive) return; let any = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3; this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[j + 1] = -999; continue; }
      any++;
      const dr = 1 - this.drag[i] * dt;
      this.vel[j] *= dr; this.vel[j + 2] *= dr; this.vel[j + 1] = this.vel[j + 1] * dr - this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0.02) { this.pos[j + 1] = 0.02; this.vel[j] *= 0.2; this.vel[j + 2] *= 0.2; this.vel[j + 1] = 0; }
      const k = this.additive ? this.life[i] / this.ml[i] : 1;
      this.col[j] = this.base[j] * k; this.col[j + 1] = this.base[j + 1] * k; this.col[j + 2] = this.base[j + 2] * k;
    }
    this.alive = any;
    this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true;
  }
  clear() { this.life.fill(0); for (let k = 0; k < this.max; k++) this.pos[k * 3 + 1] = -999; this.pts.geometry.attributes.position.needsUpdate = true; }
}

const C = (h) => new THREE.Color(h);
export const sparks = new Particles(600, 0.06, { additive: true });
export const blood = new Particles(900, 0.09);
export const dust = new Particles(400, 0.16, { opacity: 0.55 });
export const fire = new Particles(300, 0.7, { additive: true });
const SPARK = [C(0xffd27a), C(0xffa040), C(0xffffff)];
const BLOOD = [C(0x6a0606), C(0x8a0a0a), C(0x4a0303)];
const DUST = [C(0x6b665e), C(0x57524a)];
const BLUE = [C(0x9fe6ff), C(0x5ab8ff), C(0xffffff)];
const PURPLE = [C(0xd38bff), C(0xa040ff), C(0xffffff)];

class Decals {
  constructor(max, map, color = 0xffffff) {
    this.list = []; this.i = 0;
    const mat = new THREE.MeshLambertMaterial({ map, color, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let k = 0; k < max; k++) { const m = new THREE.Mesh(geo, mat); m.visible = false; scene.add(m); this.list.push(m); }
  }
  add(p, n, size) {
    const m = this.list[this.i]; this.i = (this.i + 1) % this.list.length;
    m.visible = true; m.position.copy(p).addScaledVector(n, 0.008 + Math.random() * 0.004);
    m.lookAt(m.position.x + n.x, m.position.y + n.y, m.position.z + n.z); m.rotateZ(rand(0, 6.28)); m.scale.setScalar(size);
  }
  clear() { for (const m of this.list) m.visible = false; }
}
export const holes = new Decals(160, TEX.hole);
export const splats = new Decals(70, TEX.blood);
export const scorches = new Decals(12, TEX.scorch);

// tracers: short bright streaks that travel along the bullet path
const tracers = [];
// keeps the lightning shader alive between bolts (each bolt's own material is thrown away)
{ const m = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(), new V3(0, 0.01, 0)]), new THREE.LineBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; scene.add(m); }
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
const tracerUpMat = tracerMat.clone(); tracerUpMat.color.set(0xd38bff);
const tracerGeo = new THREE.BoxGeometry(1, 1, 1); tracerGeo.translate(0, 0, -0.5);
for (let k = 0; k < 30; k++) { const m = new THREE.Mesh(tracerGeo, tracerMat); m.visible = false; scene.add(m); tracers.push({ m, a: new V3(), dir: new V3(), len: 0, t: 1e9 }); }
let tracerI = 0;
export function tracer(a, b, up) {
  const t = tracers[tracerI]; tracerI = (tracerI + 1) % tracers.length;
  t.a.copy(a); t.dir.subVectors(b, a); t.len = t.dir.length(); if (t.len < 0.5) return; t.dir.divideScalar(t.len); t.t = 0;
  t.m.material = up ? tracerUpMat : tracerMat; t.m.visible = true;
}

// gibs: chunky debris with simple physics
const gibs = [];
const gibMats = [0x5a1010, 0x8d9a7b, 0x3a0606].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.35 }));
for (let k = 0; k < 40; k++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), gibMats[k % 3]); m.visible = false; scene.add(m); gibs.push({ m, v: new V3(), av: new V3(), life: 0 }); }
let gibI = 0;
export function gibBurst(p, n, force = 4) {
  for (let k = 0; k < n; k++) {
    const g = gibs[gibI]; gibI = (gibI + 1) % gibs.length;
    g.m.visible = true; g.m.position.copy(p); g.m.scale.set(rand(0.05, 0.13), rand(0.05, 0.12), rand(0.05, 0.13));
    g.v.set(rand(-1, 1) * force, rand(1.5, 2.5) * force * 0.6, rand(-1, 1) * force); g.av.set(rand(-12, 12), rand(-12, 12), rand(-12, 12)); g.life = rand(3, 5);
  }
}

// lightning bolts for the Arc Caster
const bolts = [];
export function lightning(a, b, color = 0x9fe6ff) {
  for (let s = 0; s < 2; s++) {
    const pts = []; const n = 12;
    for (let i = 0; i <= n; i++) { const p = new V3().lerpVectors(a, b, i / n); if (i > 0 && i < n) p.add(new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.28)); pts.push(p); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(line); bolts.push({ line, life: 0.2, a: a.clone(), b: b.clone() });
  }
}

export const FX = {
  impact(p, n) {
    sparks.emit(p, 6, { dir: n, spread: 0.9, speed: [2, 6], color: SPARK, life: [0.08, 0.25], grav: 12 });
    dust.emit(p, 4, { dir: n, spread: 0.6, speed: [0.3, 1.2], color: DUST, life: [0.4, 0.9], grav: -0.3, drag: 2 });
    holes.add(p, n, rand(0.06, 0.09));
  },
  blood(p, dir, head) {
    const back = dir.clone().multiplyScalar(-1);
    blood.emit(p, head ? 26 : 12, { dir, spread: 0.7, speed: [1.5, 5], color: BLOOD, life: [0.4, 0.9], grav: 12 });
    blood.emit(p, head ? 10 : 5, { dir: back, spread: 0.8, speed: [0.8, 2.5], color: BLOOD, life: [0.3, 0.6], grav: 12 });
  },
  splatBehind(p, dir, ray) {
    ray.set(p, dir); ray.far = 3;
    const h = ray.intersectObjects(solids, false)[0];
    if (h) { const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); splats.add(h.point, n, rand(0.4, 0.9)); }
  },
  floorSplat(p, size) { splats.add(new V3(p.x, 0.01, p.z), new V3(0, 1, 0), size); },
  explosion(p) {
    fire.emit(p, 40, { speed: [2, 9], color: [C(0xffa040), C(0xff6020), C(0xffe0a0)], life: [0.25, 0.6], grav: -1, drag: 3, up: 1 });
    sparks.emit(p, 70, { speed: [4, 16], color: SPARK, life: [0.3, 0.9], grav: 12, up: 2 });
    dust.emit(p, 40, { speed: [1, 5], color: [C(0x3a3632), C(0x2a2622)], life: [1, 2.4], grav: -0.6, drag: 1.5, jitter: 0.5, up: 1 });
    scorches.add(new V3(p.x, 0.01, p.z), new V3(0, 1, 0), 3);
  },
  elec(p) { sparks.emit(p, 22, { speed: [2, 7], color: BLUE, life: [0.1, 0.35], grav: 6 }); },
  forge(p) { sparks.emit(p, 60, { speed: [2, 6], color: PURPLE, life: [0.3, 0.8], grav: 4, up: 2 }); },
  dust(p, dir) { dust.emit(p, 10, { dir, spread: 0.8, speed: [0.5, 2], color: DUST, life: [0.5, 1.2], grav: -0.2, drag: 2, jitter: 0.3 }); },
  update(dt) {
    sparks.update(dt); blood.update(dt); dust.update(dt); fire.update(dt);
    for (const t of tracers) {
      if (t.t > 1e8) continue;
      t.t += dt * 320; const head = Math.min(t.t, t.len), tail = Math.max(0, t.t - 3.5);
      if (tail >= t.len) { t.m.visible = false; t.t = 1e9; continue; }
      t.m.position.copy(t.a).addScaledVector(t.dir, head);
      t.m.lookAt(t.m.position.x + t.dir.x, t.m.position.y + t.dir.y, t.m.position.z + t.dir.z);
      t.m.scale.set(0.012, 0.012, Math.max(0.01, head - tail));
    }
    for (const g of gibs) {
      if (g.life <= 0) continue; g.life -= dt;
      if (g.life <= 0) { g.m.visible = false; continue; }
      g.v.y -= 14 * dt; g.m.position.addScaledVector(g.v, dt);
      g.m.rotation.x += g.av.x * dt; g.m.rotation.y += g.av.y * dt; g.m.rotation.z += g.av.z * dt;
      if (g.m.position.y < 0.04) { g.m.position.y = 0.04; g.v.y *= -0.3; g.v.x *= 0.5; g.v.z *= 0.5; g.av.multiplyScalar(0.5); }
    }
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]; b.life -= dt; b.line.material.opacity = Math.max(0, b.life / 0.2);
      if (b.life <= 0) { scene.remove(b.line); b.line.geometry.dispose(); b.line.material.dispose(); bolts.splice(i, 1); }
    }
  },
  clear() {
    sparks.clear(); blood.clear(); dust.clear(); fire.clear(); holes.clear(); splats.clear(); scorches.clear();
    for (const g of gibs) { g.life = 0; g.m.visible = false; }
    for (const t of tracers) { t.t = 1e9; t.m.visible = false; }
  },
};
