// Zombies: species with their own procedural bodies (creatures.js), window barricades, flow-field chasing, boss entrances.
import * as THREE from 'three';
import { V3, rand, pick, clamp, damp, G } from './util.js';
import { scene, addHeldLight, windows, collideCircle, navDir, navLOS, SILL, roomAt, rooms, level } from './world.js';
import { Audio } from './audio.js';
import { FX, gibBurst } from './fx.js';
import { buildBody } from './creatures.js';

// ---------- window barricades ----------
export function removeBoard(win) {
  const on = win.boards.filter((b) => b.userData.on); if (!on.length) return;
  const b = pick(on); b.userData.on = false; win.count--;
  const to = b.userData.home.clone().addScaledVector(win.out, 1.3); to.y = 0.1;
  b.userData.anim = { t: 0, dur: 0.45, from: b.position.clone(), to, spin: rand(-6, 6), hide: true };
  Audio.boardBreak(win.pos); FX.dust(b.position.clone(), win.out);
}
export function addBoard(win) {
  const off = win.boards.filter((b) => !b.userData.on); if (!off.length) return false;
  const b = pick(off); b.userData.on = true; win.count++; b.visible = true;
  const from = b.userData.home.clone().addScaledVector(win.out, -0.6); from.y += 0.3;
  b.userData.anim = { t: 0, dur: 0.22, from, to: b.userData.home.clone(), spin: 0, hide: false };
  Audio.boardPlace(win.pos); return true;
}
export function resetWindows() {
  for (const w of windows) { w.count = 5; w.climber = null; for (const b of w.boards) { b.userData.on = true; b.userData.anim = null; b.visible = true; b.position.copy(b.userData.home); b.rotation.copy(b.userData.rot); } }
}
export function updateWindows(dt) {
  for (const w of windows) for (const b of w.boards) {
    const a = b.userData.anim; if (!a) continue;
    a.t += dt; const k = clamp(a.t / a.dur, 0, 1);
    b.position.lerpVectors(a.from, a.to, a.hide ? k : 1 - (1 - k) * (1 - k));
    if (a.hide) { b.position.y += Math.sin(k * Math.PI) * 0.5; b.rotation.y = b.userData.rot.y + a.spin * k; }
    else b.rotation.copy(b.userData.rot);
    if (k >= 1) { b.userData.anim = null; if (a.hide) b.visible = false; else b.rotation.copy(b.userData.rot); }
  }
}

