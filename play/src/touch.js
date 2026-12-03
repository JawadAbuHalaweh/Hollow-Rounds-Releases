// Touch controls for phones/tablets: floating move stick (left half), drag-to-look (right half),
// and action buttons. Everything goes through the same keys[] / press() / release() path as the keyboard.
import { settings, saveSettings, $ } from './util.js';

export const TOUCH = (() => {
  const q = new URLSearchParams(location.search);
  if (q.has('notouch')) return false;
  if (q.has('touch')) return true;
  const mm = (s) => matchMedia(s).matches;
  // a touchscreen laptop still has a fine pointer: keep mouse + pointer lock there
  return mm('(pointer: coarse)') || ('ontouchstart' in window && !mm('(any-pointer: fine)'));
})();

export const stick = { x: 0, z: 0 }; // analog move: x = right, z = forward, length <= 1

const ICON = {
  fire: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  ads: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/>',
  reload: '<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4v4h-4"/>',
  jump: '<path d="M5 15l7-7 7 7"/>',
  crouch: '<path d="M5 9l7 7 7-7"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  nade: '<circle cx="12" cy="14" r="6"/><path d="M10 8V5h4v3M14 5l3-2"/>',
  knife: '<path d="M4 20L16 8l3-4-4 3L3 19z"/>',
  use: '<path d="M8 12V5a1.5 1.5 0 0 1 3 0v6M11 10V4a1.5 1.5 0 0 1 3 0v6M14 10V5.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-2-4a1.5 1.5 0 0 1 2.6-1.5L8 13"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  light: '<path d="M9 3h6v5l-1 2v9a2 2 0 0 1-4 0v-9L9 8z"/><path d="M12 13v2M5 5l2 2M19 5l-2 2"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;

let api = null;
const held = new Map(); // pointerId -> release function
let lastState = {};

function hold(a, on) {
  const code = settings.keys[a];
  if (on) { if (!api.keys[code]) { api.keys[code] = true; api.press(code); } }
  else { api.keys[code] = false; api.release(code); }
}
const tap = (a) => { hold(a, true); hold(a, false); };

export function resetTouch() {
  stick.x = stick.z = 0;
  for (const off of held.values()) off();
  held.clear();
  const b = $('tStick'); if (b) b.classList.add('hidden');
}

const BUTTONS = ['fire', 'ads', 'reload', 'jump', 'crouch', 'swap', 'nade', 'knife', 'use', 'light', 'pause'];
export function initTouch(a) {
  api = a;
  if (!TOUCH) return;
  document.body.classList.add('touch');
  const root = $('touchUI');
  root.innerHTML = `<div id="tLeft"></div><div id="tRight"></div>
    <div id="tStick" class="hidden"><i></i></div>
    ${BUTTONS.map((n) => `<button class="tb" id="tb_${n}" data-t="${n}">${svg(n)}${n === 'nade' ? '<b id="tbNadeN"></b>' : ''}</button>`).join('')}`;
  applyTouchLayout();
  // no browser gestures, no emulated mouse events from touches on the game layer
  root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  const track = (el, down, move, up) => {
    el.addEventListener('pointerdown', (e) => {
      if (!api.playing()) return;
      e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
      const st = { x: e.clientX, y: e.clientY };
      down(e, st);
      const mv = (ev) => { if (ev.pointerId === e.pointerId) move(ev, st); };
      const fin = () => { el.removeEventListener('pointermove', mv); held.delete(e.pointerId); up(st); };
      const end = (ev) => { if (ev.pointerId !== e.pointerId) return; el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); fin(); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      held.set(e.pointerId, () => { el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); fin(); });
    });
  };
  const lookMove = (e, st) => { api.look(e.clientX - st.x, e.clientY - st.y); st.x = e.clientX; st.y = e.clientY; };

  // floating stick: appears where the thumb lands
  const base = $('tStick'), knob = base.firstChild, R = 56;
  track($('tLeft'), (e, st) => {
    st.ox = e.clientX; st.oy = e.clientY;
    base.style.left = st.ox + 'px'; base.style.top = st.oy + 'px'; knob.style.transform = ''; base.classList.remove('hidden');
  }, (e, st) => {
    let dx = e.clientX - st.ox, dy = e.clientY - st.oy; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const m = Math.min(d, R) / R;
    stick.x = m < 0.12 ? 0 : dx / R; stick.z = m < 0.12 ? 0 : -dy / R;
    hold('sprint', m > 0.92 && stick.z > 0.7); // stick pushed all the way forward = sprint
  }, () => { stick.x = stick.z = 0; hold('sprint', false); base.classList.add('hidden'); });

  track($('tRight'), () => {}, lookMove, () => {});

  const btn = (n, down, up = () => {}, move = () => {}) => track($('tb_' + n), (e, st) => { $('tb_' + n).classList.add('down'); down(e, st); }, move, (st) => { $('tb_' + n).classList.remove('down'); up(st); });
  btn('fire', () => hold('fire', true), () => hold('fire', false), lookMove); // drag while firing to aim
  btn('ads', () => hold('ads', !api.keys[settings.keys.ads]), () => {}, lookMove); // toggle
  btn('jump', () => hold('jump', true), () => hold('jump', false));
  btn('use', () => hold('use', true), () => hold('use', false));
  for (const n of ['reload', 'nade', 'knife', 'swap', 'light']) btn(n, () => hold(n, true), () => hold(n, false));
  btn('crouch', () => {
    if (settings.crouchToggle) tap('crouch'); // press() flips crouchHeld
    else hold('crouch', !api.keys[settings.keys.crouch]);
  });
  btn('pause', () => {}, () => api.pause());
}

