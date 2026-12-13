import * as THREE from 'three';
import { V3, clamp, lerp, rand, pick, damp, smooth, DEG, $, settings, saveSettings, DEBUG, G, springStep, KEY_DEFAULTS, MM_DEFAULTS } from './util.js';
import { Audio } from './audio.js';
import { t, applyLang, setLang, lang, keyLabel } from './i18n.js';
import { TEX, badgeTex } from './textures.js';
import { renderFrame, renderer, scene, camera, vmScene, vmCamera, vmFlash, flashLight, solids, colliders, windows, doors, lamps, rooms, props, PERKS, level,
  buildNav, computeFlow, collideCircle, inRoom, roomAt, applyTier, wantedTier, adaptQuality, warmUp, tier, gfxInfo, setGunGlare, gunLight, SUPPLY } from './world.js';
import { buildLevel, themeOf, LEVEL_COUNT } from './levels.js';
import { save, UPGRADES, upgLevel, upgCost, buyUpgrade, bonuses, PARTS, partsFor, partLevel, partCost, buyPart, partMods, WAVES, levelRes, waveSpec, roundSpec, pickKind, starsFor, winLevel, loseLevel, loseSurvival, totalStars, isBoss } from './progress.js';
import { FX, tracer, lightning, sparks } from './fx.js';
import { WEAPONS, BOX_POOL, buildGun, buildArm, GUN_MATS, FAMILIES, famOf, addParts } from './weapons.js';
import * as WPN from './weapons.js';
import * as LVL from './levels.js';
import * as ZB from './zombies.js';
import { Zombie, addBoard, resetWindows, updateWindows } from './zombies.js';
import { TOUCH, stick, initTouch, updateTouch, resetTouch, startLayoutEdit, resetTouchLayout } from './touch.js';
import { initMinimap, buildMinimap, updateMinimap, applyMinimapSettings, toggleMinimap, ICONS as MM_ICONS, PLAYER_ICON } from './minimap.js';
import { checkForUpdates, registerServiceWorker, localVersion } from './updater.js';
import { initFit } from './fit.js';
let gameVersion = ''; // shown under the main menu, filled from version.json

const raycaster = new THREE.Raycaster();
// mode: 'campaign' (level n, 4 waves) or 'survival' (endless rounds). B = permanent upgrade bonuses, RES = what level n hands out
let mode = 'campaign', B = bonuses(), RES = levelRes(1);
const fx2 = new THREE.Raycaster();

// ---------- player ----------
const player = {
  pos: new V3(0, 0, 3), vel: new V3(), yaw: 0, pitch: 0, onGround: true,
  hp: 100, maxHp: 100, lastHurt: -99, points: 500, perks: new Set(), weapons: [], cur: 0, grenades: 2,
  alive: true, kills: 0, headshots: 0, dmgTaken: 0, adsT: 0, sprinting: false, sprintBlend: 0, moveK: 0,
  stamina: 1, exhausted: false, lastSprint: -9, crouchT: 0, crouching: false, crouchHeld: false,
  hand: 'gun', lightOn: true, // what is in your hands: 'gun' | 'knife' | 'nade'; flashlight part switched on
};
G.player = player;
const zombies = []; G.zombies = zombies;
const zPool = [];

// view state
const vmS = { p: new V3(), pv: new V3(), r: new V3(), rv: new V3() };
const punch = { p: new V3(), v: new V3() };
const sway = { x: 0, y: 0 };
let recoilQ = { x: 0, y: 0 }, recoilAccum = 0, lastShot = -9, bloom = 0, trauma = 0, fovKick = 0;
let bobPhase = 0, stepAcc = 0, landOff = 0, landVel = 0;
let switchT = 0, switchTo = { hand: 'gun', cur: 0 }, switched = true; const SWITCH_DUR = 0.5;
let knifeT = 0, knifeHit = false, nadeT = 0, nadeThrown = false;
let flashT = 0, hurtFlash = 0, heartT = 0, hmT = 0, hmKill = false, repairT = 0;
let fireQueued = 0, mouseDown = false, rmb = false;
const keys = {};

const vmRoot = new THREE.Group(); vmScene.add(vmRoot);
const vmPivot = new THREE.Group(); vmRoot.add(vmPivot);
// muzzle flash: one camera-facing star + two crossed side planes
const flashMat = new THREE.MeshBasicMaterial({ map: TEX.flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: 0xffd9a0 });
const flashG = new THREE.Group();
{ const f = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), flashMat); flashG.add(f);
  for (const r of [0, Math.PI / 2]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.28), flashMat); s.rotation.set(Math.PI / 2, 0, r); s.position.z = -0.12; s.rotation.order = 'ZXY'; flashG.add(s); } }
flashG.visible = false;
// knife
const knifeG = new THREE.Group(); vmScene.add(knifeG); knifeG.visible = false;
{ const bladeShape = new THREE.Shape(); bladeShape.moveTo(0, 0); bladeShape.lineTo(0.19, 0.004); bladeShape.quadraticCurveTo(0.215, 0.012, 0.22, 0.028); bladeShape.lineTo(0.18, 0.03); bladeShape.lineTo(0, 0.032); bladeShape.lineTo(0, 0);
  const bg = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 }); bg.translate(0, -0.016, -0.002); bg.rotateY(Math.PI / 2);
  const blade = new THREE.Mesh(bg, GUN_MATS.steel); blade.position.z = -0.03; knifeG.add(blade);
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.11, 16).rotateX(Math.PI / 2), GUN_MATS.poly); h.position.z = 0.03; knifeG.add(h);
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 10), GUN_MATS.steel); guard.position.z = -0.025; knifeG.add(guard);
  knifeG.add(buildArm(1)); }
// grenade in hand (shown while the grenade slot is selected)
const nadeHeldG = new THREE.Group(); vmScene.add(nadeHeldG); nadeHeldG.visible = false;
const nadeHeldBall = new THREE.Group(); nadeHeldG.add(nadeHeldBall);
{ const body = new THREE.Mesh(new THREE.SphereGeometry(0.03, 18, 14).scale(1, 1.15, 1), new THREE.MeshStandardMaterial({ color: 0x4a5033, roughness: 0.65 })); nadeHeldBall.add(body);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.018, 12), GUN_MATS.steel); top.position.y = 0.037; nadeHeldBall.add(top);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.05, 0.004), GUN_MATS.steel); lever.position.set(0.016, 0.02, 0); lever.rotation.z = -0.25; nadeHeldBall.add(lever);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0016, 6, 16), GUN_MATS.steel); ring.position.set(-0.014, 0.046, 0); ring.rotation.y = Math.PI / 2; nadeHeldBall.add(ring);
  nadeHeldBall.position.set(0, 0.01, -0.02); nadeHeldG.add(buildArm(1)); }
// shell casings live in the viewmodel scene
const casings = [];
for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.022, 12), GUN_MATS.brass); m.visible = false; vmScene.add(m); casings.push({ m, v: new V3(), life: 0 }); }
let casingI = 0;

// ---------- weapons ----------
function makeWeapon(id, up = false) {
  const def = WEAPONS[id]; const mods = partMods(famOf(id)); // permanent parts bought in the lobby
  const w = { id, def, up, mods, magSize: Math.round(def.mag * (up ? 1.5 : 1) * (def.shells ? 1 : mods.mag)), reserveMax: Math.round(def.reserve * (up ? 1.6 : 1) * mods.reserve), nextFire: 0, reloading: false, reloadT: 0, reloadDur: 1, sfx: 0, boltK: 0, pumpT: -1, cycleT: -1, autoReload: -1, cylRot: 0, model: null };
  w.mag = w.magSize; w.reserve = w.reserveMax; return w;
}
const curW = () => (player.hand === 'gun' ? player.weapons[player.cur] : null); // null while the knife or a grenade is in hand
const gunW = () => player.weapons[player.cur];
const gunName = (id) => { const d = WEAPONS[id]; return d && d.nameAr ? (lang() === 'ar' ? d.nameAr : d.name) : t('w_' + id); };
// the 4 guns of a level: [sidearm, primary, primary, crate prize]
const levelSet = (n) => (WPN.levelGuns ? WPN.levelGuns(n) : ['p9', 'carbine', 'hornet', 'warden']);
const iconCache = new Map();
function gunIcon(id) {
  let s = iconCache.get(id); if (s) return s;
  s = WPN.gunIconSVG && WEAPONS[id] && WEAPONS[id].family ? WPN.gunIconSVG(id) : `<svg viewBox="0 0 128 48"><path fill="currentColor" d="M6 18h86v-4h20v8h18v6H92v4H58l-6 14H38l4-14H22l-4 8H6z"/></svg>`;
  iconCache.set(id, s); return s;
}
const wName = (w) => gunName(w.id) + (w.up ? ' ✦' : '');
const maxSlots = () => (player.perks.has('thirdhand') ? 3 : 2);
// gun models are kept and reused: building one takes up to 0.2 s, so they are made behind the loading screen
const gunModels = new Map();
const freeGeometry = (root) => root.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); // (a geometry still used elsewhere is simply uploaded again)
function gunModel(w) {
  const key = w.id + (w.up ? '+' : '') + JSON.stringify(w.mods.lv); let m = gunModels.get(key);
  if (!m) { m = buildGun(w.id, w.up, true); addParts(m, w.def, w.mods.lv, w.id); gunModels.set(key, m); }
  return m;
}
function equipModel() {
  const w = curW(); while (vmPivot.children.length) vmPivot.remove(vmPivot.children[0]);
  if (!w) return;
  if (!w.model) w.model = gunModel(w);
  vmPivot.add(w.model.group); w.model.muzzle.add(flashG);
  flashMat.color.set(w.up ? 0xe0a0ff : w.def.special === 'arc' ? 0x9fe6ff : 0xffd9a0);
  bloom = 0;
}
// put something else in your hands: a gun slot, the knife or a grenade
function selectSlot(hand, i = player.cur) {
  if (switchT > 0 || knifeT > 0 || nadeT > 0) return;
  if (hand === 'gun' && (i < 0 || i >= player.weapons.length)) return;
  if (hand === 'nade' && player.grenades <= 0) { Audio.deny(); return; }
  if (hand === player.hand && (hand !== 'gun' || i === player.cur)) return;
  const w = curW(); if (w) w.reloading = false;
  switchTo = { hand, cur: hand === 'gun' ? i : player.cur }; switchT = SWITCH_DUR; switched = false; Audio.bolt();
}
const switchWeapon = (i) => selectSlot('gun', i);
const toggleHand = (hand) => selectSlot(player.hand === hand ? 'gun' : hand);
function slotList() { const s = player.weapons.map((_, i) => ({ hand: 'gun', cur: i })); s.push({ hand: 'knife' }); if (player.grenades > 0) s.push({ hand: 'nade' }); return s; }
function cycleSlot(dir) {
  const s = slotList(); let k = s.findIndex((o) => o.hand === player.hand && (o.hand !== 'gun' || o.cur === player.cur));
  k = (k + dir + s.length) % s.length; selectSlot(s[k].hand, s[k].cur);
}
function giveWeapon(id, up = false) {
  const owned = player.weapons.findIndex((w) => w.id === id);
  if (owned >= 0) { const w = player.weapons[owned]; w.reserve = w.reserveMax; w.mag = w.magSize; return; }
  const w = makeWeapon(id, up);
  if (player.weapons.length < maxSlots()) { player.weapons.push(w); switchTo = { hand: 'gun', cur: player.weapons.length - 1 }; }
  else { player.weapons[player.cur] = w; switchTo = { hand: 'gun', cur: player.cur }; }
  switchT = SWITCH_DUR; switched = false;
}
function stat(w) { return w.def.dmg * (w.up ? 2.6 : 1) * B.dmg; }

function curSpread(w) {
  const d = w.def; const sp = Math.hypot(player.vel.x, player.vel.z);
  let s = lerp(d.hip * w.mods.hip, d.adsS * w.mods.adsS, player.adsT) + bloom * (1 - player.adsT * 0.6);
  s += (sp / 5) * d.hip * 0.7 * (1 - player.adsT * 0.8);
  if (!player.onGround) s += d.hip * 0.8;
  return s * lerp(1, 0.65, player.crouchT);
}
const camF = new V3(), camR = new V3(), camU = new V3();
function camAxes() { camera.updateMatrixWorld(); const e = camera.matrixWorld.elements; camR.set(e[0], e[1], e[2]); camU.set(e[4], e[5], e[6]); camF.set(-e[8], -e[9], -e[10]); }
function muzzleWorld(out) {
  const w = curW();
  if (w && w.model && player.adsT < 0.9) { w.model.muzzle.getWorldPosition(out); return camera.localToWorld(out); }
  return out.copy(camera.position).addScaledVector(camF, 0.6).addScaledVector(camU, -0.06);
}
function zombieTargets() { const t = solids.slice(); for (const z of zombies) if (!z.dead) for (const p of z.parts) t.push(p); return t; }