// ---------- zombie ----------
// Every kind is its own body plan (creatures.js): own silhouette, gait, attack and death. A pooled Zombie keeps one
// body per kind it has been, detached while unused, and swaps to the right one at spawn. Bullets test the body's
// invisible hit boxes (z.parts), which follow the body's joints.
export const SPEEDS = [1.25, 2.3, 4.0, 5.3];
// hp multiplier, hit damage, speed tier caps, attack [start, reach] (x body scale), rad = how close it gets to the player,
// sep = separation radius from other zombies, wind = attack wind-up, stop = where it stops walking, climb = window entry time
export const KINDS = {
  walker:  { hp: 1, dmg: 45, reach: [1.25, 1.7], rad: 0.62, sep: 0.71, stop: 0.9 },
  runner:  { hp: 0.7, dmg: 40, tier: 3, reach: [1.3, 1.8], rad: 0.6, sep: 0.7, stop: 0.9, climb: 0.5 },
  brute:   { hp: 3, dmg: 60, maxTier: 1, spd: 0.9, reach: [1.7, 2.25], rad: 0.95, sep: 1.05, stop: 1.2, wind: 0.55, shake: 0.06, climb: 1.2 },
  bloater: { hp: 0.9, dmg: 0, maxTier: 1, rad: 0.8, sep: 0.95, stop: 0, climb: 1.3 },
  spitter: { hp: 0.8, dmg: 35, maxTier: 2, reach: [1.5, 2.0], rad: 0.6, sep: 0.7, stop: 0.9 },
  crawler: { hp: 0.8, dmg: 30, maxTier: 1, spd: 0.6, reach: [1.05, 1.45], rad: 0.62, sep: 0.75, stop: 0.85, wind: 0.5, climb: 1.5 },
  hound:   { hp: 0.5, dmg: 25, tier: 3, spd: 1.12, reach: [1.25, 1.65], rad: 0.62, sep: 0.75, stop: 0.85, wind: 0.2, recover: 0.3, climb: 0.45 },
  boss:    { hp: 1, dmg: 70, tier: 2, spd: 0.62, reach: [1.15, 1.45], rad: 0.55, sep: 0.7, stop: 0.82, wind: 0.6, shake: 0.12, climb: 1.4 },
};
// per boss variant: speed, damage and hp multipliers
const BOSS_STAT = [
  { spd: 0.62, dmg: 75, hp: 1 },   // Butcher
  { spd: 0.5, dmg: 70, hp: 1.35 }, // Juggernaut
  { spd: 1.05, dmg: 60, hp: 0.85 }, // Wendigo
  { spd: 0.7, dmg: 65, hp: 1 },    // Gravelord
  { spd: 0.6, dmg: 85, hp: 1.15 }, // Furnace
  { spd: 0.8, dmg: 65, hp: 1 },    // Amalgam
  { spd: 0.75, dmg: 80, hp: 1.1 }, // Maw
  { spd: 1.45, dmg: 50, hp: 0.8, leap: true }, // Jackal
  { spd: 0.68, dmg: 90, hp: 1.2 }, // Behemoth
  { spd: 0.85, dmg: 75, hp: 1.1 }, // Hive Queen
];
export const SPECIES = {
  walker: { name: { en: 'Walker', ar: 'المترنّح' }, desc: { en: 'The shambling dead. Slow, relentless, reaching for you.', ar: 'الموتى المترنّحون. بطيئون، لا يتوقفون، وأيديهم ممدودة نحوك.' } },
  runner: { name: { en: 'Ghoul', ar: 'الغول' }, desc: { en: 'Starved and hunched, with long clawed arms. Sprints low and drops to all fours.', ar: 'جائع ومحدودب بأذرع طويلة ومخالب. يركض منخفضًا وينزل على أربع.' } },
  brute: { name: { en: 'Abomination', ar: 'المسخ' }, desc: { en: 'A wall of muscle under bone plates. Knuckle-walks and slams. Aim for the tiny head.', ar: 'كتلة عضلات تحت صفائح عظمية. يمشي على مفاصل يديه ويضرب الأرض. صوّب على رأسه الصغير.' } },
  bloater: { name: { en: 'Bloater', ar: 'المنتفخ' }, desc: { en: 'A belly full of glowing rot on stubby legs. Bursts when it reaches you.', ar: 'بطن ممتلئ بعفن متوهّج على أرجل قصيرة. ينفجر حين يصل إليك.' } },
  spitter: { name: { en: 'Stalker', ar: 'المتربّص' }, desc: { en: 'Tall and spindly with a glowing acid sac. Keeps its distance and spits.', ar: 'طويل ونحيل بكيس حمض متوهّج. يبقى بعيدًا ويبصق عليك.' } },
  crawler: { name: { en: 'Crawler', ar: 'الزاحف' }, desc: { en: 'Half a body dragging itself along the floor. Easy to miss, hard to forget.', ar: 'نصف جسد يجرّ نفسه على الأرض. يسهل أن تغفل عنه، ويصعب نسيانه.' } },
  hound: { name: { en: 'Hound', ar: 'الكلب المسعور' }, desc: { en: 'An infected dog. Fast, fragile and leaps at your throat.', ar: 'كلب مصاب. سريع وضعيف ويقفز على عنقك.' } },
  boss: { name: { en: 'Boss', ar: 'الزعيم' }, desc: { en: 'Something worse comes every tenth level.', ar: 'شيء أسوأ يأتي كل عشرة مستويات.' } },
};
export const BOSSES = [
  { name: { en: 'The Butcher', ar: 'الجزّار' }, desc: { en: 'A hulking brute in a sack mask, cleaver in one hand and a meat hook in the other.', ar: 'عملاق بقناع من الخيش، ساطور في يد وخطّاف لحم في الأخرى.' } },
  { name: { en: 'The Juggernaut', ar: 'المدرّع' }, desc: { en: 'Riot armour fused to dead flesh. Slow, but bullets bounce off its plates.', ar: 'درع مكافحة الشغب ملتحم بلحم ميت. بطيء، لكن الرصاص يرتدّ عن صفائحه.' } },
  { name: { en: 'The Wendigo', ar: 'الوَنديغو' }, desc: { en: 'A gaunt giant with a deer skull and antlers. Its arms reach farther than you think.', ar: 'عملاق هزيل بجمجمة غزال وقرون. ذراعاه تصلان أبعد مما تظن.' } },
  { name: { en: 'The Gravelord', ar: 'سيّد القبور' }, desc: { en: 'Six arms, a crown of bone and a green soul burning in its ribs.', ar: 'ست أذرع وتاج من العظم وروح خضراء تشتعل بين أضلاعه.' } },
  { name: { en: 'The Furnace', ar: 'الفرن' }, desc: { en: 'A molten core in a body of scorched iron, smoke pouring from its back.', ar: 'قلب منصهر في جسد من الحديد المحروق، والدخان يتصاعد من ظهره.' } },
  { name: { en: 'The Amalgam', ar: 'الخليط' }, desc: { en: 'Patients stitched into one thing that walks on six arms. Two heads, one hunger.', ar: 'مرضى مخيطون في كائن واحد يمشي على ست أذرع. رأسان وجوع واحد.' } },
  { name: { en: 'The Maw', ar: 'الدودة الفاغرة' }, desc: { en: 'A tunnel worm that rears up, a ring of teeth around a burning throat.', ar: 'دودة أنفاق تنتصب عاليًا، حلقة من الأنياب حول حلق مشتعل.' } },
  { name: { en: 'The Great Jackal', ar: 'ابن آوى الأعظم' }, desc: { en: 'A giant bone-armoured hound. Fast, and it leaps.', ar: 'كلب عملاق مدرّع بالعظم. سريع ويقفز.' } },
  { name: { en: 'The Behemoth', ar: 'البهيموث' }, desc: { en: 'A shaggy frost giant with horns and ice crystals growing from its back.', ar: 'عملاق جليدي أشعث بقرون وبلورات جليد تنمو من ظهره.' } },
  { name: { en: 'The Hive Queen', ar: 'ملكة الخلية' }, desc: { en: 'Insect legs, four arms, wings and a glowing sac of eggs.', ar: 'أرجل حشرة وأربع أذرع وأجنحة وكيس بيض متوهّج.' } },
];
// level 10 -> 1 (house), 20 -> 2 (street) ... 100 -> 10 (military)
export const bossVariant = (n) => ((Math.max(1, Math.ceil((n || 10) / 10)) - 1) % 10) + 1;