// called every frame while playing; only touches the DOM when something changed
export function updateTouch(s) {
  if (!TOUCH || editing) return;
  for (const k of ['use', 'swap', 'crouch', 'ads', 'knife', 'nade', 'light', 'lightOn', 'nades']) {
    if (lastState[k] === s[k]) continue;
    lastState[k] = s[k];
    if (k === 'nades') { $('tbNadeN').textContent = s.nades; continue; }
    if (k === 'lightOn') { $('tb_light').classList.toggle('on', !!s.lightOn); continue; }
    const el = $('tb_' + k);
    if (k === 'use' || k === 'swap' || k === 'light') el.classList.toggle('hidden', !s[k]);
    else el.classList.toggle('on', !!s[k]);
  }
}

// ---------- the player's own button layout ----------
// settings.touchLayout = { fire: { x, y, s } } : centre in % of the screen and a size factor; missing = default spot
export function applyTouchLayout() {
  if (!TOUCH) return;
  for (const n of BUTTONS) {
    const el = $('tb_' + n); if (!el) continue; const L = settings.touchLayout[n];
    if (L) Object.assign(el.style, { left: L.x + '%', top: L.y + '%', right: 'auto', bottom: 'auto', translate: '-50% -50%', scale: String(L.s || 1) });
    else Object.assign(el.style, { left: '', top: '', right: '', bottom: '', translate: '', scale: '' });
  }
}
export function resetTouchLayout() { settings.touchLayout = {}; saveSettings(); applyTouchLayout(); }
let editing = false;
// drag any button where you want it, pick one and change its size; onDone runs when the player taps Done
export function startLayoutEdit(onDone) {
  if (!TOUCH || editing) return;
  editing = true; lastState = {};
  const root = $('touchUI'), bar = $('tlBar'), size = $('tlSize');
  document.body.classList.add('tlEdit'); bar.classList.remove('hidden');
  let sel = null, drag = null;
  const pick = (el) => { if (sel) sel.classList.remove('sel'); sel = el; el.classList.add('sel'); const L = settings.touchLayout[el.dataset.t]; size.value = L ? L.s || 1 : 1; };
  const place = (el, cx, cy) => {
    const r = root.getBoundingClientRect(), n = el.dataset.t, L = settings.touchLayout[n] || { s: 1 };
    L.x = Math.max(2, Math.min(98, ((cx - r.left) / r.width) * 100)); L.y = Math.max(3, Math.min(97, ((cy - r.top) / r.height) * 100));
    settings.touchLayout[n] = L; applyTouchLayout();
  };
  const down = (e) => {
    const el = e.target.closest('.tb'); e.stopPropagation(); e.preventDefault(); if (!el) return;
    pick(el); const b = el.getBoundingClientRect(); drag = { id: e.pointerId, el, dx: e.clientX - (b.left + b.width / 2), dy: e.clientY - (b.top + b.height / 2) };
    if (!settings.touchLayout[el.dataset.t]) place(el, b.left + b.width / 2, b.top + b.height / 2); // freeze it where it is first
  };
  const move = (e) => { if (!drag || e.pointerId !== drag.id) return; e.stopPropagation(); place(drag.el, e.clientX - drag.dx, e.clientY - drag.dy); };
  const up = (e) => { if (drag && e.pointerId === drag.id) { drag = null; saveSettings(); } };
  root.addEventListener('pointerdown', down, true); addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
  size.oninput = () => { if (!sel) return; const n = sel.dataset.t, b = sel.getBoundingClientRect(); if (!settings.touchLayout[n]) place(sel, b.left + b.width / 2, b.top + b.height / 2); settings.touchLayout[n].s = +size.value; applyTouchLayout(); saveSettings(); };
  $('tlUndo').onclick = () => { if (!sel) return; delete settings.touchLayout[sel.dataset.t]; applyTouchLayout(); saveSettings(); size.value = 1; };
  $('tlDone').onclick = () => {
    root.removeEventListener('pointerdown', down, true); removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true);
    if (sel) sel.classList.remove('sel'); editing = false; lastState = {};
    document.body.classList.remove('tlEdit'); bar.classList.add('hidden'); saveSettings(); if (onDone) onDone();
  };
}
