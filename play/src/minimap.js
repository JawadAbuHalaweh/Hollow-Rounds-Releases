// Minimap in the top-left corner: walls and obstacles, rooms (locked ones darker), doors, windows, you, the zombies
// and every station (wall guns, perks, crate, forge, medkit, grenades) plus power-ups, each with its own SVG icon.
// Turns with you by default (forward is up); settings.mm sets size, zoom, north-up, opacity and shape.
import { settings, G, $ } from './util.js';
import { colliders, rooms, doors, windows, props, PERKS } from './world.js';
import { TOUCH } from './touch.js';

const NS = 'http://www.w3.org/2000/svg';
const VIEW = 50; // the svg is drawn in a -50..50 box; the size setting scales the element
const RANGE = 22; // metres from the centre to the edge at zoom 1

// icons, drawn around 0,0 in svg units
export const ICONS = {
  gun: '<path d="M-5.2-1.4h8.2v-.9h1.6v.9h.8v1.1h-5.6l-1 2.7h-1.6l.6-2.7h-3z" fill="#f2c14e" stroke="#000" stroke-width=".5"/>',
  perk: '<path d="M-1.2-4.6h2.4v1.4l1.3 1.3v6h-5v-6l1.3-1.3z" stroke="#000" stroke-width=".6"/>',
  crate: '<rect x="-3.8" y="-2.8" width="7.6" height="5.6" rx=".6" fill="#2b77b5" stroke="#000" stroke-width=".6"/><text y="2" text-anchor="middle" font-size="5" font-weight="700" fill="#fff">?</text>',
  forge: '<path d="M-4.2-2h6.4c0 1.2 1 1.6 2 1.8v1H.8l1 2.4h-4.4l1-2.4H-4.2z" fill="#a24bff" stroke="#000" stroke-width=".6"/>',
  med: '<rect x="-3.6" y="-3.6" width="7.2" height="7.2" rx="1.2" fill="#f4f4f0" stroke="#000" stroke-width=".6"/><path d="M-.9-2.6h1.8v1.7h1.7V.9H.9v1.7H-.9V.9h-1.7v-1.8h1.7z" fill="#d6261c"/>',
  nade: '<circle cy=".9" r="3" fill="#6e7a3c" stroke="#000" stroke-width=".6"/><path d="M-1.1-3.6h2.2v1.6h-2.2zM1.1-3.2l2-1.2" stroke="#000" stroke-width=".6" fill="#9a9a8a"/>',
  power: '<path d="M0-4.4l1.3 2.8 3 .3-2.3 2 .7 3L0 2.2l-2.7 1.5.7-3-2.3-2 3-.3z" fill="#5dff6b" stroke="#000" stroke-width=".5"/>',
  zombie: '<circle r="1.7" fill="#ff3b30" stroke="#000" stroke-width=".5"/>',
  special: '<circle r="2.2" fill="#ff8a1e" stroke="#000" stroke-width=".5"/>',
  boss: '<path d="M0-4.2c2.6 0 4 1.7 4 3.6 0 1.3-.6 2-1.4 2.5v1.8h-5.2V1.9C-3.4 1.4-4 .7-4-.6-4-2.5-2.6-4.2 0-4.2z" fill="#ff2020" stroke="#000" stroke-width=".6"/><circle cx="-1.5" cy="-.5" r=".9" fill="#000"/><circle cx="1.5" cy="-.5" r=".9" fill="#000"/>',
};
export const PLAYER_ICON = '<path d="M0-5.2L3.6 3.8 0 1.9-3.6 3.8z" fill="#fff" stroke="#000" stroke-width=".7" stroke-linejoin="round"/>';

let root = null, svg = null, world = null, roomG = null, wallP = null, doorG = null, winG = null, iconG = null, me = null, clip = null;
const pool = []; let used = 0, built = false, roomKey = '', acc = 0, sizePx = 0;

const el = (tag, attrs = {}, parent = null) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };

export function initMinimap() {
  root = $('minimap'); if (!root) return;
  svg = el('svg', { viewBox: `${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}` }, root);
  const defs = el('defs', {}, svg);
  clip = el('clipPath', { id: 'mmClip' }, defs); el('circle', { r: VIEW - 1 }, clip);
  const view = el('g', { 'clip-path': 'url(#mmClip)' }, svg);
  el('rect', { x: -VIEW, y: -VIEW, width: VIEW * 2, height: VIEW * 2, fill: 'rgba(8,10,12,.72)' }, view);
  world = el('g', {}, view);
  roomG = el('g', {}, world);
  wallP = el('path', { fill: '#b9bcc2', 'fill-opacity': '.85' }, world);
  doorG = el('g', {}, world);
  winG = el('g', {}, world);
  iconG = el('g', {}, view);
  me = el('g', {}, view); me.innerHTML = PLAYER_ICON;
  applyMinimapSettings();
}

// size / opacity / shape / visibility from settings.mm (called when they change)
export function applyMinimapSettings() {
  if (!root) return;
  const m = settings.mm;
  sizePx = m.size || (TOUCH ? Math.round(Math.min(130, innerHeight * 0.3)) : 176);
  root.style.width = root.style.height = sizePx + 'px';
  root.style.opacity = m.opacity;
  root.classList.toggle('square', !m.round);
  root.classList.toggle('hidden', !m.show);
  clip.innerHTML = m.round ? `<circle r="${VIEW - 1}"/>` : `<rect x="${-VIEW + 1}" y="${-VIEW + 1}" width="${VIEW * 2 - 2}" height="${VIEW * 2 - 2}"/>`;
  acc = 1; // redraw on the next update
}
export const toggleMinimap = () => { settings.mm.show = !settings.mm.show; applyMinimapSettings(); };