// one shared aura light that follows the living boss (a light added at runtime would recompile every shader)
const aura = new THREE.PointLight(0xffffff, 0, 9, 1.6); scene.add(aura); addHeldLight(aura);
let auraOwner = null;
const tmp = new V3(), tmp2 = new V3(), tmp3 = new V3();
const isIndoor = (x, z) => { const k = roomAt(x, z); return k !== null && rooms[k] && rooms[k].kind === 'in'; };
const shake = (a, pos) => { if (!G.hooks.shake || !G.player) return; const d = Math.hypot(pos.x - G.player.pos.x, pos.z - G.player.pos.z); const k = clamp(1 - d / 22, 0, 1); if (k > 0) G.hooks.shake(a * k); };
const bossEvent = (z, ev) => { if (G.hooks.bossEvent) G.hooks.bossEvent(z, ev); };

export class Zombie {
  constructor() {
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ';
    this.bodies = {}; this.body = null; this.parts = [];
    this.pos = new V3(); this.vel = new V3(); this.knock = new V3(); this.deathVel = new V3(); this.leapV = new V3();
    this.kind = 'walker'; this.spitT = -1; this.spitCool = 0; this.mouthOpen = 0; this.seed = rand(0, 100);
    this.quirk = { headTilt: rand(-0.35, 0.35), lean: rand(-0.12, 0.12), droop: Math.random() < 0.3 ? (Math.random() < 0.5 ? 0 : 1) : -1, limp: Math.random() < 0.3 ? rand(0.2, 0.5) : 0 };
    this.walkScale = new V3(rand(0.94, 1.08), rand(0.93, 1.07), rand(0.95, 1.08)); this.walkScale.x *= this.walkScale.y; this.walkScale.z *= this.walkScale.y;
    this.root.visible = false; scene.add(this.root);
    this.active = false; this.dead = true;
  }
  setBody(kind, variant) {
    const key = kind === 'boss' ? 'boss' + variant : kind;
    let b = this.bodies[key];
    if (!b) b = this.bodies[key] = buildBody(this, kind, variant);
    if (this.body !== b) { if (this.body) this.root.remove(this.body.g); this.root.add(b.g); this.body = b; }
    this.parts = b.parts;
    if (b.reset) b.reset();
    if (b.headNode) b.headNode.visible = true;
    b.glows.forEach((g) => (g.visible = true));
    return b;
  }