function tryFire() {
  const w = curW(); if (!w || G.state !== 'playing') return false;
  if (switchT > 0 || knifeT > 0 || nadeT > 0 || player.sprintBlend > 0.35) return false;
  if (G.time < w.nextFire) return false;
  if (w.reloading) { if (w.def.shells && w.mag > 0) w.reloading = false; else return false; }
  if (w.mag <= 0) { Audio.click(); w.nextFire = G.time + 0.25; if (w.reserve > 0) startReload(); return false; }
  w.mag--; w.nextFire = G.time + 60 / (w.def.rpm * (player.perks.has('rapidfire') ? 1.33 : 1));
  lastShot = G.time;
  scene.updateMatrixWorld(); camAxes();
  if (w.def.special === 'arc') arcFire(w); else fireBullets(w);
  // ---- feel: recoil, kick, flash, shake, sound, brass ----
  const R = w.def.rec; const adsK = lerp(1, 0.6, player.adsT) * lerp(1, 0.8, player.crouchT) * w.mods.recoil;
  const up = R.up * adsK * rand(0.85, 1.15) * DEG;
  recoilQ.x += up; recoilQ.y += rand(-R.side, R.side) * adsK * DEG; recoilAccum += up;
  vmS.pv.z += R.back * lerp(1, 0.45, player.adsT); vmS.pv.y += R.back * 0.15;
  vmS.rv.x += R.rot * 0.18 * lerp(1, 0.5, player.adsT); vmS.rv.z += rand(-1, 1) * R.rot * 0.07; vmS.rv.y += rand(-1, 1) * R.rot * 0.04;
  punch.v.x += R.up * 0.07; punch.v.z += rand(-1, 1) * R.up * 0.05;
  fovKick += R.shake * 3; trauma = Math.min(1, trauma + R.shake * 0.5);
  bloom = Math.min(w.def.hip * 1.6, bloom + w.def.hip * 0.35);
  flashT = 0.045; flashG.visible = true; flashG.rotation.z = rand(0, 6.28); flashG.scale.setScalar(rand(0.8, 1.25) * (w.def.pellets ? 1.5 : 1) * w.mods.flash);
  if (w.def.special !== 'arc') Audio.shot(w.def.snd, w.up); else Audio.zap();
  w.boltK = 1;
  if (w.def.shells) { w.pumpT = 0; }
  if (w.def.boltAction) w.cycleT = 0;
  if (w.model && w.model.cyl) w.cylRot += Math.PI / 3;
  if (!w.def.shells && !w.def.boltAction && w.id !== 'judge' && w.def.family !== 'revolver' && w.def.special !== 'arc') ejectCasing(w);
  if (w.mag === 0 && w.reserve > 0) w.autoReload = 0.3;
  return true;
}
function ejectCasing(w) {
  const c = casings[casingI]; casingI = (casingI + 1) % casings.length;
  w.model.eject.getWorldPosition(c.m.position); c.m.visible = true; c.life = 0.7;
  c.v.set(rand(0.9, 1.5), rand(1.0, 1.6), rand(0.1, 0.5)); c.m.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3)); Audio.casing();
}
const hitAcc = new Map();
function fireBullets(w) {
  const d = w.def, origin = camera.position, spread = curSpread(w), pellets = d.pellets || 1;
  const targets = zombieTargets(); hitAcc.clear();
  const muz = muzzleWorld(new V3()); const dir = new V3(), end = new V3();
  for (let p = 0; p < pellets; p++) {
    const a = Math.random() * Math.PI * 2, rr = Math.tan(spread * Math.sqrt(Math.random()));
    dir.copy(camF).addScaledVector(camR, Math.cos(a) * rr).addScaledVector(camU, Math.sin(a) * rr).normalize();
    raycaster.set(origin, dir); raycaster.far = 150;
    const hits = raycaster.intersectObjects(targets, false);
    let pen = d.pen, mult = 1, ended = false; const seen = new Set();
    for (const h of hits) {
      const z = h.object.userData.zombie;
      if (z) {
        if (z.dead || seen.has(z)) continue; seen.add(z);
        const part = h.object.userData.part;
        const fall = h.distance > d.range ? Math.max(0.55, 1 - (h.distance - d.range) / d.range) : 1;
        const dmg = stat(w) * mult * fall * (part === 'head' ? d.head || 3 : part === 'limb' ? 0.8 : 1);
        let e = hitAcc.get(z); if (!e) { e = { dmg: 0, head: false, dir: dir.clone() }; hitAcc.set(z, e); }
        e.dmg += dmg; if (part === 'head') e.head = true;
        FX.blood(h.point, dir, part === 'head');
        if (Math.random() < 0.3) FX.splatBehind(h.point, dir, fx2);
        if (--pen <= 0) { end.copy(h.point); ended = true; break; }
        mult *= 0.8;
      } else {
        const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
        FX.impact(h.point, n); end.copy(h.point); ended = true; break;
      }
    }
    if (!ended) end.copy(origin).addScaledVector(dir, 80);
    if (p === 0 || Math.random() < 0.3) tracer(muz, end, w.up);
  }
  let any = false, killed = false, head = false;
  for (const [z, e] of hitAcc) { any = true; if (damageZombie(z, e.dmg, e.head, e.dir, 'gun', w)) killed = true; head ||= e.head; }
  if (any) hitmarker(killed, head);
}
function hasLOS(a, b) { const d = tmpA.subVectors(b, a); const l = d.length(); raycaster.set(a, d.divideScalar(l)); raycaster.far = l; return raycaster.intersectObjects(solids, false).length === 0; }
const tmpA = new V3(), tmpB = new V3(), tmpC = new V3(), tmpD = new V3(), tmpE = new V3();
function arcFire(w) {
  const origin = camera.position.clone(); let best = null, bestAng = 0.22;
  for (const z of zombies) {
    if (z.dead) continue; z.chest(tmpB); const to = tmpC.subVectors(tmpB, origin); const d = to.length(); if (d > 38) continue;
    const ang = Math.acos(clamp(to.dot(camF) / d, -1, 1)); if (ang < bestAng && hasLOS(origin, tmpB)) { best = z; bestAng = ang; }
  }
  const muz = muzzleWorld(new V3()); flashLight.color.set(0x7fd0ff);
  if (!best) {
    raycaster.set(origin, camF); raycaster.far = 60; const h = raycaster.intersectObjects(solids, false)[0];
    const end = h ? h.point : origin.clone().addScaledVector(camF, 40); lightning(muz, end); FX.elec(end); return;
  }
  const chain = [best]; let cur = best;
  for (let k = 0; k < (w.up ? 10 : 6); k++) {
    let nb = null, nd = 7; for (const z of zombies) { if (z.dead || chain.includes(z)) continue; const d = z.pos.distanceTo(cur.pos); if (d < nd) { nd = d; nb = z; } }
    if (!nb) break; chain.push(nb); cur = nb;
  }
  let from = muz;
  for (const z of chain) { const to = z.chest(new V3()); lightning(from, to); FX.elec(to); damageZombie(z, w.def.arcDmg ? w.def.arcDmg * (w.up ? 2.6 : 1) * B.dmg : 1e6, false, tmpC.subVectors(to, from).normalize().clone(), 'arc', w); from = to; }
  hitmarker(true, false); trauma = Math.min(1, trauma + 0.2);
}

function damageZombie(z, dmg, head, dir, cause, w) {
  if (z.dead) return false;
  if (G.insta > G.time && z.kind !== 'boss') dmg = 1e9;
  if (z.kind === 'brute' && !head && cause === 'gun') dmg *= 0.55; // armoured body
  if (cause !== 'nuke') addPoints(10);
  const force = cause === 'gun' ? Math.min(3.5, dmg / 70) : cause === 'knife' ? 3 : 1;
  const killed = z.hit(dmg, head, dir, force);
  if (killed) killZombie(z, head, dir, cause);
  return killed;
}
function killZombie(z, head, dir, cause) {
  player.kills++; if (head) player.headshots++;
  if (cause !== 'nuke') addPoints(cause === 'knife' ? 120 : head ? 90 : 50, true);
  if (z.kind === 'boss') { addPoints(1000, true); banner(t('boss') + ' ✝', 2.5); }
  z.die(head, dir, cause);
  if (z.kind === 'bloater' && cause !== 'nuke') bloatBurst(z.pos);
  const dc = z.kind === 'boss' ? 1 : mode === 'campaign' ? RES.dropChance : 0.03;
  if (cause !== 'nuke' && roundState.drops < 4 && inRoom(z.pos.x, z.pos.z, 0.6) && Math.random() < dc) { spawnPowerup(z.pos); roundState.drops++; }
}
// a bloater pops: hurts you and the zombies around it
function bloatBurst(at) {
  const p = tmpD.copy(at).setY(1.0);
  FX.explosion(p); Audio.explosion(p); FX.blood(p, tmpE.set(0, 1, 0), true); FX.floorSplat(at, 2.2);
  const pd = p.distanceTo(tmpA.copy(player.pos).setY(1));
  trauma = Math.min(1, trauma + Math.max(0, 1 - pd / 10) * 0.6);
  if (pd < 3.4) damagePlayer(Math.round(12 + 38 * (1 - pd / 3.4)), p);
  for (const z of zombies) { if (z.dead) continue; const d = z.pos.distanceTo(at); if (d > 3) continue; damageZombie(z, 400 * (1 - d / 3) + 60, false, tmpC.subVectors(z.pos, at).setY(0).normalize().clone(), 'explosion'); }
}
G.hooks.burst = (z) => { z.hp = 0; const at = z.pos.clone(); z.die(false, tmpA.set(rand(-1, 1), 0, rand(-1, 1)).normalize().clone(), 'explosion'); bloatBurst(at); };
// spitters lob acid
const spitGeo = new THREE.SphereGeometry(0.11, 10, 8), spitMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9cff40).multiplyScalar(1.6) });
const spitGlow = new THREE.SpriteMaterial({ map: TEX.glow, color: 0x8cff30, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
const spits = [];
G.hooks.shake = (a) => { trauma = Math.min(1, trauma + a); };
G.hooks.bossEvent = (z, ev) => {
  if (ev === 'spawn') banner(bossName(z.variant || bossVar()), 3.5);
  else if (ev === 'roar') { Audio.roar(); trauma = Math.min(1, trauma + 0.6); }
  else if (ev === 'smash') trauma = 1;
};
G.hooks.spit = (z) => {
  const g = new THREE.Group(); g.add(new THREE.Mesh(spitGeo, spitMat)); const gl = new THREE.Sprite(spitGlow); gl.scale.setScalar(0.7); g.add(gl);
  if (z.muzzle) z.muzzle(g.position); else g.position.set(z.pos.x, 1.5 * z.root.scale.y, z.pos.z); scene.add(g);
  const to = tmpA.set(player.pos.x, player.pos.y + 1.3, player.pos.z).sub(g.position); const d = to.length(); const T = d / 13;
  const vel = to.divideScalar(T).clone(); vel.y += 0.5 * 9 * T; // aim so gravity lands it on you
  spits.push({ g, vel, t: 0 }); Audio.groan(z.pos, true);
};
function updateSpits(dt) {
  for (let i = spits.length - 1; i >= 0; i--) {
    const s = spits[i]; s.t += dt; s.vel.y -= 9 * dt; s.g.position.addScaledVector(s.vel, dt); const q = s.g.position;
    const hitP = q.distanceTo(tmpA.set(player.pos.x, player.pos.y + 1.2, player.pos.z)) < 0.75;
    if (hitP) damagePlayer(Math.round(14 + curLevel * 0.12), q);
    if (hitP || q.y <= 0.05 || s.t > 3 || circleHits(q, 0.08)) { if (!hitP) FX.floorSplat(q, 0.6); FX.blood(q, tmpE.set(0, 1, 0), false); scene.remove(s.g); spits.splice(i, 1); }
  }
}
function clearSpits() { for (const s of spits) scene.remove(s.g); spits.length = 0; }
function hitmarker(kill, head) {
  hmT = 1; hmKill = kill; $('hitmarker').classList.toggle('kill', kill);
  if (head) Audio.head(); else Audio.hit(); if (kill) Audio.kill();
}

function startReload() {
  const w = curW(); if (!w || w.reloading || switchT > 0 || knifeT > 0) return;
  if (w.mag >= w.magSize || w.reserve <= 0) return;
  w.reloading = true; w.sfx = 0; w.empty = w.mag === 0;
  if (w.def.shells) w.reloadT = -0.3; else { w.reloadT = 0; w.reloadDur = w.def.reload * (player.perks.has('quickhand') ? 0.5 : 1) * B.reload; }
}
function updateReload(w, dt) {
  if (!w.reloading) return;
  const qh = player.perks.has('quickhand') ? 0.5 : 1;
  w.reloadT += dt;
  if (w.def.shells) {
    const st = 0.45 * qh * B.reload;
    if (w.reloadT >= st) { w.reloadT -= st; w.mag++; w.reserve--; Audio.shell(); vmS.pv.y -= 0.25;
      if (w.mag >= w.magSize || w.reserve <= 0) { w.reloading = false; w.pumpT = 0; } }
    return;
  }
  const p = w.reloadT / w.reloadDur;
  if (w.sfx < 1 && p > 0.18) { w.sfx = 1; Audio.magOut(); }
  if (w.sfx < 2 && p > 0.55) { w.sfx = 2; Audio.magIn(); vmS.pv.y += 0.3; }
  if (w.sfx < 3 && p > 0.82 && w.empty) { w.sfx = 3; Audio.bolt(); vmS.rv.x += 0.6; }
  if (p >= 1) { const n = Math.min(w.magSize - w.mag, w.reserve); w.mag += n; w.reserve -= n; w.reloading = false; }
}

function knife() {
  if (knifeT > 0 || switchT > 0 || nadeT > 0 || G.state !== 'playing') return;
  const w = curW(); if (w && !w.def.shells) w.reloading = false;
  knifeT = 0.5; knifeHit = false; Audio.knife();
  let best = null, bd = 3.2; for (const z of zombies) { if (z.dead) continue; const d = z.pos.distanceTo(player.pos); if (d < bd) { bd = d; best = z; } }
  if (best && bd > 1.2 && best.state === 'chase') { const d = tmpA.subVectors(best.pos, player.pos).setY(0).normalize(); player.vel.addScaledVector(d, 7); }
}
function knifeStrike() {
  camAxes(); let best = null, bd = 2.3;
  for (const z of zombies) {
    if (z.dead) continue; const to = tmpA.subVectors(z.pos, player.pos).setY(0); const d = to.length();
    if (d < bd && (d < 0.7 || to.normalize().dot(tmpB.set(camF.x, 0, camF.z).normalize()) > 0.55)) { bd = d; best = z; }
  }
  if (!best) return;
  const dir = tmpA.subVectors(best.pos, player.pos).setY(0).normalize().clone();
  const killed = damageZombie(best, 150, false, dir, 'knife');
  FX.blood(best.chest(new V3()), dir, false); Audio.knifeHit(); trauma = Math.min(1, trauma + 0.15); hitmarker(killed, false);
}

// ---------- grenades ----------
const grenades = [];
const nadeGeo = new THREE.IcosahedronGeometry(0.06, 0);
const nadeMat = new THREE.MeshStandardMaterial({ color: 0x4a5033, roughness: 0.7 });
function throwNade() {
  if (player.grenades <= 0 || nadeT > 0 || knifeT > 0 || switchT > 0 || G.state !== 'playing') return;
  player.grenades--; nadeT = 0.55; nadeThrown = false; Audio.throwNade();
}
function launchNade() {
  camAxes(); const m = new THREE.Mesh(nadeGeo, nadeMat); m.position.copy(camera.position).addScaledVector(camF, 0.5).addScaledVector(camR, 0.15); scene.add(m);
  const v = camF.clone().multiplyScalar(15).add(new V3(0, 3.5, 0)).add(player.vel);
  grenades.push({ m, v, t: 2.2 });
}
function updateNades(dt) {
  for (let i = grenades.length - 1; i >= 0; i--) {
    const g = grenades[i]; g.t -= dt; g.v.y -= 18 * dt;
    const p = g.m.position; const ox = p.x, oz = p.z;
    p.x += g.v.x * dt; if (circleHits(p, 0.07)) { p.x = ox; g.v.x *= -0.45; Audio.bounce(p); }
    p.z += g.v.z * dt; if (circleHits(p, 0.07)) { p.z = oz; g.v.z *= -0.45; Audio.bounce(p); }
    p.y += g.v.y * dt;
    if (p.y < 0.06) { p.y = 0.06; if (Math.abs(g.v.y) > 1.5) Audio.bounce(p); g.v.y *= -0.35; g.v.x *= 0.65; g.v.z *= 0.65; }
    g.m.rotation.x += dt * 8; g.m.rotation.z += dt * 5;
    if (g.t <= 0) { explode(p.clone()); scene.remove(g.m); grenades.splice(i, 1); }
  }
}
function circleHits(p, r) { for (const c of colliders) { if (!c.on) continue; if (p.x > c.minX - r && p.x < c.maxX + r && p.z > c.minZ - r && p.z < c.maxZ + r) return true; } return false; }
let boomLight = 0;
function explode(p) {
  FX.explosion(p); Audio.explosion(p); boomLight = 1; flashLight.position.copy(p).setY(1); flashLight.color.set(0xff9040);
  const pd = p.distanceTo(tmpA.copy(player.pos).setY(1));
  trauma = Math.min(1, trauma + Math.max(0, 1 - pd / 14) * 0.9);
  let kills = 0;
  for (const z of zombies) {
    if (z.dead) continue; const d = z.pos.distanceTo(tmpB.copy(p).setY(0)); if (d > 5.5) continue;
    const dir = tmpC.subVectors(z.pos, p).setY(0).normalize().clone();
    if (damageZombie(z, 1300 * (1 - d / 5.5) + 200, false, dir, 'explosion')) kills++;
  }
  if (kills) hitmarker(true, false);
  if (pd < 3.5) damagePlayer(Math.round(38 * (1 - pd / 3.5)), p);
}

// ---------- power-ups ----------
const PU = {
  ammo: { label: 'MAX AMMO', text: 'AMMO' }, insta: { label: 'INSTA-KILL', text: 'KILL' }, double: { label: 'DOUBLE POINTS', text: '2X' },
  nuke: { label: 'NUKE', text: 'NUKE' }, carpenter: { label: 'CARPENTER', text: 'FIX' },
};
for (const k in PU) PU[k].tex = badgeTex(PU[k].text, '#5dff6b');
const powerups = [];
function spawnPowerup(at) {
  const type = pick(Object.keys(PU));
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: PU[type].tex, transparent: true, depthWrite: false }));
  s.scale.setScalar(0.8);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0x5dff6b, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(2.2);
  const g = new THREE.Group(); g.add(glow, s); g.position.set(at.x, 1, at.z); scene.add(g);
  powerups.push({ type, g, t: 26 }); Audio.powerSpawn(at);
}
function applyPowerup(type) {
  Audio.powerGet(); banner(t('pu_' + type), 2.2);
  if (type === 'ammo') for (const w of player.weapons) w.reserve = w.reserveMax;
  if (type === 'insta') G.insta = G.time + 30;
  if (type === 'double') G.double = G.time + 30;
  if (type === 'carpenter') { for (const win of windows) while (win.count < 5) addBoard(win); addPoints(200, true); }
  if (type === 'nuke') {
    trauma = 1; flashLight.color.set(0xffffff); boomLight = 1.6; $('fade').style.background = '#fff'; fadeFlash = 1;
    for (const z of zombies) if (!z.dead) { if (z.kind === 'boss') { damageZombie(z, z.maxHp * 0.25, false, tmpA.set(0, 0, 1).clone(), 'nuke'); continue; } z.hp = 0; player.kills++; z.die(false, tmpA.set(rand(-1, 1), 0, rand(-1, 1)).normalize().clone(), 'nuke'); }
    addPoints(400, true); roundState.toSpawn = Math.max(0, roundState.toSpawn);
  }
}
function updatePowerups(dt) {
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i]; p.t -= dt;
    p.g.position.y = 1 + Math.sin(G.time * 3) * 0.12; p.g.children[1].material.rotation = Math.sin(G.time * 2) * 0.2;
    p.g.visible = p.t > 6 || Math.sin(p.t * (p.t < 3 ? 25 : 12)) > 0;
    if (p.g.position.distanceTo(tmpA.copy(player.pos).setY(1)) < 1.3) { applyPowerup(p.type); scene.remove(p.g); powerups.splice(i, 1); continue; }
    if (p.t <= 0) { scene.remove(p.g); powerups.splice(i, 1); }
  }
}

