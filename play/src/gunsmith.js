// Gunsmith: the procedural arsenal. Pure data, no three.js import, so it runs (and is tested) in Node.
// 100 levels x 4 guns = 400 unique weapons (ids g001..g400; level n owns g(4n-3)..g(4n)).
// Each gun = stats (def) + a "look" (seeded design choices) -> gunParts(def) turns the look into a list of
// primitives (rounded boxes, cylinders, tori) that weapons.js turns into meshes and gunIconSVG() into a side view.
// Model convention (same as weapons.js): barrel points -Z, sight line on y = 0 at x = 0.

// ---------- seeded random ----------
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const between = (r, a, b) => a + (b - a) * r();
const q = (v, s = 0.005) => Math.round(v / s) * s;
const chance = (r, p) => r() < p;
function pickW(r, list) { // [[value, weight], ...]
  const tot = list.reduce((s, x) => s + x[1], 0); let x = r() * tot;
  for (const [v, w] of list) { x -= w; if (x <= 0) return v; }
  return list[list.length - 1][0];
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
function shuffle(r, arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- balance helpers (mirror of progress.js zHealth / waveSpec R) ----------
const zHealth = (R) => (R < 10 ? 110 + 90 * (R - 1) : 830 * Math.pow(1.1, R - 9));
const waveR = (n, w) => 1 + (n - 1) * 0.2 + (w - 1) * 0.75;
export const dmgScale = (n) => zHealth(waveR(n, 2)) / zHealth(waveR(1, 2)); // 1 at level 1, ~15.5 at level 100

// ---------- families ----------
// slot: side arms are given free at spawn; primaries go on walls / in the crate.
export const FAMILIES = {
  pistol: { slot: 'side', en: 'Pistol', ar: 'مسدس' },
  revolver: { slot: 'side', en: 'Revolver', ar: 'مسدس دوّار' },
  mpistol: { slot: 'side', en: 'MP', ar: 'مسدس رشاش' },
  smg: { slot: 'primary', en: 'SMG', ar: 'رشاش خفيف' },
  ar: { slot: 'primary', en: 'AR', ar: 'بندقية هجومية' },
  dmr: { slot: 'primary', en: 'DMR', ar: 'بندقية رماية' },
  shotgun: { slot: 'primary', en: 'Shotgun', ar: 'بندقية خرطوش' },
  sniper: { slot: 'primary', en: 'Sniper', ar: 'قنّاصة' },
  lmg: { slot: 'primary', en: 'LMG', ar: 'رشاش ثقيل' },
  arc: { slot: 'primary', en: 'Arc Caster', ar: 'قاذف صواعق' },
};
const AUTO_SHOTGUN = { en: 'Auto Shotgun', ar: 'خرطوش آلي' };

// name prefixes [English, Arabic]; each family uses each prefix at most once
const PREFIXES = [
  ['Viper', 'أفعى'], ['Hornet', 'دبّور'], ['Jackal', 'ابن آوى'], ['Falcon', 'صقر'], ['Raven', 'غراب'], ['Wolf', 'ذئب'],
  ['Cobra', 'كوبرا'], ['Scorpion', 'عقرب'], ['Hyena', 'ضبع'], ['Lynx', 'وشق'], ['Panther', 'نمر أسود'], ['Hawk', 'باز'],
  ['Eagle', 'نسر'], ['Badger', 'غرير'], ['Mamba', 'مامبا'], ['Tiger', 'نمر'], ['Lion', 'أسد'], ['Bear', 'دبّ'],
  ['Shark', 'قرش'], ['Barracuda', 'باراكودا'], ['Mantis', 'سرعوف'], ['Wasp', 'زنبور'], ['Kestrel', 'عوسق'], ['Fox', 'ثعلب'],
  ['Stallion', 'جواد'], ['Bull', 'ثور'], ['Rhino', 'وحيد القرن'], ['Ram', 'كبش'], ['Owl', 'بومة'], ['Phantom', 'شبح'],
  ['Specter', 'طيف'], ['Reaper', 'حاصد'], ['Cyclone', 'زوبعة'], ['Thunder', 'رعد'], ['Storm', 'عاصفة'], ['Frost', 'صقيع'],
  ['Ember', 'جمرة'], ['Inferno', 'جحيم'], ['Comet', 'مذنّب'], ['Meteor', 'نيزك'], ['Nova', 'نوفا'], ['Eclipse', 'كسوف'],
  ['Horizon', 'أفق'], ['Titan', 'جبّار'], ['Sentinel', 'مرابط'], ['Ranger', 'جوّال'], ['Nomad', 'رحّال'], ['Raider', 'مغير'],
  ['Hunter', 'صيّاد'], ['Stalker', 'متربّص'], ['Dagger', 'خنجر'], ['Saber', 'سيف'], ['Lance', 'رمح'], ['Arrow', 'سهم'],
  ['Anvil', 'سندان'], ['Hammer', 'مطرقة'], ['Bastion', 'حصن'], ['Citadel', 'قلعة'], ['Cheetah', 'فهد'], ['Dragon', 'تنّين'],
  ['Phoenix', 'عنقاء'], ['Typhoon', 'إعصار'], ['Sparrow', 'عصفور'], ['Condor', 'كندور'], ['Wildcat', 'قط بري'], ['Python', 'أصلة'],
  ['Coyote', 'قيوط'], ['Spartan', 'إسبرطي'], ['Vanguard', 'طليعة'], ['Havoc', 'فوضى'], ['Fury', 'غضب'], ['Wrath', 'سخط'],
  ['Omen', 'نذير'], ['Corsair', 'قرصان'], ['Mongoose', 'نمس'], ['Piranha', 'بيرانا'], ['Ironclad', 'مدرّع'], ['Blade', 'نصل'],
];
// level bands carry a mark: 1-20 none, 21-40 Mk2 ... 81-100 Mk5
const markOf = (n) => (n <= 20 ? 0 : Math.min(5, 1 + Math.ceil((n - 20) / 20)));

// ---------- palettes ----------
// [hex, metalness, roughness]; acc = accent hex (also the HUD icon accent)
export const PALETTES = [
  { id: 'black', body: [0x2b2c30, 0.35, 0.55], furn: [0x1d1e21, 0.1, 0.75], metal: [0x3c3f45, 0.8, 0.42], steel: [0x5a5e66, 0.9, 0.3], acc: 0xd0503c },
  { id: 'tan', body: [0x7a6648, 0.15, 0.75], furn: [0x8a7552, 0.1, 0.8], metal: [0x3a3c40, 0.8, 0.45], steel: [0x5a5e66, 0.9, 0.3], acc: 0xd8b77c },
  { id: 'olive', body: [0x3d4230, 0.3, 0.6], furn: [0x55603a, 0.1, 0.8], metal: [0x34363a, 0.8, 0.45], steel: [0x5a5e66, 0.9, 0.3], acc: 0x9fb060 },
  { id: 'walnut', body: [0x263042, 0.85, 0.3], furn: [0x6e4524, 0, 0.6], metal: [0x2c323c, 0.85, 0.32], steel: [0x5e6470, 0.9, 0.28], acc: 0xc59a48 },
  { id: 'chrome', body: [0x7a8088, 0.9, 0.36], furn: [0x2a2420, 0.1, 0.6], metal: [0x6c727a, 0.9, 0.38], steel: [0x9a9ea6, 0.9, 0.3], acc: 0xe6eaf0 },
  { id: 'urban', body: [0x5d6168, 0.4, 0.55], furn: [0x383b40, 0.1, 0.75], metal: [0x3c3f45, 0.8, 0.42], steel: [0x6a6e76, 0.9, 0.3], acc: 0x8fb6d8 },
  { id: 'rust', body: [0x6b3a22, 0.55, 0.82], furn: [0x3a2a20, 0.05, 0.85], metal: [0x4a3328, 0.6, 0.7], steel: [0x6e5444, 0.7, 0.55], acc: 0xd0702e },
  { id: 'hazard', body: [0x2e2e30, 0.4, 0.5], furn: [0xc99a12, 0.1, 0.6], metal: [0x3a3c40, 0.8, 0.42], steel: [0x5a5e66, 0.9, 0.3], acc: 0xffcc22 },
  { id: 'arctic', body: [0xd4d7da, 0.1, 0.6], furn: [0x8e959e, 0.1, 0.7], metal: [0x50555c, 0.8, 0.4], steel: [0x7a8088, 0.9, 0.3], acc: 0x58b8ff },
  { id: 'crimson', body: [0x29222a, 0.4, 0.5], furn: [0x7a1c24, 0.1, 0.6], metal: [0x3a3c42, 0.8, 0.4], steel: [0x5a5e66, 0.9, 0.3], acc: 0xff5a5a },
  { id: 'jungle', body: [0x323d2a, 0.3, 0.65], furn: [0x5a4630, 0.05, 0.75], metal: [0x33363a, 0.8, 0.45], steel: [0x5a5e66, 0.9, 0.3], acc: 0x86c050 },
  { id: 'tech', body: [0x394049, 0.5, 0.45], furn: [0x1c1f24, 0.1, 0.7], metal: [0x2e3238, 0.8, 0.4], steel: [0x6a7078, 0.9, 0.3], acc: 0xff8a2a },
  { id: 'desert', body: [0x9c8662, 0.15, 0.75], furn: [0x3b3328, 0.1, 0.8], metal: [0x3a3c40, 0.8, 0.45], steel: [0x5a5e66, 0.9, 0.3], acc: 0xe2c48e },
  { id: 'navy', body: [0x1f2a3a, 0.5, 0.45], furn: [0x2c3c55, 0.1, 0.65], metal: [0x2e3440, 0.8, 0.4], steel: [0x5e6878, 0.9, 0.3], acc: 0x5c9cf0 },
  { id: 'bronze', body: [0x7a5a34, 0.9, 0.35], furn: [0x2a2520, 0.1, 0.7], metal: [0x4a3c2c, 0.85, 0.4], steel: [0x9c7c50, 0.95, 0.28], acc: 0xe0a860 },
  { id: 'teal', body: [0x24393a, 0.45, 0.5], furn: [0x2e5050, 0.1, 0.65], metal: [0x30383a, 0.8, 0.4], steel: [0x5a6466, 0.9, 0.3], acc: 0x40d8c4 },
];
const PAL = Object.fromEntries(PALETTES.map((p) => [p.id, p]));
export const GLOWS = [0x66ccff, 0x7dff9a, 0xffb347, 0xff5a7a, 0x9f86ff, 0x40ffe0];
export const hexCss = (h) => '#' + h.toString(16).padStart(6, '0');

// ---------- stats per family (level-1 baseline) ----------
const BASE = {
  pistol: { dmg: 48, rpm: 400, auto: false, mag: [8, 13], resK: 10, reload: 1.45, hip: 0.028, adsS: 0.004, pen: 1, head: 3.5, range: 40,
    rec: { up: 1.5, side: 0.5, back: 0.9, rot: 9, shake: 0.07 }, snd: { crack: 1, body: 0.7, thump: 0.7, pitch: 1.2, len: 0.18 },
    hipPos: [0.12, -0.11, -0.31], adsPos: [0, 0, -0.27], adsFov: 0.85, moveMul: 1 },
  revolver: { dmg: 115, rpm: 165, auto: false, mag: [5, 7], resK: 10, reload: 2.5, hip: 0.024, adsS: 0.003, pen: 2, head: 3.5, range: 50,
    rec: { up: 3.2, side: 0.7, back: 1.4, rot: 18, shake: 0.2 }, snd: { crack: 1.35, body: 1.2, thump: 1.3, pitch: 0.85, len: 0.32 },
    hipPos: [0.13, -0.12, -0.32], adsPos: [0, 0, -0.26], adsFov: 0.82, moveMul: 1 },
  mpistol: { dmg: 28, rpm: 780, auto: true, mag: [18, 26], resK: 8, reload: 1.7, hip: 0.042, adsS: 0.012, pen: 1, head: 3, range: 30,
    rec: { up: 0.65, side: 0.55, back: 0.45, rot: 4, shake: 0.035 }, snd: { crack: 0.8, body: 0.65, thump: 0.55, pitch: 1.3, len: 0.13 },
    hipPos: [0.13, -0.12, -0.32], adsPos: [0, 0, -0.25], adsFov: 0.82, moveMul: 1.02 },
  smg: { dmg: 44, rpm: 850, auto: true, mag: [28, 40], resK: 7, reload: 2.0, hip: 0.035, adsS: 0.012, pen: 1, head: 3, range: 35,
    rec: { up: 0.7, side: 0.45, back: 0.5, rot: 4.5, shake: 0.04 }, snd: { crack: 0.8, body: 0.75, thump: 0.6, pitch: 1.25, len: 0.14 },
    hipPos: [0.14, -0.13, -0.33], adsPos: [0, 0, -0.2], adsFov: 0.8, moveMul: 1.03 },
  ar: { dmg: 78, rpm: 580, auto: true, mag: [24, 32], resK: 8, reload: 2.2, hip: 0.033, adsS: 0.004, pen: 2, head: 3.5, range: 65,
    rec: { up: 1.1, side: 0.5, back: 0.8, rot: 7, shake: 0.07 }, snd: { crack: 1.1, body: 1, thump: 0.9, pitch: 1, len: 0.22 },
    hipPos: [0.15, -0.14, -0.36], adsPos: [0, 0, -0.17], adsFov: 0.74, moveMul: 0.98 },
  dmr: { dmg: 165, rpm: 300, auto: false, mag: [10, 20], resK: 8, reload: 2.5, hip: 0.05, adsS: 0.001, pen: 4, head: 4, range: 110,
    rec: { up: 2.6, side: 0.6, back: 1.4, rot: 11, shake: 0.15 }, snd: { crack: 1.35, body: 1.2, thump: 1.2, pitch: 0.9, len: 0.32, verb: 0.5 },
    hipPos: [0.15, -0.14, -0.37], adsPos: [0, 0, -0.18], adsFov: 0.6, moveMul: 0.95 },
  shotgun: { dmg: 52, pellets: 8, rpm: 72, auto: false, mag: [5, 8], resK: 8, hip: 0.085, adsS: 0.06, pen: 1, head: 2, range: 18,
    rec: { up: 4.5, side: 1.2, back: 2.2, rot: 18, shake: 0.35 }, snd: { crack: 1.2, body: 1.4, thump: 1.5, pitch: 0.7, len: 0.4, tf: 0.8 },
    hipPos: [0.15, -0.14, -0.37], adsPos: [0, 0, -0.2], adsFov: 0.85, moveMul: 0.97 },
  sniper: { dmg: 650, rpm: 55, auto: false, mag: [4, 6], resK: 9, reload: 3.0, hip: 0.09, adsS: 0, pen: 8, head: 5, range: 200,
    rec: { up: 5, side: 1, back: 2, rot: 16, shake: 0.3 }, snd: { crack: 1.6, body: 1.5, thump: 1.6, pitch: 0.7, len: 0.55, verb: 0.9 },
    hipPos: [0.16, -0.155, -0.38], adsPos: [0, 0, -0.2], adsFov: 0.28, moveMul: 0.92 },
  lmg: { dmg: 88, rpm: 700, auto: true, mag: [80, 150], resK: 4, reload: 4.2, hip: 0.045, adsS: 0.012, pen: 3, head: 3, range: 70,
    rec: { up: 1.05, side: 0.7, back: 0.8, rot: 6, shake: 0.08 }, snd: { crack: 1.2, body: 1.2, thump: 1.2, pitch: 0.85, len: 0.26 },
    hipPos: [0.17, -0.16, -0.4], adsPos: [0, 0, -0.2], adsFov: 0.78, moveMul: 0.86 },
  arc: { dmg: 0, rpm: 85, auto: false, mag: [3, 5], resK: 6, reload: 3.0, hip: 0.02, adsS: 0.01, pen: 0, head: 1, range: 38, special: 'arc',
    rec: { up: 2, side: 0.5, back: 1.4, rot: 8, shake: 0.2 }, snd: { crack: 0.6, body: 0.5, thump: 0.8, pitch: 1.6, len: 0.3 },
    hipPos: [0.15, -0.14, -0.36], adsPos: [0, 0, -0.2], adsFov: 0.8, moveMul: 0.97 },
};
const SHOTGUN_KIND = {
  pump: { dmg: 52, rpm: 72, auto: false, shells: true, mag: [5, 8], hip: 0.085, adsS: 0.06, rec: { up: 4.5, side: 1.2, back: 2.2, rot: 18, shake: 0.35 } },
  semi: { dmg: 38, rpm: 150, auto: false, shells: true, mag: [6, 8], hip: 0.08, adsS: 0.055, rec: { up: 3.4, side: 1, back: 1.8, rot: 14, shake: 0.28 } },
  box: { dmg: 32, rpm: 230, auto: true, shells: false, mag: [8, 12], reload: 2.6, hip: 0.08, adsS: 0.05, rec: { up: 2.8, side: 1, back: 1.5, rot: 12, shake: 0.22 } },
};
const FAM_COST = { smg: 750, ar: 950, shotgun: 1000, dmr: 1150, lmg: 1400, sniper: 1400, arc: 1500 };
const TIER = [1, 1, 1.06, 1.15]; // level slot 0 (sidearm), 1, 2, 3 (star)

// ---------- level plans: which families each level gets ----------
const SIDE_W = [['pistol', 0.45], ['revolver', 0.3], ['mpistol', 0.25]];
const COMMON = ['smg', 'ar', 'shotgun', 'dmr'];
const STAR_W = [['lmg', 1], ['sniper', 1], ['arc', 0.55], ['dmr', 0.45], ['shotgun', 0.35], ['ar', 0.25]];
const POWER_RANK = { smg: 0, ar: 1, shotgun: 2, dmr: 3, lmg: 4, sniper: 5, arc: 6 };
function planLevels() {
  const plans = []; let prev = null;
  for (let n = 1; n <= 100; n++) {
    let fams;
    if (n === 1) fams = ['pistol', 'smg', 'ar', 'shotgun'];
    else {
      const r = rng(hashStr('level-plan-' + n));
      for (let tries = 0; tries < 50; tries++) {
        const side = pickW(r, SIDE_W.filter(([f]) => f !== prev[0]));
        const star = pickW(r, STAR_W.filter(([f]) => f !== prev[3]));
        const commons = shuffle(r, COMMON.filter((f) => f !== star)).slice(0, 2).sort((a, b) => POWER_RANK[a] - POWER_RANK[b]);
        fams = [side, commons[0], commons[1], star];
        const key = (p) => p.slice(1).slice().sort().join();
        if (key(fams) !== key(prev)) break;
      }
    }
    plans.push(fams); prev = fams;
  }
  return plans;
}

// ---------- looks: the seeded design choices for one gun ----------
const MUZ = [['none', 1], ['brake', 1], ['flash', 1], ['supp', 0.6]];
function makeLook(fam, r, n, slotIdx) {
  const L = { fam };
  const P = (a, b, s = 0.005) => q(between(r, a, b), s);
  switch (fam) {
    case 'pistol':
      Object.assign(L, { slide: P(0.165, 0.235), ga: -P(0.1, 0.3, 0.02), ext: pick(r, [0, 0, 0.03, 0.045]), muz: pickW(r, [['none', 2], ['comp', 1], ['supp', 0.7]]),
        optic: chance(r, 0.25) ? 'mini' : 'iron', light: chance(r, 0.35), port: chance(r, 0.4), frameAcc: chance(r, 0.25) });
      break;
    case 'revolver':
      Object.assign(L, { bl: P(0.09, 0.26), lug: chance(r, 0.5), vent: chance(r, 0.4), ga: -P(0.25, 0.5, 0.02), comp: chance(r, 0.3), cylMat: chance(r, 0.5) ? 'steel' : 'body', capAcc: chance(r, 0.4) });
      break;
    case 'mpistol':
      Object.assign(L, { rl: P(0.2, 0.27), bh: P(0.045, 0.056), ga: -P(0.1, 0.3, 0.02), magH: P(0.1, 0.16), magAcc: chance(r, 0.35), stock: chance(r, 0.45) ? 'wire' : 'none',
        fg: chance(r, 0.35), shroud: chance(r, 0.5), muz: pickW(r, [['none', 2], ['comp', 1], ['supp', 1]]), optic: chance(r, 0.3) ? 'mini' : 'iron' });
      break;
    case 'smg':
      Object.assign(L, { rl: P(0.24, 0.32), rh: P(0.058, 0.076), front: pickW(r, [['barrel', 1], ['shroud', 1], ['isupp', 0.5]]), bl: P(0.06, 0.12),
        muz: pickW(r, MUZ), mag: chance(r, 0.5) ? 'curved' : 'straight', ml: P(0.11, 0.18), tilt: P(0.0, 0.2, 0.02), magAcc: chance(r, 0.35),
        stock: pickW(r, [['none', 0.6], ['wire', 1], ['solid', 1], ['tube', 1]]), fg: chance(r, 0.35), optic: pickW(r, [['iron', 1.2], ['reddot', 1], ['holo', 1]]), rail: chance(r, 0.5), gz: P(0.04, 0.08) });
      break;
    case 'ar':
      Object.assign(L, { bullpup: chance(r, 0.22), ul: P(0.25, 0.3), hg: pick(r, ['tube', 'quad', 'slim', 'wood']), hgLen: P(0.18, 0.32), bp: P(0.06, 0.17),
        muz: pickW(r, MUZ), mag: chance(r, 0.6) ? 'curved' : 'straight', ml: P(0.11, 0.15), magAcc: chance(r, 0.35), lowerAcc: chance(r, 0.3),
        stock: pick(r, ['full', 'collapsible', 'skeleton', 'wood']), optic: pickW(r, [['iron', 1], ['reddot', 1], ['holo', 1]]), fg: chance(r, 0.4) });
      if (L.bullpup && L.optic === 'iron') L.optic = chance(r, 0.5) ? 'reddot' : 'holo';
      break;
    case 'dmr':
      Object.assign(L, { ul: P(0.28, 0.32), hg: pick(r, ['tube', 'quad', 'slim', 'wood']), hgLen: P(0.28, 0.4), bp: P(0.1, 0.2), muz: pickW(r, [['brake', 1], ['flash', 1], ['supp', 0.8]]),
        ml: P(0.075, 0.11), magAcc: chance(r, 0.3), stock: pick(r, ['full', 'wood', 'thumbhole', 'collapsible']), cheek: chance(r, 0.5),
        optic: pickW(r, [['prism', 1.4], ['holo', 0.7], ['reddot', 0.6], ['iron', 0.3]]), bipod: chance(r, 0.4) });
      break;
    case 'shotgun':
      Object.assign(L, { kind: slotIdx === 3 ? pickW(r, [['box', 1.2], ['semi', 1], ['pump', 0.6]]) : pickW(r, [['pump', 2], ['semi', 1], ['box', 1]]), bl: P(0.42, 0.6),
        stock: pick(r, ['full', 'wood', 'pistol', 'folding']), muz: pickW(r, [['none', 1.5], ['choke', 1], ['brake', 1]]), optic: pickW(r, [['iron', 3], ['holo', 1], ['reddot', 0.7]]),
        ridges: chance(r, 0.5), saddle: chance(r, 0.35) });
      L.drum = L.kind === 'box' && chance(r, 0.4);
      break;
    case 'sniper':
      Object.assign(L, { bl: P(0.5, 0.72), br: P(0.011, 0.016, 0.001), hg: pick(r, ['box', 'tube', 'none']), stock: pick(r, ['full', 'thumbhole', 'skeleton', 'wood']),
        cheek: chance(r, 0.5), sl: P(0.28, 0.36), ro: P(0.024, 0.032, 0.001), turret: chance(r, 0.6), bipod: chance(r, 0.5), muz: pickW(r, [['none', 0.6], ['brake', 1], ['supp', 1]]),
        mag: chance(r, 0.75), magAcc: chance(r, 0.3) });
      break;
    case 'lmg':
      Object.assign(L, { rl: P(0.38, 0.46), rh: P(0.08, 0.096), shroud: pick(r, ['box', 'tube', 'ribbed']), sl: P(0.24, 0.34), bl: P(0.36, 0.46),
        feed: pick(r, ['box', 'drum', 'belt']), stock: pick(r, ['full', 'skeleton', 'tube']), fg: chance(r, 0.45), handle: chance(r, 0.5), bipod: chance(r, 0.6),
        muz: pickW(r, [['flash', 1], ['brake', 1], ['none', 0.5]]), optic: pickW(r, [['iron', 1.5], ['reddot', 1], ['holo', 1]]) });
      break;
    case 'arc':
      Object.assign(L, { cl: P(0.26, 0.34), ch: P(0.07, 0.09), core: P(0.28, 0.4), coils: 2 + Math.floor(r() * 4), cr: P(0.03, 0.045, 0.002), crr: P(0.006, 0.01, 0.001),
        prongs: pick(r, [2, 3, 4]), pl: P(0.08, 0.16), fins: chance(r, 0.6), stock: pick(r, ['none', 'block', 'frame']), fg: chance(r, 0.5), cell: chance(r, 0.65) ? 'under' : 'rear',
        glow: GLOWS[Math.floor(r() * GLOWS.length)] });
      break;
  }
  return L;
}

// ---------- parts: look -> primitive list ----------
// b: rounded box (w,h,d) rotated rx about X; c: cylinder (axis 'z' default, or 'x'/'y'), r = rear/top radius, r2 = front radius;
// o: torus facing z. m = material slot: body | furn | metal | steel | acc | glow | dot | lens.
// g = group name ('mag' | 'bolt' | 'pump'): coordinates are then relative to groups[g]. tag: 'cyl' (revolver drum), 'coil'.
function Kit() {
  const P = [], groups = {}; let grp = null;
  return {
    P, groups,
    group(name, x, y, z) { groups[name] = [x, y, z]; grp = name; },
    end() { grp = null; },
    b(w, h, d, m, x, y, z, rx = 0) { P.push({ t: 'b', w, h, d, m, x, y, z, rx, g: grp }); },
    c(r, len, m, x, y, z, o = {}) { P.push({ t: 'c', r, r2: o.r2 ?? r, len, m, x, y, z, seg: o.seg || 20, ax: o.ax || 'z', g: grp, tag: o.tag }); },
    o(R, r, m, x, y, z, tag) { P.push({ t: 'o', R, r, m, x, y, z, g: grp, tag }); },
  };
}
// a point s down a grip/mag axis tilted by rx (three.js rotation about X): (0,-s,0) -> (0, -s cos, -s sin)
const down = (y, z, s, rx) => [y - s * Math.cos(rx), z - s * Math.sin(rx)];

function ironFront(k, z, baseY) { const h = -0.004 - baseY; if (h > 0.002) k.b(0.005, h, 0.005, 'metal', 0, baseY + h / 2, z); k.b(0.004, 0.004, 0.004, 'dot', 0, -0.002, z); }
function ironRear(k, z, baseY) {
  k.b(0.006, 0.014, 0.008, 'metal', -0.009, -0.006, z); k.b(0.006, 0.014, 0.008, 'metal', 0.009, -0.006, z);
  if (baseY < -0.014) k.b(0.026, -0.012 - baseY, 0.012, 'metal', 0, (baseY - 0.012) / 2, z);
}
// see-through optics centred on the sight line (y = 0); baseY = top of whatever it sits on
function optic(k, type, z, baseY) {
  if (type === 'reddot') {
    k.o(0.017, 0.0045, 'body', 0, 0, z - 0.022); k.o(0.017, 0.0045, 'body', 0, 0, z + 0.022);
    k.b(0.004, 0.012, 0.044, 'body', -0.019, 0, z); k.b(0.004, 0.012, 0.044, 'body', 0.019, 0, z);
    k.b(0.03, Math.max(0.004, -0.019 - baseY + 0.003), 0.04, 'body', 0, (baseY - 0.019) / 2, z);
    k.b(0.0035, 0.0035, 0.002, 'dot', 0, 0, z - 0.022);
  } else if (type === 'holo') {
    k.b(0.036, Math.max(0.004, -0.02 - baseY + 0.003), 0.06, 'body', 0, (baseY - 0.02) / 2, z);
    k.b(0.006, 0.042, 0.012, 'body', -0.021, 0.001, z - 0.022); k.b(0.006, 0.042, 0.012, 'body', 0.021, 0.001, z - 0.022);
    k.b(0.048, 0.006, 0.012, 'body', 0, 0.023, z - 0.022); k.b(0.034, 0.012, 0.03, 'body', 0, -0.024, z + 0.012);
    k.b(0.004, 0.004, 0.002, 'dot', 0, 0, z - 0.022);
  } else if (type === 'prism') {
    k.o(0.02, 0.006, 'body', 0, 0, z - 0.03); k.o(0.016, 0.005, 'body', 0, 0, z + 0.03);
    k.b(0.006, 0.02, 0.06, 'body', -0.022, -0.004, z); k.b(0.006, 0.02, 0.06, 'body', 0.022, -0.004, z);
    k.b(0.034, Math.max(0.004, -0.022 - baseY + 0.003), 0.05, 'body', 0, (baseY - 0.022) / 2, z);
    k.b(0.012, 0.008, 0.014, 'acc', 0, 0.028, z); k.b(0.0035, 0.004, 0.002, 'dot', 0, 0, z - 0.03);
  }
}
function scope(k, L, z, baseY) {
  const sl = L.sl, ro = L.ro, f = z - sl / 2, b = z + sl / 2;
  k.c(0.016, sl, 'body', 0, 0, z); k.c(0.017, 0.04, 'body', 0, 0, f - 0.02, { r2: ro }); k.c(ro, 0.05, 'body', 0, 0, f - 0.065);
  k.c(ro * 0.85, 0.003, 'lens', 0, 0, f - 0.091); k.c(0.022, 0.05, 'body', 0, 0, b + 0.02, { r2: 0.017 });
  if (L.turret) { k.b(0.014, 0.014, 0.016, 'acc', 0, 0.022, z); k.b(0.014, 0.014, 0.016, 'body', 0.022, 0, z); }
  for (const dz of [-0.08, 0.08]) { k.c(0.0185, 0.014, 'metal', 0, 0, z + dz); k.b(0.012, -0.012 - baseY, 0.02, 'metal', 0, (baseY - 0.012) / 2, z + dz); }
}
// muzzle devices, starting at z (front of barrel) on axis y with barrel radius r; returns the new front z
function muzzleDev(k, type, z, y, r) {
  switch (type) {
    case 'brake': k.b(r * 3, r * 2.4, 0.045, 'metal', 0, y, z - 0.0225); k.b(r * 3.4, r * 0.8, 0.008, 'steel', 0, y, z - 0.03); return z - 0.045;
    case 'flash': k.c(r * 1.35, 0.05, 'metal', 0, y, z - 0.025, { seg: 8 }); return z - 0.05;
    case 'supp': k.c(Math.max(0.017, r * 1.9), 0.15, 'metal', 0, y, z - 0.075); return z - 0.15;
    case 'comp': k.b(0.03, 0.03, 0.04, 'body', 0, y, z - 0.02); return z - 0.04;
    case 'choke': k.c(r * 1.25, 0.035, 'steel', 0, y, z - 0.0175); return z - 0.035;
    default: return z;
  }
}
// straight or curved box magazine hanging from (top y, z), tilted forward by tilt; built in group 'mag'
function boxMag(k, kind, top, z, len, tilt, w, d, m) {
  k.group('mag', 0, top - len / 2, z);
  if (kind === 'curved') {
    let y = len / 2, zz = 0; const seg = len / 3;
    for (let i = 0; i < 3; i++) { const a = tilt + i * 0.14; const dy = -Math.cos(a) * seg, dz = -Math.sin(a) * seg; k.b(w, seg * 1.08, d, m, 0, y + dy / 2, zz + dz / 2, a); y += dy; zz += dz; }
  } else k.b(w, len, d, m, 0, 0, 0, tilt);
  k.end();
}
function bipod(k, z, y) { k.b(0.03, 0.012, 0.02, 'metal', 0, y, z); k.b(0.008, 0.008, 0.16, 'metal', -0.013, y - 0.01, z + 0.085); k.b(0.008, 0.008, 0.16, 'metal', 0.013, y - 0.01, z + 0.085); }
function rifleStock(k, type, zr, y) { // y = line of the bore-ish top of the stock
  switch (type) {
    case 'full': k.b(0.04, 0.075, 0.22, 'furn', 0, y - 0.035, zr + 0.11); k.b(0.042, 0.08, 0.015, 'metal', 0, y - 0.035, zr + 0.225); return true;
    case 'collapsible': k.c(0.014, 0.16, 'metal', 0, y - 0.01, zr + 0.08); k.b(0.04, 0.07, 0.1, 'furn', 0, y - 0.03, zr + 0.14); return true;
    case 'skeleton': k.b(0.012, 0.014, 0.2, 'furn', 0, y - 0.01, zr + 0.1); k.b(0.012, 0.014, 0.21, 'furn', 0, y - 0.065, zr + 0.11, -0.25); k.b(0.035, 0.085, 0.016, 'furn', 0, y - 0.04, zr + 0.205); return true;
    case 'wood': k.b(0.042, 0.068, 0.24, 'furn', 0, y - 0.035, zr + 0.12, 0.08); k.b(0.042, 0.04, 0.1, 'furn', 0, y - 0.07, zr + 0.2); return true;
    case 'thumbhole': k.b(0.042, 0.03, 0.24, 'furn', 0, y - 0.015, zr + 0.12); k.b(0.042, 0.03, 0.18, 'furn', 0, y - 0.085, zr + 0.15); k.b(0.044, 0.1, 0.03, 'furn', 0, y - 0.05, zr + 0.235); return true;
    case 'wire': k.b(0.006, 0.006, 0.18, 'metal', -0.012, y - 0.01, zr + 0.09); k.b(0.006, 0.006, 0.18, 'metal', 0.012, y - 0.01, zr + 0.09); k.b(0.04, 0.06, 0.01, 'metal', 0, y - 0.03, zr + 0.18); return true;
    case 'solid': k.b(0.035, 0.065, 0.2, 'furn', 0, y - 0.03, zr + 0.1); return true;
    case 'tube': k.c(0.012, 0.18, 'metal', 0, y - 0.01, zr + 0.09); k.b(0.035, 0.07, 0.03, 'furn', 0, y - 0.025, zr + 0.18); return true;
    case 'frame': k.b(0.01, 0.01, 0.17, 'metal', 0, y - 0.01, zr + 0.085); k.b(0.01, 0.01, 0.17, 'metal', 0, y - 0.07, zr + 0.085); k.b(0.036, 0.08, 0.014, 'body', 0, y - 0.04, zr + 0.17); return true;
    case 'block': k.b(0.04, 0.07, 0.18, 'body', 0, y - 0.035, zr + 0.09); return true;
    default: k.b(0.04, 0.05, 0.015, 'furn', 0, y - 0.03, zr + 0.007); return false;
  }
}

const BUILD = {
  pistol(k, L) {
    const sl = L.slide, zr = 0.08, zf = zr - sl, zc = (zr + zf) / 2;
    k.group('bolt', 0, -0.024, zc); k.b(0.032, 0.036, sl, 'body', 0, 0, 0);
    if (L.port) k.b(0.0335, 0.01, sl * 0.35, 'acc', 0, 0.006, -sl * 0.2);
    if (L.optic === 'mini') {
      const z = sl * 0.15; k.b(0.004, 0.022, 0.006, 'body', -0.013, 0.028, z); k.b(0.004, 0.022, 0.006, 'body', 0.013, 0.028, z);
      k.b(0.03, 0.004, 0.006, 'body', 0, 0.04, z); k.b(0.03, 0.006, 0.026, 'body', 0, 0.019, z + 0.01); k.b(0.0035, 0.0035, 0.002, 'dot', 0, 0.024, z);
    } else {
      k.b(0.005, 0.006, 0.006, 'metal', 0, 0.021, -sl / 2 + 0.012); k.b(0.004, 0.004, 0.004, 'dot', 0, 0.022, -sl / 2 + 0.012);
      k.b(0.006, 0.014, 0.008, 'metal', -0.009, 0.021, sl / 2 - 0.012); k.b(0.006, 0.014, 0.008, 'metal', 0.009, 0.021, sl / 2 - 0.012);
    }
    k.end();
    k.b(0.03, 0.024, sl * 0.85, L.frameAcc ? 'acc' : 'furn', 0, -0.052, zc + sl * 0.05);
    k.b(0.006, 0.022, 0.05, 'furn', 0, -0.072, zr - 0.085);
    const gz = 0.05; k.b(0.03, 0.105, 0.048, 'furn', 0, -0.1, gz, L.ga);
    const mh = 0.03 + L.ext, [my, mz] = down(-0.1, gz, 0.0525 - 0.015 + mh / 2, L.ga);
    k.group('mag', 0, my, mz); k.b(0.024, mh, 0.04, L.ext ? 'acc' : 'steel', 0, 0, 0, L.ga); k.end();
    let f = zf;
    if (L.muz === 'none') { k.c(0.0065, 0.012, 'steel', 0, -0.03, zf - 0.004); f = zf - 0.01; } else f = muzzleDev(k, L.muz, zf, -0.03, 0.009);
    if (L.light) { k.b(0.026, 0.022, 0.045, 'body', 0, -0.075, zf + 0.035); k.b(0.018, 0.014, 0.002, 'lens', 0, -0.075, zf + 0.0115); }
    return { muzzle: [0, -0.028, f], eject: [0.018, -0.012, zc + 0.03], hr: [0, -0.105, 0.055], hl: [-0.012, -0.11, 0.035] };
  },
  revolver(k, L) {
    const bl = L.bl, zf = -0.06 - bl, bz = -0.06 - bl / 2;
    k.b(0.034, 0.05, 0.12, 'body', 0, -0.035, 0);
    k.c(0.011, bl, 'body', 0, -0.02, bz); k.b(0.012, 0.012, bl, L.vent ? 'acc' : 'body', 0, -0.008, bz);
    if (L.lug) k.b(0.02, 0.022, bl * 0.85, 'body', 0, -0.034, -0.06 - bl * 0.425);
    k.c(0.028, 0.07, L.cylMat, 0, -0.035, 0, { seg: 6, tag: 'cyl' });
    k.b(0.008, 0.02, 0.015, 'steel', 0, -0.01, 0.07);
    k.b(0.032, 0.1, 0.045, 'furn', 0, -0.095, 0.075, L.ga);
    if (L.capAcc) { const [y, z] = down(-0.095, 0.075, 0.05, L.ga); k.b(0.034, 0.012, 0.047, 'acc', 0, y, z, L.ga); }
    k.b(0.006, 0.02, 0.04, 'body', 0, -0.068, 0.035);
    k.b(0.005, 0.01, 0.014, 'body', 0, -0.006, zf + 0.01); k.b(0.005, 0.01, 0.006, 'dot', 0, -0.002, zf + 0.01);
    k.b(0.006, 0.014, 0.008, 'metal', -0.009, -0.004, 0.055); k.b(0.006, 0.014, 0.008, 'metal', 0.009, -0.004, 0.055);
    const f = L.comp ? muzzleDev(k, 'comp', zf, -0.02, 0.011) : zf - 0.003;
    return { muzzle: [0, -0.02, f], eject: [0, -0.03, 0], hr: [0, -0.1, 0.08], hl: [-0.012, -0.11, 0.06] };
  },
  mpistol(k, L) {
    const zr = 0.09, zf = zr - L.rl, zc = (zr + zf) / 2, ry = -0.008 - L.bh / 2, bot = ry - L.bh / 2;
    k.b(0.036, L.bh, L.rl, 'body', 0, ry, zc);
    k.b(0.032, 0.025, L.rl * 0.6, 'furn', 0, bot - 0.01, zc + L.rl * 0.1);
    const gz = 0.035, gy = bot - 0.045; k.b(0.03, 0.095, 0.042, 'furn', 0, gy, gz, L.ga);
    k.b(0.006, 0.02, 0.045, 'furn', 0, bot - 0.022, gz - 0.05);
    const [my, mz] = down(gy, gz, 0.0475 - 0.04 + L.magH / 2, L.ga);
    k.group('mag', 0, my, mz); k.b(0.024, L.magH, 0.034, L.magAcc ? 'acc' : 'steel', 0, 0, 0, L.ga); k.end();
    const by = ry - 0.004; let f;
    if (L.shroud) { k.c(0.016, 0.07, 'body', 0, by, zf - 0.035, { seg: 10 }); f = zf - 0.07; } else { k.c(0.008, 0.04, 'metal', 0, by, zf - 0.02); f = zf - 0.04; }
    f = muzzleDev(k, L.muz, f, by, 0.009);
    k.group('bolt', 0.022, ry + 0.006, zc); k.b(0.01, 0.012, 0.03, 'steel', 0, 0, 0); k.end();
    if (L.stock === 'wire') rifleStock(k, 'wire', zr, ry + 0.01);
    if (L.optic === 'mini') { const z = zc + 0.02; k.b(0.004, 0.024, 0.006, 'body', -0.013, 0.004, z); k.b(0.004, 0.024, 0.006, 'body', 0.013, 0.004, z); k.b(0.03, 0.004, 0.006, 'body', 0, 0.016, z); k.b(0.0035, 0.0035, 0.002, 'dot', 0, 0, z); }
    else { ironFront(k, zf + 0.012, -0.008); ironRear(k, zr - 0.015, -0.008); }
    let hl = [-0.012, -0.11, 0.035];
    if (L.fg) { k.b(0.026, 0.07, 0.028, 'furn', 0, bot - 0.035, zf + 0.04); hl = [0, bot - 0.045, zf + 0.04]; }
    return { muzzle: [0, by, f], eject: [0.02, ry, zc], hr: [0, gy - 0.005, gz + 0.005], hl };
  },
  smg(k, L) {
    const zr = 0.1, zf = zr - L.rl, zc = (zr + zf) / 2, ry = -0.015 - L.rh / 2, bot = ry - L.rh / 2, by = ry + 0.01;
    k.b(0.05, L.rh, L.rl, 'body', 0, ry, zc);
    if (L.rail) k.b(0.022, 0.006, L.rl * 0.6, 'metal', 0, -0.012, zc);
    let f;
    if (L.front === 'shroud') { k.c(0.018, 0.1, 'body', 0, by, zf - 0.05, { seg: 10 }); f = muzzleDev(k, L.muz, zf - 0.1, by, 0.01); }
    else if (L.front === 'isupp') { k.c(0.021, 0.17, 'metal', 0, by, zf - 0.085); f = zf - 0.17; }
    else { k.c(0.01, L.bl, 'metal', 0, by, zf - L.bl / 2); f = muzzleDev(k, L.muz, zf - L.bl, by, 0.01); }
    const gz = L.gz, gy = bot - 0.04; k.b(0.03, 0.09, 0.04, 'furn', 0, gy, gz, -0.25);
    k.b(0.006, 0.02, 0.05, 'body', 0, bot - 0.01, gz - 0.045);
    const mz = zc - L.rl * 0.2; boxMag(k, L.mag, bot + 0.01, mz, L.ml, L.tilt, 0.03, 0.04, L.magAcc ? 'acc' : 'metal');
    const hasStock = rifleStock(k, L.stock, zr, ry + 0.015);
    if (L.optic === 'iron') { ironFront(k, zf + 0.012, -0.015); ironRear(k, zr - 0.02, -0.015); } else optic(k, L.optic, zc + 0.02, L.rail ? -0.009 : -0.015);
    k.group('bolt', 0.027, by, zc); k.b(0.012, 0.02, 0.05, 'steel', 0, 0, 0); k.end();
    let hl = [0, bot - L.ml / 2 - 0.01, mz];
    if (L.fg) { k.b(0.028, 0.075, 0.03, 'furn', 0, bot - 0.035, zf + 0.035); hl = [0, bot - 0.045, zf + 0.035]; }
    return { muzzle: [0, by, f], eject: [0.028, by, zc + 0.01], hr: [0, gy, gz + 0.005], hl, stock: hasStock, magDrop: L.ml };
  },
  ar(k, L) {
    if (L.bullpup) {
      k.b(0.05, 0.08, 0.5, 'body', 0, -0.06, 0.08); k.b(0.052, 0.085, 0.015, 'furn', 0, -0.06, 0.335);
      k.b(0.02, 0.008, 0.3, 'metal', 0, -0.016, 0.05);
      k.b(0.03, 0.09, 0.04, 'furn', 0, -0.14, -0.1, -0.25); k.b(0.006, 0.018, 0.09, 'furn', 0, -0.11, -0.08);
      boxMag(k, L.mag, -0.09, 0.1, L.ml, 0.1, 0.032, 0.06, L.magAcc ? 'acc' : 'metal');
      const hl0 = -0.17 - L.hgLen * 0.55; k.b(0.05, 0.05, L.hgLen * 0.8, 'furn', 0, -0.055, -0.17 - L.hgLen * 0.4);
      const zb = -0.17 - L.hgLen * 0.8; k.c(0.009, L.bp, 'metal', 0, -0.045, zb - L.bp / 2);
      const f = muzzleDev(k, L.muz, zb - L.bp, -0.045, 0.009);
      optic(k, L.optic, 0.0, -0.012);
      k.group('bolt', 0.027, -0.04, 0.12); k.b(0.01, 0.014, 0.05, 'steel', 0, 0, 0); k.end();
      let hl = [0, -0.09, hl0];
      if (L.fg) { k.b(0.028, 0.075, 0.03, 'furn', 0, -0.115, hl0); hl = [0, -0.115, hl0]; }
      return { muzzle: [0, -0.045, f], eject: [0.028, -0.04, 0.12], hr: [0, -0.14, -0.1], hl, stock: true, magDrop: L.ml };
    }
    const zr = 0.12, zf = zr - L.ul;
    k.b(0.045, 0.045, L.ul, 'body', 0, -0.035, (zr + zf) / 2);
    k.b(0.043, 0.045, 0.2, L.lowerAcc ? 'acc' : 'body', 0, -0.07, 0.0);
    const hz = zf - L.hgLen / 2; let hgBot;
    if (L.hg === 'tube') { k.c(0.025, L.hgLen, 'furn', 0, -0.04, hz); hgBot = -0.065; }
    else if (L.hg === 'quad') { k.b(0.052, 0.052, L.hgLen, 'furn', 0, -0.042, hz); k.b(0.02, 0.006, L.hgLen * 0.9, 'metal', 0, -0.014, hz); hgBot = -0.068; }
    else if (L.hg === 'slim') { k.b(0.04, 0.046, L.hgLen, 'furn', 0, -0.042, hz); hgBot = -0.065; }
    else { k.b(0.05, 0.045, L.hgLen, 'furn', 0, -0.05, hz); k.c(0.012, L.hgLen, 'metal', 0, -0.03, hz); hgBot = -0.0725; }
    const zb = zf - L.hgLen; k.c(0.009, L.bp, 'metal', 0, -0.04, zb - L.bp / 2);
    const f = muzzleDev(k, L.muz, zb - L.bp, -0.04, 0.009);
    boxMag(k, L.mag, -0.088, -0.05, L.ml, 0.2, 0.032, 0.06, L.magAcc ? 'acc' : 'metal');
    k.b(0.03, 0.09, 0.04, 'furn', 0, -0.13, 0.08, -0.3); k.b(0.006, 0.018, 0.05, 'body', 0, -0.1, 0.03);
    const st = rifleStock(k, L.stock, zr, -0.035);
    if (L.optic === 'iron') { k.b(0.01, 0.02, 0.014, 'metal', 0, -0.03, zb - 0.008); ironFront(k, zb - 0.008, -0.02); ironRear(k, zr - 0.02, -0.0125); }
    else optic(k, L.optic, zr - 0.11, -0.0125);
    k.group('bolt', 0.025, -0.03, 0); k.b(0.01, 0.014, 0.05, 'steel', 0, 0, 0); k.end();
    let hl = [0, hgBot - 0.012, zf - L.hgLen * 0.55];
    if (L.fg) { const z = zf - L.hgLen * 0.6; k.b(0.028, 0.08, 0.03, 'furn', 0, hgBot - 0.04, z); hl = [0, hgBot - 0.045, z]; }
    return { muzzle: [0, -0.04, f], eject: [0.025, -0.03, 0], hr: [0, -0.13, 0.08], hl, stock: st, magDrop: L.ml };
  },
  dmr(k, L) {
    const zr = 0.13, zf = zr - L.ul;
    k.b(0.048, 0.05, L.ul, 'body', 0, -0.037, (zr + zf) / 2); k.b(0.046, 0.045, 0.22, 'body', 0, -0.075, 0.0);
    const hz = zf - L.hgLen / 2; let hgBot;
    if (L.hg === 'tube') { k.c(0.027, L.hgLen, 'furn', 0, -0.042, hz); hgBot = -0.069; }
    else if (L.hg === 'quad') { k.b(0.055, 0.055, L.hgLen, 'furn', 0, -0.045, hz); hgBot = -0.0725; }
    else if (L.hg === 'slim') { k.b(0.042, 0.05, L.hgLen, 'furn', 0, -0.045, hz); hgBot = -0.07; }
    else { k.b(0.052, 0.05, L.hgLen, 'furn', 0, -0.055, hz); k.c(0.013, L.hgLen, 'metal', 0, -0.032, hz); hgBot = -0.08; }
    const zb = zf - L.hgLen; k.c(0.011, L.bp, 'metal', 0, -0.042, zb - L.bp / 2);
    const f = muzzleDev(k, L.muz, zb - L.bp, -0.042, 0.011);
    boxMag(k, 'straight', -0.095, -0.04, L.ml, 0.1, 0.036, 0.065, L.magAcc ? 'acc' : 'metal');
    k.b(0.032, 0.09, 0.042, 'furn', 0, -0.14, 0.09, -0.3); k.b(0.006, 0.018, 0.05, 'body', 0, -0.105, 0.04);
    const st = rifleStock(k, L.stock, zr, -0.04);
    if (L.cheek) k.b(0.03, 0.016, 0.12, 'acc', 0, -0.03, zr + 0.12);
    if (L.optic === 'iron') { ironFront(k, zb - 0.01, -0.03); ironRear(k, zr - 0.02, -0.012); } else optic(k, L.optic, zr - 0.12, -0.012);
    if (L.bipod) bipod(k, zb + 0.02, hgBot - 0.004);
    k.group('bolt', 0.026, -0.03, -0.01); k.b(0.01, 0.016, 0.05, 'steel', 0, 0, 0); k.end();
    return { muzzle: [0, -0.042, f], eject: [0.026, -0.03, 0], hr: [0, -0.14, 0.09], hl: [0, hgBot - 0.012, zf - L.hgLen * 0.5], stock: st, magDrop: L.ml };
  },
  shotgun(k, L) {
    const by = -0.035, zf = -0.11, front = zf - L.bl;
    k.b(0.05, 0.06, 0.22, 'body', 0, -0.05, 0);
    k.c(0.013, L.bl, 'metal', 0, by, zf - L.bl / 2); k.b(0.008, 0.006, L.bl, 'body', 0, -0.019, zf - L.bl / 2);
    let hl = null;
    if (L.kind === 'pump' || L.kind === 'semi') {
      const tl = q(L.bl * 0.8); k.c(0.012, tl, 'metal', 0, -0.062, zf - tl / 2);
      if (L.kind === 'pump') {
        k.group('pump', 0, -0.065, -0.3); k.b(0.05, 0.045, 0.16, 'furn', 0, 0, 0);
        if (L.ridges) { k.b(0.052, 0.047, 0.01, 'acc', 0, 0, -0.05); k.b(0.052, 0.047, 0.01, 'acc', 0, 0, 0.05); }
        k.end();
      } else { k.b(0.052, 0.05, 0.2, 'furn', 0, -0.058, -0.22); if (L.ridges) k.b(0.054, 0.052, 0.012, 'acc', 0, -0.058, -0.28); hl = [0, -0.095, -0.22]; }
    } else {
      k.b(0.054, 0.05, 0.22, 'furn', 0, -0.055, -0.22);
      if (L.drum) { k.group('mag', 0, -0.145, -0.03); k.c(0.065, 0.055, 'acc', 0, 0, 0, { ax: 'x', seg: 24 }); k.b(0.04, 0.04, 0.05, 'metal', 0, 0.06, 0); k.end(); }
      else { k.group('mag', 0, -0.13, -0.04); k.b(0.04, 0.1, 0.07, 'acc', 0, 0, 0, 0.1); k.end(); }
      k.group('bolt', 0.028, -0.045, 0); k.b(0.01, 0.016, 0.04, 'steel', 0, 0, 0); k.end();
      hl = [0, -0.092, -0.24];
    }
    if (L.saddle) for (let i = 0; i < 4; i++) k.c(0.0075, 0.036, 'acc', -0.03, -0.05, -0.06 + i * 0.018, { ax: 'y', seg: 10 });
    let hr = [0, -0.11, 0.12], st = true;
    if (L.stock === 'full' || L.stock === 'wood') {
      k.b(0.045, 0.08, 0.3, 'furn', 0, -0.085, 0.25, 0.08); k.b(0.04, 0.055, 0.1, 'furn', 0, -0.092, 0.115, 0.35);
      if (L.stock === 'full') k.b(0.047, 0.085, 0.015, 'metal', 0, -0.1, 0.4);
    } else {
      k.b(0.035, 0.09, 0.045, 'furn', 0, -0.115, 0.1, -0.3); hr = [0, -0.115, 0.1];
      st = L.stock === 'folding' ? rifleStock(k, 'wire', 0.11, -0.045) : (k.b(0.045, 0.055, 0.015, 'furn', 0, -0.05, 0.117), false);
    }
    if (L.optic === 'iron') { ironFront(k, front + 0.012, -0.016); ironRear(k, 0.08, -0.02); } else optic(k, L.optic, 0.0, -0.02);
    const f = muzzleDev(k, L.muz, front, by, 0.013);
    return { muzzle: [0, by, f], eject: [0.028, -0.04, 0], hr, hl, stock: st, magDrop: L.kind === 'box' ? (L.drum ? 0.13 : 0.1) : 0 };
  },
  sniper(k, L) {
    const zr = 0.15, zf = -0.15, by = -0.08;
    k.b(0.048, 0.055, 0.3, 'body', 0, -0.085, 0);
    k.c(L.br, L.bl, 'metal', 0, by, zf - L.bl / 2);
    let hgBot = -0.1;
    if (L.hg === 'box') { k.b(0.05, 0.06, 0.3, 'furn', 0, -0.095, zf - 0.13); hgBot = -0.125; }
    else if (L.hg === 'tube') { k.c(0.028, 0.28, 'furn', 0, -0.085, zf - 0.14); hgBot = -0.113; }
    else { k.b(0.046, 0.04, 0.2, 'furn', 0, -0.105, zf - 0.08); hgBot = -0.125; }
    scope(k, L, -0.02, -0.0575);
    k.group('bolt', 0.04, -0.07, 0.08); k.b(0.045, 0.012, 0.012, 'steel', 0, 0, 0); k.b(0.018, 0.018, 0.018, 'steel', 0.022, -0.004, 0); k.end();
    if (L.mag) { k.group('mag', 0, -0.13, -0.04); k.b(0.035, 0.06, 0.06, L.magAcc ? 'acc' : 'body', 0, 0, 0); k.end(); }
    k.b(0.006, 0.02, 0.05, 'body', 0, -0.122, 0.07);
    if (L.stock === 'thumbhole') rifleStock(k, 'thumbhole', zr, -0.065);
    else if (L.stock === 'skeleton') rifleStock(k, 'skeleton', zr, -0.065);
    else { k.b(0.05, 0.09, 0.35, 'furn', 0, -0.11, 0.3, L.stock === 'wood' ? 0.06 : 0); k.b(0.052, 0.095, 0.015, 'metal', 0, -0.115, 0.48); }
    if (L.stock !== 'full' && L.stock !== 'wood') k.b(0.032, 0.09, 0.04, 'furn', 0, -0.14, 0.12, -0.25);
    if (L.cheek) k.b(0.032, 0.018, 0.14, 'acc', 0, -0.055, 0.3);
    if (L.bipod) bipod(k, zf - 0.25, hgBot - 0.004);
    const f = muzzleDev(k, L.muz, zf - L.bl, by, L.br);
    return { muzzle: [0, by, f], eject: [0.03, -0.06, 0.02], hr: [0, -0.14, 0.12], hl: [0, hgBot - 0.012, -0.25], stock: true, magDrop: L.mag ? 0.04 : 0 };
  },
  lmg(k, L) {
    const zr = 0.16, zf = zr - L.rl, zc = (zr + zf) / 2, ry = -0.02 - L.rh / 2, bot = ry - L.rh / 2, by = ry + 0.015;
    k.b(0.07, L.rh, L.rl, 'body', 0, ry, zc); k.b(0.06, 0.01, 0.16, 'body', 0, -0.017, zc - 0.03);
    const sz = zf - L.sl / 2; let sBot;
    if (L.shroud === 'box') { k.b(0.06, 0.06, L.sl, 'furn', 0, by, sz); sBot = by - 0.03; }
    else { k.c(0.03, L.sl, 'furn', 0, by, sz, { seg: L.shroud === 'ribbed' ? 10 : 20 }); sBot = by - 0.03; if (L.shroud === 'ribbed') for (const t of [0.2, 0.5, 0.8]) k.c(0.033, 0.012, 'acc', 0, by, zf - L.sl * t); }
    const bl = Math.max(L.bl, L.sl + 0.08); k.c(0.015, bl, 'metal', 0, by, zf - bl / 2);
    const f = muzzleDev(k, L.muz, zf - bl, by, 0.015);
    if (L.handle) k.b(0.008, 0.035, 0.1, 'metal', 0.036, by + 0.01, zf - 0.05);
    if (L.feed === 'drum') { k.group('mag', -0.015, bot - 0.06, zc - 0.04); k.c(0.075, 0.06, 'acc', 0, 0, 0, { ax: 'x', seg: 28 }); k.end(); }
    else if (L.feed === 'belt') { k.group('mag', -0.02, bot - 0.055, zc - 0.05); k.b(0.09, 0.1, 0.13, 'acc', 0, 0, 0); k.b(0.014, 0.06, 0.03, 'steel', 0.02, 0.07, 0.02); k.end(); }
    else { k.group('mag', -0.02, bot - 0.05, zc - 0.06); k.b(0.09, 0.1, 0.11, 'acc', 0, 0, 0); k.end(); }
    const gz = zr - 0.1, gy = bot - 0.045; k.b(0.035, 0.1, 0.045, 'furn', 0, gy, gz, -0.3);
    k.b(0.007, 0.02, 0.055, 'body', 0, bot - 0.01, gz - 0.05);
    rifleStock(k, L.stock === 'tube' ? 'tube' : L.stock, zr, ry + 0.02);
    if (L.optic === 'iron') { ironFront(k, zf - bl + 0.03, by + 0.015); ironRear(k, zr - 0.03, -0.02); } else optic(k, L.optic, zc + 0.08, -0.02);
    if (L.bipod) bipod(k, zf - bl + 0.06, sBot - 0.002);
    k.group('bolt', 0.04, ry + 0.01, zc + 0.05); k.b(0.012, 0.02, 0.04, 'steel', 0, 0, 0); k.end();
    let hl = [0, sBot - 0.012, zf - L.sl * 0.5];
    if (L.fg) { const z = zf - L.sl * 0.55; k.b(0.03, 0.085, 0.035, 'furn', 0, sBot - 0.04, z); hl = [0, sBot - 0.045, z]; }
    return { muzzle: [0, by, f], eject: [0.04, ry, zc], hr: [0, gy, gz], hl, stock: L.stock !== 'none', magDrop: 0.1 };
  },
  arc(k, L) {
    const zr = 0.15, zf = zr - L.cl, top = -0.025, cy = -0.06, bot = top - L.ch;
    k.b(0.07, L.ch, L.cl, 'body', 0, top - L.ch / 2, zr - L.cl / 2);
    const cf = zf + 0.05 - L.core; k.c(0.015, L.core, 'glow', 0, cy, zf + 0.05 - L.core / 2);
    const span = L.core - 0.1;
    for (let i = 0; i < L.coils; i++) k.o(L.cr, L.crr, 'glow', 0, cy, zf - 0.03 - (L.coils > 1 ? (span * i) / (L.coils - 1) : 0), 'coil');
    for (let i = 0; i < L.prongs; i++) {
      const a = -Math.PI / 2 + (i + 0.5) * ((Math.PI * 2) / L.prongs) + (L.prongs === 2 ? Math.PI / 2 : 0);
      k.b(0.008, 0.008, L.pl, 'steel', Math.cos(a) * 0.034, cy + Math.sin(a) * 0.034, cf - L.pl / 2 + 0.03);
    }
    if (L.cell === 'under') { k.group('mag', 0, bot - 0.025, zr - L.cl * 0.45); k.b(0.04, 0.06, 0.08, 'glow', 0, 0, 0); k.end(); }
    else { k.group('mag', 0, cy, zr + 0.035); k.c(0.022, 0.08, 'glow', 0, 0, 0); k.end(); }
    if (L.fins) for (let i = 0; i < 3; i++) { k.b(0.004, 0.012, 0.035, 'acc', -0.02, top + 0.005, zf + 0.06 + i * 0.05); k.b(0.004, 0.012, 0.035, 'acc', 0.02, top + 0.005, zf + 0.06 + i * 0.05); }
    k.b(0.03, 0.09, 0.04, 'furn', 0, -0.14, 0.1, -0.3);
    const st = L.stock === 'none' ? false : rifleStock(k, L.stock, zr + (L.cell === 'rear' ? 0.08 : 0), -0.045);
    ironFront(k, zf + 0.012, top); ironRear(k, zr - 0.04, top);
    let hl = [0, -0.11, -0.2];
    if (L.fg) { const z = zf + 0.045; k.b(0.03, 0.07, 0.03, 'furn', 0, bot - 0.03, z); hl = [0, bot - 0.04, z]; }
    return { muzzle: [0, cy, Math.min(cf, cf - L.pl + 0.03)], eject: [0, cy, 0], hr: [0, -0.14, 0.1], hl, stock: st, magDrop: 0.06 };
  },
};

const partsCache = new Map();
// def (with .look and .family) -> { P, groups, muzzle, eject, hr, hl, stock, magDrop }
export function gunParts(def) {
  let out = partsCache.get(def); if (out) return out;
  const k = Kit(); const res = BUILD[def.look.fam](k, def.look);
  out = { P: k.P, groups: k.groups, ...res }; partsCache.set(def, out); return out;
}

// ---------- icon: side view of the parts (muzzle on the right) ----------
function partOutline(p, off) { // -> {kind, cx, cy, w, h, ang(deg), rx, r1, r2} in model side coords (X = -z, Y = -y)
  const x = -(p.z + off[2]), y = -(p.y + off[1]);
  if (p.t === 'b') return { kind: 'rect', cx: x, cy: y, w: p.d, h: p.h, ang: (-p.rx * 180) / Math.PI, rr: Math.min(p.w, p.h, p.d) * 0.32 };
  if (p.t === 'o') return { kind: 'rect', cx: x, cy: y, w: p.r * 2, h: (p.R + p.r) * 2, ang: 0, rr: p.r };
  if (p.ax === 'x') return { kind: 'circle', cx: x, cy: y, r: Math.max(p.r, p.r2) };
  if (p.ax === 'y') return { kind: 'rect', cx: x, cy: y, w: p.r * 2, h: p.len, ang: 0, rr: p.r * 0.6 };
  if (Math.abs(p.r - p.r2) < 1e-6) return { kind: 'rect', cx: x, cy: y, w: p.len, h: p.r * 2, ang: 0, rr: p.r * 0.4 };
  return { kind: 'trap', cx: x, cy: y, len: p.len, r1: p.r, r2: p.r2 }; // r1 = rear (left), r2 = front (right)
}
function outlineBounds(o) {
  if (o.kind === 'circle') return [o.cx - o.r, o.cy - o.r, o.cx + o.r, o.cy + o.r];
  if (o.kind === 'trap') { const m = Math.max(o.r1, o.r2); return [o.cx - o.len / 2, o.cy - m, o.cx + o.len / 2, o.cy + m]; }
  const a = (o.ang * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const hw = (o.w * c + o.h * s) / 2, hh = (o.w * s + o.h * c) / 2; return [o.cx - hw, o.cy - hh, o.cx + hw, o.cy + hh];
}
export function iconSVG(def, opts = {}) {
  const parts = gunParts(def); const accent = opts.accent || hexCss(def.look.fam === 'arc' ? def.look.glow : PAL[def.palette].acc);
  const items = [];
  for (const p of parts.P) {
    if (p.m === 'dot' || p.m === 'lens') continue;
    const off = p.g ? parts.groups[p.g] : [0, 0, 0]; const o = partOutline(p, off);
    if ((o.w ?? 1) < 0.004 && (o.h ?? 1) < 0.004) continue;
    items.push({ o, m: p.m });
  }
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const it of items) { const b = outlineBounds(it.o); x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
  const W = 128, H = 48, pad = 3; const s = Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (y1 - y0));
  const ox = (W - (x1 - x0) * s) / 2 - x0 * s, oy = (H - (y1 - y0) * s) / 2 - y0 * s;
  const f = (v) => +v.toFixed(2);
  const shape = (it) => {
    const o = it.o; const fill = it.m === 'acc' || it.m === 'glow' ? ` fill="${accent}"` : it.m === 'furn' ? ' fill-opacity=".72"' : '';
    if (o.kind === 'circle') return `<circle cx="${f(o.cx * s + ox)}" cy="${f(o.cy * s + oy)}" r="${f(o.r * s)}"${fill}/>`;
    if (o.kind === 'trap') {
      const xa = (o.cx - o.len / 2) * s + ox, xb = (o.cx + o.len / 2) * s + ox, cy = o.cy * s + oy;
      return `<path d="M${f(xa)} ${f(cy - o.r1 * s)}L${f(xb)} ${f(cy - o.r2 * s)}L${f(xb)} ${f(cy + o.r2 * s)}L${f(xa)} ${f(cy + o.r1 * s)}Z"${fill}/>`;
    }
    const w = o.w * s, h = o.h * s, cx = o.cx * s + ox, cy = o.cy * s + oy, rr = Math.min(o.rr * s, w / 2, h / 2);
    const rot = Math.abs(o.ang) > 0.01 ? ` transform="rotate(${f(o.ang)} ${f(cx)} ${f(cy)})"` : '';
    return `<rect x="${f(cx - w / 2)}" y="${f(cy - h / 2)}" width="${f(w)}" height="${f(h)}" rx="${f(rr)}"${rot}${fill}/>`;
  };
  const body = items.filter((it) => it.m !== 'acc' && it.m !== 'glow').map(shape).join('');
  const acc = opts.mono ? '' : items.filter((it) => it.m === 'acc' || it.m === 'glow').map(shape).join('');
  const accMono = opts.mono ? items.filter((it) => it.m === 'acc' || it.m === 'glow').map((it) => shape({ ...it, m: 'body' })).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><g fill="currentColor">${body}${accMono}${acc}</g></svg>`;
}

// ---------- the arsenal ----------
function lookSig(L) { return JSON.stringify(L, (k, v) => (typeof v === 'number' ? Math.round(v * 200) / 200 : v)); }
const round = (v, s = 1) => Math.round(v / s) * s;

function makeStats(fam, L, n, slotIdx, r) {
  const B = BASE[fam]; const lv = (n - 1) / 99, sc = dmgScale(n) * TIER[slotIdx];
  const h = between(r, -1, 1); // heavy (+) vs light (-)
  const d = { family: fam, level: n, slot: FAMILIES[fam].slot };
  let dmg = B.dmg, rpm = B.rpm, auto = B.auto, magR = B.mag, reload = B.reload, hip = B.hip, adsS = B.adsS, rec = { ...B.rec };
  if (fam === 'shotgun') { const K = SHOTGUN_KIND[L.kind]; dmg = K.dmg; rpm = K.rpm; auto = K.auto; magR = L.drum ? [16, 20] : K.mag; hip = K.hip; adsS = K.adsS; rec = { ...K.rec }; if (K.shells) d.shells = true; else reload = K.reload; }
  const slow = fam === 'sniper' || fam === 'arc' || (fam === 'shotgun' && L.kind === 'pump');
  dmg *= 1 + 0.2 * h; rpm *= 1 - (slow ? 0.08 : 0.16) * h;
  for (const kk in rec) rec[kk] = +(rec[kk] * (1 + 0.18 * h)).toFixed(3);
  let mag = Math.round(magR[0] + (magR[1] - magR[0]) * (0.5 - 0.5 * h + between(r, -0.25, 0.25)));
  mag = Math.max(magR[0], Math.min(magR[1], mag));
  if (!d.shells && fam !== 'revolver' && fam !== 'sniper' && fam !== 'arc') mag = Math.round(mag * (1 + 0.2 * lv));
  if (fam === 'lmg') mag = Math.round(mag / 5) * 5;
  d.dmg = Math.round(dmg * sc); d.rpm = Math.round(rpm * (1 + 0.06 * lv)); d.auto = auto; d.mag = mag;
  d.reserve = fam === 'arc' ? mag * 6 : Math.round(mag * B.resK);
  if (!d.shells) d.reload = +(reload * (1 - 0.12 * lv) * (1 + 0.08 * h)).toFixed(2);
  d.hip = +(hip * (1 - 0.1 * lv)).toFixed(4); d.adsS = +(adsS * (1 - 0.1 * lv)).toFixed(4);
  d.pen = B.pen + (n >= 50 && B.pen > 0 && fam !== 'shotgun' ? 1 : 0); d.head = B.head; d.range = Math.round(B.range * (1 + 0.15 * lv));
  if (fam === 'shotgun') { d.pellets = 7 + Math.floor(r() * 4); d.dmg = Math.round((d.dmg * 8) / d.pellets); d.range = Math.round((L.kind === 'pump' ? 18 : 15) * (1 + 0.15 * lv)); }
  if (fam === 'sniper') { d.boltAction = true; d.scope = true; d.dmg = Math.max(d.dmg, Math.ceil((zHealth(waveR(n, 4)) * 1.1) / d.head)); }
  if (fam === 'arc') { d.special = 'arc'; d.dmg = 0; d.arcDmg = Math.round(zHealth(waveR(n, 4)) * 1.5 * (1 + 0.15 * h)); }
  d.rec = rec;
  d.snd = { ...B.snd, pitch: +(B.snd.pitch * (1 - 0.08 * h) * between(r, 0.94, 1.06)).toFixed(3), body: +(B.snd.body * (1 + 0.1 * h)).toFixed(3) };
  if (fam === 'shotgun') d.snd = { crack: 1.2, body: +(1.4 * (1 + 0.1 * h)).toFixed(3), thump: 1.5, pitch: +(0.7 * between(r, 0.92, 1.08)).toFixed(3), len: 0.4, tf: 0.8 };
  d.hipPos = B.hipPos.slice(); d.adsPos = B.adsPos.slice();
  d.adsFov = B.adsFov;
  if (fam === 'sniper') d.adsFov = +between(r, 0.24, 0.33).toFixed(3);
  if (fam === 'ar' || fam === 'smg' || fam === 'lmg') { if (L.optic === 'holo' || L.optic === 'reddot') { d.adsFov = +(d.adsFov - 0.04).toFixed(3); d.adsPos[2] -= 0.02; } }
  if (fam === 'dmr' && L.optic === 'prism') d.adsFov = 0.5;
  if (fam === 'ar' && L.bullpup) d.adsPos[2] -= 0.02;
  d.moveMul = +(B.moveMul - 0.012 * h).toFixed(3);
  return d;
}

function build() {
  const plans = planLevels(); const defs = {}; const levels = [];
  const usedPrefix = {}; for (const f in FAMILIES) usedPrefix[f] = new Set();
  const prefixOrder = {}; for (const f in FAMILIES) prefixOrder[f] = shuffle(rng(hashStr('prefix-' + f)), PREFIXES.map((_, i) => i));
  const sigs = new Set(); let prevPals = [];
  for (let n = 1; n <= 100; n++) {
    const ids = []; const levelPrefix = new Set(); const pals = [];
    plans[n - 1].forEach((fam, slotIdx) => {
      const id = 'g' + String((n - 1) * 4 + slotIdx + 1).padStart(3, '0');
      let look, r, k = 0;
      do { r = rng(hashStr(id + '#' + k++)); look = makeLook(fam, r, n, slotIdx); } while (sigs.has(lookSig(look)) && k < 50);
      sigs.add(lookSig(look));
      // palette: differs from the other guns of this level and from last level's gun in the same slot
      const avoid = new Set([...pals, prevPals[slotIdx]]);
      let pal; do { pal = PALETTES[Math.floor(r() * PALETTES.length)].id; } while (avoid.has(pal));
      pals.push(pal);
      // name
      const order = prefixOrder[fam]; let pi = order.find((i) => !usedPrefix[fam].has(i) && !levelPrefix.has(PREFIXES[i][0]));
      if (pi === undefined) throw new Error('gunsmith: ran out of prefixes for ' + fam);
      usedPrefix[fam].add(pi); levelPrefix.add(PREFIXES[pi][0]);
      const mk = markOf(n); const noun = fam === 'shotgun' && look.kind === 'box' ? AUTO_SHOTGUN : FAMILIES[fam];
      const name = `${PREFIXES[pi][0]}${mk ? ' Mk' + mk : ''} ${noun.en}`;
      const nameAr = `${noun.ar} ${PREFIXES[pi][1]}${mk ? ' مارك ' + mk : ''}`;
      const st = makeStats(fam, look, n, slotIdx, r);
      const famCost = FAMILIES[fam].slot === 'side' ? round(250 + 5 * n, 10) : Math.min(2000, Math.max(500, round(FAM_COST[fam] * TIER[slotIdx] * (1 + 0.35 * (n - 1) / 99), 50)));
      const def = { name, nameAr, ...st, cost: famCost, palette: pal, look };
      const parts = gunParts(def);
      let zMin = 1e9, zMax = -1e9;
      for (const p of parts.P) { const off = p.g ? parts.groups[p.g] : [0, 0, 0]; const half = p.t === 'b' ? p.d / 2 : p.t === 'c' && p.ax === 'z' ? p.len / 2 : p.t === 'o' ? p.r : p.r; zMin = Math.min(zMin, p.z + off[2] - half); zMax = Math.max(zMax, p.z + off[2] + half); }
      def.chalk = { len: +Math.min(1.15, Math.max(0.42, (zMax - zMin) / 0.75)).toFixed(2) };
      if (parts.stock) def.chalk.stock = 1;
      if (parts.magDrop) def.chalk.mag = Math.round(Math.min(48, parts.magDrop * 280));
      defs[id] = def; ids.push(id);
    });
    levels.push(ids); prevPals = pals;
  }
  return { defs, levels };
}

export const ARSENAL = build();
export const GEN_WEAPONS = ARSENAL.defs;
// level n (1..100) -> [sidearm, primary, primary, star]
export function levelGuns(n) { n = Math.max(1, Math.min(100, Math.round(n) || 1)); return ARSENAL.levels[n - 1].slice(); }
// crate pool for level n: the level's guns, the star prize weighted highest (the sidearm rarely: you already have it)
export function crateGuns(n) { const [s, a, b, star] = levelGuns(n); return [[s, 0.35], [a, 1], [b, 1], [star, 1.6]]; }