  spawn(win, hp, tier, kind = 'walker', opts = {}) {
    if (!KINDS[kind]) kind = 'walker';
    const K = KINDS[kind]; this.kind = kind; this.K = K;
    const variant = kind === 'boss' ? clamp(opts.variant | 0 || bossVariant(level.spec && level.spec.n), 1, 10) : 0;
    const BS = kind === 'boss' ? BOSS_STAT[variant - 1] : null;
    if (K.tier !== undefined) tier = K.tier; if (K.maxTier !== undefined) tier = Math.min(tier, K.maxTier);
    this.baseHp = hp; this.win = win; this.hp = this.maxHp = hp * K.hp * (BS ? BS.hp : 1); this.tier = tier; this.dmg = BS ? BS.dmg : K.dmg;
    this.speed = SPEEDS[tier] * (BS ? BS.spd : K.spd || 1) * rand(0.92, 1.08);
    this.variant = variant; this.bossName = BS ? BOSSES[variant - 1].name : null; this.leaper = kind === 'hound' || !!(BS && BS.leap);
    const b = this.setBody(kind, variant);
    this.size = kind === 'boss' ? b.size : kind === 'walker' ? 1 : rand(0.95, 1.06);
    if (kind === 'walker') this.root.scale.copy(this.walkScale); else this.root.scale.setScalar(this.size);
    this.hunch = 1;
    if (b.setEye) b.setEye(tier >= 3 ? 1 : 0);
    this.spitT = -1; this.spitCool = rand(1, 2.5); this.burst = false; this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = rand(1.5, 3);
    this.leapT = -1; this.leapCool = rand(0.5, 1.5); this.fours = false; this.foursT = rand(1, 3); this.atkSide = 0;
    const sp = pick(win.spawns); this.pos.set(sp.x + rand(-1, 1), 0, sp.z + rand(-1, 1));
    this.state = 'outside'; this.dead = false; this.active = true;
    this.vel.set(0, 0, 0); this.knock.set(0, 0, 0); this.flash = 0; this.flinch = 0; this.stagger = 0; this.electro = 0;
    this.attackT = -1; this.cool = 0; this.struck = false; this.phase = rand(0, 6); this.groanT = rand(0.5, 4);
    this.stuckT = 0; this.bestDist = 1e9; this.stateT = 0; this.tearT = rand(0.6, 1.2); this.roared = false; this.smashed = false;
    this.yaw = Math.atan2(win.out.x, win.out.z); this.dieT = 0;
    this.root.rotation.set(0, this.yaw, 0); this.root.position.copy(this.pos); this.root.visible = true;
    this.setEmissive(0, 0, 0);
    if (kind === 'boss') { auraOwner = this; aura.color.setHex(b.aura); if (!opts.respawn) bossEvent(this, 'spawn'); }
  }
  setEmissive(r, g, b) { if (this.body) for (const m of this.body.mats) m.emissive.setRGB(r, g, b); }
  chest(out) { return out.set(this.pos.x, this.pos.y + (this.body ? this.body.chestY : 1.25) * this.root.scale.y, this.pos.z); }
  // where acid / bites come from
  muzzle(out) {
    const b = this.body; const n = b && (b.mouthNode || b.headNode);
    if (n) { this.root.updateMatrixWorld(true); return n.getWorldPosition(out); }
    return this.chest(out);
  }
  step() { const K = this.K; if (K && K.shake && this.state !== 'climbing') shake(K.shake * (this.kind === 'boss' ? 1 : 0.6), this.pos); }