// ---------- points / player damage ----------
function addPoints(n, big) {
  if (G.double > G.time) n *= 2; player.points += n;
  const el = document.createElement('div'); el.className = 'pop' + (big ? ' big' : ''); el.textContent = '+' + n;
  el.style.right = rand(0, 30) + 'px'; $('popups').appendChild(el); setTimeout(() => el.remove(), 900);
}
function spend(cost) {
  if (player.points >= cost) { player.points -= cost; Audio.buy(); return true; }
  Audio.deny(); const p = $('points'); p.classList.add('deny'); setTimeout(() => p.classList.remove('deny'), 400); return false;
}
function damagePlayer(dmg, from) {
  if (!player.alive || G.state !== 'playing') return;
  dmg = Math.max(1, Math.round(dmg * B.dmgTaken)); player.dmgTaken += Math.min(dmg, player.hp);
  player.hp -= dmg; player.lastHurt = G.time; hurtFlash = 1; trauma = Math.min(1, trauma + 0.45); Audio.hurt();
  punch.v.x += 2.5; punch.v.z += rand(-4, 4);
  if (player.hp <= 0) playerDie();
}
G.hooks.damagePlayer = damagePlayer;
let deathT = 0, fadeFlash = 0;
function playerDie() {
  player.alive = false; player.hp = 0; G.state = 'dying'; deathT = 0; Audio.roundEnd();
}

// ---------- interactables ----------
const interactables = [];
const crate = { state: 'idle', t: 0, models: {}, shown: null, result: null, lid: 0, swapT: 0, display: null };
let cratePool = BOX_POOL;
function buildCrateModels(pool) {
  for (const k in crate.models) { crate.models[k].removeFromParent(); freeGeometry(crate.models[k]); }
  crate.models = {};
  for (const [id] of pool) { const m = buildGun(id, false, false); m.group.scale.setScalar(1.6); m.group.rotation.y = Math.PI / 2; m.group.visible = false; crate.models[id] = m.group; }
}
// build level n and hook up everything the player can use in it
let curLevel = 1, curSet = ['p9'];
function setupLevel(n) {
  for (const z of zPool) z.release(); zombies.length = 0;
  RES = levelRes(n);
  const set = levelSet(n); curSet = set;
  cratePool = WPN.crateGuns ? WPN.crateGuns(n) : BOX_POOL; buildCrateModels(cratePool);
  // the sidearm is yours from the start; its ammo + two primaries hang on the walls, the 4th is the crate prize (on a wall too if there is no crate)
  const crateOn = mode !== 'campaign' || RES.crate;
  buildLevel(n, WEAPONS, mode === 'campaign' ? RES : null, crateOn ? set.slice(0, 3) : set.slice(0, 4));
  interactables.length = 0;
  for (const w of windows) interactables.push({ type: 'window', win: w, pos: w.inner, r: 1.7, prompt: () => (w.count < 5 ? t('p_window') : null) });
  for (const d of doors) interactables.push({ type: 'door', pos: d.pos, r: 2.6, prompt: () => (d.open ? null : t('p_door', d.cost)), use: () => { if (!d.open && spend(d.cost)) openDoor(d); } });
  for (const wb of props.wallBuys) {
    const def = WEAPONS[wb.id];
    interactables.push({ type: 'wall', pos: wb.pos, r: 1.6, prompt: () => { const own = player.weapons.find((w) => w.id === wb.id); return own ? t('p_ammo', gunName(wb.id), own.up ? 4500 : def.cost / 2) : t('p_buy', gunName(wb.id), def.cost); },
      use: () => { const own = player.weapons.find((w) => w.id === wb.id); if (own) { if (own.reserve >= own.reserveMax && own.mag >= own.magSize) return; if (spend(own.up ? 4500 : def.cost / 2)) { own.reserve = own.reserveMax; } } else if (spend(def.cost)) giveWeapon(wb.id); } });
  }
  for (const pk of props.perks) {
    const d = PERKS[pk.id];
    interactables.push({ type: 'perk', pos: pk.pos, r: 1.7, prompt: () => (player.perks.has(pk.id) ? null : t('p_perk', t('k_' + pk.id), d.cost, t('d_' + pk.id))),
      use: () => { if (player.perks.has(pk.id) || !spend(d.cost)) return; player.perks.add(pk.id); Audio.perk(); banner(t('k_' + pk.id).toUpperCase(), 2);
        if (pk.id === 'ironhide') { player.maxHp = B.maxHp + 150; player.hp = player.maxHp; } renderPerks(); } });
  }
  Object.assign(crate, { state: 'idle', t: 0, shown: null, result: null, lid: 0, swapT: 0, display: null, group: null });
  if (props.crate) {
    Object.assign(crate, props.crate); for (const k in crate.models) crate.display.add(crate.models[k]); showCrate(null);
    interactables.push({ type: 'crate', pos: crate.pos, r: 1.9,
      prompt: () => crate.state === 'idle' ? t('p_crate') : crate.state === 'ready' ? t('p_take', gunName(crate.result)) : null,
      use: () => {
        if (crate.state === 'idle' && spend(950)) { crate.state = 'rolling'; crate.t = 0; crate.swapT = 0; Audio.box(); }
        else if (crate.state === 'ready') { giveWeapon(crate.result); crate.state = 'closing'; crate.t = 0; }
      } });
  }
  if (props.forge) interactables.push({ type: 'forge', pos: props.forge.pos, r: 1.8,
    prompt: () => { const w = curW(); if (!w) return null; return w.up ? null : t('p_forge', gunName(w.id)); },
    use: () => { const w = curW(); if (!w || w.up || !spend(5000)) return; const n = makeWeapon(w.id, true); player.weapons[player.cur] = n; equipModel(); Audio.forge(); FX.forge(props.forge.pos.clone().setY(1.4)); banner(wName(n).toUpperCase(), 2); } });
  // wall cabinets: a medkit (full health) and grenades (+2, up to the carry limit)
  for (const sp of props.supplies) {
    const S = SUPPLY[sp.kind];
    if (sp.kind === 'med') interactables.push({ type: 'med', pos: sp.pos, r: 1.6, prompt: () => (player.hp < player.maxHp ? t('p_med', S.cost) : null),
      use: () => { if (player.hp >= player.maxHp || !spend(S.cost)) return; player.hp = player.maxHp; hurtFlash = 0; Audio.perk(); banner(t('b_med'), 1.4); } });
    else interactables.push({ type: 'nadebox', pos: sp.pos, r: 1.6, prompt: () => (player.grenades < nadeCap() ? t('p_nades', S.cost) : t('p_nadesFull')),
      use: () => { if (player.grenades >= nadeCap() || !spend(S.cost)) return; player.grenades = Math.min(nadeCap(), player.grenades + 2); Audio.pump(); } });
  }
  curLevel = n; buildMinimap();
}
const nadeCap = () => 4 + B.nades;
function showCrate(id) { for (const k in crate.models) crate.models[k].visible = k === id; crate.shown = id; }
function rollPick() {
  let pool = cratePool.filter(([id]) => !player.weapons.some((w) => w.id === id)); if (!pool.length) pool = cratePool;
  let tot = pool.reduce((s, p) => s + p[1], 0), r = Math.random() * tot;
  for (const [id, wgt] of pool) { r -= wgt; if (r <= 0) return id; }
  return pool[0][0];
}
function updateCrate(dt) {
  if (!crate.display) return;
  crate.t += dt;
  const open = crate.state === 'rolling' || crate.state === 'ready';
  crate.lid = damp(crate.lid, open ? 1 : 0, 6, dt); crate.lidPivot.rotation.x = -1.7 * crate.lid; crate.light.intensity = crate.lid * 6;
  if (crate.state === 'rolling') {
    crate.swapT -= dt; const k = Math.min(1, crate.t / 3.6);
    if (crate.swapT <= 0) { crate.swapT = 0.06 + k * k * 0.35; showCrate(pick(cratePool)[0]); }
    crate.display.position.y = 0.9 + k * 0.45;
    if (crate.t >= 3.6) { crate.result = rollPick(); showCrate(crate.result); crate.state = 'ready'; crate.t = 0; Audio.buy(); }
  } else if (crate.state === 'ready') {
    crate.display.position.y = 1.35 + Math.sin(G.time * 2) * 0.03;
    if (crate.t > 9) { crate.state = 'closing'; crate.t = 0; }
  } else if (crate.state === 'closing') {
    crate.display.position.y -= dt * 1.2; if (crate.t > 0.5) { showCrate(null); crate.state = 'idle'; }
  }
}
function openDoor(d) {
  d.open = true; d.col.on = false; const i = solids.indexOf(d.mesh); if (i >= 0) solids.splice(i, 1);
  rooms[d.opens].open = true; buildNav(); Audio.door(); trauma = Math.min(1, trauma + 0.3);
  for (let k = 0; k < 4; k++) FX.dust(d.pos.clone().setY(rand(0.3, 2.4)), new V3(0, 1, 0));
}
function updateDoors(dt) { for (const d of doors) { if (!d.open || !d.mesh.visible) continue; d.t += dt; d.mesh.position.y = 1.35 - d.t * d.t * 3; d.mesh.rotation.z = Math.sin(d.t * 30) * 0.02; if (d.t > 1.4) d.mesh.visible = false; } }

