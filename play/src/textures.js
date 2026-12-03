// Every texture in the game is painted procedurally on a canvas at startup.
import * as THREE from 'three';
import { rand, pick } from './util.js';

function makeCanvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
export function toTex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function wrapped(s, x, y, r, fn) {
  for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
    if (x + ox + r < 0 || x + ox - r > s || y + oy + r < 0 || y + oy - r > s) continue;
    fn(x + ox, y + oy);
  }
}
function blot(g, s, n, rgb, r0, r1, a0, a1) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = rand(r0, r1), a = rand(a0, a1);
    wrapped(s, x, y, r, (px, py) => {
      const gr = g.createRadialGradient(px, py, 0, px, py, r);
      gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
}
function speck(g, s, n, cols, sz, alpha) {
  for (let i = 0; i < n; i++) { g.globalAlpha = Math.random() * alpha; g.fillStyle = pick(cols); const z = rand(sz * 0.5, sz); g.fillRect(Math.random() * s, Math.random() * s, z, z); }
  g.globalAlpha = 1;
}
function cracks(g, s, n) {
  g.strokeStyle = 'rgba(15,15,12,.55)';
  for (let k = 0; k < n; k++) {
    let x = Math.random() * s, y = Math.random() * s; g.lineWidth = rand(0.6, 1.4); g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 14; j++) { x += rand(-7, 7); y += rand(1, 9); g.lineTo(x, y); }
    g.stroke();
  }
}

