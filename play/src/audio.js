// Fully procedural sound: every effect is synthesized with WebAudio at runtime.
import { rand, settings } from './util.js';

let ctx = null, master, verbIn, noiseBuf, D;
// volume groups the player can set separately (settings.vSfx etc.)
export const AUDIO_GROUPS = ['vSfx', 'vZombie', 'vUi', 'vAmb'];
const buses = {};

const A = {};
A.ready = () => !!ctx;

A.init = () => {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 8; comp.attack.value = 0.001; comp.release.value = 0.2;
  master = ctx.createGain(); master.gain.value = settings.vol;
  master.connect(comp); comp.connect(ctx.destination);
  for (const k of AUDIO_GROUPS) { buses[k] = ctx.createGain(); buses[k].gain.value = settings[k] ?? 1; buses[k].connect(master); }
  D = buses.vSfx;
  const sr = ctx.sampleRate;
  noiseBuf = ctx.createBuffer(1, sr * 2, sr);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  // procedural reverb impulse
  const len = Math.floor(sr * 2.2);
  const ir = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.5); }
  const conv = ctx.createConvolver(); conv.buffer = ir;
  verbIn = ctx.createGain(); verbIn.gain.value = 0.4;
  verbIn.connect(conv); conv.connect(master);
  D = buses.vAmb; ambience(); D = buses.vSfx;
};
A.setVolume = (v) => { if (master) master.gain.value = v; };
A.setGroup = (k, v) => { if (buses[k]) buses[k].gain.value = v; };

const now = () => ctx.currentTime;
function env(g, t, peak, attack, decay) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}
function noise(t, o) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = o.rate || 1;
  const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass';
  const at = o.attack || 0.001;
  f.frequency.setValueAtTime(o.freq || 1000, t);
  if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + at + o.decay);
  f.Q.value = o.q ?? 1;
  const g = ctx.createGain(); env(g, t, o.gain ?? 0.5, at, o.decay);
  src.connect(f); f.connect(g); g.connect(o.dest || D);
  src.start(t, Math.random() * 1.5); src.stop(t + at + o.decay + 0.05);
}
function tone(t, o) {
  const osc = ctx.createOscillator(); osc.type = o.type || 'sine';
  const at = o.attack || 0.002;
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t + at + o.decay);
  const g = ctx.createGain(); env(g, t, o.gain ?? 0.3, at, o.decay);
  let node = osc;
  if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); node = f; }
  node.connect(g); g.connect(o.dest || D);
  osc.start(t); osc.stop(t + at + o.decay + 0.05);
}
function bus(vol, verb) {
  const g = ctx.createGain(); g.gain.value = vol; g.connect(D);
  if (verb) { const s = ctx.createGain(); s.gain.value = verb; g.connect(s); s.connect(verbIn); }
  return g;
}
function spatial(pos, vol = 1) {
  const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
  p.refDistance = 2.5; p.rolloffFactor = 1.3; p.maxDistance = 80;
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y + 1.2; p.positionZ.value = pos.z; }
  else p.setPosition(pos.x, pos.y + 1.2, pos.z);
  const g = ctx.createGain(); g.gain.value = vol; g.connect(p); p.connect(D);
  const s = ctx.createGain(); s.gain.value = 0.3; p.connect(s); s.connect(verbIn);
  return g;
}

A.listener = (pos, fwd) => {
  if (!ctx) return;
  const L = ctx.listener;
  if (L.positionX) {
    L.positionX.value = pos.x; L.positionY.value = pos.y; L.positionZ.value = pos.z;
    L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z;
    L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
  } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
};