let focus = null;
function findFocus() {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw); let best = null, bd = 1e9;
  for (const it of interactables) {
    const dx = it.pos.x - player.pos.x, dz = it.pos.z - player.pos.z; const d = Math.hypot(dx, dz);
    if (d > it.r) continue; if (d > 0.8 && (dx * fx + dz * fz) / d < 0.2) continue;
    if (!it.prompt()) continue; if (d < bd) { bd = d; best = it; }
  }
  return best;
}

// ---------- rounds ----------
// campaign: round = wave 1..4 of the level; survival: endless round number
const roundState = { round: 0, toSpawn: 0, spawnT: 0, between: 3, active: false, drops: 0, hp: 110, spec: null, bossPending: false, winT: 0 };
function speedTier(n) {
  const r = Math.random();
  if (n <= 1) return 0; if (n === 2) return r < 0.85 ? 0 : 1; if (n === 3) return r < 0.6 ? 0 : 1;
  if (n === 4) return r < 0.2 ? 0 : r < 0.8 ? 1 : 2; if (n < 8) return r < 0.1 ? 0 : r < 0.5 ? 1 : 2;
  if (n < 12) return r < 0.1 ? 1 : r < 0.7 ? 2 : 3; return r < 0.4 ? 2 : 3;
}
function activeWindows() { return windows.filter((w) => rooms[w.room].open); }
G.hooks.activeWindows = activeWindows;
function pickWindow() {
  const ws = activeWindows(); let tot = 0; const wts = ws.map((w) => { const d = w.pos.distanceTo(player.pos); const k = 1 / Math.pow(1 + d / 7, 2); tot += k; return k; });
  let r = Math.random() * tot; for (let i = 0; i < ws.length; i++) { r -= wts[i]; if (r <= 0) return ws[i]; } return ws[0];
}
function startRound(n) {
  const spec = mode === 'campaign' ? waveSpec(curLevel, n) : roundSpec(n);
  Object.assign(roundState, { round: n, spec, toSpawn: spec.count, hp: spec.hp, active: true, drops: 0, spawnT: 1.5, bossPending: spec.boss });
  player.grenades = Math.min(4 + B.nades, player.grenades + 2);
  $('round').textContent = n; $('round').classList.add('flash'); setTimeout(() => $('round').classList.remove('flash'), 1500);
  banner(spec.boss ? t('bossIncoming') : t(mode === 'campaign' ? 'wave' : 'round', n), 3); Audio.roundStart();
}
function spawnZombie(kind) {
  let z = zPool.find((p) => !p.active) || null;
  if (!z) { if (zPool.length >= 32) return false; z = new Zombie(); zPool.push(z); }
  const spec = roundState.spec || roundSpec(Math.max(1, roundState.round));
  kind = kind || pickKind(spec.mix);
  const hp = kind === 'boss' ? spec.hp * (mode === 'campaign' ? 14 * (1 + curLevel / 40) : 14) : spec.hp;
  const opts = kind === 'boss' ? { variant: bossVar() } : {};
  z.spawn(pickWindow(), hp, speedTier(Math.floor(spec.R)), kind, opts); if (!zombies.includes(z)) zombies.push(z);
  return true;
}
const bossVar = () => (ZB.bossVariant ? ZB.bossVariant(curLevel) : ((Math.floor((curLevel - 1) / 10)) % 10) + 1);
function bossName(v = bossVar()) { const b = ZB.BOSSES && ZB.BOSSES[v - 1]; return b ? b.name[lang()] : t('boss'); }
function updateRounds(dt) {
  if (roundState.winT > 0) { roundState.winT -= dt; if (roundState.winT <= 0) showWin(); return; }
  if (!roundState.active) { roundState.between -= dt; if (roundState.between <= 0) startRound(roundState.round + 1); return; }
  const alive = zombies.filter((z) => !z.dead).length;
  roundState.spawnT -= dt;
  if (roundState.bossPending && roundState.spawnT <= 0) { if (spawnZombie('boss')) roundState.bossPending = false; roundState.spawnT = 2.5; }
  if (roundState.toSpawn > 0 && alive < 24 && roundState.spawnT <= 0) { if (spawnZombie()) roundState.toSpawn--; roundState.spawnT = Math.max(0.35, 2.2 - roundState.spec.R * 0.13); }
  if (roundState.toSpawn <= 0 && !roundState.bossPending && alive === 0) {
    roundState.active = false; roundState.between = mode === 'campaign' ? 7 : 9; Audio.roundEnd();
    if (mode === 'campaign' && roundState.round >= WAVES) roundState.winT = 2.2;
  }
}
// level cleared: stars from how much damage you took, coins, unlock the next level
function showWin() {
  const stars = starsFor(player.dmgTaken, player.maxHp); const coins = winLevel(curLevel, stars);
  G.state = 'won'; document.body.classList.remove('ingame'); if (locked()) document.exitPointerLock();
  $('hud').classList.add('hidden'); $('clickLock').classList.add('hidden');
  $('winStars').innerHTML = [1, 2, 3].map((k) => (k <= stars ? '★' : '<span class="off">★</span>')).join('');
  const mh = player.maxHp, dt0 = Math.round(player.dmgTaken);
  $('winRules').innerHTML = [[true, '★', t('star1')], [dt0 <= mh * 3, '★★', t('star2', mh * 3)], [dt0 <= mh, '★★★', t('star3', mh)]]
    .map(([ok, st, txt], i) => `<li class="${ok ? 'ok' : 'no'}">${ok ? '✔' : '✘'} <b>${st}</b> ${txt}${i ? ` — ${t('youTook', dt0)}` : ''}</li>`).join('');
  $('winStats').innerHTML = t('winStats', curLevel, t('th_' + themeOf(curLevel).id), player.kills, player.headshots, Math.round(player.dmgTaken), coins);
  $('nextBtn').classList.toggle('hidden', curLevel >= LEVEL_COUNT);
  $('win').classList.remove('hidden');
}

// ---------- HUD ----------
const H = { points: $('points'), mag: $('mag'), reserve: $('reserve'), wname: $('wname'), nades: $('nades'), prompt: $('prompt'), banner: $('banner'), pu: $('powerups'), cross: $('crosshair'), hm: $('hitmarker'), vig: $('vignette'), hurt: $('hurt'), fade: $('fade'), scope: $('scope'), hp: $('hpBox'), hpFill: $('hpFill'), hpTrail: $('hpTrail'), hpNum: $('hpNum'), stam: $('stamBar'), stamFill: $('stamFill'), wSmall: $('wSmall'), wMain: $('wMain'), wIcon: $('wIcon'), intro: $('intro') };
let introT = 0;
function showIntro(n) {
  const info = mode === 'campaign' && LVL.levelInfo ? LVL.levelInfo(n) : null; const L = lang();
  H.intro.querySelector('.n').textContent = info ? info.name[L] : t(mode === 'campaign' ? 'level' : 'survival', n);
  H.intro.querySelector('.d').textContent = info ? info.desc[L] : t('th_' + themeOf(n).id);
  H.intro.querySelector('.b').textContent = mode === 'campaign' && isBoss(n) ? t('bossLevel', bossName()) : '';
  introT = 5; H.intro.style.opacity = 1;
}
// weapons corner: what is in your hands big in the box; the other guns, the knife and the grenades small beside it
const KNIFE_SVG = '<svg viewBox="0 0 128 48"><path fill="currentColor" d="M8 27C28 15 58 13 78 17v14H22z"/><rect fill="currentColor" x="78" y="12" width="7" height="25" rx="2"/><rect fill="currentColor" opacity=".8" x="85" y="18" width="35" height="13" rx="5"/></svg>';
const NADE_SVG = '<svg viewBox="0 0 128 48"><ellipse fill="currentColor" cx="64" cy="30" rx="13" ry="15"/><rect fill="currentColor" x="58" y="9" width="12" height="8" rx="1.5"/><path d="M70 12l13 9" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><circle cx="53" cy="10" r="4.5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
function renderWeaponsHud() {
  const key = player.weapons.map((w) => w.id + (w.up ? '+' : '')).join(',') + '|' + player.cur + '|' + player.hand + '|' + player.grenades + '|' + lang();
  if (last.wh === key) return; last.wh = key;
  const slots = player.weapons.map((o, i) => ({ on: player.hand === 'gun' && i === player.cur, n: i + 1, icon: gunIcon(o.id), name: wName(o), up: o.up }));
  slots.push({ on: player.hand === 'knife', n: 4, icon: KNIFE_SVG, name: t('a_knife') });
  slots.push({ on: player.hand === 'nade', n: 5, icon: NADE_SVG, name: t('a_nade'), count: player.grenades, empty: player.grenades <= 0 });
  const main = slots.find((o) => o.on) || slots[0];
  H.wIcon.innerHTML = main.icon; H.wMain.classList.toggle('up', !!main.up);
  H.wSmall.innerHTML = slots.filter((o) => o !== main).map((o) => `<div class="wS${o.up ? ' up' : ''}${o.empty ? ' empty' : ''}" title="${o.name}"><b>${o.n}</b>${o.icon}${o.count != null ? `<i>×${o.count}</i>` : ''}</div>`).join('');
}
let hpTrail = 1;
const ch = { t: H.cross.querySelector('.t'), b: H.cross.querySelector('.b'), l: H.cross.querySelector('.l'), r: H.cross.querySelector('.r') };
let bannerTimer = 0, last = {};
function banner(text, dur) { H.banner.textContent = text; H.banner.style.opacity = 1; bannerTimer = dur; }
function setText(el, key, v) { if (last[key] !== v) { last[key] = v; el.innerHTML = v; } }
function renderPerks() { $('perks').innerHTML = [...player.perks].map((p) => `<div class="perk" style="background:${PERKS[p].color}">${PERKS[p].tag}</div>`).join(''); }
function updateHUD(dt) {
  const w = curW();
  setText(H.points, 'pts', String(player.points));
  if (w) { setText(H.mag, 'mag', String(w.mag)); setText(H.reserve, 'res', '/ ' + w.reserve); setText(H.wname, 'wn', wName(w)); H.wname.classList.toggle('up', w.up); H.mag.classList.toggle('low', w.mag <= Math.ceil(w.magSize * 0.25)); }
  else { const nd = player.hand === 'nade'; setText(H.mag, 'mag', nd ? String(player.grenades) : '∞'); setText(H.reserve, 'res', ''); setText(H.wname, 'wn', t(nd ? 'a_nade' : 'a_knife')); H.wname.classList.remove('up'); H.mag.classList.toggle('low', nd && player.grenades <= 0); }
  renderWeaponsHud();
  setText(H.nades, 'nd', '<span></span>'.repeat(player.grenades));
  let p = focus ? focus.prompt() : null;
  if (p && TOUCH) p = p.replace(/<b dir="ltr">[^<]*<\/b>/, '<b>✋</b>'); // touch: point at the on-screen use button, not a key
  setText(H.prompt, 'pr', p || '');
  let pu = ''; if (G.insta > G.time) pu += `<div class="pu">${t('hud_insta', Math.ceil(G.insta - G.time))}</div>`; if (G.double > G.time) pu += `<div class="pu">${t('hud_double', Math.ceil(G.double - G.time))}</div>`;
  setText(H.pu, 'pu', pu);
  const th = t('th_' + themeOf(curLevel).id);
  setText($('lvlInfo'), 'lv', mode === 'campaign' ? t('lvlInfo', curLevel, th, Math.max(1, roundState.round)) : t('lvlSurv', th));
  const boss = zombies.find((z) => z.kind === 'boss' && !z.dead && z.active);
  if (!!boss !== !!last.boss) { last.boss = !!boss; $('bossBar').classList.toggle('hidden', !boss); }
  if (boss) setText($('bossName'), 'bn', bossName(boss.variant || bossVar()) + ' ✝');
  if (introT > 0) { introT -= dt; if (introT <= 0) H.intro.style.opacity = 0; }
  H.stamFill.style.width = (player.stamina * 100).toFixed(1) + '%'; if (last.tired !== player.exhausted) { last.tired = player.exhausted; H.stam.classList.toggle('tired', player.exhausted); }
  if (boss) $('bossFill').style.width = (clamp(boss.hp / boss.maxHp, 0, 1) * 100).toFixed(1) + '%';
  if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) H.banner.style.opacity = 0; }
  // crosshair gap from real spread
  if (w) {
    const gap = (Math.tan(curSpread(w)) / Math.tan((camera.fov * DEG) / 2)) * (innerHeight / 2) + 5;
    ch.t.style.top = -(gap + 10) + 'px'; ch.b.style.top = gap + 'px'; ch.l.style.left = -(gap + 10) + 'px'; ch.r.style.left = gap + 'px';
  }
  H.cross.style.opacity = player.adsT > 0.5 || player.sprintBlend > 0.5 || knifeT > 0 ? 0 : 1;
  hmT = Math.max(0, hmT - dt * 5); H.hm.style.opacity = hmT; H.hm.style.transform = `scale(${1 + hmT * (hmKill ? 0.6 : 0.3)})`;
  H.vig.style.opacity = (1 - player.hp / player.maxHp) * 0.95;
  // health bar: fill snaps to current health, white trail drains behind it after a hit
  const hpK = clamp(player.hp / player.maxHp, 0, 1);
  hpTrail = hpK > hpTrail ? hpK : damp(hpTrail, hpK, G.time - player.lastHurt > 0.5 ? 4 : 0, dt);
  H.hpFill.style.width = (hpK * 100).toFixed(1) + '%'; H.hpTrail.style.width = (hpTrail * 100).toFixed(1) + '%';
  setText(H.hpNum, 'hp', String(Math.ceil(Math.max(0, player.hp))));
  const hpCls = (hpK < 0.35 ? 'low' : hpK < 0.65 ? 'mid' : '') + (player.maxHp > 100 ? ' iron' : '');
  if (last.hpCls !== hpCls) { last.hpCls = hpCls; H.hp.className = hpCls; }
  hurtFlash = Math.max(0, hurtFlash - dt * 3); H.hurt.style.opacity = hurtFlash;
  const scoped = w && w.def.scope && player.adsT > 0.85; H.scope.style.opacity = scoped ? 1 : 0; vmRoot.visible = !scoped;
  fadeFlash = Math.max(0, fadeFlash - dt * 1.5); if (G.state !== 'dying') H.fade.style.opacity = fadeFlash * 0.8;
}