  update(dt) {
    if (this.dead) return this.updateDeath(dt);
    const P = G.player; this.stateT += dt;
    const toP = tmp.set(P.pos.x - this.pos.x, 0, P.pos.z - this.pos.z); const dist = toP.length();
    this.flash = Math.max(0, this.flash - dt * 7); this.flinch = damp(this.flinch, 0, 6, dt);
    this.stagger = Math.max(0, this.stagger - dt); this.cool = Math.max(0, this.cool - dt);
    const f = this.flash; if (this.electro > 0) this.electro -= dt; this.setEmissive(f * 0.9, f * 0.25, f * 0.2);
    const K = this.K, kind = this.kind, boss = kind === 'boss', sc = this.root.scale.y;
    let mx = 0, mz = 0, face = null, speed = this.speed * (this.stagger > 0 ? (boss ? 0.7 : 0.3) : 1);
    const w = this.win;

    if (this.state === 'outside') {
      const d = tmp2.subVectors(w.outer, this.pos); d.y = 0; const l = d.length();
      if (l < (boss ? 0.6 : 0.35)) { this.state = boss ? 'smash' : 'tearing'; this.stateT = 0; if (boss) w.climber = this; }
      else { mx = (d.x / l) * speed; mz = (d.z / l) * speed; face = d; }
      if (this.stateT > 25) { this.pos.copy(w.outer); }
    } else if (this.state === 'smash') { // boss: roar, then tear the whole window out
      face = tmp2.copy(w.out).negate(); this.vel.set(0, 0, 0);
      if (!this.roared && this.stateT > 0.35) { this.roared = true; this.groanT = 0.5; Audio.groan(this.pos, true); shake(0.35, this.pos); bossEvent(this, 'roar'); }
      if (!this.smashed && this.stateT > 1.1) {
        this.smashed = true; while (w.count > 0) removeBoard(w);
        for (let i = 0; i < 5; i++) FX.dust(tmp3.copy(w.pos).add(new V3(rand(-0.8, 0.8), rand(0.3, 2.2), rand(-0.3, 0.3))), w.out);
        shake(0.6, this.pos); bossEvent(this, 'smash');
      }
      if (this.stateT > 1.5) { w.climber = this; this.state = 'climbing'; this.climbT = 0; }
    } else if (this.state === 'tearing') {
      const d = tmp2.subVectors(w.outer, this.pos); d.y = 0; const l = d.length();
      if (l > 0.3) { mx = (d.x / l) * 1.2; mz = (d.z / l) * 1.2; }
      face = tmp2.copy(w.out).negate();
      if (w.count > 0) {
        this.tearT -= dt;
        if (this.tearT <= 0) { removeBoard(w); this.tearT = rand(1.0, 1.5) / (this.tier >= 2 ? 1.4 : 1) / (kind === 'brute' ? 1.6 : 1); }
      } else if (!w.climber && l < 0.6) { w.climber = this; this.state = 'climbing'; this.climbT = 0; }
      if (kind === 'bloater') { if (dist < 1.9) return G.hooks.burst(this); } else this.attack(dt, dist, 1.9, 2.1);
    } else if (this.state === 'climbing') {
      const dur = K.climb ?? (this.tier >= 2 ? 0.6 : 0.95);
      this.climbT += dt / dur; const t = Math.min(1, this.climbT);
      this.pos.lerpVectors(w.outer, w.inner, t);
      const arc = kind === 'hound' ? 1.15 : kind === 'crawler' ? 1.0 : boss ? 0.25 : 0.6;
      this.pos.y = Math.sin(t * Math.PI) * SILL * arc;
      face = tmp2.copy(w.out).negate(); this.vel.set(0, 0, 0);
      if (boss) { this.root.scale.set(this.size, this.size * (1 - 0.3 * Math.sin(t * Math.PI)), this.size); if (Math.random() < dt * 6) FX.dust(tmp3.copy(w.pos).setY(rand(0.4, 2)), w.out); }
      if (t >= 1) { this.pos.y = 0; this.state = 'chase'; this.stateT = 0; if (w.climber === this) w.climber = null; if (boss) this.root.scale.setScalar(this.size); }
    } else if (this.state === 'chase') {
      let dx, dz; const los = dist < 16 && navLOS(this.pos.x, this.pos.z, P.pos.x, P.pos.z);
      if (dist < 1.0 * sc) { dx = toP.x / (dist || 1); dz = toP.z / (dist || 1); }
      else if (dist < 14 && los) { dx = toP.x / dist; dz = toP.z / dist; }
      else if (navDir(this.pos.x, this.pos.z, tmp2)) { dx = tmp2.x; dz = tmp2.z; }
      else { dx = toP.x / (dist || 1); dz = toP.z / (dist || 1); }
      if (kind === 'bloater' && dist < 1.5) return G.hooks.burst(this);
      // hounds and the Jackal leap at the player
      if (this.leapT >= 0) {
        this.leapT += dt; const k = this.leapT / this.leapDur;
        this.pos.x += this.leapV.x * dt; this.pos.z += this.leapV.z * dt; this.pos.y = Math.sin(Math.min(1, k) * Math.PI) * 0.75 * sc;
        collideCircle(this.pos, 0.3);
        face = tmp2.set(this.leapV.x, 0, this.leapV.z); this.vel.set(0, 0, 0);
        if (k >= 1) {
          this.pos.y = 0; this.leapT = -1; this.leapCool = rand(2.5, 4.5); if (boss) shake(0.3, this.pos);
          if (dist < K.reach[1] * sc + 0.3) { G.hooks.damagePlayer(this.dmg, this.pos); this.attackT = this.wind() + 0.01; this.struck = true; }
        }
        return this.finish(dt, face, dist);
      }
      this.leapCool -= dt;
      if (this.leaper && this.leapCool <= 0 && this.attackT < 0 && los && dist > 2.2 * sc && dist < 5.5 * sc) {
        this.leapT = 0; this.leapDur = 0.5 + dist * 0.03; const v = (dist - K.reach[0] * sc * 0.6) / this.leapDur; this.leapV.set(dx * v, 0, dz * v);
        Audio.groan(this.pos, true);
      }
      const attacking = kind !== 'bloater' && this.attack(dt, dist, K.reach[0] * sc, K.reach[1] * sc);
      let sp = attacking ? speed * 0.3 : dist < K.stop * this.root.scale.x ? 0 : speed;
      // ghouls drop to all fours to sprint
      if (kind === 'runner') {
        this.foursT -= dt; if (this.foursT <= 0) { this.fours = !this.fours && dist > 3.5; this.foursT = this.fours ? rand(1.5, 3.5) : rand(2, 4); }
        if (this.fours && (dist < 2.5 || attacking)) this.fours = false;
        if (this.fours) sp *= 1.18;
      }
      if (kind === 'spitter' && !attacking) {
        this.spitCool -= dt;
        if (this.spitT >= 0) {
          this.spitT += dt; sp = 0; dx = toP.x / (dist || 1); dz = toP.z / (dist || 1);
          if (this.spitT > 0.55) { G.hooks.spit(this); this.spitT = -1; this.spitCool = rand(2.6, 4); }
        } else if (this.spitCool <= 0 && dist > 3.5 && dist < 16 && los) this.spitT = 0;
        else if (los && dist > 2.2 && dist < 9) { // keep its distance: circle the player, back off when close
          this.strafeT -= dt; if (this.strafeT <= 0) { this.strafe = -this.strafe; this.strafeT = rand(1.5, 3); }
          const px = -toP.z / dist * this.strafe, pz = toP.x / dist * this.strafe; const back = dist < 5 ? -0.7 : dist > 7.5 ? 0.5 : 0;
          dx = px + (toP.x / dist) * back; dz = pz + (toP.z / dist) * back; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; sp = speed * 0.7;
          mx = dx * sp; mz = dz * sp; face = tmp2.set(toP.x, 0, toP.z); this.stuckT = 0; this.bestDist = dist;
          return this.finish(dt, face, dist, mx, mz);
        }
      }
      mx = dx * sp; mz = dz * sp; face = tmp2.set(dx, 0, dz);
      if (this.spitT >= 0 || attacking) face = tmp2.set(toP.x, 0, toP.z);
      if (dist < this.bestDist - 0.5) { this.bestDist = dist; this.stuckT = 0; } else this.stuckT += dt;
      if (this.stuckT > 9 && dist > 6) { this.respawn(); return; }
      // big bosses stoop under ceilings
      if (boss) {
        const lim = isIndoor(this.pos.x, this.pos.z) ? Math.min(1, 3.25 / (this.body.height * this.size)) : 1;
        this.hunch = damp(this.hunch, lim, 3, dt); this.root.scale.setScalar(this.size * this.hunch);
      }
    }
    return this.finish(dt, face, dist, mx, mz);
  }
  finish(dt, face, dist, mx = 0, mz = 0) {
    const P = G.player, K = this.K;
    if (this.state !== 'climbing' && this.state !== 'smash' && this.leapT < 0) {
      // separation from other zombies (bigger bodies push wider)
      const sep = K.sep * this.root.scale.x;
      for (const o of G.zombies) {
        if (o === this || o.dead || !o.active || o.state === 'climbing') continue;
        const r = Math.max(sep, o.K ? o.K.sep * o.root.scale.x : 0.71);
        const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z; const d2 = ox * ox + oz * oz;
        if (d2 < r * r && d2 > 1e-6) { const d = Math.sqrt(d2); const push = (r - d) * (this.kind === 'boss' ? 1 : 4); mx += (ox / d) * push; mz += (oz / d) * push; }
      }
      this.vel.x = damp(this.vel.x, mx, 9, dt); this.vel.z = damp(this.vel.z, mz, 9, dt);
      this.knock.multiplyScalar(Math.exp(-dt * 7)); if (this.kind === 'boss') this.knock.multiplyScalar(0.5);
      this.pos.x += (this.vel.x + this.knock.x) * dt; this.pos.z += (this.vel.z + this.knock.z) * dt;
      if (this.state === 'chase') {
        collideCircle(this.pos, this.kind === 'boss' ? 0.38 : 0.3);
        const ox = this.pos.x - P.pos.x, oz = this.pos.z - P.pos.z; const d = Math.hypot(ox, oz);
        const pr = K.rad * this.root.scale.x; if (d < pr && d > 1e-4) { this.pos.x = P.pos.x + (ox / d) * pr; this.pos.z = P.pos.z + (oz / d) * pr; }
      }
    }
    if (face && (face.x || face.z)) {
      const ty = Math.atan2(-face.x, -face.z); let dy = ty - this.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw += dy * Math.min(1, dt * (this.kind === 'boss' ? 4 : 8));
    }
    this.animate(dt);
    this.root.position.copy(this.pos); this.root.rotation.set(0, this.yaw, 0);
    if (auraOwner === this) { aura.position.set(this.pos.x, this.chest(tmp3).y + 0.3, this.pos.z); aura.intensity = 5 + Math.sin(G.time * 5) * 1.2 + this.flash * 4; }
    this.groanT -= dt;
    if (this.groanT <= 0) { this.groanT = rand(2.5, 6.5); if (dist < 28) Audio.groan(this.pos, this.tier >= 2 || this.kind === 'boss'); }
  }