// Layered gunshot: supersonic crack + body + low thump + mechanical click + reverb tail
A.shot = (s, up) => {
  if (!ctx) return;
  const t = now(); const r = (s.pitch || 1) * rand(0.94, 1.06) * (up ? 0.9 : 1);
  const out = bus(s.vol ?? 0.9, s.verb ?? 0.55);
  noise(t, { type: 'highpass', freq: 2200 * r, q: 0.6, gain: 0.7 * (s.crack ?? 1), decay: 0.05, dest: out });
  noise(t, { type: 'lowpass', freq: 5000 * r, freqEnd: 250, q: 0.8, gain: 0.9 * (s.body ?? 1), decay: s.len ?? 0.22, dest: out });
  tone(t, { freq: 150 * r * (s.tf ?? 1), freqEnd: 35, gain: 1.0 * (s.thump ?? 1), decay: s.tlen ?? 0.16, dest: out });
  tone(t, { type: 'square', freq: 90 * r, freqEnd: 30, gain: 0.25 * (s.thump ?? 1), decay: 0.06, lp: 400, dest: out });
  noise(t + 0.015, { type: 'bandpass', freq: 3800, q: 3, gain: 0.12, decay: 0.03, dest: out });
  if (up) tone(t, { type: 'sawtooth', freq: 1400, freqEnd: 180, gain: 0.07, decay: 0.18, dest: out });
};
A.hit = () => { if (!ctx) return; const t = now(); tone(t, { type: 'triangle', freq: 2400, freqEnd: 1800, gain: 0.12, decay: 0.04 }); noise(t, { freq: 1800, q: 2, gain: 0.1, decay: 0.03 }); };
A.head = () => { if (!ctx) return; const t = now(); tone(t, { freq: 2600, gain: 0.16, decay: 0.2 }); tone(t, { freq: 3900, gain: 0.07, decay: 0.12 }); noise(t, { freq: 1200, q: 1, gain: 0.25, decay: 0.06 }); };
A.kill = () => { if (!ctx) return; const t = now(); tone(t, { freq: 180, freqEnd: 60, gain: 0.45, decay: 0.12 }); noise(t, { type: 'lowpass', freq: 900, gain: 0.35, decay: 0.1 }); };
A.splat = (pos) => { if (!ctx) return; const t = now(); const o = spatial(pos, 1); noise(t, { type: 'lowpass', freq: 700, gain: 0.8, decay: 0.18, dest: o }); noise(t + 0.03, { freq: 400, q: 2, gain: 0.5, decay: 0.12, dest: o }); };
A.click = () => { if (!ctx) return; const t = now(); tone(t, { type: 'triangle', freq: 3000, gain: 0.15, decay: 0.02 }); noise(t, { freq: 5000, q: 4, gain: 0.15, decay: 0.02 }); };
A.magOut = () => { if (!ctx) return; const t = now(); noise(t, { freq: 2500, q: 4, gain: 0.35, decay: 0.04 }); tone(t, { type: 'triangle', freq: 900, gain: 0.08, decay: 0.05 }); };
A.magIn = () => { if (!ctx) return; const t = now(); noise(t, { freq: 1800, q: 3, gain: 0.45, decay: 0.05 }); noise(t + 0.035, { freq: 3500, q: 4, gain: 0.3, decay: 0.02 }); };
A.bolt = () => { if (!ctx) return; const t = now(); noise(t, { freq: 3000, q: 4, gain: 0.35, decay: 0.03 }); noise(t + 0.09, { freq: 2200, q: 4, gain: 0.4, decay: 0.035 }); };
A.shell = () => { if (!ctx) return; const t = now(); noise(t, { freq: 2000, q: 3, gain: 0.35, decay: 0.04 }); tone(t, { type: 'triangle', freq: 700, gain: 0.08, decay: 0.03 }); };
A.pump = () => { if (!ctx) return; const t = now(); noise(t, { freq: 1500, q: 2, gain: 0.45, decay: 0.06 }); noise(t + 0.13, { freq: 1200, q: 2, gain: 0.5, decay: 0.07 }); };
A.casing = () => { if (!ctx) return; const t = now() + rand(0.3, 0.5); tone(t, { freq: rand(3800, 4600), gain: 0.03, decay: 0.07 }); tone(t + 0.06, { freq: rand(5500, 6500), gain: 0.015, decay: 0.04 }); };
A.buy = () => { if (!ctx) return; const t = now(); tone(t, { type: 'square', freq: 880, gain: 0.12, decay: 0.1, lp: 3000 }); tone(t + 0.08, { type: 'square', freq: 1320, gain: 0.12, decay: 0.25, lp: 3000 }); };
A.deny = () => { if (!ctx) return; const t = now(); tone(t, { type: 'square', freq: 110, gain: 0.2, decay: 0.25, lp: 600 }); };
A.boardBreak = (pos) => { if (!ctx) return; const t = now(); const o = spatial(pos, 1.2); noise(t, { freq: 700, q: 1, gain: 0.8, decay: 0.25, dest: o }); noise(t, { type: 'highpass', freq: 3000, gain: 0.3, decay: 0.05, dest: o }); tone(t, { freq: 120, freqEnd: 60, gain: 0.4, decay: 0.15, dest: o }); };
A.boardPlace = (pos) => { if (!ctx) return; const t = now(); const o = spatial(pos, 1); noise(t, { type: 'lowpass', freq: 900, gain: 0.6, decay: 0.08, dest: o }); tone(t, { freq: 200, freqEnd: 120, gain: 0.3, decay: 0.08, dest: o }); noise(t + 0.15, { type: 'lowpass', freq: 1100, gain: 0.45, decay: 0.06, dest: o }); };
A.explosion = (pos) => { if (!ctx) return; const t = now(); const o = spatial(pos, 2.5); noise(t, { type: 'lowpass', freq: 3000, freqEnd: 90, gain: 1.2, decay: 1.3, dest: o }); tone(t, { freq: 70, freqEnd: 25, gain: 1.2, decay: 0.9, dest: o }); noise(t, { type: 'highpass', freq: 1500, gain: 0.6, decay: 0.12, dest: o }); };
A.zap = () => {
  if (!ctx) return; const t = now(); const out = bus(0.6, 0.5);
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  for (let i = 0; i < 20; i++) o.frequency.setValueAtTime(rand(80, 900), t + i * 0.015);
  const g = ctx.createGain(); env(g, t, 0.35, 0.002, 0.32); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.4);
  noise(t, { type: 'highpass', freq: 4000, gain: 0.5, decay: 0.25, dest: out });
  tone(t, { freq: 220, freqEnd: 40, gain: 0.6, decay: 0.2, dest: out });
};
A.knife = () => { if (!ctx) return; const t = now(); noise(t, { freq: 2500, freqEnd: 700, q: 1.5, gain: 0.3, attack: 0.04, decay: 0.12 }); };
A.knifeHit = () => { if (!ctx) return; const t = now(); noise(t, { type: 'lowpass', freq: 700, gain: 0.7, decay: 0.12 }); tone(t, { freq: 150, freqEnd: 70, gain: 0.4, decay: 0.08 }); };
A.hurt = () => { if (!ctx) return; const t = now(); tone(t, { freq: 80, freqEnd: 40, gain: 0.7, decay: 0.3 }); noise(t, { type: 'lowpass', freq: 400, gain: 0.5, decay: 0.2 }); };
A.step = (sprint) => { if (!ctx) return; const t = now(); noise(t, { type: 'lowpass', freq: rand(250, 400), gain: sprint ? 0.14 : 0.08, decay: 0.07 }); };
A.land = () => { if (!ctx) return; const t = now(); noise(t, { type: 'lowpass', freq: 250, gain: 0.3, decay: 0.12 }); };
A.heartbeat = () => { if (!ctx) return; const t = now(); tone(t, { freq: 55, gain: 0.5, decay: 0.12 }); tone(t + 0.18, { freq: 50, gain: 0.4, decay: 0.15 }); };
A.door = () => { if (!ctx) return; const t = now(); const out = bus(0.8, 0.7); noise(t, { type: 'lowpass', freq: 500, gain: 0.8, attack: 0.05, decay: 1.1, dest: out }); tone(t, { freq: 60, freqEnd: 35, gain: 0.6, decay: 0.9, dest: out }); for (let i = 0; i < 5; i++) noise(t + rand(0, 0.8), { freq: rand(500, 1200), q: 2, gain: 0.3, decay: 0.1, dest: out }); };
A.perk = () => { if (!ctx) return; const t = now(); tone(t, { type: 'triangle', freq: 300, freqEnd: 650, gain: 0.25, decay: 0.4 }); for (let i = 0; i < 3; i++) tone(t + 0.45 + i * 0.12, { freq: 180, freqEnd: 90, gain: 0.3, decay: 0.08 }); tone(t + 0.9, { type: 'square', freq: 660, gain: 0.1, decay: 0.3, lp: 2000 }); };
A.forge = () => { if (!ctx) return; const t = now(); const out = bus(0.7, 0.9); for (let i = 0; i < 4; i++) { tone(t + i * 0.22, { type: 'triangle', freq: 1200 + i * 200, gain: 0.2, decay: 0.5, dest: out }); noise(t + i * 0.22, { freq: 3000, q: 6, gain: 0.4, decay: 0.08, dest: out }); } tone(t + 0.9, { type: 'sawtooth', freq: 110, freqEnd: 440, gain: 0.25, decay: 0.8, lp: 1500, dest: out }); };
A.box = () => { if (!ctx) return; const t = now(); const notes = [523, 587, 659, 784, 880, 1047]; const out = bus(0.35, 0.8); for (let i = 0; i < 18; i++) tone(t + i * 0.19 + rand(0, 0.03), { type: 'triangle', freq: notes[(Math.random() * notes.length) | 0], gain: 0.18, decay: 0.35, dest: out }); };
A.powerSpawn = (pos) => { if (!ctx) return; const t = now(); const o = spatial(pos, 1.5); [1200, 1500, 1800, 2400].forEach((f, i) => tone(t + i * 0.07, { freq: f, gain: 0.15, decay: 0.3, dest: o })); };
A.powerGet = () => { if (!ctx) return; const t = now(); const out = bus(0.6, 0.6); [440, 554, 659, 880, 1108].forEach((f, i) => tone(t + i * 0.06, { type: 'square', freq: f, gain: 0.12, decay: 0.35, lp: 3500, dest: out })); };
A.throwNade = () => { if (!ctx) return; const t = now(); noise(t, { freq: 1500, freqEnd: 500, gain: 0.25, attack: 0.03, decay: 0.15 }); };
A.bounce = (pos) => { if (!ctx) return; const t = now(); const o = spatial(pos, 0.6); tone(t, { type: 'triangle', freq: 900, gain: 0.15, decay: 0.05, dest: o }); };
A.groan = (pos, runner) => {
  if (!ctx) return;
  const t = now(); const dur = rand(0.6, 1.3); const out = spatial(pos, runner ? 0.9 : 0.75);
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  const base = runner ? rand(150, 240) : rand(70, 120);
  o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * rand(0.65, 1.25), t + dur);
  const lfo = ctx.createOscillator(); lfo.frequency.value = rand(5, 13);
  const lg = ctx.createGain(); lg.gain.value = base * 0.07; lfo.connect(lg); lg.connect(o.frequency);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.12);
  g.gain.setValueAtTime(0.3, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  for (const [f, q] of [[rand(450, 800), 5], [rand(1000, 1500), 6]]) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; o.connect(bp); bp.connect(g); }
  g.connect(out);
  o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  noise(t, { freq: 900, q: 1, gain: 0.08, attack: 0.1, decay: dur, dest: out });
};
// boss entrance: a long, low, rumbling roar
A.roar = () => {
  if (!ctx) return; const t = now(); const out = bus(1.1, 0.9);
  for (const [f, d] of [[48, 0], [61, 3], [73, -5]]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 2.2); o.detune.value = d;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(220, t + 2.4);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + 2.7);
  }
  noise(t, { type: 'lowpass', freq: 600, freqEnd: 120, gain: 0.7, attack: 0.1, decay: 2.3, dest: out });
  tone(t, { freq: 38, freqEnd: 24, gain: 1.0, attack: 0.05, decay: 1.8, dest: out });
};
A.roundStart = () => {
  if (!ctx) return; const t = now(); const out = bus(0.5, 0.8);
  [55, 58.3, 82.4, 110, 116.5].forEach((f) => {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = rand(-8, 8);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(200, t); lp.frequency.linearRampToValueAtTime(1400, t + 1.5); lp.frequency.linearRampToValueAtTime(150, t + 4.5);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12, t + 1.2); g.gain.linearRampToValueAtTime(0.0001, t + 4.8);
    o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + 5);
  });
  tone(t, { freq: 40, gain: 0.6, attack: 0.5, decay: 3, dest: out });
};
A.roundEnd = () => { if (!ctx) return; const t = now(); const out = bus(0.4, 1.0); [587, 466, 392, 293].forEach((f, i) => { tone(t + i * 0.35, { freq: f, gain: 0.25, decay: 2.5, dest: out }); tone(t + i * 0.35, { freq: f * 2.76, gain: 0.05, decay: 1.2, dest: out }); }); };

function ambience() {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 350;
  const g = ctx.createGain(); g.gain.value = 0.05;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
  const lg = ctx.createGain(); lg.gain.value = 0.03; lfo.connect(lg); lg.connect(g.gain);
  src.connect(f); f.connect(g); g.connect(D); src.start(); lfo.start();
  const d = ctx.createOscillator(); d.frequency.value = 41;
  const dg = ctx.createGain(); dg.gain.value = 0.03; d.connect(dg); dg.connect(D); d.start();
}

// route every effect into its volume group
const GROUP_OF = {
  vZombie: ['groan', 'splat', 'boardBreak', 'boardPlace', 'roar'],
  vUi: ['hit', 'head', 'kill', 'buy', 'deny', 'perk', 'forge', 'box', 'powerSpawn', 'powerGet', 'roundStart', 'roundEnd'],
};
for (const [grp, names] of Object.entries(GROUP_OF)) for (const n of names) {
  const fn = A[n]; if (!fn) continue;
  A[n] = (...a) => { if (!ctx) return; const prev = D; D = buses[grp]; try { fn(...a); } finally { D = prev; } };
}
export const Audio = A;