// ---------- input ----------
const canvas = renderer.domElement;
const locked = () => document.pointerLockElement === canvas;
// Mouse look needs pointer lock. If the browser refuses it (some embedded views do),
// fall back to raw mouse deltas with a hidden cursor so the game stays playable.
let lockEverWorked = false, fallbackMouse = false, lockAt = -1e9, lookAvg = 0, lastDropped = false, rawInput = new URLSearchParams(location.search).has("rawlock"); // raw (unadjustedMovement) lock lets the real cursor drift out on multi-monitor Windows; off unless ?rawlock
const aimActive = () => G.state === 'playing' && (locked() || fallbackMouse || DEBUG || TOUCH);
// every action goes through settings.keys, so any key or mouse button can do anything
const act = (a) => !!keys[settings.keys[a]];
function press(code) {
  const K = settings.keys;
  if (code === K.reload) startReload();
  if (code === K.use && focus && focus.use) focus.use();
  if (code === K.knife) toggleHand('knife');
  if (code === K.nade) toggleHand('nade');
  if (code === K.swap) { if (player.hand !== 'gun') selectSlot('gun'); else if (player.weapons.length > 1) switchWeapon((player.cur + 1) % player.weapons.length); }
  if (code === K.light) { player.lightOn = !player.lightOn; Audio.click(); }
  if (code === K.map) { toggleMinimap(); saveSettings(); }
  if (code === K.crouch && settings.crouchToggle) player.crouchHeld = !player.crouchHeld;
  if (code === K.fire) { mouseDown = true; fireQueued = 0.15; }
  if (code === K.ads) rmb = true;
}
function release(code) { if (code === settings.keys.fire) mouseDown = false; if (code === settings.keys.ads) rmb = false; }
let rebinding = null; // action waiting for a new key in the settings screen
addEventListener('keydown', (e) => {
  if (rebinding) { e.preventDefault(); if (e.code !== 'Escape') setBind(rebinding, e.code); else { rebinding = null; renderKeys(); } return; }
  if (e.repeat && keys[e.code]) { if (e.code === 'Space' || e.code === 'Tab') e.preventDefault(); return; }
  keys[e.code] = true;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (G.state === 'playing') { e.preventDefault(); pause(); }
    else if (G.state === 'paused' && e.code === 'KeyP') resume();
    return;
  }
  if (G.state !== 'playing') return;
  press(e.code);
  if (e.code.startsWith('Digit')) { const n = +e.code.slice(5); if (n === 4) toggleHand('knife'); else if (n === 5) toggleHand('nade'); else if (n >= 1) switchWeapon(n - 1); }
  if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Control') || e.code.startsWith('Alt')) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; if (G.state === 'playing') release(e.code); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseDown = rmb = false; });
addEventListener('mousemove', (e) => {
  if (!aimActive()) return;
  const fovRatio = camera.fov / settings.fov;
  const k = 0.0022 * settings.sens * fovRatio;
  if (locked() && performance.now() - lockAt < 150) return; // first events after locking can carry a stale jump
  const dx = e.movementX || 0, dy = e.movementY || 0; const mag = Math.abs(dx) + Math.abs(dy);
  // Chrome on Windows occasionally reports one huge bogus delta. Drop only an isolated, very large one —
  // never two in a row, so a real fast flick (several big events back to back) always goes through.
  if (!lastDropped && mag > 250 && mag > lookAvg * 8 + 60) { lastDropped = true; return; }
  lastDropped = false;
  lookAvg = lookAvg * 0.6 + mag * 0.4;
  applyLook(dx, dy, k);
});
function applyLook(dx, dy, k) {
  player.yaw -= dx * k; const dp = -dy * k; player.pitch = clamp(player.pitch + dp, -1.5, 1.5);
  if (dp < 0) recoilAccum = Math.max(0, recoilAccum + dp); // player pulled down: don't over-recover
  sway.x = clamp(sway.x - dx * 0.00012, -0.035, 0.035); sway.y = clamp(sway.y + dy * 0.00012, -0.035, 0.035);
}
// finger drags: same math as the mouse, a bit faster since a thumb travels less than a mouse
initTouch({ keys, press, release, playing: () => G.state === 'playing', pause: () => pause(),
  look: (dx, dy) => { if (aimActive()) applyLook(dx, dy, 0.0045 * settings.sens * (camera.fov / settings.fov)); } });
if (TOUCH) document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }); // app sent to background
addEventListener('mousedown', (e) => {
  if (G.state !== 'playing' || TOUCH) return; // touch play uses the on-screen buttons
  if (!aimActive()) { lock(); return; } // first click just re-captures the mouse
  if (fallbackMouse && !locked()) lock();
  const code = 'Mouse' + e.button; keys[code] = true; press(code);
});
addEventListener('mouseup', (e) => { const code = 'Mouse' + e.button; keys[code] = false; release(code); });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (G.state === 'playing' && e.deltaY) cycleSlot(e.deltaY > 0 ? 1 : -1); });
const lockLog = []; const logLock = (m) => { lockLog.push(Math.round(performance.now()) + ' ' + m); if (lockLog.length > 40) lockLog.shift(); };
document.addEventListener('pointerlockchange', () => {
  logLock(locked() ? 'locked' : 'unlocked');
  if (locked()) { lockAt = performance.now(); lookAvg = 0; lockEverWorked = true; fallbackMouse = false; lockFails = 0; $('clickLock').classList.add('hidden'); $('lockNote').classList.add('hidden'); }
  else if (G.state === 'playing' && !DEBUG && !fallbackMouse) pause(); // Esc released the mouse
});
document.addEventListener('pointerlockerror', () => { logLock('error-event'); setTimeout(lockFailed, 0); }); // let the promise handler classify it first
// Each request is made directly inside the click (browsers refuse it otherwise).
// - Raw (unaccelerated) input is tried first; if the browser refuses it for ANY reason we drop raw mode and
//   ask for one more click with a normal lock. A raw refusal never counts toward giving up.
// - Only repeated refusals of a normal lock (e.g. an embedded view that forbids it) switch to a free mouse,
//   and even then every click keeps trying to lock again.
let lockFails = 0, attemptFailed = false, attemptRaw = false;
function lockFailed() {
  if (attemptFailed || G.state !== 'playing' || locked()) return;
  attemptFailed = true;
  if (attemptRaw) { rawInput = false; $('clickLock').classList.remove('hidden'); return; }
  lockFails++;
  if (lockEverWorked || lockFails < 2) { $('clickLock').classList.remove('hidden'); return; }
  if (!fallbackMouse) {
    fallbackMouse = true;
    const n = $('lockNote'); n.textContent = t('lockNote'); n.classList.remove('hidden');
    setTimeout(() => n.classList.add('hidden'), 8000);
  }
}
$('clickLock').addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); $('clickLock').classList.add('hidden'); lock(); });

