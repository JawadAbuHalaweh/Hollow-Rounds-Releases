// Campaign progress, coins, permanent upgrades and the per-level difficulty / resource curve.
import { LEVEL_COUNT } from './levels.js';

const KEY = 'hollow_progress';
export const save = { unlocked: 1, stars: {}, coins: 0, upg: {}, bestRound: 0, parts: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* storage blocked */ }
if (!save.parts || typeof save.parts !== 'object') save.parts = {};
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
export function resetProgress() { Object.assign(save, { unlocked: 1, stars: {}, coins: 0, upg: {}, bestRound: 0, parts: {} }); persist(); }

// ---------- permanent upgrades (bought with coins) ----------
export const UPGRADES = {
  vit:    { max: 5, base: 40, icon: '❤' },  // +15 max health
  armor:  { max: 4, base: 60, icon: '⛨' },  // -6% damage taken
  dmg:    { max: 5, base: 60, icon: '✸' },  // +8% weapon damage
  reload: { max: 3, base: 50, icon: '↻' },  // +12% reload speed
  regen:  { max: 3, base: 50, icon: '✚' },  // faster health regen
  cash:   { max: 5, base: 40, icon: '$' },   // +250 starting points
  nades:  { max: 2, base: 80, icon: '●' },   // +1 starting grenade
};
export const upgLevel = (id) => save.upg[id] || 0;
export const upgCost = (id) => Math.round(UPGRADES[id].base * Math.pow(upgLevel(id) + 1, 1.5) / 5) * 5;
export function buyUpgrade(id) {
  const u = UPGRADES[id]; if (!u || upgLevel(id) >= u.max) return false;
  const c = upgCost(id); if (save.coins < c) return false;
  save.coins -= c; save.upg[id] = upgLevel(id) + 1; persist(); return true;
}
// what the upgrades add up to right now
export function bonuses() {
  const L = upgLevel;
  return {
    maxHp: 100 + L('vit') * 15, dmgTaken: 1 - L('armor') * 0.06, dmg: 1 + L('dmg') * 0.08, reload: 1 / (1 + L('reload') * 0.12),
    regenDelay: 2.6 - L('regen') * 0.5, regenRate: 60 + L('regen') * 20, points: L('cash') * 250, nades: L('nades'),
  };
}

// ---------- weapon parts (bought with coins in the lobby, per weapon family, 3 levels each) ----------
export const PARTS = {
  scope: { max: 3, base: 20 }, // tighter aimed spread, faster aiming
  mag:   { max: 3, base: 25 }, // bigger magazine
  supp:  { max: 3, base: 20 }, // smaller muzzle flash, less recoil
  grip:  { max: 3, base: 20 }, // less recoil
  laser: { max: 3, base: 20 }, // tighter hip-fire spread
  belt:  { max: 3, base: 15 }, // more spare ammo
  light: { max: 3, base: 15 }, // flashlight: lights the way ahead, brighter and longer each level
};
const NO_PART = { arc: ['scope', 'supp', 'laser'] }; // parts that make no sense on a family
export const partsFor = (fam) => Object.keys(PARTS).filter((p) => !(NO_PART[fam] || []).includes(p));
export const partLevel = (fam, id) => (save.parts[fam] && save.parts[fam][id]) || 0;
export const partCost = (fam, id) => Math.round(PARTS[id].base * Math.pow(partLevel(fam, id) + 1, 1.5) / 5) * 5;
export function buyPart(fam, id) {
  const p = PARTS[id]; if (!p || !partsFor(fam).includes(id) || partLevel(fam, id) >= p.max) return false;
  const c = partCost(fam, id); if (save.coins < c) return false;
  save.coins -= c; (save.parts[fam] ||= {})[id] = partLevel(fam, id) + 1; persist(); return true;
}
// what a family's parts do, as multipliers (1 = no change) plus the level of each visible part
export function partMods(fam) {
  const L = (id) => (partsFor(fam).includes(id) ? partLevel(fam, id) : 0);
  return {
    adsS: 1 - 0.15 * L('scope'), adsSpeed: 1 + 0.12 * L('scope'), hip: 1 - 0.12 * L('laser'),
    recoil: (1 - 0.1 * L('grip')) * (1 - 0.06 * L('supp')), flash: 1 - 0.25 * L('supp'),
    mag: 1 + 0.15 * L('mag'), reserve: 1 + 0.2 * L('belt'),
    lv: { scope: L('scope'), mag: L('mag'), supp: L('supp'), grip: L('grip'), laser: L('laser'), belt: L('belt'), light: L('light') },
  };
}