  wind() { return this.K.wind ?? (this.tier >= 2 ? 0.32 : 0.45); }
  attack(dt, dist, start, reach) {
    if (this.attackT < 0 && this.cool <= 0 && dist < start) { this.attackT = 0; this.struck = false; this.atkSide = (this.atkSide + 1) % 2; }
    if (this.attackT < 0) return false;
    this.attackT += dt; const wind = this.wind();
    if (!this.struck && this.attackT >= wind) {
      this.struck = true; if (dist < reach) G.hooks.damagePlayer(this.dmg ?? 45, this.pos);
      if (this.kind === 'boss' || this.kind === 'brute') shake(this.kind === 'boss' ? 0.3 : 0.12, this.pos);
    }
    if (this.attackT >= wind + (this.K.recover ?? 0.45)) { this.attackT = -1; this.cool = this.kind === 'boss' ? 0.6 : 0.35; }
    return true;
  }

  animate(dt) {
    const b = this.body; const spd = Math.hypot(this.vel.x, this.vel.z) / this.root.scale.y;
    const run = this.tier >= 2 || this.fours;
    this.phase += dt * (0.8 + spd * (run ? b.cad * 0.76 : b.cad));
    if (this.leapT >= 0) this.phase += dt * 4;
    const st = this.state;
    b.anim(this, dt, {
      amp: Math.min(1, spd / 1.2), run, wind: this.wind(),
      atk: this.attackT, tear: st === 'tearing' || st === 'smash', climb: st === 'climbing',
    });
  }