// static layer for the level just built: obstacles (one path), rooms, doors, windows
export function buildMinimap() {
  if (!root) return;
  const doorCols = new Set(doors.map((d) => d.col));
  let d = '';
  for (const c of colliders) {
    if (doorCols.has(c)) continue;
    const w = c.maxX - c.minX, h = c.maxZ - c.minZ; if (w <= 0 || h <= 0 || w * h > 900) continue; // skip huge invisible bounds
    d += `M${c.minX.toFixed(2)} ${c.minZ.toFixed(2)}h${w.toFixed(2)}v${h.toFixed(2)}h${(-w).toFixed(2)}z`;
  }
  wallP.setAttribute('d', d);
  roomG.innerHTML = ''; for (const id in rooms) { const r = rooms[id]; el('rect', { x: r.minX, y: r.minZ, width: r.maxX - r.minX, height: r.maxZ - r.minZ, 'data-room': id }, roomG); }
  doorG.innerHTML = ''; for (const dr of doors) { const c = dr.col; el('rect', { x: c.minX, y: c.minZ, width: c.maxX - c.minX, height: c.maxZ - c.minZ, fill: '#c98a3a', stroke: '#000', 'stroke-width': '.15' }, doorG); }
  winG.innerHTML = ''; for (const w of windows) { const a = w.pos.clone().addScaledVector(w.perp, -0.8), b = w.pos.clone().addScaledVector(w.perp, 0.8); el('line', { x1: a.x, y1: a.z, x2: b.x, y2: b.z, 'stroke-width': '.5', 'stroke-linecap': 'round' }, winG); }
  roomKey = ''; built = true; acc = 1;
}

function icon(kind, x, y, color) {
  let g = pool[used];
  if (!g) { g = el('g', {}, iconG); pool.push(g); }
  if (g.dataset.k !== kind) { g.innerHTML = ICONS[kind]; g.dataset.k = kind; }
  if (kind === 'perk' && g.dataset.c !== color) { g.firstChild.setAttribute('fill', color); g.dataset.c = color; }
  g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); g.style.display = '';
  used++;
}

// per frame while playing; redraws ~15 times a second
export function updateMinimap(dt, extra) {
  if (!root || !built || !settings.mm.show) return;
  acc += dt; if (acc < 1 / 15) return; acc = 0;
  const p = G.player, yaw = p.yaw, rot = settings.mm.rotate;
  const s = VIEW / (RANGE / settings.mm.zoom); // svg units per metre
  const deg = (yaw * 180) / Math.PI;
  world.setAttribute('transform', `${rot ? `rotate(${deg.toFixed(2)})` : ''} scale(${s.toFixed(3)}) translate(${(-p.pos.x).toFixed(2)} ${(-p.pos.z).toFixed(2)})`);
  me.setAttribute('transform', rot ? '' : `rotate(${(-deg).toFixed(2)})`);
  // rooms: open ones lighter; only touch the DOM when a door opened
  let key = ''; for (const id in rooms) key += rooms[id].open ? '1' : '0';
  if (key !== roomKey) { roomKey = key; for (const r of roomG.children) r.setAttribute('fill', rooms[r.dataset.room]?.open ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.45)'); doors.forEach((dr, i) => { doorG.children[i].style.display = dr.open ? 'none' : ''; }); }
  windows.forEach((w, i) => { const c = w.count >= 4 ? '#7dff6a' : w.count >= 1 ? '#f2c14e' : '#ff3b30'; const ln = winG.children[i]; if (ln && ln.dataset.c !== c) { ln.setAttribute('stroke', c); ln.dataset.c = c; } });
  // upright icons placed in screen space
  const cs = Math.cos(yaw), sn = Math.sin(yaw), lim = VIEW + 4;
  used = 0;
  const put = (kind, x, z, color) => {
    const dx = x - p.pos.x, dz = z - p.pos.z;
    let sx = dx * s, sy = dz * s; if (rot) { const rx = sx * cs - sy * sn; sy = sx * sn + sy * cs; sx = rx; }
    if (sx < -lim || sx > lim || sy < -lim || sy > lim) return;
    icon(kind, sx, sy, color);
  };
  for (const wb of props.wallBuys) put('gun', wb.pos.x, wb.pos.z);
  for (const pk of props.perks) put('perk', pk.pos.x, pk.pos.z, PERKS[pk.id]?.color || '#fff');
  for (const sp of props.supplies) put(sp.kind, sp.pos.x, sp.pos.z);
  if (props.crate) put('crate', props.crate.pos.x, props.crate.pos.z);
  if (props.forge) put('forge', props.forge.pos.x, props.forge.pos.z);
  for (const pu of extra.powerups) put('power', pu.g.position.x, pu.g.position.z);
  for (const z of G.zombies) if (z.active && !z.dead) put(z.kind === 'boss' ? 'boss' : z.kind === 'walker' || z.kind === 'runner' ? 'zombie' : 'special', z.pos.x, z.pos.z);
  for (let i = used; i < pool.length; i++) pool[i].style.display = 'none';
}
