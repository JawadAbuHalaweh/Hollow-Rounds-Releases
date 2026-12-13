import * as THREE from 'three';

export const V3 = THREE.Vector3;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (a) => a[(Math.random() * a.length) | 0];
export const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
export const smooth = (t) => t * t * (3 - 2 * t);
export const DEG = Math.PI / 180;
export const $ = (id) => document.getElementById(id);

export const settings = { sens: 1, vol: 0.8, fov: 80, lang: 'ar', vSfx: 1, vZombie: 1, vUi: 0.9, vAmb: 0.8, crouchToggle: false, keys: {} };
try { Object.assign(settings, JSON.parse(localStorage.getItem('hollow_settings') || '{}')); } catch (e) { /* storage blocked */ }
// every rebindable action and its default key (mouse buttons are 'Mouse0' / 'Mouse2')
export const KEY_DEFAULTS = { fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', crouch: 'KeyC', jump: 'Space',
  fire: 'Mouse0', ads: 'Mouse2', reload: 'KeyR', use: 'KeyF', knife: 'KeyV', nade: 'KeyG', swap: 'KeyQ', light: 'KeyL', map: 'KeyM' };
settings.keys = { ...KEY_DEFAULTS, ...(settings.keys || {}) };
// minimap look (size 0 = automatic: smaller on phones) and the player's own touch-button layout
export const MM_DEFAULTS = { show: true, size: 0, zoom: 1, rotate: true, opacity: 0.9, round: true };
settings.mm = { ...MM_DEFAULTS, ...(settings.mm || {}) };
if (!settings.touchLayout || typeof settings.touchLayout !== 'object') settings.touchLayout = {};
export function saveSettings() { try { localStorage.setItem('hollow_settings', JSON.stringify(settings)); } catch (e) { /* ignore */ } }

export const DEBUG = new URLSearchParams(location.search).has('debug');

// Shared game context, filled in by main.js so modules can call each other without circular imports.
export const G = {
  time: 0,
  state: 'menu',
  player: null,
  zombies: [],
  hooks: {}, // damagePlayer, onZombieKilled, addPoints, hitmarker ...
};

// semi-implicit spring for Vector3 x with velocity v
export function springStep(x, v, k, c, dt) {
  v.x += (-k * x.x - c * v.x) * dt; v.y += (-k * x.y - c * v.y) * dt; v.z += (-k * x.z - c * v.z) * dt;
  x.x += v.x * dt; x.y += v.y * dt; x.z += v.z * dt;
}

// Seeded random numbers: a level must be built the same way every time it is loaded.
let _seed = 1;
export const srand = {
  seed(n) { _seed = (n >>> 0) || 1; },
  next() { _seed = (_seed + 0x6D2B79F5) | 0; let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; },
  f(a, b) { return a + this.next() * (b - a); },
  i(a, b) { return Math.floor(this.f(a, b + 1)); },
  pick(arr) { return arr[(this.next() * arr.length) | 0]; },
  chance(p) { return this.next() < p; },
  shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = (this.next() * (i + 1)) | 0; [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; },
};