function lock() {
  if (TOUCH) { // no pointer lock on phones; try fullscreen landscape instead (ignored where unsupported)
    const d = document.documentElement;
    if (!document.fullscreenElement && d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    return;
  }
  if (DEBUG || locked()) return;
  logLock('request ' + (rawInput ? 'raw' : 'plain'));
  attemptFailed = false; attemptRaw = rawInput;
  try {
    const p = attemptRaw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock();
    if (p && p.catch) p.catch((err) => { logLock('reject ' + (attemptRaw ? 'raw ' : '') + (err && err.name) + ': ' + (err && err.message)); lockFailed(); });
  } catch (e) {
    if (attemptRaw) { rawInput = false; attemptRaw = false; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => lockFailed()); } catch (e2) { lockFailed(); } }
    else lockFailed();
  }
}
function syncSliders() {
  for (const b of document.querySelectorAll('[data-gfx]')) b.classList.toggle('on', b.dataset.gfx === (settings.gfx || 'auto'));
  $('gfxNote').textContent = settings.gfx && settings.gfx !== 'auto' ? '' : t('gfx_now', t('gfx_' + wantedTier()));
  $('sSens').value = settings.sens; $('sFov').value = settings.fov; $('sCrouchT').checked = !!settings.crouchToggle;
  for (const el of document.querySelectorAll('[data-vol]')) el.value = settings[el.dataset.vol] ?? 1;
}
// ---------- settings screen ----------
let setFrom = 'menu', setTab = 'general';
function showSettings(from) { setFrom = from; showOnly('settings'); syncSliders(); setTabTo(setTab); }
function setTabTo(tab) {
  setTab = tab; rebinding = null;
  for (const b of document.querySelectorAll('[data-st]')) b.classList.toggle('on', b.dataset.st === tab);
  for (const p of document.querySelectorAll('[data-sp]')) p.classList.toggle('hidden', p.dataset.sp !== tab);
  if (tab === 'keys') renderKeys();
  if (tab === 'ui') syncUi();
}
function renderKeys() {
  $('keyGrid').innerHTML = Object.keys(KEY_DEFAULTS).map((a) => `<div class="keyRow"><span>${t('a_' + a)}</span><button data-bind="${a}" class="${rebinding === a ? 'wait' : ''}" dir="ltr">${rebinding === a ? t('st_press') : keyLabel(settings.keys[a])}</button></div>`).join('');
  for (const b of $('keyGrid').querySelectorAll('button')) b.onmousedown = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (rebinding === b.dataset.bind) { setBind(rebinding, 'Mouse' + e.button); return; } // a mouse button on the waiting slot binds it
    if (e.button === 0) { rebinding = b.dataset.bind; renderKeys(); }
  };
}
// a key belongs to one action only: the action that had it takes this action's old key
function setBind(a, code) {
  const old = settings.keys[a];
  for (const k in settings.keys) if (k !== a && settings.keys[k] === code) settings.keys[k] = old;
  settings.keys[a] = code; rebinding = null; saveSettings(); applyLang(); renderKeys(); last = {};
}
async function closeSettings() {
  rebinding = null; applyLang();
  if (wantedTier() !== tier) { const st = G.state; await withLoading(async () => { applyTier(); await warmUp(); }); G.state = st; }
  backFromSettings();
}
function backFromSettings() { if (setFrom === 'pause') { showOnly('pause'); $('pauseStats').innerHTML = pauseText(); } else showMenu(); }
function pause() {
  if (G.state !== 'playing') return;
  G.state = 'paused'; mouseDown = rmb = false; for (const k in keys) keys[k] = false; resetTouch();
  document.body.classList.remove('ingame'); $('clickLock').classList.add('hidden');
  if (locked()) document.exitPointerLock();
  syncSliders();
  $('pauseStats').innerHTML = pauseText();
  $('pause').classList.remove('hidden');
}
function pauseText() { return mode === 'campaign' ? t('pauseLevel', curLevel, roundState.round || 1, player.kills, player.points) : t('pauseStats', roundState.round || 1, player.kills, player.points); }
function resume() {
  Audio.init(); $('menu').classList.add('hidden'); $('pause').classList.add('hidden');
  G.state = 'playing'; prev = performance.now(); document.body.classList.add('ingame'); lock();
}
function quitToMenu() {
  G.state = 'menu'; if (locked()) document.exitPointerLock();
  document.body.classList.remove('ingame');
  $('pause').classList.add('hidden'); $('hud').classList.add('hidden'); showMenu();
}
const OVERLAYS = ['menu', 'levels', 'upgrades', 'parts', 'win', 'over', 'pause', 'settings'];
function showOnly(id) { for (const o of OVERLAYS) $(o).classList.toggle('hidden', o !== id); }
initFit(); initMinimap(); addEventListener('resize', applyMinimapSettings);
function showMenu() { G.state = 'menu'; showOnly('menu'); $('menuInfo').innerHTML = t('menuInfo', save.coins, totalStars(), save.bestRound) + (gameVersion ? '<div class="verTag" dir="ltr">v' + gameVersion + '</div>' : ''); checkForUpdates(); }
localVersion().then((v) => { gameVersion = v.version; if (G.state === 'menu') showMenu(); }); registerServiceWorker();
// level select: one tab per theme, ten levels each
let lvTab = Math.floor((save.unlocked - 1) / 10);
function showLevels() {
  G.state = 'menu'; showOnly('levels');
  $('lvCoins').innerHTML = t('coins', save.coins) + ' · ★ ' + totalStars() + ' / 300';
  let tabs = '';
  for (let i = 0; i < 10; i++) tabs += `<button data-tab="${i}" class="${i === lvTab ? 'on' : ''}" ${i * 10 + 1 > save.unlocked ? 'disabled' : ''}>${t('th_' + themeOf(i * 10 + 1).id)}</button>`;
  $('themeTabs').innerHTML = tabs;
  let grid = '';
  for (let n = lvTab * 10 + 1; n <= lvTab * 10 + 10; n++) {
    const st = save.stars[n] || 0, open = n <= save.unlocked;
    grid += `<button data-lv="${n}" class="${isBoss(n) ? 'boss' : ''}" ${open ? '' : 'disabled'}>${n}<small>${st ? '★'.repeat(st) + '☆'.repeat(3 - st) : open ? '☆☆☆' : '🔒'}</small></button>`;
  }
  $('lvGrid').innerHTML = grid;
  $('lvRules').innerHTML = t('starRules') + '<br>' + t('bossRule');
  lvDetail(Math.min(save.unlocked, lvTab * 10 + 10) >= lvTab * 10 + 1 ? Math.min(save.unlocked, lvTab * 10 + 10) : lvTab * 10 + 1);
  for (const b of $('lvGrid').querySelectorAll('button')) { b.onmouseenter = b.onfocus = () => lvDetail(+b.dataset.lv); }
  for (const b of $('themeTabs').querySelectorAll('button')) b.onclick = () => { lvTab = +b.dataset.tab; showLevels(); };
  for (const b of $('lvGrid').querySelectorAll('button')) b.onclick = () => startGame(+b.dataset.lv, 'campaign');
}
function lvDetail(n) {
  const info = LVL.levelInfo ? LVL.levelInfo(n) : null; const L = lang(); const st = save.stars[n] || 0;
  const name = info ? info.name[L] : t('level', n);
  let h = `<div class="n">${n} · ${name}<small>${'★'.repeat(st)}${'☆'.repeat(3 - st)}</small></div>`;
  h += `<div class="d">${info ? info.desc[L] : t('th_' + themeOf(n).id)}</div>`;
  if (isBoss(n)) h += `<div class="boss">☠ ${t('lvBoss', bossNameFor(n))}</div>`;
  h += `<div class="guns">${levelSet(n).map((id) => `<div class="g"><div>${gunIcon(id)}</div>${gunName(id)}</div>`).join('')}</div>`;
  $('lvDetail').innerHTML = h;
}
function bossNameFor(n) { const v = ZB.bossVariant ? ZB.bossVariant(n) : (Math.floor((n - 1) / 10) % 10) + 1; const b = ZB.BOSSES && ZB.BOSSES[v - 1]; return b ? b.name[lang()] : t('boss'); }
function showUpgrades() {
  G.state = 'menu'; showOnly('upgrades');
  $('upCoins').innerHTML = t('coins', save.coins);
  $('upgGrid').innerHTML = Object.keys(UPGRADES).map((id) => {
    const u = UPGRADES[id], l = upgLevel(id), c = upgCost(id), maxed = l >= u.max;
    return `<div class="upg"><div class="ic">${u.icon}</div><div class="nm">${t('u_' + id)}</div><div class="ds">${t('ud_' + id)}</div>
      <div class="pips">${'●'.repeat(l)}${'○'.repeat(u.max - l)}</div>
      <button data-up="${id}" ${maxed || save.coins < c ? 'disabled' : ''}>${maxed ? t('u_max') : t('u_buy', c)}</button></div>`;
  }).join('');
  for (const b of $('upgGrid').querySelectorAll('button')) b.onclick = () => { Audio.init(); if (buyUpgrade(b.dataset.up)) Audio.buy(); else Audio.deny(); showUpgrades(); };
}
// ---------- gun parts shop (lobby): permanent parts per weapon type ----------
const PART_ICON = {
  scope: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.2" fill="#ff3b30" stroke="none"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
  mag: '<path d="M8 3h7l1 6-1 12H9L8 9z"/><path d="M9 8h6M9 12h6"/>',
  supp: '<rect x="3" y="9" width="14" height="6" rx="2"/><path d="M17 12h4M6 9v6M10 9v6"/>',
  grip: '<path d="M3 7h18v3H3z"/><path d="M10 10l-1 10h4l1-10"/>',
  laser: '<rect x="3" y="9" width="8" height="6" rx="1"/><path d="M11 12h10" stroke="#ff3b30"/><circle cx="21" cy="12" r="1" fill="#ff3b30" stroke="none"/>',
  belt: '<path d="M5 20V9l1.5-4L8 9v11zM10.5 20V9L12 5l1.5 4v11zM16 20V9l1.5-4L19 9v11z"/>',
  light: '<path d="M3 9h8l4-3v12l-4-3H3z"/><path d="M18 8l3-2M18 12h4M18 16l3 2"/>',
};
const partIcon = (id) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PART_ICON[id]}</svg>`;
let partFam = 'ar';
function showParts() {
  G.state = 'menu'; showOnly('parts');
  $('ptCoins').innerHTML = t('coins', save.coins);
  $('ptTabs').innerHTML = Object.keys(FAMILIES).map((f) => {
    const got = partsFor(f).reduce((n, id) => n + partLevel(f, id), 0);
    return `<button data-fam="${f}" class="${f === partFam ? 'on' : ''}">${FAMILIES[f][lang()]}${got ? ` <small>(${got})</small>` : ''}</button>`;
  }).join('');
  const sample = Object.keys(WEAPONS).find((id) => famOf(id) === partFam);
  $('ptGun').innerHTML = sample ? gunIcon(sample) : '';
  $('ptGrid').innerHTML = partsFor(partFam).map((id) => {
    const p = PARTS[id], l = partLevel(partFam, id), c = partCost(partFam, id), maxed = l >= p.max;
    return `<div class="upg"><div class="ic">${partIcon(id)}</div><div class="nm">${t('pt_' + id)}</div><div class="ds">${t('ptd_' + id)}</div>
      <div class="pips">${'●'.repeat(l)}${'○'.repeat(p.max - l)}</div>
      <button data-pt="${id}" ${maxed || save.coins < c ? 'disabled' : ''}>${maxed ? t('u_max') : t('u_buy', c)}</button></div>`;
  }).join('');
  for (const b of $('ptTabs').querySelectorAll('button')) b.onclick = () => { partFam = b.dataset.fam; showParts(); };
  for (const b of $('ptGrid').querySelectorAll('button')) b.onclick = () => { Audio.init(); if (buyPart(partFam, b.dataset.pt)) Audio.buy(); else Audio.deny(); showParts(); };
}
// ---------- interface settings: minimap look + touch button layout ----------
function syncUi() {
  const m = settings.mm;
  $('mmShow').checked = m.show; $('mmRotate').checked = m.rotate; $('mmRound').checked = m.round;
  $('mmSize').value = m.size || (TOUCH ? 130 : 176); $('mmZoom').value = m.zoom; $('mmOpacity').value = m.opacity;
  const lg = [[`<svg viewBox="-6 -6 12 12">${PLAYER_ICON}</svg>`, 'lg_you'], ...[['zombie', 'lg_zombie'], ['special', 'lg_special'], ['boss', 'lg_boss'], ['gun', 'lg_gun'], ['perk', 'lg_perk'], ['crate', 'lg_crate'], ['forge', 'lg_forge'], ['med', 'lg_med'], ['nade', 'lg_nade'], ['power', 'lg_power']]
    .map(([k, l]) => [`<svg viewBox="-6 -6 12 12">${k === 'perk' ? MM_ICONS.perk.replace('<path', '<path fill="#e0a030"') : MM_ICONS[k]}</svg>`, l]),
    ['<svg viewBox="0 0 12 12"><rect x="1" y="4" width="10" height="4" fill="#c98a3a" stroke="#000" stroke-width=".5"/></svg>', 'lg_door'], ['<svg viewBox="0 0 12 12"><path d="M1 6h10" stroke="#7dff6a" stroke-width="2.4" stroke-linecap="round"/></svg>', 'lg_window']];
  $('mmLegend').innerHTML = lg.map(([ic, l]) => `<span>${ic}${t(l)}</span>`).join('');
}
function mmSet(k, v) { settings.mm[k] = v; saveSettings(); applyMinimapSettings(); }
// ---------- loading screen: levels, shaders and gun models are all prepared behind it, so nothing stalls during play ----------
let loading = false;
const painted = () => new Promise((r) => { const id = setTimeout(r, 150); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(id); r(); })); });
async function withLoading(job) {
  loading = true; G.state = 'loading'; $('loading').classList.remove('hidden');
  try { await painted(); await bootP; await job(); } finally { loading = false; $('loading').classList.add('hidden'); }
}
function prebuildGuns() {
  const ids = new Set([...curSet, ...cratePool.map(([id]) => id)]);
  const list = [...ids].map((id) => gunModel(makeWeapon(id)));
  for (const [k, m] of gunModels) if (!list.includes(m)) { if (flashG.parent === m.muzzle) flashG.removeFromParent(); freeGeometry(m.group); gunModels.delete(k); } // guns of earlier levels
  return list.map((m) => m.group);
}
// one of each zombie kind and one of everything that only shows up later (drops, a thrown grenade), so their shaders and textures are ready too
const extras = new THREE.Group(); extras.visible = false; scene.add(extras);
function prebuildActors(n) {
  ['walker', 'runner', 'crawler', 'hound', 'brute', 'bloater', 'spitter', 'boss'].forEach((kind, i) => {
    let z = zPool[i]; if (!z) { z = new Zombie(); zPool.push(z); }
    if (!z.active) z.setBody(kind, kind === 'boss' ? ZB.bossVariant(n) : 0);
  });
  if (extras.children.length) return;
  extras.add(new THREE.Mesh(nadeGeo, nadeMat));
  for (const k in PU) extras.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: PU[k].tex, transparent: true, depthWrite: false })));
  extras.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })));
}
async function startGame(n, m) {
  if (loading) return; Audio.init(); showOnly(null);
  $('loadName').textContent = LVL.levelInfo ? LVL.levelInfo(n).name[lang()] : t('level', n);
  lock(); // asked for inside the click; browsers refuse it after a wait
  try {
    await withLoading(async () => {
      applyTier(); newGame(n, m); camera.position.set(player.pos.x, 1.65, player.pos.z); camera.rotation.set(0, player.yaw, 0);
      prebuildActors(n); const held = prebuildGuns().filter((g) => !g.parent); for (const g of held) vmPivot.add(g);
      try { await warmUp(); } catch (e) { console.error(e); } finally { for (const g of held) vmPivot.remove(g); }
    });
  } catch (e) { console.error(e); if (locked()) document.exitPointerLock(); $('hud').classList.add('hidden'); showMenu(); return; }
  resume(); perfT = -1; perfN = perfSum = 0;
  if (document.hidden) pause();
}

// ---------- game reset ----------
function newGame(n = curLevel, m = mode) {
  mode = m; B = bonuses();
  setupLevel(n); clearSpits();
  for (const g of grenades) scene.remove(g.m); grenades.length = 0;
  for (const p of powerups) scene.remove(p.g); powerups.length = 0;
  resetWindows(); FX.clear();
  const camp = mode === 'campaign';
  Object.assign(player, { hp: B.maxHp, maxHp: B.maxHp, points: (camp ? RES.points : 500) + B.points, cur: 0, grenades: (camp ? RES.grenades : 2) + B.nades, alive: true, kills: 0, headshots: 0, dmgTaken: 0, yaw: level.spawn.yaw, pitch: 0, adsT: 0, lastHurt: -99 });
  player.pos.set(level.spawn.x, 0, level.spawn.z); player.vel.set(0, 0, 0); player.perks.clear(); renderPerks();
  player.weapons = [makeWeapon(curSet[0])];
  Object.assign(player, { stamina: 1, exhausted: false, crouchT: 0, crouching: false, crouchHeld: false, lastSprint: -9 });
  showIntro(n);
  player.hand = 'gun'; switchTo = { hand: 'gun', cur: 0 }; knifeT = 0; nadeT = 0;
  switchT = 0; switched = true; equipModel();
  G.time = 0; G.insta = 0; G.double = 0; recoilAccum = 0; recoilQ = { x: 0, y: 0 }; trauma = 0;
  Object.assign(roundState, { round: 0, toSpawn: 0, active: false, between: 2.5, spec: null, bossPending: false, winT: 0 });
  $('round').textContent = ''; last = {}; $('bossBar').classList.add('hidden');
  $('hud').classList.remove('hidden'); $('over').classList.add('hidden'); H.fade.style.opacity = 0; H.fade.style.background = '#120000';
}

// ---------- per-frame update ----------
let flowT = 0;
function update(dt) {
  G.time += dt;
  const w = curW();
  // ---- movement ----
  let ix = (act('right') ? 1 : 0) - (act('left') ? 1 : 0), iz = (act('fwd') ? 1 : 0) - (act('back') ? 1 : 0);
  if (stick.x || stick.z) { ix = stick.x; iz = stick.z; } // analog touch stick
  const fwd = tmpA.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), right = tmpB.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const wish = new V3().addScaledVector(fwd, iz).addScaledVector(right, ix); if (wish.lengthSq() > 1) wish.normalize();
  const reloadingBlocks = w && w.reloading && !w.def.shells;
  const wantAds = rmb && !!w && switchT <= 0 && knifeT <= 0 && nadeT <= 0 && !reloadingBlocks;
  // sprint drains stamina slowly; run it dry and you have to catch your breath before sprinting again
  const wantSprint = act('sprint') && iz > 0 && !wantAds && !mouseDown && player.onGround && knifeT <= 0;
  if (wantSprint && settings.crouchToggle && player.crouchHeld) player.crouchHeld = false;
  player.crouching = (settings.crouchToggle ? player.crouchHeld : act('crouch')) && !wantSprint;
  player.sprinting = wantSprint && !player.crouching && !player.exhausted && player.stamina > 0;
  if (player.sprinting) { player.stamina = Math.max(0, player.stamina - dt / 8); player.lastSprint = G.time; if (player.stamina <= 0) player.exhausted = true; }
  else if (G.time - player.lastSprint > 0.8) player.stamina = Math.min(1, player.stamina + dt / (player.exhausted ? 6 : 4));
  if (player.exhausted && player.stamina > 0.35) player.exhausted = false;
  player.crouchT = damp(player.crouchT, player.crouching ? 1 : 0, 12, dt);
  player.sprintBlend = damp(player.sprintBlend, player.sprinting ? 1 : 0, player.sprinting ? 10 : 14, dt);
  const ads = wantAds && !player.sprinting;
  player.adsT = clamp(player.adsT + (ads ? dt : -dt) / (0.17 / (w ? w.mods.adsSpeed : 1)), 0, 1);
  const mm = w ? w.def.moveMul : 1.05; // a bit quicker with only a knife or a grenade in hand
  const speed = (player.sprinting ? 7.4 : lerp(5.0, 2.8, player.adsT) * lerp(1, 0.5, player.crouchT)) * mm;
  const accel = player.onGround ? 12 : 2;
  player.vel.x = damp(player.vel.x, wish.x * speed, accel, dt); player.vel.z = damp(player.vel.z, wish.z * speed, accel, dt);
  if (act('jump') && player.onGround && player.crouchT < 0.5) { player.vel.y = 5.2; player.onGround = false; player.stamina = Math.max(0, player.stamina - 0.05); }
  player.vel.y -= 18 * dt;
  const steps = Math.ceil((Math.hypot(player.vel.x, player.vel.z) * dt) / 0.12) || 1;
  for (let s = 0; s < steps; s++) { player.pos.x += (player.vel.x * dt) / steps; player.pos.z += (player.vel.z * dt) / steps; collideCircle(player.pos, 0.35); }
  for (const z of zombies) { if (z.dead || z.state !== 'chase') continue; const ox = player.pos.x - z.pos.x, oz = player.pos.z - z.pos.z; const d = Math.hypot(ox, oz); const R = z.K && z.K.rad ? z.K.rad * z.root.scale.x : 0.62; if (d < R && d > 1e-4) { player.pos.x += (ox / d) * (R - d) * 0.5; player.pos.z += (oz / d) * (R - d) * 0.5; } }
  collideCircle(player.pos, 0.35);
  player.pos.y += player.vel.y * dt;
  if (player.pos.y <= 0) { if (!player.onGround && player.vel.y < -3) { landVel -= Math.min(4, -player.vel.y * 0.35); Audio.land(); } player.pos.y = 0; player.vel.y = 0; player.onGround = true; }
  const hs = Math.hypot(player.vel.x, player.vel.z); player.moveK = Math.min(1.4, hs / 5);
  if (player.onGround) { bobPhase += dt * hs * 1.75; stepAcc += hs * dt; if (stepAcc > (player.sprinting ? 2.2 : 1.8)) { stepAcc = 0; Audio.step(player.sprinting); } }
  landVel += (-120 * landOff - 12 * landVel) * dt; landOff += landVel * dt;
  // regen + heartbeat
  if (G.time - player.lastHurt > B.regenDelay) player.hp = Math.min(player.maxHp, player.hp + B.regenRate * dt);
  if (player.hp < player.maxHp * 0.35) { heartT -= dt; if (heartT <= 0) { heartT = 0.85; Audio.heartbeat(); } }

  // ---- recoil application & recovery ----
  const ap = 1 - Math.exp(-dt * 35);
  const dpx = recoilQ.x * ap, dpy = recoilQ.y * ap; player.pitch = clamp(player.pitch + dpx, -1.5, 1.5); player.yaw += dpy; recoilQ.x -= dpx; recoilQ.y -= dpy;
  if (G.time - lastShot > 0.12 && recoilAccum > 0) { const r = recoilAccum * (1 - Math.exp(-dt * 7)); player.pitch -= r * 0.55; recoilAccum -= r; }
  bloom = damp(bloom, 0, 6, dt);

  // ---- camera ----
  springStep(punch.p, punch.v, 260, 22, dt);
  trauma = Math.max(0, trauma - dt * 1.6); const sh = trauma * trauma; const t = G.time;
  const shx = sh * 0.05 * Math.sin(t * 47.3) * Math.sin(t * 13.1), shy = sh * 0.05 * Math.sin(t * 39.7 + 1) * Math.sin(t * 9.3), shr = sh * 0.04 * Math.sin(t * 31.1 + 2);
  const bobY = player.onGround ? Math.sin(bobPhase * 2) * 0.028 * player.moveK * (1 - player.adsT * 0.7) : 0;
  let breathe = 0; if (w && w.def.scope && player.adsT > 0.85) breathe = Math.sin(t * 1.3) * 0.004;
  camera.position.set(player.pos.x, player.pos.y + 1.65 - 0.62 * smooth(player.crouchT) + bobY + landOff * 0.06, player.pos.z);
  const strafeTilt = -ix * 0.012 * (1 - player.adsT);
  roll = damp(roll, strafeTilt, 8, dt);
  camera.rotation.set(player.pitch + punch.p.x + shx + breathe, player.yaw + shy + breathe * 0.6, roll + punch.p.z + shr);
  fovKick = damp(fovKick, 0, 10, dt);
  const fovT = settings.fov * lerp(1, w ? w.def.adsFov : 1, smooth(player.adsT)) + fovKick + player.sprintBlend * 4;
  if (Math.abs(camera.fov - fovT) > 0.01) { camera.fov = fovT; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld(); camAxes();

  // ---- weapon actions ----
  if (switchT > 0) { switchT -= dt; if (!switched && switchT <= SWITCH_DUR / 2) { switched = true; player.hand = switchTo.hand; player.cur = Math.min(switchTo.cur, player.weapons.length - 1); equipModel(); } }
  const cw = curW();
  if (cw) {
    if (fireQueued > 0 || mouseDown) { if (tryFire()) fireQueued = 0; }
    fireQueued = Math.max(0, fireQueued - dt);
    if (cw.autoReload > 0) { cw.autoReload -= dt; if (cw.autoReload <= 0) startReload(); }
    updateReload(cw, dt);
    cw.boltK = damp(cw.boltK, 0, 28, dt);
    if (cw.pumpT >= 0) { cw.pumpT += dt; if (cw.pumpT > 0.12 && cw.pumpT - dt <= 0.12) Audio.pump(); if (cw.pumpT > 0.62) cw.pumpT = -1; }
    if (cw.cycleT >= 0) { cw.cycleT += dt; if (cw.cycleT > 0.3 && cw.cycleT - dt <= 0.3) Audio.bolt(); if (cw.cycleT > 0.9) cw.cycleT = -1; }
  } else if (switchT <= 0) {
    // knife in hand: fire swings (hold to keep swinging); grenade in hand: each press throws one
    if (player.hand === 'knife' && (fireQueued > 0 || mouseDown)) { knife(); fireQueued = 0; }
    if (player.hand === 'nade' && fireQueued > 0) { throwNade(); fireQueued = 0; }
    fireQueued = Math.max(0, fireQueued - dt);
  }
  if (knifeT > 0) { knifeT -= dt; if (!knifeHit && knifeT < 0.36) { knifeHit = true; knifeStrike(); } }
  if (nadeT > 0) { nadeT -= dt; if (!nadeThrown && nadeT < 0.3) { nadeThrown = true; launchNade(); } if (nadeT <= 0 && player.grenades <= 0 && player.hand === 'nade') selectSlot('gun'); }

  // ---- interaction ----
  focus = findFocus();
  if (TOUCH) updateTouch({ use: !!(focus && (focus.use || focus.type === 'window')), swap: player.weapons.length > 1 || player.hand !== 'gun', crouch: player.crouching, ads: rmb, knife: player.hand === 'knife', nade: player.hand === 'nade', nades: player.grenades, light: !!(gunW() && gunW().mods.lv.light), lightOn: player.lightOn });
  if (focus && focus.type === 'window' && act('use')) { repairT -= dt; if (repairT <= 0) { repairT = 0.55; if (addBoard(focus.win)) addPoints(10); } } else repairT = 0;

  // ---- world ----
  flowT -= dt; if (flowT <= 0) { flowT = 0.15; computeFlow(player.pos.x, player.pos.z); }
  for (let i = zombies.length - 1; i >= 0; i--) { const z = zombies[i]; if (z.active) z.update(dt); }
  updateWindows(dt); updateDoors(dt); updateNades(dt); updatePowerups(dt); updateSpits(dt); updateCrate(dt); updateRounds(dt);
  updateMinimap(dt, { powerups });
  Audio.listener(camera.position, camF);
}
let roll = 0;

function updateViewmodel(dt) {
  const w = curW();
  springStep(vmS.p, vmS.pv, 190, 17, dt); springStep(vmS.r, vmS.rv, 160, 15, dt);
  sway.x = damp(sway.x, 0, 7, dt); sway.y = damp(sway.y, 0, 7, dt);
  if (w && w.model) gunPose(w, dt);
  handPose();
  // less light on the gun while aiming, so its shine never blinds you through the sights
  setGunGlare(smooth(player.adsT));
  // flashlight part: lights the way ahead, brighter and longer with each level
  const gw = gunW(), lv = gw ? gw.mods.lv.light : 0, lightOn = lv > 0 && player.lightOn && player.hand === 'gun';
  gunLight.intensity = damp(gunLight.intensity, lightOn ? [0, 22, 34, 48][lv] : 0, 14, dt); if (lv) gunLight.distance = [0, 16, 22, 30][lv];
  // flash
  flashT -= dt; flashG.visible = flashT > 0; vmFlash.intensity = flashT > 0 ? 3 : 0;
  if (flashT > 0) { flashG.getWorldPosition(vmFlash.position); flashLight.position.copy(camera.position).addScaledVector(camF, 1.2); flashLight.color.set(w && w.up ? 0xc070ff : w && w.def.special === 'arc' ? 0x7fd0ff : 0xffaa55); }
  boomLight = Math.max(0, boomLight - dt * 3);
  flashLight.intensity = Math.max(flashT > 0 ? 25 * (w ? w.mods.flash : 1) : 0, boomLight * 60);
  for (const c of casings) { if (c.life <= 0) continue; c.life -= dt; c.v.y -= 9 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += dt * 20; c.m.rotation.z += dt * 14; if (c.life <= 0) c.m.visible = false; }
}
// knife or grenade held in the right hand: idle sway, switching dip, knife swing, grenade wind-up and throw
function handPose() {
  knifeG.visible = player.hand === 'knife'; nadeHeldG.visible = player.hand === 'nade';
  if (!knifeG.visible && !nadeHeldG.visible) return;
  const mv = (player.sprinting ? 0.022 : 0.009) * player.moveK * (player.onGround ? 1 : 0), sb = smooth(player.sprintBlend);
  const low = switchT > 0 ? Math.sin((1 - switchT / SWITCH_DUR) * Math.PI) : 0;
  const bx = Math.sin(bobPhase) * mv + sway.x, by = -Math.abs(Math.cos(bobPhase)) * mv * 0.8 + Math.sin(G.time * 1.6) * 0.0025 + landOff * 0.03 + sway.y - 0.3 * low - 0.04 * sb;
  if (knifeG.visible) {
    let x = 0.26, y = -0.17, z = -0.4, rx = -0.25, ry = 0.75, rz = -0.45;
    if (knifeT > 0) {
      const k = 1 - knifeT / 0.5, s = smooth(clamp(k * 1.6, 0, 1)), b = k < 0.1 ? smooth(k / 0.1) : k > 0.7 ? 1 - smooth((k - 0.7) / 0.3) : 1;
      x = lerp(x, lerp(0.3, -0.18, s), b); y = lerp(y, lerp(-0.12, -0.16, s), b); z = lerp(z, -0.35, b);
      rx = lerp(rx, -0.2, b); ry = lerp(ry, lerp(0.9, -0.6, s), b); rz = lerp(rz, lerp(-0.6, 0.4, s), b);
    }
    knifeG.position.set(x + bx, y + by, z); knifeG.rotation.set(rx - 0.9 * low + Math.sin(bobPhase) * mv * 1.5, ry + sway.x * 1.4, rz);
  }
  if (nadeHeldG.visible) {
    let x = 0.2, y = -0.2, z = -0.38, rx = 0.15, ry = 0.2, rz = 0;
    if (nadeT > 0) {
      const k = 1 - nadeT / 0.55;
      if (k < 0.45) { const a = smooth(k / 0.45); y += 0.07 * a; z += 0.12 * a; rx -= 0.9 * a; x += 0.03 * a; }
      else if (k < 0.7) { const f = smooth((k - 0.45) / 0.25); y += lerp(0.07, 0.02, f); z += lerp(0.12, -0.18, f); rx += lerp(-0.9, 0.6, f); x += lerp(0.03, -0.04, f); }
      else { const e = smooth((k - 0.7) / 0.3); y += lerp(0.02, 0, e) - 0.22 * Math.sin(e * Math.PI); z += lerp(-0.18, 0, e); rx += lerp(0.6, 0, e); x += lerp(-0.04, 0, e); }
    }
    nadeHeldBall.visible = nadeT > 0 ? !nadeThrown : player.grenades > 0;
    nadeHeldG.position.set(x + bx, y + by, z); nadeHeldG.rotation.set(rx - 0.9 * low, ry + sway.x * 1.4, rz);
  }
}
function gunPose(w, dt) {
  const d = w.def; const m = w.model;
  const a = smooth(player.adsT);
  let x = lerp(d.hipPos[0], d.adsPos[0], a), y = lerp(d.hipPos[1], d.adsPos[1], a), z = lerp(d.hipPos[2], d.adsPos[2], a);
  let rx = 0, ry = 0, rz = 0;
  const bob = (player.sprinting ? 0.022 : 0.009) * (1 - a * 0.85) * player.moveK * (player.onGround ? 1 : 0);
  x += Math.sin(bobPhase) * bob; y -= Math.abs(Math.cos(bobPhase)) * bob * 0.8; rz += Math.sin(bobPhase) * bob * 1.5;
  y += Math.sin(G.time * 1.6) * 0.0025 * (1 - a); rx += Math.sin(G.time * 1.1) * 0.004 * (1 - a);
  const sk = 1 - a * 0.75; x += sway.x * sk; y += sway.y * sk; ry += sway.x * 1.4 * sk; rx -= sway.y * 1.2 * sk;
  const sb = smooth(player.sprintBlend); x -= 0.05 * sb; y -= 0.05 * sb; z += 0.03 * sb; ry += 0.7 * sb; rx -= 0.3 * sb; rz += 0.3 * sb;
  y += landOff * 0.03;
  if (w.reloading) {
    if (d.shells) { rz += 0.35; rx += 0.1; y -= 0.03; }
    else {
      const p = clamp(w.reloadT / w.reloadDur, 0, 1); const k = p < 0.15 ? smooth(p / 0.15) : p > 0.85 ? smooth((1 - p) / 0.15) : 1;
      rz += 0.55 * k; rx += 0.22 * k; y -= 0.05 * k; x -= 0.02 * k;
      if (m.mag) { const out = p < 0.45 ? smooth(clamp((p - 0.15) / 0.12, 0, 1)) : 1 - smooth(clamp((p - 0.45) / 0.15, 0, 1)); m.mag.position.y = m.mag.userData.home.y - out * 0.22; m.mag.visible = out < 0.95; }
    }
  } else if (m.mag) { m.mag.position.copy(m.mag.userData.home); m.mag.visible = true; }
  if (w.cycleT >= 0) { const k = Math.sin(clamp(w.cycleT / 0.9, 0, 1) * Math.PI); rz += 0.3 * k; y -= 0.02 * k; }
  if (m.bolt) { const locked = w.mag === 0 && (w.id === 'p9' || w.def.family === 'pistol'); const cyc = w.cycleT >= 0 ? Math.sin(clamp(w.cycleT / 0.9, 0, 1) * Math.PI) * 0.06 : 0; m.bolt.position.z = m.bolt.userData.home.z + (locked ? 0.03 : w.boltK * 0.035) + cyc; }
  if (m.pump) m.pump.position.z = -0.3 + (w.pumpT >= 0.12 ? Math.sin(clamp((w.pumpT - 0.12) / 0.5, 0, 1) * Math.PI) * 0.08 : 0);
  if (m.cyl) m.cyl.rotation.z = damp(m.cyl.rotation.z, w.cylRot, 25, dt);
  if (m.coils) m.coils.forEach((c, i) => { c.rotation.z += dt * (3 + i); c.scale.setScalar(1 + Math.sin(G.time * 8 + i) * 0.08); });
  // lowering for switch / knife / grenade
  let low = 0; if (switchT > 0) low = Math.sin((1 - switchT / SWITCH_DUR) * Math.PI);
  y -= 0.3 * low; rx -= 0.9 * low;
  vmPivot.position.set(x + vmS.p.x, y + vmS.p.y, z + vmS.p.z);
  vmPivot.rotation.set(rx + vmS.r.x, ry + vmS.r.y, rz + vmS.r.z);
}

function updateLamps(dt) {
  for (const L of lamps) {
    if (Math.random() < L.rate) L.f = rand(L.lo, L.hi);
    L.f = damp(L.f, 1, 6, dt); L.l.intensity = L.base * L.f; if (L.fill) L.fill.intensity = L.fillBase * L.f; L.bulb.material.color.copy(L.color).multiplyScalar(L.f);
  }
}

function updateDying(dt) {
  deathT += dt; G.time += dt;
  const k = Math.min(1, deathT / 1.3);
  camera.position.y = lerp(player.pos.y + 1.65, 0.35, smooth(k)); camera.rotation.z = lerp(roll, 0.9, smooth(k)); camera.rotation.x = lerp(camera.rotation.x, -0.2, k * 0.05);
  camera.updateMatrixWorld();
  for (const z of zombies) if (z.active) { if (!z.dead && z.state === 'chase') z.attackT = -1; z.dead ? z.updateDeath(dt) : z.animate(dt); }
  H.fade.style.opacity = Math.min(0.85, deathT / 2.5); vmRoot.visible = deathT < 0.3;
  if (deathT > 3 && G.state === 'dying') {
    G.state = 'over'; document.body.classList.remove('ingame'); if (locked()) document.exitPointerLock();
    const cleared = Math.max(0, roundState.round - (roundState.active ? 1 : 0));
    if (mode === 'campaign') $('overStats').innerHTML = t('overLevel', curLevel, Math.max(1, roundState.round), player.kills, player.headshots, loseLevel(curLevel, cleared));
    else $('overStats').innerHTML = t('overStats', cleared, roundState.round, player.kills, player.headshots, player.points) + t('coinsEarned', loseSurvival(cleared));
    $('hud').classList.add('hidden'); $('overLevelsBtn').classList.toggle('hidden', mode !== 'campaign');
    $('over').classList.remove('hidden');
  }
}

// ---------- main loop ----------
let prev = performance.now();
let idleT = 0, booted = false;
let perfT = 0, perfN = 0, perfSum = 0; // frame-time watch for automatic quality
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - prev) / 1000; const dt = clamp(raw, 0, 0.05); prev = now; // rAF's timestamp can be older than a resume() that just set prev
  if (G.state === 'loading' || !booted) return; // the loading screen covers everything
  if (G.state === 'playing' && !document.hidden && raw < 1) {
    perfT += raw; if (perfT > 0) { perfN++; perfSum += Math.min(raw, 0.1); } // one long hitch must not look like a slow device
    if (perfT > 1.5 && perfN > 3) { if (adaptQuality(perfSum / perfN)) saveSettings(); perfT = -0.3; perfN = 0; perfSum = 0; }
  }
  // menus and the pause screen don't need 60 frames a second (heat and battery)
  const live = G.state === 'playing' || G.state === 'dying';
  if (!live) { idleT += raw; if (idleT < (G.state === 'menu' ? 1 / 31 : 1 / 13)) return; idleT = 0; }
  if (G.state === 'playing') { update(dt); updateViewmodel(dt); updateHUD(dt); }
  else if (G.state === 'dying') updateDying(dt);
  if (G.state === 'playing' || G.state === 'dying') FX.update(dt);
  updateLamps(dt);
  renderFrame();
}
requestAnimationFrame(frame);

// ---------- menus ----------
for (const [id, k] of [['sSens', 'sens'], ['sFov', 'fov']]) { const el = $(id); el.oninput = () => { settings[k] = +el.value; saveSettings(); }; }
for (const el of document.querySelectorAll('[data-vol]')) el.oninput = () => {
  const k = el.dataset.vol; settings[k] = +el.value; saveSettings(); Audio.init();
  if (k === 'vol') Audio.setVolume(settings.vol); else Audio.setGroup(k, settings[k]);
  if (k === 'vZombie') Audio.groan(camera.position.clone().add(new V3(2, 0, 0))); else if (k === 'vUi') Audio.buy(); else if (k === 'vSfx') Audio.click();
};
$('sCrouchT').onchange = () => { settings.crouchToggle = $('sCrouchT').checked; player.crouchHeld = false; saveSettings(); };
// applied when the settings screen closes (changing it rebuilds every shader). Picking auto measures the device afresh
for (const b of document.querySelectorAll('[data-gfx]')) b.onclick = () => { settings.gfx = b.dataset.gfx; if (settings.gfx === 'auto') { delete settings.gfxAuto; delete settings.gfxMax; } saveSettings(); syncSliders(); };
for (const b of document.querySelectorAll('[data-st]')) b.onclick = () => setTabTo(b.dataset.st);
$('setBtn').onclick = () => { Audio.init(); showSettings('menu'); };
$('pSetBtn').onclick = () => showSettings('pause');
$('setBack').onclick = () => closeSettings();
$('keysReset').onclick = () => { Object.assign(settings.keys, KEY_DEFAULTS); settings.crouchToggle = false; saveSettings(); applyLang(); syncSliders(); renderKeys(); last = {}; };
$('playBtn').onclick = () => { Audio.init(); showLevels(); };
$('survBtn').onclick = () => startGame(1 + Math.floor(Math.random() * save.unlocked), 'survival');
$('upgBtn').onclick = () => { Audio.init(); showUpgrades(); };
$('partsBtn').onclick = () => { Audio.init(); showParts(); };
$('ptBack').onclick = () => showMenu();
$('mmShow').onchange = () => mmSet('show', $('mmShow').checked);
$('mmRotate').onchange = () => mmSet('rotate', $('mmRotate').checked);
$('mmRound').onchange = () => mmSet('round', $('mmRound').checked);
$('mmSize').oninput = () => mmSet('size', +$('mmSize').value);
$('mmZoom').oninput = () => mmSet('zoom', +$('mmZoom').value);
$('mmOpacity').oninput = () => mmSet('opacity', +$('mmOpacity').value);
$('mmReset').onclick = () => { Object.assign(settings.mm, MM_DEFAULTS); saveSettings(); applyMinimapSettings(); syncUi(); };
$('tlEdit').onclick = () => { $('settings').classList.add('hidden'); startLayoutEdit(() => $('settings').classList.remove('hidden')); };
$('tlReset').onclick = () => resetTouchLayout();
$('lvBack').onclick = $('upBack').onclick = $('overMenuBtn').onclick = () => showMenu();
$('overLevelsBtn').onclick = $('winLevelsBtn').onclick = () => { lvTab = Math.floor((Math.min(save.unlocked, LEVEL_COUNT) - 1) / 10); showLevels(); };
$('nextBtn').onclick = () => startGame(Math.min(LEVEL_COUNT, curLevel + 1), 'campaign');
$('winRetryBtn').onclick = () => startGame(curLevel, 'campaign');
$('resumeBtn').onclick = () => resume();
for (const b of document.querySelectorAll('[data-lang]')) b.onclick = () => { setLang(b.dataset.lang); last = {}; syncSliders(); if (setTab === 'keys') renderKeys(); };
applyLang(); showMenu();
$('pRestartBtn').onclick = () => startGame(curLevel, mode);
$('quitBtn').onclick = () => quitToMenu();
$('againBtn').onclick = () => startGame(curLevel, mode);
// initial menu camera
applyTier(); setupLevel(1); camera.position.set(level.spawn.x, 1.65, level.spawn.z); camera.rotation.set(0, 0, 0); newGameSilent();
const bootP = warmUp().catch((e) => console.error(e)).then(() => { booted = true; }); // the menu shows at once, the 3D scene behind it when ready
function newGameSilent() { equipModelPreview(); }
function equipModelPreview() { player.weapons = [makeWeapon(curSet[0])]; equipModel(); }

// debug / test handle
window.HR = { G, player, zombies, level, setupLevel, save, spits, startGame, showLevels, showUpgrades, showParts, showMenu, selectSlot, interactables, powerups, makeWeapon, get mode() { return mode; }, get B() { return B; }, get RES() { return RES; }, loadLevel: (n) => { newGame(n); resume(); return level.spec; }, roundState, startRound, spawnZombie, giveWeapon, tryFire, addPoints, doors, openDoor, windows, explode, applyPowerup, newGame, resume, camera };
// advance the simulation manually (tests / hidden tabs): HR.step(seconds)
window.HR.step = (secs, dt = 1 / 60) => {
  for (let t = 0; t < secs; t += dt) {
    if (G.state === 'playing') { update(dt); updateViewmodel(dt); updateHUD(dt); } else if (G.state === 'dying') updateDying(dt);
    FX.update(dt);
  }
  renderFrame();
  return G.state;
};
window.HR.keys = keys; window.HR.gfx = gfxInfo; window.HR.renderer = renderer;
window.HR.levelSet = levelSet; window.HR.showSettings = showSettings;
window.HR.lockInfo = () => ({ locked: locked(), fallbackMouse, lockFails, rawInput, lockEverWorked, state: G.state, log: lockLog.slice() });