  // ---- damage / death ----
  hit(dmg, head, dir, force) {
    this.hp -= dmg; this.flash = 1;
    const boss = this.kind === 'boss';
    this.flinch = Math.min(boss ? 0.5 : 1.3, this.flinch + (head ? 0.9 : 0.45) * (boss ? 0.4 : 1));
    this.stagger = Math.max(this.stagger, (head ? 0.25 : 0.12) * (boss ? 0.5 : 1));
    const k = boss ? 0.15 : this.kind === 'brute' ? 0.5 : 1;
    this.knock.x += dir.x * force * k; this.knock.z += dir.z * force * k;
    return this.hp <= 0;
  }
  die(head, dir, cause) {
    this.dead = true; this.dieT = 0; if (this.win && this.win.climber === this) this.win.climber = null;
    const b = this.body; this.leapT = -1;
    const fwd = tmp.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.fallSign = fwd.dot(dir) > 0 ? -1 : 1; // shot from behind falls forward
    this.sideSign = Math.random() < 0.5 ? -1 : 1;
    const heavy = this.kind === 'boss' ? 0.15 : this.kind === 'brute' ? 0.5 : 1;
    this.deathVel.set(dir.x * 2.5 * heavy, 0, dir.z * 2.5 * heavy);
    if (cause === 'explosion') this.deathVel.set(dir.x * 7 * heavy, rand(4, 7) * heavy, dir.z * 7 * heavy);
    if (cause === 'arc' || cause === 'nuke') this.electro = 1.2;
    if (head && b.headNode && this.kind !== 'boss') {
      b.headNode.visible = false;
      const n = new V3(); (b.neckNode || b.headNode).getWorldPosition(n);
      FX.blood(n, new V3(0, 1, 0), true); FX.blood(n, dir, true);
      gibBurst(n, 5, 3.5);
      Audio.splat(this.pos);
    }
    if (this.kind === 'bloater') { const c = this.chest(new V3()); gibBurst(c, 8, 5); }
    if (this.kind === 'boss') { bossEvent(this, 'death'); shake(0.4, this.pos); }
    FX.floorSplat(this.pos, rand(0.8, 1.4) * Math.min(2.5, this.root.scale.x));
  }
  updateDeath(dt) {
    this.dieT += dt; const t = this.dieT, b = this.body, boss = this.kind === 'boss';
    if (this.electro > 0) { this.electro -= dt; const e = Math.random() * this.electro; this.setEmissive(e * 0.2, e * 0.6, e * 1.2); }
    else this.setEmissive(0, 0, 0);
    this.deathVel.y -= 16 * dt; this.pos.addScaledVector(this.deathVel, dt);
    if (this.pos.y <= 0) { this.pos.y = 0; this.deathVel.multiplyScalar(0.6); this.deathVel.y = 0; }
    this.deathVel.x *= Math.exp(-dt * 3); this.deathVel.z *= Math.exp(-dt * 3);
    let rx = 0, rz = 0, lift = 0;
    if (b.fall === 'fwd') { const k = Math.min(1, (t / (boss ? 0.9 : 0.55)) ** 2); rx = this.fallSign * k * 1.52; lift = k * 0.12; if (boss && !this.landed && k >= 1) { this.landed = true; shake(0.5, this.pos); } }
    else if (b.fall === 'side') { const k = Math.min(1, (t / 0.45) ** 2); rz = this.sideSign * k * 1.45; lift = k * 0.1; }
    else if (b.fall === 'kneel') { const k = Math.min(1, (Math.max(0, t - 0.9) / 0.6) ** 2); rx = -k * 1.35; if (!this.landed && k >= 1) { this.landed = true; shake(boss ? 0.55 : 0.1, this.pos); } }
    if (t < dt * 1.5) this.landed = false;
    b.death(this, dt, t);
    this.root.rotation.set(rx, this.yaw, rz);
    if (b.glows.length) { const on = t < (boss ? 1.6 : 0.4); for (const g of b.glows) g.visible = on; }
    if (auraOwner === this) { aura.intensity = Math.max(0, aura.intensity - dt * 4); if (aura.intensity <= 0) auraOwner = null; }
    const sinkAt = boss ? 5.5 : 3.5, gone = boss ? 7 : 5;
    let y = this.pos.y + lift * this.root.scale.y; if (t > sinkAt) y -= (t - sinkAt) * 0.35 * Math.max(1, this.root.scale.y * 0.7);
    this.root.position.set(this.pos.x, y, this.pos.z);
    if (t > gone) this.release();
  }
  release() { this.active = false; this.root.visible = false; this.dead = true; if (auraOwner === this) { auraOwner = null; aura.intensity = 0; } }
  respawn() {
    const w = this.win; if (w && w.climber === this) w.climber = null;
    const hp = this.hp; this.spawn(pick(G.hooks.activeWindows()), this.baseHp, this.tier, this.kind, { variant: this.variant, respawn: true }); this.hp = Math.min(hp, this.maxHp); // same kind, keeps its damage
  }
}