export const TEX = {};
TEX.concrete = (() => { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#5e5c57'; g.fillRect(0, 0, s, s); blot(g, s, 40, '25,22,18', 10, 70, 0.1, 0.3); blot(g, s, 25, '140,135,125', 10, 50, 0.05, 0.15); speck(g, s, 26000, ['#3a3936', '#77746d', '#4b4945', '#8a877f'], 2.5, 0.7); blot(g, s, 60, '30,28,24', 3, 12, 0.15, 0.35); cracks(g, s, 10); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, s, 2); g.fillRect(0, s / 2, s, 1); return toTex(c); })();
TEX.brick = (() => {
  const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#3b3330'; g.fillRect(0, 0, s, s);
  const bh = 32, bw = 64;
  for (let r = 0; r < s / bh; r++) { const off = (r % 2) * bw / 2; for (let k = -1; k < s / bw + 1; k++) { const v = rand(-18, 18); g.fillStyle = `rgb(${110 + v},${52 + v * 0.6},${40 + v * 0.5})`; g.fillRect(k * bw + off + 2, r * bh + 2, bw - 4, bh - 4); } }
  blot(g, s, 70, '20,15,12', 10, 60, 0.15, 0.4); speck(g, s, 22000, ['#2a201c', '#8a5444', '#5a3a30'], 2, 0.6); return toTex(c);
})();
TEX.plaster = (() => {
  const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#6a6c5f'; g.fillRect(0, 0, s, s);
  blot(g, s, 30, '45,48,30', 15, 70, 0.15, 0.35); blot(g, s, 15, '150,150,130', 10, 40, 0.1, 0.2);
  for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(95,55,42,.85)'; const x = rand(0, s), y = rand(0, s); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x + rand(-22, 22), y + rand(-16, 16)); g.fill(); }
  blot(g, s, 40, '45,48,30', 15, 70, 0.1, 0.25); speck(g, s, 20000, ['#4a4c40', '#85877a'], 2, 0.6); cracks(g, s, 8); return toTex(c);
})();
TEX.tiles = (() => {
  const s = 512; const [c, g] = makeCanvas(s); const n = 4, ts = s / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = rand(-10, 10); g.fillStyle = `rgb(${74 + v},${72 + v},${66 + v})`; g.fillRect(i * ts, j * ts, ts, ts); }
  g.strokeStyle = '#26241f'; g.lineWidth = 3;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * ts, 0); g.lineTo(i * ts, s); g.stroke(); g.beginPath(); g.moveTo(0, i * ts); g.lineTo(s, i * ts); g.stroke(); }
  blot(g, s, 70, '20,16,10', 10, 60, 0.15, 0.4); speck(g, s, 16000, ['#2c2a26', '#6b6860'], 2, 0.5); cracks(g, s, 5); return toTex(c);
})();
TEX.wood = (() => {
  const s = 512; const [c, g] = makeCanvas(s); const pw = s / 4;
  for (let p = 0; p < 4; p++) {
    const v = rand(-15, 15); g.fillStyle = `rgb(${92 + v},${62 + v * 0.7},${36 + v * 0.5})`; g.fillRect(0, p * pw, s, pw);
    for (let k = 0; k < 70; k++) { g.strokeStyle = `rgba(${rand(30, 60) | 0},${rand(18, 35) | 0},10,${rand(0.1, 0.35)})`; g.lineWidth = rand(0.5, 2); const y = p * pw + rand(2, pw - 2); g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 32) g.lineTo(x, y + Math.sin(x * 0.05 + k) * rand(0, 2)); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, p * pw, s, 2);
  }
  blot(g, s, 12, '20,10,5', 5, 25, 0.2, 0.5); return toTex(c);
})();
TEX.crate = (() => {
  const s = 512; const [c, g] = makeCanvas(s); g.drawImage(TEX.wood.image, 0, 0);
  g.strokeStyle = '#2d1c0e'; g.lineWidth = 40; g.strokeRect(20, 20, s - 40, s - 40);
  g.lineWidth = 34; g.beginPath(); g.moveTo(20, 20); g.lineTo(s - 20, s - 20); g.stroke();
  g.strokeStyle = 'rgba(160,120,70,.35)'; g.lineWidth = 3; g.strokeRect(42, 42, s - 84, s - 84);
  g.fillStyle = '#1a140e'; for (const [x, y] of [[20, 20], [s - 20, 20], [20, s - 20], [s - 20, s - 20]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
  return toTex(c);
})();
TEX.dirt = (() => { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#25211b'; g.fillRect(0, 0, s, s); blot(g, s, 50, '10,8,5', 10, 50, 0.2, 0.5); blot(g, s, 30, '45,52,28', 8, 40, 0.15, 0.35); speck(g, s, 30000, ['#15120e', '#3d362b', '#2f3a22'], 2.5, 0.8); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rand(50, 90) | 0},${rand(45, 80) | 0},${rand(35, 60) | 0},.8)`; g.beginPath(); g.ellipse(rand(0, s), rand(0, s), rand(1.5, 5), rand(1, 3.5), rand(0, 3), 0, 7); g.fill(); } return toTex(c); })();
TEX.metal = (() => {
  const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#3d4044'; g.fillRect(0, 0, s, s); blot(g, s, 25, '95,45,18', 8, 45, 0.2, 0.55);
  g.strokeStyle = 'rgba(200,200,200,.12)'; for (let i = 0; i < 60; i++) { g.lineWidth = rand(0.5, 1.2); const x = rand(0, s), y = rand(0, s); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-30, 30), y + rand(-6, 6)); g.stroke(); }
  blot(g, s, 30, '95,45,18', 4, 16, 0.25, 0.6); speck(g, s, 12000, ['#2a2c2f', '#55595e'], 2, 0.5); return toTex(c);
})();
// ---- extra surfaces for the level themes: painted the first time a level asks for them (see tex()) ----
const GEN = {
  asphalt() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#2b2c2e'; g.fillRect(0, 0, s, s); blot(g, s, 40, '12,12,13', 12, 70, 0.15, 0.4); blot(g, s, 25, '80,80,78', 10, 50, 0.05, 0.14); speck(g, s, 34000, ['#17181a', '#4a4b4d', '#383a3c', '#6a6a68'], 2.2, 0.75); cracks(g, s, 14); blot(g, s, 8, '5,5,6', 20, 60, 0.3, 0.55); return toTex(c); },
  sand() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#8f7650'; g.fillRect(0, 0, s, s); blot(g, s, 40, '60,45,25', 15, 80, 0.1, 0.28); blot(g, s, 30, '190,165,120', 12, 60, 0.08, 0.2);
    g.strokeStyle = 'rgba(50,38,22,.16)'; for (let y = 0; y < s; y += 9) { g.lineWidth = rand(1, 2.5); g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin(x * 0.045 + y) * 3); g.stroke(); }
    speck(g, s, 26000, ['#6b5636', '#b59a6a', '#7d6844'], 2, 0.55); return toTex(c); },
  snow() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#b9c4d2'; g.fillRect(0, 0, s, s); blot(g, s, 40, '120,140,170', 20, 90, 0.08, 0.22); blot(g, s, 40, '235,240,248', 12, 60, 0.1, 0.3); speck(g, s, 9000, ['#e8eef6', '#93a2b8'], 2, 0.4); blot(g, s, 14, '70,70,70', 4, 14, 0.1, 0.3); return toTex(c); },
  grass() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#263019'; g.fillRect(0, 0, s, s); blot(g, s, 40, '20,16,10', 12, 70, 0.2, 0.5); blot(g, s, 40, '60,78,34', 10, 50, 0.1, 0.3);
    for (let i = 0; i < 5200; i++) { const x = rand(0, s), y = rand(0, s); g.strokeStyle = 'rgba(' + (rand(35, 80) | 0) + ',' + (rand(55, 100) | 0) + ',' + (rand(20, 45) | 0) + ',' + rand(0.3, 0.8) + ')'; g.lineWidth = rand(0.8, 1.8); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-4, 4), y - rand(3, 9)); g.stroke(); }
    speck(g, s, 9000, ['#161a0e', '#3d4a26'], 2, 0.6); return toTex(c); },
  lino() { const s = 512; const [c, g] = makeCanvas(s); const n = 4, ts = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = rand(-6, 6), a = (i + j) % 2; g.fillStyle = 'rgb(' + ((a ? 118 : 96) + v) + ',' + ((a ? 128 : 104) + v) + ',' + ((a ? 118 : 98) + v) + ')'; g.fillRect(i * ts, j * ts, ts, ts); }
    g.strokeStyle = 'rgba(30,34,30,.7)'; g.lineWidth = 2; for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * ts, 0); g.lineTo(i * ts, s); g.stroke(); g.beginPath(); g.moveTo(0, i * ts); g.lineTo(s, i * ts); g.stroke(); }
    blot(g, s, 50, '30,28,18', 10, 60, 0.12, 0.35); blot(g, s, 6, '70,8,6', 15, 50, 0.3, 0.6); speck(g, s, 12000, ['#4a5048', '#9aa39a'], 2, 0.4);
    g.strokeStyle = 'rgba(20,20,18,.25)'; for (let i = 0; i < 40; i++) { g.lineWidth = rand(1, 3); const x = rand(0, s), y = rand(0, s); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-70, 70), y + rand(-12, 12)); g.stroke(); } return toTex(c); },
  whiteTile() { const s = 512; const [c, g] = makeCanvas(s); const n = 8, ts = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = rand(-9, 9); g.fillStyle = 'rgb(' + (158 + v) + ',' + (164 + v) + ',' + (156 + v) + ')'; g.fillRect(i * ts + 2, j * ts + 2, ts - 4, ts - 4); if (Math.random() < 0.05) { g.fillStyle = 'rgba(40,40,36,.55)'; g.fillRect(i * ts + 2, j * ts + 2, ts - 4, ts - 4); } }
    g.fillStyle = 'rgba(0,0,0,0)'; blot(g, s, 50, '50,48,30', 10, 60, 0.12, 0.35);
    for (let i = 0; i < 16; i++) { const x = rand(0, s), y = rand(0, s * 0.6), l = rand(40, 200); const gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(85,45,20,.5)'); gr.addColorStop(1, 'rgba(85,45,20,0)'); g.fillStyle = gr; g.fillRect(x, y, rand(3, 9), l); }
    speck(g, s, 9000, ['#70746c', '#c6cbc2'], 2, 0.35); const t = toTex(c); const d = g.getImageData(0, 0, 1, 1); void d; return t; },
  wallpaper() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#5e4f40'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 64) { g.fillStyle = 'rgba(35,26,18,.35)'; g.fillRect(x, 0, 20, s); g.fillStyle = 'rgba(150,120,80,.18)'; g.fillRect(x + 30, 0, 3, s); }
    for (let x = 42; x < s; x += 64) for (let y = 24; y < s; y += 56) { g.fillStyle = 'rgba(140,105,62,.5)'; g.beginPath(); g.ellipse(x, y, 7, 12, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(50,36,24,.6)'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    blot(g, s, 40, '25,20,12', 15, 80, 0.15, 0.4);
    for (let i = 0; i < 7; i++) { g.fillStyle = 'rgba(112,110,98,.9)'; const x = rand(0, s), y = rand(0, s); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x + rand(-30, 30), y + rand(-40, 40)); g.fill(); }
    speck(g, s, 14000, ['#3a3026', '#85715a'], 2, 0.4); return toTex(c); },
  stone() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#26272a'; g.fillRect(0, 0, s, s); const rh = 64;
    for (let r = 0; r < s / rh; r++) { let x = -rand(0, 60); while (x < s) { const w = rand(60, 140), v = rand(-16, 16); g.fillStyle = 'rgb(' + (92 + v) + ',' + (92 + v) + ',' + (88 + v) + ')'; g.beginPath(); g.roundRect(x + 3, r * rh + 3, w - 6, rh - 6, 7); g.fill(); if (x + w > s) { g.beginPath(); g.roundRect(x - s + 3, r * rh + 3, w - 6, rh - 6, 7); g.fill(); } x += w; } }
    blot(g, s, 60, '20,22,18', 10, 60, 0.15, 0.4); blot(g, s, 30, '50,70,40', 8, 40, 0.1, 0.3); speck(g, s, 24000, ['#3c3d3c', '#8f8f8a', '#55564f'], 2.2, 0.6); cracks(g, s, 8); return toTex(c); },
  corrugated() { const s = 512; const [c, g] = makeCanvas(s);
    for (let x = 0; x < s; x += 32) { const gr = g.createLinearGradient(x, 0, x + 32, 0); gr.addColorStop(0, '#2c3034'); gr.addColorStop(0.5, '#6a7076'); gr.addColorStop(1, '#2c3034'); g.fillStyle = gr; g.fillRect(x, 0, 32, s); }
    blot(g, s, 45, '105,48,18', 10, 60, 0.2, 0.6); blot(g, s, 30, '20,20,20', 10, 50, 0.15, 0.4);
    for (let i = 0; i < 20; i++) { const x = rand(0, s), y = rand(0, s * 0.7), l = rand(60, 220); const gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(110,50,18,.55)'); gr.addColorStop(1, 'rgba(110,50,18,0)'); g.fillStyle = gr; g.fillRect(x, y, rand(4, 12), l); }
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, s / 2 - 2, s, 3); speck(g, s, 9000, ['#22262a', '#868c92'], 2, 0.4); return toTex(c); },
  logs() { const s = 512; const [c, g] = makeCanvas(s); const lh = s / 4;
    for (let p = 0; p < 4; p++) { const gr = g.createLinearGradient(0, p * lh, 0, (p + 1) * lh); const v = rand(-10, 10); gr.addColorStop(0, '#1c130b'); gr.addColorStop(0.35, 'rgb(' + (104 + v) + ',' + (72 + v) + ',' + (42 + v) + ')'); gr.addColorStop(0.7, 'rgb(' + (74 + v) + ',' + (50 + v) + ',' + (28 + v) + ')'); gr.addColorStop(1, '#140d07'); g.fillStyle = gr; g.fillRect(0, p * lh, s, lh);
      for (let k = 0; k < 60; k++) { g.strokeStyle = 'rgba(30,18,8,' + rand(0.1, 0.4) + ')'; g.lineWidth = rand(0.5, 2); const y = p * lh + rand(8, lh - 8); g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= s; x += 32) g.lineTo(x, y + Math.sin(x * 0.04 + k) * rand(0, 2.5)); g.stroke(); }
      for (let k = 0; k < 2; k++) { g.fillStyle = 'rgba(25,14,6,.7)'; g.beginPath(); g.ellipse(rand(0, s), p * lh + rand(30, lh - 30), rand(5, 11), rand(3, 7), 0, 0, 7); g.fill(); } }
    blot(g, s, 20, '15,10,5', 8, 40, 0.15, 0.4); return toTex(c); },
  planks() { const s = 512; const [c, g] = makeCanvas(s); const pw = s / 6;
    for (let p = 0; p < 6; p++) { const v = rand(-14, 14); g.fillStyle = 'rgb(' + (88 + v) + ',' + (74 + v) + ',' + (58 + v) + ')'; g.fillRect(p * pw, 0, pw, s);
      for (let k = 0; k < 50; k++) { g.strokeStyle = 'rgba(30,22,14,' + rand(0.1, 0.35) + ')'; g.lineWidth = rand(0.5, 2); const x = p * pw + rand(3, pw - 3); g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= s; y += 32) g.lineTo(x + Math.sin(y * 0.05 + k) * rand(0, 2), y); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(p * pw, 0, 3, s); g.fillStyle = '#16120e'; for (const y of [40, s / 2 + 30, s - 50]) { g.beginPath(); g.arc(p * pw + pw / 2, y + rand(-6, 6), 3, 0, 7); g.fill(); } }
    blot(g, s, 30, '20,16,10', 10, 60, 0.15, 0.4); blot(g, s, 20, '140,140,130', 8, 40, 0.05, 0.15); return toTex(c); },
  sandbag() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#7b6c4c'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 4) { g.fillStyle = 'rgba(40,32,18,' + rand(0.1, 0.25) + ')'; g.fillRect(0, y, s, 2); } for (let x = 0; x < s; x += 4) { g.fillStyle = 'rgba(170,150,105,' + rand(0.06, 0.16) + ')'; g.fillRect(x, 0, 2, s); }
    blot(g, s, 40, '35,28,16', 12, 70, 0.15, 0.4); speck(g, s, 12000, ['#4f4430', '#a08d64'], 2, 0.4); return toTex(c); },
  // ---- per-level ground / wall variants ----
  mud() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#2a2219'; g.fillRect(0, 0, s, s); blot(g, s, 50, '14,10,6', 15, 80, 0.2, 0.5); blot(g, s, 30, '70,58,40', 10, 50, 0.1, 0.25); blot(g, s, 18, '8,10,12', 10, 40, 0.3, 0.6);
    g.strokeStyle = 'rgba(15,10,6,.35)'; for (let i = 0; i < 40; i++) { g.lineWidth = rand(2, 5); const x = rand(0, s), y = rand(0, s); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rand(-40, 40), y + rand(-10, 10), x + rand(-80, 80), y + rand(-20, 20)); g.stroke(); }
    speck(g, s, 20000, ['#1a140e', '#4a3c2a', '#33291c'], 2.5, 0.7); return toTex(c); },
  gravel() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#4a4843'; g.fillRect(0, 0, s, s); blot(g, s, 30, '20,20,18', 12, 60, 0.15, 0.35);
    for (let i = 0; i < 5200; i++) { const v = rand(-35, 35) | 0; g.fillStyle = `rgb(${95 + v},${92 + v},${86 + v})`; g.beginPath(); g.ellipse(rand(0, s), rand(0, s), rand(1.2, 4), rand(1, 3), rand(0, 3), 0, 7); g.fill(); }
    speck(g, s, 12000, ['#2a2a28', '#7a7870'], 2, 0.6); return toTex(c); },
  leafLitter() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#2c2216'; g.fillRect(0, 0, s, s); blot(g, s, 40, '12,9,5', 12, 60, 0.2, 0.45);
    for (let i = 0; i < 2600; i++) { const x = rand(0, s), y = rand(0, s); g.fillStyle = pick(['rgba(120,60,20,.85)', 'rgba(150,90,30,.85)', 'rgba(90,40,18,.85)', 'rgba(110,100,40,.8)', 'rgba(70,45,25,.9)']); g.save(); g.translate(x, y); g.rotate(rand(0, 6.3)); g.beginPath(); g.ellipse(0, 0, rand(3, 7), rand(1.5, 3.5), 0, 0, 7); g.fill(); g.restore(); }
    speck(g, s, 8000, ['#1a120a', '#5a4020'], 2, 0.5); return toTex(c); },
  ice() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#7d93a8'; g.fillRect(0, 0, s, s); blot(g, s, 40, '40,60,85', 20, 90, 0.15, 0.35); blot(g, s, 30, '200,220,235', 12, 60, 0.1, 0.3);
    g.strokeStyle = 'rgba(230,240,250,.45)'; for (let k = 0; k < 26; k++) { let x = rand(0, s), y = rand(0, s); g.lineWidth = rand(0.5, 1.6); g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 10; j++) { x += rand(-18, 18); y += rand(-18, 18); g.lineTo(x, y); } g.stroke(); }
    speck(g, s, 6000, ['#e8f0f8', '#50687e'], 2, 0.35); return toTex(c); },
  charred() { const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#1e1b19'; g.fillRect(0, 0, s, s); const pw = s / 6;
    for (let p = 0; p < 6; p++) { const v = rand(-8, 8); g.fillStyle = `rgb(${34 + v},${30 + v},${27 + v})`; g.fillRect(p * pw, 0, pw - 3, s); for (let y = 0; y < s; y += rand(10, 24)) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(p * pw, y, pw - 3, rand(1, 3)); } }
    blot(g, s, 30, '120,60,30', 6, 30, 0.08, 0.2); blot(g, s, 40, '5,4,3', 15, 70, 0.3, 0.6); speck(g, s, 14000, ['#0a0908', '#4a4440', '#2a1a12'], 2, 0.6); return toTex(c); },
  // rows of windows for far-away buildings: most dark, a few lit
  windowsLit() { const s = 256; const [c, g] = makeCanvas(s); g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const lit = Math.random() < 0.16; g.fillStyle = lit ? pick(['#ffcf7a', '#ffe2a8', '#bfe0ff']) : '#06080b'; g.fillRect(i * 32 + 8, j * 32 + 7, 16, 19); } return toTex(c); },
  facade() { const s = 256; const [c, g] = makeCanvas(s); g.fillStyle = '#23211f'; g.fillRect(0, 0, s, s); blot(g, s, 20, '10,10,10', 10, 60, 0.2, 0.5); speck(g, s, 5000, ['#151413', '#34312d'], 2, 0.6);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = '#0a0b0d'; g.fillRect(i * 32 + 8, j * 32 + 7, 16, 19); } return toTex(c); },
};
export function tex(name) { if (!TEX[name]) { if (!GEN[name]) throw new Error('no texture ' + name); TEX[name] = GEN[name](); } return TEX[name]; }
// Tangent-space normal map from a texture's brightness (dark = recessed): cheap surface relief.
export function normalTex(src, strength = 2.5, repeat = true) {
  const w = src.width, h = src.height; const d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const L = new Float32Array(w * h); for (let i = 0; i < w * h; i++) L[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const [c, g] = makeCanvas(w, h); const img = g.createImageData(w, h); const o = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = (xx, yy) => L[((yy + h) % h) * w + ((xx + w) % w)];
    const nx = -(at(x + 1, y) - at(x - 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength;
    const k = 1 / Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    o[i] = (nx * k * 0.5 + 0.5) * 255; o[i + 1] = (ny * k * 0.5 + 0.5) * 255; o[i + 2] = (k * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function veins(g, s, n, rgb, a) {
  for (let k = 0; k < n; k++) {
    let x = Math.random() * s, y = Math.random() * s, ang = rand(0, 6.28); g.strokeStyle = `rgba(${rgb},${a})`;
    g.lineWidth = rand(0.8, 2.2); g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 18; j++) { ang += rand(-0.6, 0.6); x += Math.cos(ang) * 7; y += Math.sin(ang) * 7; g.lineTo(x, y); if (Math.random() < 0.12) { g.stroke(); g.lineWidth *= 0.7; g.beginPath(); g.moveTo(x, y); } }
    g.stroke();
  }
}
// zombie skin: pale, mottled, bruised, veined (tinted per zombie by material colour)
TEX.skin = (() => {
  const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#d4d3c8'; g.fillRect(0, 0, s, s);
  blot(g, s, 90, '70,62,60', 15, 80, 0.12, 0.3); blot(g, s, 40, '105,55,85', 10, 45, 0.15, 0.35); blot(g, s, 30, '200,200,170', 10, 50, 0.1, 0.25);
  veins(g, s, 40, '70,35,60', 0.35);
  for (let i = 0; i < 26; i++) { const x = rand(0, s), y = rand(0, s), r = rand(3, 14); wrapped(s, x, y, r * 2, (px, py) => { const gr = g.createRadialGradient(px, py, 0, px, py, r * 1.8); gr.addColorStop(0, 'rgba(70,8,6,.95)'); gr.addColorStop(0.5, 'rgba(120,30,20,.7)'); gr.addColorStop(1, 'rgba(140,90,60,0)'); g.fillStyle = gr; g.fillRect(px - r * 2, py - r * 2, r * 4, r * 4); }); }
  blot(g, s, 30, '40,32,22', 10, 60, 0.15, 0.35); speck(g, s, 20000, ['#9a978a', '#e2e0d4', '#6e6458'], 2, 0.35);
  return toTex(c);
})();
TEX.skinN = normalTex(TEX.skin.image, 1.6);
// torn, filthy, bloodied cloth (tinted per zombie)
function clothTex(seed) {
  const s = 512; const [c, g] = makeCanvas(s); g.fillStyle = '#c4c2b8'; g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 3) { g.fillStyle = `rgba(0,0,0,${rand(0.03, 0.08)})`; g.fillRect(0, y, s, 1); }
  for (let x = 0; x < s; x += 3) { g.fillStyle = `rgba(255,255,255,${rand(0.02, 0.06)})`; g.fillRect(x, 0, 1, s); }
  for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = rand(2, 6); const x = rand(0, s), y = rand(0, s); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rand(-60, 60), y + rand(20, 60), x + rand(-40, 40), y + rand(60, 140)); g.stroke(); }
  blot(g, s, 70, '45,38,28', 15, 90, 0.15, 0.45);
  for (let i = 0; i < 4 + seed * 3; i++) { const x = rand(0, s), y = rand(0, s); blot2(g, x, y, rand(20, 70), '95,8,6'); }
  for (let i = 0; i < 5 + seed * 2; i++) { g.fillStyle = 'rgba(25,14,12,.92)'; const x = rand(0, s), y = rand(0, s); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 10; k++) g.lineTo(x + rand(-30, 30), y + rand(-24, 24)); g.fill(); }
  speck(g, s, 14000, ['#7a786e', '#e0ded2', '#3a342c'], 2, 0.3);
  return toTex(c);
}
function blot2(g, x, y, r, rgb) { for (let k = 0; k < 12; k++) { const px = x + rand(-r, r) * 0.6, py = y + rand(-r, r) * 0.6 + k * 2, rr = rand(r * 0.2, r * 0.6); const gr = g.createRadialGradient(px, py, 0, px, py, rr); gr.addColorStop(0, `rgba(${rgb},.75)`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(px - rr, py - rr, rr * 2, rr * 2); } }
TEX.cloth = [clothTex(0), clothTex(1), clothTex(2)];
TEX.clothN = normalTex(TEX.cloth[0].image, 2.2);
// patchy hair (alpha mask)
TEX.hair = (() => {
  const s = 256; const [c, g] = makeCanvas(s); g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
  blot(g, s, 40, '255,255,255', 15, 60, 0.5, 0.9);
  g.strokeStyle = 'rgba(255,255,255,.5)'; for (let i = 0; i < 900; i++) { const x = rand(0, s), y = rand(0, s); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-3, 3), y + rand(4, 12)); g.stroke(); }
  return toTex(c);
})();
// fine noise for micro roughness variation on metal / polymer
TEX.grain = (() => { const s = 256; const [c, g] = makeCanvas(s); g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, s, s); blot(g, s, 30, '60,60,60', 8, 40, 0.2, 0.5); blot(g, s, 20, '220,220,220', 6, 30, 0.2, 0.4); speck(g, s, 9000, ['#555', '#ddd'], 1.5, 0.4); const t = toTex(c); t.colorSpace = THREE.NoColorSpace; return t; })();
TEX.grainN = normalTex(TEX.grain.image, 0.8);
TEX.glow = (() => { const [c, g] = makeCanvas(64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return toTex(c, false); })();
TEX.flash = (() => {
  const s = 128; const [c, g] = makeCanvas(s);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.2, 'rgba(255,220,120,.9)'); gr.addColorStop(0.5, 'rgba(255,140,40,.35)'); gr.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rand(-0.2, 0.2); g.save(); g.translate(64, 64); g.rotate(a);
    const l = rand(40, 62); const gg = g.createLinearGradient(0, 0, l, 0); gg.addColorStop(0, 'rgba(255,230,160,.9)'); gg.addColorStop(1, 'rgba(255,120,0,0)');
    g.fillStyle = gg; g.beginPath(); g.moveTo(0, -5); g.lineTo(l, 0); g.lineTo(0, 5); g.fill(); g.restore();
  }
  return toTex(c, false);
})();
// a single leaf (alpha) for ground litter
TEX.leaf = (() => { const [c, g] = makeCanvas(64); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(32, 4); g.quadraticCurveTo(58, 26, 32, 60); g.quadraticCurveTo(6, 26, 32, 4); g.fill(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 8); g.lineTo(32, 58); g.stroke(); return toTex(c, false); })();
// soft round puddle edge (alpha)
// a hanging vine strip (alpha), tinted by the material colour
TEX.vine = (() => { const [cv, g] = makeCanvas(64, 256); for (let k = 0; k < 3; k++) { let x = rand(14, 50); const end = rand(120, 256), pts = []; for (let y = 0; y <= end; y += 14) { x = Math.max(8, Math.min(56, x + rand(-5, 5))); pts.push([x, y]); } g.strokeStyle = '#c8c8c8'; g.lineWidth = 2; g.beginPath(); pts.forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke(); for (const [px, py] of pts) for (const sd of [-1, 1]) { const v = (215 + rand(-35, 35)) | 0; g.fillStyle = 'rgb(' + v + ',' + Math.min(255, v + 20) + ',' + v + ')'; g.beginPath(); g.ellipse(px + sd * 6, py + 4, 6, 3.5, sd * 0.6, 0, 7); g.fill(); } } return toTex(cv, false); })();
TEX.puddle = (() => { const [c, g] = makeCanvas(128); for (let i = 0; i < 7; i++) { const x = 64 + rand(-22, 22), y = 64 + rand(-22, 22), r = rand(22, 40); const gr = g.createRadialGradient(x, y, r * 0.55, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); } return toTex(c, false); })();
TEX.hole = (() => { const [c, g] = makeCanvas(64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.25, 'rgba(10,8,6,.95)'); gr.addColorStop(0.45, 'rgba(40,35,30,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return toTex(c, false); })();
TEX.scorch = (() => { const [c, g] = makeCanvas(128); blot(g, 0, 0, '', 0, 0, 0, 0); for (let i = 0; i < 14; i++) { const x = 64 + rand(-25, 25), y = 64 + rand(-25, 25), r = rand(20, 50); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(5,4,3,.55)'); gr.addColorStop(1, 'rgba(5,4,3,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); } return toTex(c, false); })();
TEX.blood = (() => {
  const [c, g] = makeCanvas(128);
  for (let i = 0; i < 18; i++) { const x = 64 + rand(-30, 30), y = 64 + rand(-30, 30), r = rand(4, 22); g.fillStyle = `rgba(${rand(70, 110) | 0},4,4,${rand(0.6, 0.95)})`; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  for (let i = 0; i < 12; i++) { const a = rand(0, 6.28), d = rand(30, 58); g.fillStyle = 'rgba(90,4,4,.8)'; g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rand(1.5, 4), 0, 6.28); g.fill(); }
  return toTex(c, false);
})();

export function labelTex(lines, color, w = 256, h = 384) {
  const [c, g] = makeCanvas(w, h);
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, color); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.font = `bold ${l.size || 40}px Georgia`; g.fillText(l.text, w / 2, l.y); });
  return toTex(c, false);
}
export function chalkTex(d) {
  const [c, g] = makeCanvas(512, 256);
  const L = d.chalk || { len: 0.8, stock: 1, mag: 30 };
  g.strokeStyle = 'rgba(235,235,225,.85)'; g.lineCap = 'round'; g.lineJoin = 'round';
  const sk = (pts) => { for (let pass = 0; pass < 3; pass++) { g.lineWidth = rand(2, 4); g.globalAlpha = rand(0.35, 0.7); g.beginPath(); pts.forEach((p, i) => { const x = p[0] + rand(-2, 2), y = p[1] + rand(-2, 2); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.stroke(); } g.globalAlpha = 1; };
  const cx = 256, y = 100, half = 200 * L.len, x0 = cx - half, x1 = cx + half;
  sk([[x0 + 40, y - 14], [x1 - 60, y - 14], [x1 - 60, y - 6], [x1, y - 6], [x1, y + 2], [x1 - 60, y + 2], [x1 - 60, y + 14], [x0 + 120, y + 14], [x0 + 110, y + 50], [x0 + 90, y + 50], [x0 + 95, y + 14], [x0 + 40, y + 14]]);
  if (L.stock) sk([[x0 + 40, y - 12], [x0 - 10, y - 4], [x0 - 10, y + 30], [x0 + 40, y + 14]]);
  if (L.mag) sk([[cx - 20, y + 14], [cx + 10, y + 14], [cx + 6, y + 14 + L.mag], [cx - 24, y + 14 + L.mag]]);
  g.font = 'bold 30px Georgia'; g.textAlign = 'center'; g.fillStyle = 'rgba(235,235,225,.9)';
  g.fillText(String(d.name ?? '').toUpperCase(), 256, 200); if (d.cost != null) { g.font = 'bold 28px Georgia'; g.fillText(String(d.cost), 256, 236); }
  return toTex(c, false);
}
export function badgeTex(text, color) {
  const [c, g] = makeCanvas(128);
  const gr = g.createRadialGradient(64, 64, 8, 64, 64, 62); gr.addColorStop(0, color); gr.addColorStop(0.55, 'rgba(0,0,0,.65)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.strokeStyle = color; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 28px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 66);
  return toTex(c, false);
}