// ---------- level curve ----------
export const WAVES = 4;
export const isBoss = (n) => n % 10 === 0;
// what the player gets in level n: more points, extra guns, more stations
export function levelRes(n) {
  return {
    points: Math.min(6000, 500 + 60 * (n - 1)),
    grenades: 2 + Math.floor(n / 34),
    crate: n >= 3, forge: n >= 8,
    perks: { quickhand: n >= 2, ironhide: n >= 4, rapidfire: n >= 6, thirdhand: n >= 12 },
    dropChance: 0.03 + n * 0.0003,
  };
}
// one wave: how many, how tough, which kinds
export function waveSpec(n, w) {
  const R = 1 + (n - 1) * 0.2 + (w - 1) * 0.75; // matches the old endless round number
  return {
    R, count: Math.round((6 + w * 3) * (1 + (n - 1) * 0.018)), hp: zHealth(R),
    mix: { runner: n >= 5 ? Math.min(0.25, 0.04 + n * 0.003) : 0, brute: n >= 15 ? Math.min(0.15, (n - 14) * 0.004) : 0,
      bloater: n >= 25 ? Math.min(0.12, (n - 24) * 0.004) : 0, spitter: n >= 35 ? Math.min(0.1, (n - 34) * 0.003) : 0,
      crawler: n >= 3 ? Math.min(0.12, 0.03 + n * 0.002) : 0, hound: n >= 10 ? Math.min(0.14, (n - 9) * 0.004 + 0.02) : 0 },
    boss: isBoss(n) && w === WAVES,
  };
}
// endless survival round r
export function roundSpec(r) {
  return { R: r, count: r <= 5 ? [6, 9, 13, 18, 22][r - 1] : Math.floor(22 + (r - 5) * 5 + Math.max(0, r - 10) * 3), hp: zHealth(r),
    mix: { runner: r >= 4 ? Math.min(0.25, r * 0.015) : 0, brute: r >= 8 ? Math.min(0.15, (r - 7) * 0.015) : 0,
      bloater: r >= 11 ? Math.min(0.12, (r - 10) * 0.012) : 0, spitter: r >= 14 ? Math.min(0.1, (r - 13) * 0.01) : 0,
      crawler: r >= 2 ? Math.min(0.12, r * 0.012) : 0, hound: r >= 6 ? Math.min(0.14, (r - 5) * 0.012) : 0 },
    boss: r % 10 === 0 };
}
export function zHealth(R) { return R < 10 ? 110 + 90 * (R - 1) : 830 * Math.pow(1.1, R - 9); }
export function pickKind(mix) {
  let r = Math.random();
  for (const k of ['brute', 'bloater', 'spitter', 'hound', 'crawler', 'runner']) { r -= mix[k] || 0; if (r < 0) return k; }
  return 'walker';
}

// ---------- results ----------
export function starsFor(dmgTaken, maxHp) { return dmgTaken <= maxHp ? 3 : dmgTaken <= maxHp * 3 ? 2 : 1; }
// record a cleared level; returns coins earned
export function winLevel(n, stars) {
  const prev = save.stars[n] || 0;
  const coins = Math.round((10 + n * 2 + stars * 5) * (prev ? 0.5 : 1));
  save.stars[n] = Math.max(prev, stars); save.unlocked = Math.min(LEVEL_COUNT, Math.max(save.unlocked, n + 1));
  save.coins += coins; persist(); return coins;
}
export function loseLevel(n, wavesCleared) { const coins = Math.floor(wavesCleared * (2 + n / 10)); save.coins += coins; persist(); return coins; }
export function loseSurvival(rounds) { const coins = Math.floor(rounds * 3); save.coins += coins; save.bestRound = Math.max(save.bestRound, rounds); persist(); return coins; }
export const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
