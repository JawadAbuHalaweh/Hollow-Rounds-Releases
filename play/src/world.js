// Renderer, scenes, the map (built from boxes), collision and zombie navigation.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { V3, rand, clamp, settings } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEX, tex, labelTex, chalkTex, normalTex } from './textures.js';

// ---------- renderer & scenes ----------
export const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); // the real value comes from the graphics quality (applyTier)
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.autoClear = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const FOGC = 0x0a0c12;
export const scene = new THREE.Scene();
scene.background = new THREE.Color(FOGC);
scene.fog = new THREE.FogExp2(FOGC, 0.042);
export const camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.05, 300);
camera.rotation.order = 'YXZ';
scene.add(camera);

// The weapon is drawn in its own scene on top, so it never clips into walls.
export const vmScene = new THREE.Scene();
export const vmCamera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, 0.01, 20);
const pmrem = new THREE.PMREMGenerator(renderer);
vmScene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const vmHemi = new THREE.HemisphereLight(0x8090b0, 0x302418, 1.3); vmScene.add(vmHemi);
const vmSun = new THREE.DirectionalLight(0xffe2c0, 1.6); vmSun.position.set(1, 2, 1); vmScene.add(vmSun);
export const vmFlash = new THREE.PointLight(0xffa040, 0, 2, 2); vmScene.add(vmFlash);

// ---------- graphics quality ----------
// Everything that decides how shaders are compiled (number of lights, shadow casters, shadow type) is fixed per tier and only
// changes behind the loading screen: changing it during play froze the game for seconds while every shader was rebuilt.
// While playing only the resolution (and the bloom pass) adapts, which costs nothing to switch.
export const TIERS = {
  //       lamp spots  of them with shadows  other points   moon shadow map / redraw every n frames
  low:  { spots: 2, shadowSpots: 0, points: 2, moonMap: 1024, moonEvery: 8, lampEvery: 0, msaa: 0, bloom: 0.5, dpr: 1, dprTouch: 1, type: THREE.PCFShadowMap },
  med:  { spots: 3, shadowSpots: 1, points: 4, moonMap: 1024, moonEvery: 4, lampEvery: 4, msaa: 0, bloom: 0.5, dpr: 1.25, dprTouch: 1.25, type: THREE.PCFShadowMap },
  high: { spots: 5, shadowSpots: 3, points: 7, moonMap: 2048, moonEvery: 2, lampEvery: 2, msaa: 4, bloom: 1, dpr: 1.75, dprTouch: 1.5, type: THREE.PCFSoftShadowMap },
};
export let tier = null; // name of the tier in use

// ---------- post-processing: world, then the gun on top, bloom, tone-map, grade + vignette + grain ----------
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
const worldPass = new RenderPass(scene, camera);
// gun on top of the world: same buffer, depth cleared first (so it never clips into walls)
class OverlayPass extends Pass {
  constructor(sc, cam) { super(); this.sc = sc; this.cam = cam; this.needsSwap = false; }
  render(r, writeBuffer, readBuffer) { const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(readBuffer); r.clearDepth(); r.render(this.sc, this.cam); r.autoClear = ac; }
}
const gunPass = new OverlayPass(vmScene, vmCamera);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.45, 0.9);
{ const set = bloomPass.setSize.bind(bloomPass); bloomPass.setSize = (w, h) => { const k = tier ? TIERS[tier].bloom : 1; set(w * k, h * k); }; } // glow is blurry anyway: half size on lower tiers
const gradePass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, px: { value: new THREE.Vector2(1e-3, 1e-3) }, aa: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, aa; uniform vec2 px; varying vec2 vUv;
    // edge smoothing (FXAA) for the tiers without multisampling: far cheaper, and done in this pass anyway
    float lum(vec3 k){ return dot(k, vec3(0.299, 0.587, 0.114)); }
    vec3 fxaa(vec3 m){
      float a = lum(texture2D(tDiffuse, vUv + vec2(-1.0, -1.0) * px).rgb), b = lum(texture2D(tDiffuse, vUv + vec2(1.0, -1.0) * px).rgb);
      float d = lum(texture2D(tDiffuse, vUv + vec2(-1.0, 1.0) * px).rgb), e = lum(texture2D(tDiffuse, vUv + px).rgb), k = lum(m);
      float lo = min(k, min(min(a, b), min(d, e))), hi = max(k, max(max(a, b), max(d, e)));
      if (hi - lo < max(0.03, hi * 0.12)) return m;
      vec2 dir = vec2((d + e) - (a + b), (a + d) - (b + e));
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((a + b + d + e) * 0.03125, 0.0078)), -8.0, 8.0) * px;
      vec3 A = 0.5 * (texture2D(tDiffuse, vUv - dir / 6.0).rgb + texture2D(tDiffuse, vUv + dir / 6.0).rgb);
      vec3 B = A * 0.5 + 0.25 * (texture2D(tDiffuse, vUv - dir * 0.5).rgb + texture2D(tDiffuse, vUv + dir * 0.5).rgb);
      float lb = lum(B); return lb < lo || lb > hi ? A : B;
    }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      if (aa > 0.5) c.rgb = fxaa(c.rgb);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(c.rgb, c.rgb * vec3(0.92, 0.99, 1.08), 1.0 - smoothstep(0.0, 0.4, l));   // cool shadows
      c.rgb = mix(c.rgb, c.rgb * vec3(1.06, 1.0, 0.93), smoothstep(0.35, 0.9, l));         // warm highlights
      c.rgb = mix(vec3(l), c.rgb, 0.92);                                                   // slightly desaturated
      vec2 d = vUv - 0.5; c.rgb *= mix(0.5, 1.0, smoothstep(0.85, 0.28, length(d * vec2(1.15, 1.0))));
      float n = fract(sin(dot(gl_FragCoord.xy + fract(time) * 97.0, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * 0.04;
      gl_FragColor = c;
    }`,
});
composer.addPass(worldPass); composer.addPass(gunPass); composer.addPass(bloomPass); composer.addPass(new OutputPass()); composer.addPass(gradePass);
// Aiming brings the gun to the middle of the screen, big: dim its lights and lift the bloom threshold so shiny or
// white guns don't glare (bright highlights on the gun used to bloom right over the sight). a = aim blend 0..1
export function setGunGlare(a) {
  vmHemi.intensity = 1.3 * (1 - 0.45 * a); vmSun.intensity = 1.6 * (1 - 0.6 * a);
  bloomPass.threshold = 0.9 + 0.8 * a; bloomPass.strength = 0.55 * (1 - 0.4 * a);
}
// flashlight part: a spot light carried by the camera (always present, so turning it on never recompiles shaders)
export const gunLight = new THREE.SpotLight(0xfff2dc, 0, 20, 0.42, 0.55, 1.6);
gunLight.position.set(0.12, -0.12, 0); gunLight.target.position.set(0.04, -0.04, -1); camera.add(gunLight, gunLight.target);
export function renderFrame() { gradePass.uniforms.time.value = performance.now() / 1000; tickWorld(); tickLights(); composer.render(); }
// ---------- graphics quality (TIERS is above, next to the post-processing) ----------
const TIER_ORDER = ['low', 'med', 'high'];
const coarse = matchMedia('(pointer: coarse)').matches;
export const gpuName = (() => { try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { return ''; } })();
// first guess for "auto"; what the game measures while playing corrects it for the next level (settings.gfxAuto)
function guessTier() {
  const g = gpuName.toLowerCase();
  if (coarse || /swiftshader|llvmpipe|basic render|software/.test(g)) return 'low';
  if (/rtx|gtx 1[0-9]|radeon rx|radeon pro|arc\(tm\) [ab]\d|apple m\d/.test(g)) return 'high';
  if (/intel|mali|adreno|powervr|apple gpu/.test(g) && !/iris\(r\) xe|arc/.test(g)) return 'low';
  return 'med';
}
export const wantedTier = () => (TIERS[settings.gfx] ? settings.gfx : TIERS[settings.gfxAuto] ? settings.gfxAuto : guessTier());
let resScale = 1, resCap = 1;
const MIN_SCALE = 0.6;
function applyResolution() {
  const T = TIERS[tier], pr = Math.min(devicePixelRatio || 1, coarse ? T.dprTouch : T.dpr);
  if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
  composer._pixelRatio = pr * resScale; composer.setSize(innerWidth, innerHeight);
  for (const m of WMATS) m.uniforms.scale.value = innerHeight * 0.5 * pr * resScale;
  gradePass.uniforms.px.value.set(1 / (innerWidth * pr * resScale), 1 / (innerHeight * pr * resScale)); gradePass.uniforms.aa.value = T.msaa ? 0 : 1;
}
// switch tier (only while nothing is being played: the next frame rebuilds shaders). Returns true when something changed.
export function applyTier(name = wantedTier()) {
  if (name === tier) return false;
  tier = name; const T = TIERS[tier];
  renderer.shadowMap.type = T.type;
  for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.samples = T.msaa; t.dispose(); }
  moonLight.shadow.mapSize.set(T.moonMap, T.moonMap); moonLight.shadow.map?.dispose(); moonLight.shadow.map = null;
  let i = 0; for (const s of spotSlots) { s.l.visible = i < T.spots; s.l.castShadow = i < T.shadowSpots; if (s.l.shadow.map) { s.l.shadow.map.dispose(); s.l.shadow.map = null; } i++; }
  i = 0; for (const s of pointSlots) s.l.visible = i++ < T.points;
  bloomPass.enabled = true; resScale = resCap = 1; stuck = false; good = 0; applyResolution(); snapLights();
  return true;
}
// called with the average frame time every second or two of play: trades resolution for smoothness without ever stalling
let good = 0, slow0 = 0, stuck = false;
export function adaptQuality(avg) {
  const auto = !TIERS[settings.gfx], k = TIER_ORDER.indexOf(tier);
  if (avg > 1 / 50) {
    good = 0; if (stuck) return false;
    if (resScale > MIN_SCALE) {
      if (resScale === 1) slow0 = avg;
      resCap = Math.max(MIN_SCALE, resScale - 0.05); resScale = Math.max(MIN_SCALE, resScale * (avg > 1 / 30 ? 0.75 : 0.87)); applyResolution(); return false;
    }
    // a steady 30 fps that fewer pixels didn't change is a limit set by the device (battery saver), not a weak GPU: give the sharpness back
    if (Math.abs(avg * 30 - 1) < 0.04 && Math.abs(slow0 * 30 - 1) < 0.04) { stuck = true; resScale = resCap = 1; applyResolution(); return false; }
    if (!auto) return false;
    bloomPass.enabled = false;
    if (k > 0 && settings.gfxAuto !== TIER_ORDER[k - 1]) { settings.gfxAuto = settings.gfxMax = TIER_ORDER[k - 1]; return true; } // from the next level on
  } else if (avg < 1 / 57) {
    good++;
    if (good >= 5 && resScale < resCap) { good = 0; resScale = Math.min(resCap, resScale + 0.08); applyResolution(); }
    else if (auto && good >= 40 && resScale >= 1 && k < 2 && !settings.gfxMax) { good = 0; settings.gfxAuto = TIER_ORDER[k + 1]; return true; }
  } else good = 0;
  return false;
}
export const gfxInfo = () => ({ tier, resScale, resCap, bloom: bloomPass.enabled, gpu: gpuName });

// ---------- light budget ----------
// Levels place as many lamps as they like, but those light objects are only descriptions (never visible to the renderer).
// A fixed set of real lights is handed to whichever of them matter most around the player, fading in and out on a swap.
const spotSlots = [], pointSlots = [];
for (let i = 0; i < TIERS.high.spots; i++) { const l = new THREE.SpotLight(0xffffff, 0, 20, 1, 0.75, 1.35); l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.camera.near = 0.3; l.shadow.camera.far = 14; l.shadow.autoUpdate = false; scene.add(l, l.target); spotSlots.push({ l, src: null, k: 0 }); }
for (let i = 0; i < TIERS.high.points; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 1.6); scene.add(l); pointSlots.push({ l, src: null, k: 0 }); }
const fixedSrc = [], levelSrc = []; // { l, pos, tgt, reach, held (moves with the player or a boss: always wins), shadow }
const mkSrc = (l, held) => { l.visible = false; l.castShadow = false; return { l, pos: new V3(), tgt: new V3(), reach: l.distance || 20, held, shadow: !!l.userData.shadow, lamp: !!l.userData.lamp, score: 0, slot: null }; };
export function addHeldLight(l) { fixedSrc.push(mkSrc(l, true)); }
export function collectLights() {
  levelSrc.length = 0; levelRoot.updateMatrixWorld(true);
  levelRoot.traverse((o) => { if (!o.isSpotLight && !o.isPointLight) return; const s = mkSrc(o, false); s.pos.setFromMatrixPosition(o.matrixWorld); if (o.target) s.tgt.setFromMatrixPosition(o.target.matrixWorld); levelSrc.push(s); });
  snapLights();
}
const eye = new V3(), ahead = new V3();
let snap = true, lightTick = 0, lastLights = performance.now();
function snapLights() { for (const s of [...spotSlots, ...pointSlots]) { if (s.src) s.src.slot = null; s.src = null; s.k = 0; s.l.intensity = 0; } snap = true; }
function assign(slots, n, isSpot, dt) {
  const list = [];
  for (const g of [fixedSrc, levelSrc]) for (const s of g) {
    if (!!s.l.isSpotLight !== isSpot) continue;
    if (s.held) { if (s.l.intensity <= 0.02) { if (s.slot) { s.slot.src = null; s.slot.k = 0; s.slot = null; } continue; } s.score = -1e6; } // switched off: give the light back at once
    else if (s.l.intensity <= 0 && !s.slot && !s.lamp) continue;
    else s.score = s.pos.distanceTo(ahead) - s.reach * 0.5 - (s.slot ? 1.5 : 0);
    list.push(s);
  }
  list.sort((a, b) => a.score - b.score); const top = list.slice(0, n); const keepS = new Set(top);
  for (let i = 0; i < n; i++) { // fade out what no longer makes the cut
    const s = slots[i]; if (!s.src) continue;
    if (keepS.has(s.src)) s.k = snap ? 1 : Math.min(1, s.k + dt * 4); else { s.k -= dt * 4; if (s.k <= 0 || snap) { s.src.slot = null; s.src = null; s.k = 0; } }
  }
  for (const src of top) {
    if (src.slot) continue;
    let best = null; for (let i = 0; i < n; i++) { const s = slots[i]; if (s.src) continue; if (!best || (src.shadow && s.l.castShadow && !best.l.castShadow) || (!src.shadow && !s.l.castShadow && best.l.castShadow)) best = s; }
    if (!best && src.held) { best = slots.slice(0, n).filter((s) => !s.src.held).sort((a, b) => b.src.score - a.src.score)[0]; if (best) best.src.slot = null; } // your flashlight never waits for a fade
    if (!best) continue;
    best.src = src; src.slot = best; best.k = snap || src.held ? 1 : 0; best.fresh = true;
  }
  for (let i = 0; i < n; i++) {
    const s = slots[i], l = s.l; if (!s.src) { l.intensity = 0; continue; }
    const o = s.src.l; l.color.copy(o.color); l.intensity = o.intensity * s.k; l.distance = o.distance; l.decay = o.decay; l.position.copy(s.src.pos);
    if (isSpot) { l.angle = o.angle; l.penumbra = o.penumbra; l.target.position.copy(s.src.tgt); }
  }
}
function tickLights() {
  const now = performance.now(), dt = Math.min(0.1, (now - lastLights) / 1000); lastLights = now; lightTick++;
  const T = TIERS[tier]; if (!T) return;
  camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(ahead).setY(0).normalize().multiplyScalar(2.5).add(eye);
  for (const s of fixedSrc) if (s.l.intensity > 0.02) { s.l.updateWorldMatrix(true, false); s.pos.setFromMatrixPosition(s.l.matrixWorld); if (s.l.target) { s.l.target.updateWorldMatrix(true, false); s.tgt.setFromMatrixPosition(s.l.target.matrixWorld); } }
  assign(spotSlots, T.spots, true, dt); assign(pointSlots, T.points, false, dt);
  // shadows are redrawn in turns instead of all of them every frame
  for (let i = 0; i < T.shadowSpots; i++) { const s = spotSlots[i]; if (snap || s.fresh || (s.src && (s.src.held || (lightTick + i) % T.lampEvery === 0))) s.l.shadow.needsUpdate = true; s.fresh = false; }
  if (snap || (moonLight.intensity > 0 && lightTick % T.moonEvery === 0)) moonLight.shadow.needsUpdate = true;
  snap = false;
}
// Build every shader and upload every mesh / texture before play starts (behind the loading screen), so nothing has to be
// prepared the first time it shows up: explosions, bullet holes, other zombies, the next gun.
export async function warmUp() {
  resCap = Math.min(1, resCap + 0.1); good = 0; // a slow spell in the last level must not keep the picture soft forever
  tickLights();
  const prevT = renderer.getRenderTarget(); let jobs;
  renderer.setRenderTarget(composer.renderTarget1); // the world is drawn into this buffer; shaders for the screen itself differ
  try { jobs = [renderer.compileAsync(scene, camera), renderer.compileAsync(vmScene, vmCamera)].map((p) => p.catch(() => {})); } finally { renderer.setRenderTarget(prevT); }
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 20000))]);
  const shown = [], culled = [];
  for (const root of [scene, vmScene]) root.traverse((o) => {
    if (o.isLight) return;
    if (!o.visible) { o.visible = true; shown.push(o); }
    if (o.frustumCulled && (o.isMesh || o.isPoints)) { o.frustumCulled = false; culled.push(o); }
  });
  try { snap = true; renderFrame(); } finally { for (const o of shown) o.visible = false; for (const o of culled) o.frustumCulled = true; }
  snap = true; renderFrame();
}

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); if (tier) applyResolution();
  camera.aspect = vmCamera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix(); vmCamera.updateProjectionMatrix();
});

// ---------- sky, sun / moon, weather (set per level by setSky / setWeather) ----------
const hemi = new THREE.HemisphereLight(0x7080a8, 0x30251a, 1.6); scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0x9aaee0, 1.25); scene.add(moonLight, moonLight.target);
moonLight.castShadow = true; moonLight.shadow.autoUpdate = false; // redrawn every few frames by tickLights
moonLight.shadow.bias = -0.0004; moonLight.shadow.normalBias = 0.03;
export const flashLight = new THREE.PointLight(0xffaa55, 0, 14, 1.6); scene.add(flashLight);
// faint light around the player so whatever is right in front of you is readable
const playerFill = new THREE.PointLight(0xd8e0ff, 2.4, 8, 1.4); playerFill.position.set(0, 0.3, 0.2); camera.add(playerFill);

const skyG = new THREE.Group(); scene.add(skyG); // follows the camera
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, sunDir: { value: new V3(0, 1, 0) }, glow: { value: 0.5 },
    aur: { value: new THREE.Color(0, 0, 0) }, clouds: { value: 0 }, cloudCol: { value: new THREE.Color() }, time: { value: 0 } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 top, hor, sunCol, sunDir, aur, cloudCol; uniform float glow, clouds, time; varying vec3 d;\n' +
    'float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
    'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); }\n' +
    'void main(){ vec3 n = normalize(d); float h = clamp(n.y, 0.0, 1.0); vec3 c = mix(hor, top, pow(h, 0.45)); c = mix(c, hor * 0.55, clamp(-n.y * 5.0, 0.0, 1.0));\n' +
    'float s = max(dot(n, sunDir), 0.0); c += sunCol * (pow(s, 5.0) * 0.35 + pow(s, 40.0) * 0.6) * glow;\n' +
    'if (clouds > 0.0 && n.y > 0.0) { vec2 uv = n.xz / (n.y + 0.15) * 1.6 + vec2(time * 0.01, time * 0.004); float k = vn(uv) * 0.55 + vn(uv * 2.3) * 0.3 + vn(uv * 5.1) * 0.15; k = smoothstep(0.45, 0.8, k) * clouds * smoothstep(0.0, 0.25, n.y); c = mix(c, cloudCol + sunCol * pow(s, 3.0) * 0.25 * glow, k); }\n' +
    'if (aur.r + aur.g + aur.b > 0.0) { float w = sin(n.x * 7.0 + time * 0.15) * 0.06 + sin(n.z * 11.0 - time * 0.1) * 0.04; float b = smoothstep(0.08, 0.25, n.y + w) * smoothstep(0.62, 0.3, n.y + w); c += aur * b * (0.55 + 0.45 * sin(n.x * 23.0 + n.z * 17.0 + time * 0.4)); }\n' +
    'gl_FragColor = vec4(c, 1.0); }',
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(270, 32, 16), skyMat); skyDome.renderOrder = -10; skyDome.frustumCulled = false; skyG.add(skyDome);
const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 16), new THREE.MeshBasicMaterial({ color: 0xe8c9a8, fog: false })); skyG.add(moon);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xff9a6a, transparent: true, opacity: 0.16, fog: false, depthWrite: false })); halo.scale.setScalar(34); skyG.add(halo);
const stars = (() => {
  const n = 700, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = rand(0.12, 1.45), r = 200; p[i * 3] = Math.cos(a) * Math.cos(e) * r; p[i * 3 + 1] = Math.sin(e) * r; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xaab4cc, size: 0.7, fog: false, sizeAttenuation: true, transparent: true })); pts.frustumCulled = false; skyG.add(pts); return pts;
})();

// Weather is one cloud of points wrapped around the camera in the vertex shader, so it costs almost nothing.
// Two layers (e.g. rain + mist, ash + embers). shape: 0 round, 1 streak, 2 leaf (spinning ellipse); col2 = colour variation; tw = twinkle.
const NR = 8; // roof rectangles that keep rain / snow out
const weatherMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { time: { value: 0 }, cam: { value: new V3() }, vel: { value: new V3() }, box: { value: new V3(34, 16, 34) }, col: { value: new THREE.Color() }, col2: { value: new THREE.Color() }, op: { value: 0.5 }, size: { value: 0.05 },
    shape: { value: 0 }, glow: { value: 1 }, tw: { value: 0 }, sway: { value: 0.3 }, scale: { value: innerHeight * 0.5 * renderer.getPixelRatio() }, rects: { value: Array.from({ length: NR }, () => new THREE.Vector4(1, 1, -1, -1)) } },
  vertexShader: 'uniform float time, size, sway, scale; uniform vec3 cam, vel, box; uniform vec4 rects[' + NR + ']; varying float a, rnd, ang;\n' +
    'void main(){ vec3 c = cam + vec3(0.0, 5.0, 0.0); rnd = fract(position.x * 91.7 + position.z * 13.3 + position.y * 5.1); vec3 v = vel * (0.75 + 0.5 * rnd); vec3 p = position * box + v * time; p.x += sin(time * 0.9 + position.y * 50.0) * sway; p.z += cos(time * 0.7 + position.x * 50.0) * sway;\n' +
    'p = mod(p - c + box * 0.5, box) - box * 0.5 + c; a = 1.0; ang = time * (1.0 + 3.0 * rnd) + rnd * 30.0;\n' +
    'for (int i = 0; i < ' + NR + '; i++) { if (p.x > rects[i].x && p.x < rects[i].z && p.z > rects[i].y && p.z < rects[i].w) a = 0.0; }\n' +
    'vec4 mv = modelViewMatrix * vec4(p, 1.0); a *= smoothstep(17.0, 11.0, length(p - c)); if (p.y < 0.0) a = 0.0;\n' +
    'gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * scale / max(0.3, -mv.z), 1.0, 48.0); }',
  fragmentShader: 'uniform vec3 col, col2; uniform float op, shape, glow, tw, time; varying float a, rnd, ang;\n' +
    'void main(){ vec2 q = gl_PointCoord - 0.5; float s;\n' +
    'if (shape > 1.5) { float cs = cos(ang), sn = sin(ang); vec2 r = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y); r.y *= 1.0 + abs(sin(ang * 1.7)) * 1.5; s = smoothstep(0.5, 0.38, length(vec2(r.x * 2.0, r.y))); }\n' +
    'else s = mix(smoothstep(0.5, 0.15, length(q)), smoothstep(0.09, 0.02, abs(q.x)) * smoothstep(0.5, 0.2, abs(q.y)), shape);\n' +
    'float t = mix(1.0, 0.25 + 0.75 * max(0.0, sin(time * (2.0 + rnd * 3.0) + rnd * 40.0)), tw);\n' +
    'gl_FragColor = vec4(mix(col, col2, rnd) * glow * t, op * a * s * t); }',
});
const mkWeather = (mat) => { const n = 2600, p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = Math.random(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts); return pts; };
const weather = mkWeather(weatherMat);
const weatherMat2 = weatherMat.clone(); const weather2 = mkWeather(weatherMat2); weather2.visible = false;
const WMATS = [weatherMat, weatherMat2];
// inside: also falls under roofs (dust, spores, drips)
export const WEATHER = {
  none: { n: 0 },
  motes: { vel: [0.05, -0.04, 0.03], col: 0xffd9b0, op: 0.35, size: 0.03, n: 500, sway: 0.25, inside: true },
  rain: { vel: [1.5, -19, 0.5], col: 0x9fb4c8, op: 0.3, size: 0.6, n: 2600, sway: 0, shape: 1 },
  drizzle: { vel: [0.8, -11, 0.4], col: 0xa8b8c8, op: 0.2, size: 0.4, n: 1300, sway: 0, shape: 1 },
  drip: { vel: [0, -7, 0], col: 0x9fc0d0, op: 0.28, size: 0.35, n: 260, sway: 0, shape: 1, inside: true },
  snow: { vel: [0.5, -1.5, 0.2], col: 0xeef4ff, op: 0.8, size: 0.07, n: 1900, sway: 0.5 },
  blizzard: { vel: [5.5, -2.6, 1.5], col: 0xeef4ff, op: 0.8, size: 0.075, n: 2600, sway: 0.6 },
  sand: { vel: [6, -0.2, 1.5], col: 0xd9b27a, op: 0.3, size: 0.05, n: 2200, sway: 0.5 },
  dust: { vel: [2.2, -0.1, 0.8], col: 0xb8a890, col2: 0x8a8070, op: 0.22, size: 0.045, n: 1500, sway: 0.6, inside: true },
  ash: { vel: [0.3, 0.5, 0.1], col: 0xff8a4a, op: 0.7, size: 0.035, n: 500, sway: 0.5 },
  ashfall: { vel: [0.4, -0.7, 0.2], col: 0x8a8580, col2: 0x4a4644, op: 0.75, size: 0.05, n: 1500, sway: 0.7 },
  embers: { vel: [0.5, 1.4, 0.3], col: 0xff7a2a, col2: 0xffc040, op: 0.95, size: 0.045, n: 700, sway: 0.8, glow: 2.6, tw: 1 },
  leaves: { vel: [1.4, -1.0, 0.6], col: 0xa0501c, col2: 0xc8962a, op: 0.95, size: 0.16, n: 420, sway: 1.1, shape: 2 },
  fireflies: { vel: [0.1, 0.06, 0.08], col: 0xd8ff70, col2: 0xffe070, op: 0.95, size: 0.05, n: 260, sway: 1.4, glow: 2.4, tw: 1 },
  spores: { vel: [0.15, 0.12, 0.1], col: 0x9adf6a, col2: 0x5a9a40, op: 0.55, size: 0.045, n: 900, sway: 0.7, glow: 1.4, tw: 0.4, inside: true },
  mist: { vel: [0.4, -0.02, 0.2], col: 0xbfc8cc, op: 0.05, size: 3.2, n: 260, sway: 0.4 },
  steam: { vel: [0.2, 0.25, 0.1], col: 0xc8ccd0, op: 0.06, size: 2.6, n: 200, sway: 0.5, inside: true },
};
function applyWeather(mat, pts, name, roofs) {
  const w = WEATHER[name] || WEATHER.none; const u = mat.uniforms; pts.visible = !!w.n;
  if (!w.n) return;
  u.vel.value.set(...w.vel); u.col.value.set(w.col); u.col2.value.set(w.col2 ?? w.col); u.op.value = w.op; u.size.value = w.size; u.sway.value = w.sway; u.shape.value = w.shape ?? 0; u.glow.value = w.glow ?? 1; u.tw.value = w.tw ?? 0;
  pts.geometry.setDrawRange(0, w.n);
  for (let i = 0; i < NR; i++) { const r = !w.inside && roofs[i]; if (r) u.rects.value[i].set(r.minX, r.minZ, r.maxX, r.maxZ); else u.rects.value[i].set(1, 1, -1, -1); }
}
// name: main layer, name2: optional second layer; roofs: up to 8 {minX,maxX,minZ,maxZ} the rain / snow must not fall under
export function setWeather(name, roofs = [], name2 = null) { applyWeather(weatherMat, weather, name, roofs); applyWeather(weatherMat2, weather2, name2, roofs); }
const sky = { dirI: 1.25, hemiI: 1.6, lightning: false, flash: 0, next: 4 };
const sunV = new V3();
// s: { top, hor, fog, dens, hemi:[sky, ground, intensity], dir, dirI, sun:[x,y,z], moon (colour or 0), stars, glow, lightning, exposure }
export function setSky(s, cx = 0, cz = 0, radius = 38) {
  scene.fog.color.set(s.fog); scene.fog.density = s.dens; scene.background.set(s.fog);
  const u = skyMat.uniforms; u.top.value.set(s.top); u.hor.value.set(s.hor); u.sunCol.value.set(s.sunCol ?? s.dir); u.glow.value = s.glow ?? 0.5;
  sunV.set(...s.sun).normalize(); u.sunDir.value.copy(sunV);
  hemi.color.set(s.hemi[0]); hemi.groundColor.set(s.hemi[1]); hemi.intensity = sky.hemiI = s.hemi[2];
  moonLight.color.set(s.dir); moonLight.intensity = sky.dirI = s.dirI; // (stays on with intensity 0 underground: switching it off would change every shader)
  moonLight.target.position.set(cx, 0, cz); moonLight.position.set(cx, 0, cz).addScaledVector(sunV, 80);
  Object.assign(moonLight.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 5, far: 170 }); moonLight.shadow.camera.updateProjectionMatrix();
  moon.visible = halo.visible = !!s.moon; if (s.moon) { moon.material.color.set(s.moon); halo.material.color.set(s.halo ?? s.moon); moon.position.copy(sunV).multiplyScalar(210); halo.position.copy(moon.position); }
  stars.visible = s.stars > 0; stars.material.opacity = s.stars;
  u.aur.value.set(s.aurora ?? 0); u.clouds.value = s.clouds ?? 0; u.cloudCol.value.set(s.cloudCol ?? s.hor);
  sky.lightning = !!s.lightning; sky.flash = 0; sky.next = 3; renderer.toneMappingExposure = s.exposure ?? 1.15;
  torch.intensity = s.torch ? 46 : 0; // flashlight for pitch-black levels
  sky.pulse = s.pulse ?? 0; // emergency lights: how hard the lamps throb
}
// the player's flashlight (pitch-black levels only), fixed to the camera
const torch = new THREE.SpotLight(0xfff0d8, 0, 30, 0.42, 0.55, 1.5); torch.position.set(0.18, -0.12, 0.1); torch.target.position.set(0.05, -0.08, -1); camera.add(torch, torch.target); addHeldLight(torch); addHeldLight(gunLight);
// per-level animated bits: blinking materials ({mat, a, b, rate, phase}) registered while a level is built
const fxBlink = [];
export function addBlink(mat, a, b, rate = 2, phase = 0) { fxBlink.push({ mat, a: new THREE.Color(a), b: new THREE.Color(b), rate, phase }); }
let lastTick = performance.now(), lastFx = -1;
// Per-frame level effects: weather following the camera, lightning, throbbing emergency lights, blinking beacons, aurora / cloud drift.
// renderFrame() already calls this every frame; calling it again in the same frame does nothing.
export function updateLevelFx(dt, cam = camera) {
  const now = performance.now(); if (now === lastFx) return; lastFx = now;
  const t = (now / 1000) % 3600;
  skyG.position.copy(cam.position); skyMat.uniforms.time.value = t;
  for (const m of WMATS) { m.uniforms.time.value = t; m.uniforms.cam.value.copy(cam.position); }
  if (sky.lightning) {
    sky.next -= dt; if (sky.next <= 0) { sky.next = rand(4, 13); sky.flash = 1; }
    sky.flash = Math.max(0, sky.flash - dt * 2.4); const f = sky.flash * sky.flash * (0.6 + 0.4 * Math.sin(now * 0.07));
    moonLight.intensity = sky.dirI + f * 7; hemi.intensity = sky.hemiI + f * 3;
  }
  if (sky.pulse) { // lamp.l.intensity is re-set from base by the game every frame, so scaling it here never compounds
    for (const L of lamps) { if (!L.pulse) continue; const k = 1 - sky.pulse + sky.pulse * (0.5 + 0.5 * Math.sin(t * 3.2 + L.pulse)); L.l.intensity = L.base * L.f * k; if (L.fill) L.fill.intensity = L.fillBase * L.f * k; }
  }
  for (const b of fxBlink) b.mat.color.copy(Math.sin(t * b.rate * Math.PI * 2 + b.phase) > 0 ? b.a : b.b);
}
function tickWorld() {
  const now = performance.now(); const dt = Math.min(0.1, (now - lastTick) / 1000); lastTick = now;
  updateLevelFx(dt, camera);
}

// ---------- materials ----------
const NRM = {};
const mat = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0, ...extra });
const nrm = (k, strength) => NRM[k] || (NRM[k] = normalTex((TEX[k] || tex(k)).image, strength ?? (k === 'brick' || k === 'tiles' || k === 'stone' || k === 'whiteTile' ? 4 : 2.5)));
export const M = {
  concrete: mat(TEX.concrete, { normalMap: nrm('concrete') }), brick: mat(TEX.brick, { normalMap: nrm('brick'), normalScale: new THREE.Vector2(1.3, 1.3) }), plaster: mat(TEX.plaster, { normalMap: nrm('plaster') }),
  tiles: mat(TEX.tiles, { roughness: 0.55, normalMap: nrm('tiles') }), woodFloor: mat(TEX.wood, { normalMap: nrm('wood'), roughness: 0.75 }), board: mat(TEX.wood, { color: 0xb59a7a, normalMap: nrm('wood') }),
  crate: mat(TEX.crate, { normalMap: nrm('crate') }), metal: mat(TEX.metal, { metalness: 0.45, roughness: 0.55, normalMap: nrm('metal') }), dirt: mat(TEX.dirt, { normalMap: nrm('dirt') }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.8 }),
};
const MOPT = { asphalt: { roughness: 0.85 }, lino: { roughness: 0.5 }, whiteTile: { roughness: 0.4 }, corrugated: { metalness: 0.5, roughness: 0.55 }, snow: { roughness: 0.7 }, stone: { normalScale: new THREE.Vector2(1.4, 1.4) }, logs: { normalScale: new THREE.Vector2(2, 2) }, planks: { normalScale: new THREE.Vector2(1.6, 1.6) } };
// surface material by name; the extra theme textures are painted on first use
export function getM(name) { return M[name] || (M[name] = mat(tex(name), { normalMap: nrm(name), ...(MOPT[name] || {}) })); }
const groundMats = {};
function groundMat(name) {
  if (!groundMats[name]) { const base = getM(name); const m = base.clone(); m.map = base.map.clone(); m.normalMap = base.normalMap.clone(); m.map.repeat.set(90, 90); m.normalMap.repeat.set(90, 90); m.map.needsUpdate = m.normalMap.needsUpdate = true; groundMats[name] = m; }
  return groundMats[name];
}

// ---------- level geometry (rebuilt for every level; see levels.js) ----------
export const levelRoot = new THREE.Group(); scene.add(levelRoot);
export const colliders = []; // 2D AABBs on XZ: {minX,maxX,minZ,maxZ,on}
export const solids = [];    // meshes bullets collide with
export const SILL = 0.95, WIN_TOP = 2.35, DOOR_TOP = 2.7, WALL_H = 3.6, WT = 0.4;
export const rooms = {};     // id -> {minX,maxX,minZ,maxZ,open,start}
export const windows = [];
export const doors = [];
export const lamps = [];
export const props = { perks: [], wallBuys: [], crate: null, forge: null, supplies: [] };
export const level = { spawn: { x: 0, z: 3, yaw: 0 }, spec: null };
const trash = []; // per-level textures / materials to dispose

export function clearLevel() {
  levelRoot.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
  levelSrc.length = 0; snapLights(); levelRoot.clear(); for (const t of trash) t.dispose(); trash.length = 0; fxBlink.length = 0;
  colliders.length = 0; solids.length = 0; windows.length = 0; doors.length = 0; lamps.length = 0;
  for (const k in rooms) delete rooms[k];
  props.perks.length = 0; props.wallBuys.length = 0; props.crate = null; props.forge = null; props.supplies.length = 0;
}

function scaleUV(geo, w, h, d, s) {
  const uv = geo.attributes.uv; const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] * s, uv.getY(k) * dims[f][1] * s); }
  uv.needsUpdate = true;
}
// A box in the level. Static boxes (the default) are merged into a few big meshes by finalizeLevel(); pass dyn for anything that moves.
export function addBox(cx, cy, cz, w, h, d, m, { collide = true, solid = true, uv = 0.5, parent = levelRoot, dyn = false, cast = true } = {}) {
  const geo = new THREE.BoxGeometry(w, h, d); scaleUV(geo, w, h, d, uv);
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(cx, cy, cz); parent.add(mesh); mesh.castShadow = cast; mesh.receiveShadow = true;
  if (dyn) { if (solid) solids.push(mesh); } else { mesh.userData.st = true; mesh.userData.solid = solid; }
  let col = null;
  if (collide) { col = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, on: true }; colliders.push(col); }
  return { mesh, col };
}
export function addCollider(x, z, w, d) { const col = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, on: true }; colliders.push(col); return col; }

// Merge every static mesh that shares a material into one mesh: hundreds of draw calls become a handful.
export function finalizeLevel() {
  levelRoot.updateMatrixWorld(true);
  const groups = new Map(), dead = [];
  levelRoot.traverse((o) => {
    if (!o.isMesh || !o.userData.st) return;
    const key = o.material.uuid + (o.userData.solid ? 's' : 'n') + (o.castShadow ? 'c' : 'n');
    let g = groups.get(key); if (!g) groups.set(key, (g = { mat: o.material, solid: o.userData.solid, cast: o.castShadow, geos: [] }));
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.applyMatrix4(o.matrixWorld); g.geos.push(geo); dead.push(o);
  });
  for (const o of dead) { o.parent.remove(o); if (!o.geometry.userData.shared) o.geometry.dispose(); }
  for (const g of groups.values()) {
    const geo = mergeGeometries(g.geos); for (const x of g.geos) x.dispose();
    const m = new THREE.Mesh(geo, g.mat); m.castShadow = g.cast; m.receiveShadow = true; levelRoot.add(m); if (g.solid) solids.push(m);
  }
}

// A straight wall from 'from' to 'to' (already including any corner overlap) with window / door openings cut into it.
export function wallLine(axis, fixed, from, to, openings, m, h = WALL_H) {
  let cur = from;
  const seg = (a, b, y0, y1, collide) => {
    if (b - a < 0.01 || y1 - y0 < 0.01) return; const len = b - a, mid = (a + b) / 2, hh = y1 - y0;
    if (axis === 'x') addBox(mid, y0 + hh / 2, fixed, len, hh, WT, m, { collide });
    else addBox(fixed, y0 + hh / 2, mid, WT, hh, len, m, { collide });
  };
  for (const o of openings.slice().sort((p, q) => p.c - q.c)) {
    const a = o.c - o.w / 2, b = o.c + o.w / 2;
    seg(cur, a, 0, h, true);
    if (o.k === 'win') { seg(a, b, 0, SILL, true); seg(a, b, WIN_TOP, h, false); makeWindow(axis, fixed, o.c, o.w, o.out, o.room); }
    else { seg(a, b, DOOR_TOP, h, false); makeDoor(axis, fixed, o.c, o.w, o); }
    cur = b;
  }
  seg(cur, to, 0, h, true);
}

function makeWindow(axis, fixed, c, w, out, room) {
  const pos = axis === 'x' ? new V3(c, 0, fixed) : new V3(fixed, 0, c);
  const o = new V3(out[0], 0, out[1]);
  const win = { pos, out: o, room, perp: new V3(-o.z, 0, o.x), inner: pos.clone().addScaledVector(o, -0.95), outer: pos.clone().addScaledVector(o, 0.8), boards: [], count: 5, climber: null, spawns: [] };
  for (let i = 0; i < 5; i++) {
    const geo = axis === 'x' ? new THREE.BoxGeometry(w + 0.4, 0.19, 0.07) : new THREE.BoxGeometry(0.07, 0.19, w + 0.4);
    const m = new THREE.Mesh(geo, M.board);
    const hp = pos.clone().addScaledVector(o, -0.27); hp.y = SILL + 0.2 + i * ((WIN_TOP - SILL - 0.4) / 4);
    m.position.copy(hp);
    const tilt = rand(-0.18, 0.18); if (axis === 'x') m.rotation.z = tilt; else m.rotation.x = tilt;
    m.userData = { home: hp.clone(), rot: m.rotation.clone(), anim: null, on: true };
    m.castShadow = m.receiveShadow = true; levelRoot.add(m); win.boards.push(m);
  }
  // window frame
  if (axis === 'x') addBox(c, SILL - 0.03, fixed, w, 0.06, WT + 0.08, M.dark, { collide: false });
  else addBox(fixed, SILL - 0.03, c, WT + 0.08, 0.06, w, M.dark, { collide: false });
  for (let k = 0; k < 5; k++) win.spawns.push(pos.clone().addScaledVector(o, rand(6, 9.5)).addScaledVector(win.perp, rand(-3, 3)));
  windows.push(win);
}

function makeDoor(axis, fixed, c, w, o) {
  const pos = axis === 'x' ? new V3(c, 0, fixed) : new V3(fixed, 0, c);
  const sx = axis === 'x' ? w : 0.25, sz = axis === 'x' ? 0.25 : w;
  const { mesh, col } = addBox(pos.x, DOOR_TOP / 2, pos.z, sx, DOOR_TOP, sz, M.crate, { uv: 0.6, dyn: true });
  col.minX = pos.x - (axis === 'x' ? w / 2 : WT / 2); col.maxX = pos.x + (axis === 'x' ? w / 2 : WT / 2);
  col.minZ = pos.z - (axis === 'x' ? WT / 2 : w / 2); col.maxZ = pos.z + (axis === 'x' ? WT / 2 : w / 2);
  for (const s of [-1, 1]) { // diagonal planks on both faces
    const plank = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? w * 1.05 : 0.08, 0.22, axis === 'x' ? 0.08 : w * 1.05), M.board);
    plank.position.set(axis === 'x' ? 0 : s * 0.17, 0.2 * s, axis === 'x' ? s * 0.17 : 0);
    if (axis === 'x') plank.rotation.z = 0.5 * s; else plank.rotation.x = 0.5 * s;
    mesh.add(plank);
  }
  doors.push({ id: o.id, cost: o.cost, opens: o.opens, mesh, col, pos, open: false, t: 0 });
}

// the ground everything stands on
export function addGround(name) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), groundMat(name));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; levelRoot.add(ground); solids.push(ground);
}

// ---------- light fixtures ----------
const shadeGeo = new THREE.CylinderGeometry(0.07, 0.3, 0.2, 24, 1, true); shadeGeo.userData.shared = true;
const shadeMat = new THREE.MeshStandardMaterial({ color: 0x2a2c2a, metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide });
const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c2f33, metalness: 0.6, roughness: 0.55 });
const stat = (mesh, cast = true) => { mesh.castShadow = cast; mesh.receiveShadow = true; mesh.userData.st = true; mesh.userData.solid = true; levelRoot.add(mesh); return mesh; };
const barrelMat = new THREE.MeshStandardMaterial({ color: 0x5a3a28, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide });
// kind: 'hang' (from a ceiling of height h), 'tube' (fluorescent strip), 'pole' (street / flood light), 'fire' (campfire), 'barrel' (burning oil drum)
// off: fixture only, no light (daylight / dead bulbs); flick: 'broken' = stutters and drops out; pulse: phase of the emergency throb (see setSky pulse)
export function lamp(x, z, { color = 0xffb070, int = 30, shadow = true, kind = 'hang', h = WALL_H, off = false, flick = null, pulse = 0 } = {}) {
  const bm = new THREE.MeshBasicMaterial({ color: off ? 0x222222 : color }); trash.push(bm);
  let l, fill = null, bulb, rate = 0.006, lo = 0.15, hi = 0.6;
  const spot = (y, i, dist, ang) => { const s = new THREE.SpotLight(color, i, dist, ang, 0.75, 1.35); s.position.set(x, y, z); s.target.position.set(x, 0, z); levelRoot.add(s, s.target); return s; };
  if (kind === 'barrel') {
    stat(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14, 1, true), barrelMat)).position.set(x, 0.45, z);
    for (const y of [0.25, 0.65]) { const r = stat(new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.02, 6, 16), barrelMat)); r.position.set(x, y, z); r.rotation.x = Math.PI / 2; }
    stat(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.02, 12), M.dark)).position.set(x, 0.8, z);
    if (off) { addCollider(x, z, 0.7, 0.7); return; }
    l = new THREE.PointLight(color, int, 12, 1.6); l.position.set(x, 1.4, z); levelRoot.add(l); rate = 0.4; lo = 0.65; hi = 1.0;
    bulb = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 7), bm); bulb.position.set(x, 1.1, z); addCollider(x, z, 0.7, 0.7);
  } else if (kind === 'pole') {
    const H = 4.6; l = spot(H - 0.25, int * 2.1, 30, 1.15);
    stat(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, H, 10), poleMat)).position.set(x, H / 2, z);
    stat(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.26), poleMat)).position.set(x, H - 0.05, z);
    bulb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.18), bm); bulb.position.set(x, H - 0.13, z); addCollider(x, z, 0.3, 0.3);
    fill = new THREE.PointLight(color, int * 0.1, 10, 1.6); fill.position.set(x, 2.2, z);
  } else if (kind === 'fire') {
    l = new THREE.PointLight(color, int * 1.4, 16, 1.5); l.position.set(x, 0.9, z); levelRoot.add(l); rate = 0.35; lo = 0.7; hi = 0.95;
    for (let k = 0; k < 5; k++) { const lg = stat(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.9, 8), M.board)); lg.position.set(x, 0.2, z); lg.rotation.set(Math.PI / 2 - 0.5, (k / 5) * Math.PI * 2, 0); }
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; const st = stat(new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), M.concrete)); st.position.set(x + Math.cos(a) * 0.6, 0.06, z + Math.sin(a) * 0.6); }
    bulb = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.75, 7), bm); bulb.position.set(x, 0.55, z); addCollider(x, z, 0.9, 0.9);
  } else if (kind === 'tube') {
    l = spot(h - 0.15, int * 1.1, 20, 1.3);
    stat(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.24), poleMat), false).position.set(x, h - 0.05, z);
    bulb = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 0.1), bm); bulb.position.set(x, h - 0.11, z); rate = 0.012;
    fill = new THREE.PointLight(color, int * 0.14, 9, 1.6); fill.position.set(x, h - 0.5, z);
  } else {
    const y = h - 0.65; l = spot(y, int * 1.25, 22, 1.2);
    fill = new THREE.PointLight(color, int * 0.12, 9, 1.6); fill.position.set(x, y + 0.3, z); // light on the ceiling side
    bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), bm); bulb.position.set(x, y + 0.03, z);
    const shade = new THREE.Mesh(shadeGeo, shadeMat); shade.position.set(x, y + 0.13, z); levelRoot.add(shade);
    stat(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.5, 6), M.dark), false).position.set(x, y + 0.45, z);
  }
  if (off) { levelRoot.remove(l); if (l.target) levelRoot.remove(l.target); l.dispose(); levelRoot.add(bulb); return; }
  if (flick === 'broken') { rate = 0.05; lo = 0.0; hi = 0.45; }
  if (shadow && l.isSpotLight) l.userData.shadow = true; // collectLights() turns these into real lights near the player
  l.userData.lamp = true; if (fill) fill.userData.lamp = true;
  if (fill) levelRoot.add(fill); levelRoot.add(bulb);
  lamps.push({ l, base: l.intensity, fill, fillBase: fill ? fill.intensity : 0, bulb, f: 1, rate, lo, hi, pulse, color: new THREE.Color(color).multiplyScalar(4) });
}

// ---------- interactable props (geometry only; behaviour lives in main.js) ----------
export const PERKS = {
  ironhide: { name: 'Iron Hide', cost: 2500, color: '#c0392b', hex: 0xc0392b, desc: 'Take far more hits', tag: 'IH' },
  quickhand: { name: 'Quickhand', cost: 3000, color: '#27ae60', hex: 0x27ae60, desc: 'Reload twice as fast', tag: 'QH' },
  rapidfire: { name: 'Rapid Fire', cost: 2000, color: '#e6a817', hex: 0xe6a817, desc: 'Fire 33% faster', tag: 'RF' },
  thirdhand: { name: 'Third Hand', cost: 4000, color: '#2e86de', hex: 0x2e86de, desc: 'Carry a third weapon', tag: 'TH' },
};
const keep = (m) => { trash.push(m); if (m.map && m.map !== TEX.glow) trash.push(m.map); return m; }; // material (and its own texture) made for this level only
function faceGroup(x, z, face) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(face[0], face[1]); levelRoot.add(g); return g; }
function aabbFor(x, z, face, w, d) { const alongX = Math.abs(face[0]) > 0.5; return addCollider(x, z, alongX ? d : w, alongX ? w : d); }

function perkMachine(id, x, z, face, room) {
  const d = PERKS[id]; const g = faceGroup(x, z, face);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.8), keep(new THREE.MeshStandardMaterial({ color: d.hex, roughness: 0.45, metalness: 0.3, emissive: d.hex, emissiveIntensity: 0.08 })));
  body.position.y = 1.1; body.castShadow = body.receiveShadow = true; g.add(body); solids.push(body);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.1), keep(new THREE.MeshBasicMaterial({ map: labelTex([{ text: d.name.split(' ')[0].toUpperCase(), y: 140, size: 46 }, { text: (d.name.split(' ')[1] || '').toUpperCase(), y: 200, size: 46 }, { text: String(d.cost), y: 310, size: 36 }], d.color), toneMapped: false })));
  panel.position.set(0, 1.35, 0.401); g.add(panel);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 0.85), keep(new THREE.MeshBasicMaterial({ color: d.hex }))); top.position.y = 2.3; g.add(top);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.9), M.dark); base.position.y = 0.06; g.add(base);
  const glow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: TEX.glow, color: d.hex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
  glow.scale.setScalar(2.6); glow.position.y = 2.4; g.add(glow);
  const light = new THREE.PointLight(d.hex, 5, 5, 2); light.position.set(0, 1.8, 0.9); g.add(light);
  aabbFor(x, z, face, 1.1, 0.8);
  props.perks.push({ id, pos: new V3(x + face[0] * 0.9, 0, z + face[1] * 0.9), room });
}
function wallBuy(id, def, x, z, face, room) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), keep(new THREE.MeshBasicMaterial({ map: chalkTex(def), transparent: true, color: 0xbfbfb8, depthWrite: false })));
  m.position.set(x + face[0] * 0.01, 1.55, z + face[1] * 0.01); m.rotation.y = Math.atan2(face[0], face[1]); levelRoot.add(m);
  props.wallBuys.push({ id, pos: new V3(x + face[0] * 0.7, 0, z + face[1] * 0.7), room });
}
// wall cabinet that sells a medkit (kind 'med') or grenades (kind 'nade'); thin, no collider
export const SUPPLY = { med: { cost: 500, color: '#c0392b', hex: 0xd23a30 }, nade: { cost: 300, color: '#5d6b2f', hex: 0x9fbf4a } };
function supplyBox(kind, x, z, face, room) {
  const d = SUPPLY[kind]; const g = faceGroup(x, z, face);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.75, 0.24), keep(new THREE.MeshStandardMaterial({ color: kind === 'med' ? 0xd8d8d2 : 0x4a5530, roughness: 0.55, metalness: 0.25 })));
  body.position.set(0, 1.45, 0.12); body.castShadow = true; g.add(body); solids.push(body);
  const label = kind === 'med' ? [{ text: '+', y: 150, size: 190 }, { text: String(d.cost), y: 232, size: 40 }] : [{ text: 'FRAG', y: 120, size: 64 }, { text: '+2', y: 180, size: 52 }, { text: String(d.cost), y: 236, size: 36 }];
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.64), keep(new THREE.MeshBasicMaterial({ map: labelTex(label, d.color, 256, 256), toneMapped: false })));
  panel.position.set(0, 1.45, 0.245); g.add(panel);
  const glow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: TEX.glow, color: d.hex, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })));
  glow.scale.setScalar(1.6); glow.position.set(0, 1.95, 0.3); g.add(glow);
  const light = new THREE.PointLight(d.hex, 2.5, 3.5, 2); light.position.set(0, 1.5, 0.7); g.add(light);
  props.supplies.push({ kind, pos: new V3(x + face[0] * 0.75, 0, z + face[1] * 0.75), room });
}
// items: { wallBuys:[{id,x,z,face,room}], perks:[{id,x,z,face,room}], crate:{x,z,face,room}|null, forge:{x,z,face,room}|null }
export function buildProps(WEAPONS, items) {
  for (const w of items.wallBuys) wallBuy(w.id, WEAPONS[w.id], w.x, w.z, w.face, w.room);
  for (const p of items.perks) perkMachine(p.id, p.x, p.z, p.face, p.room);
  for (const p of items.supplies || []) supplyBox(p.kind, p.x, p.z, p.face, p.room);
  if (items.crate) { // mystery crate
    const { x, z, face, room } = items.crate; const g = faceGroup(x, z, face);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.75, 0.8), M.crate); body.position.y = 0.375; g.add(body); solids.push(body);
    const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.75, -0.4); g.add(lidPivot);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.1, 0.84), M.crate); lid.position.set(0, 0.05, 0.42); lidPivot.add(lid);
    const qm = keep(new THREE.MeshBasicMaterial({ map: labelTex([{ text: '?', y: 200, size: 220 }], '#1f7fbf', 256, 384), transparent: true, opacity: 0.9 }));
    for (const sx of [-0.5, 0.5]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.5), qm); q.position.set(sx, 0.38, 0.405); g.add(q); }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 40, 12, 1, true), keep(new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide })));
    beam.position.y = 20; g.add(beam);
    const display = new THREE.Group(); display.position.set(0, 0.9, 0); g.add(display);
    const light = new THREE.PointLight(0x9fd8ff, 0, 5, 2); light.position.set(0, 1.4, 0.6); g.add(light);
    aabbFor(x, z, face, 1.8, 0.8);
    props.crate = { group: g, lidPivot, display, light, pos: new V3(x + face[0] * 1.0, 0, z + face[1] * 1.0), room };
  }
  if (items.forge) { // forge (weapon upgrade)
    const { x, z, face, room } = items.forge; const g = faceGroup(x, z, face);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.0), M.metal); body.position.y = 0.6; g.add(body); solids.push(body);
    const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.5), keep(new THREE.MeshStandardMaterial({ color: 0x2a2530, metalness: 0.8, roughness: 0.35 }))); anvil.position.y = 1.32; g.add(anvil);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.18, 0.02), keep(new THREE.MeshBasicMaterial({ color: 0xb04dff }))); slot.position.set(0, 0.8, 0.51); g.add(slot);
    const glow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xb04dff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })));
    glow.scale.setScalar(2.4); glow.position.set(0, 1.4, 0.2); g.add(glow);
    const light = new THREE.PointLight(0xb04dff, 6, 6, 2); light.position.set(0, 1.6, 0.8); g.add(light);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.35), keep(new THREE.MeshBasicMaterial({ map: labelTex([{ text: 'FORGE', y: 70, size: 56 }, { text: '5000', y: 130, size: 36 }], '#6a1fa0', 256, 170), toneMapped: false })));
    sign.position.set(0, 0.35, 0.51); g.add(sign);
    aabbFor(x, z, face, 1.4, 1.0);
    props.forge = { pos: new V3(x + face[0] * 1.1, 0, z + face[1] * 1.1), room, glow, light };
  }
}

// ---------- collision ----------
export function collideCircle(pos, r) {
  for (const c of colliders) {
    if (!c.on) continue;
    const cx = clamp(pos.x, c.minX, c.maxX), cz = clamp(pos.z, c.minZ, c.maxZ);
    const dx = pos.x - cx, dz = pos.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); pos.x = cx + (dx / d) * r; pos.z = cz + (dz / d) * r; }
    else {
      const pl = pos.x - c.minX, pr = c.maxX - pos.x, pb = pos.z - c.minZ, pf = c.maxZ - pos.z; const m = Math.min(pl, pr, pb, pf);
      if (m === pl) pos.x = c.minX - r; else if (m === pr) pos.x = c.maxX + r; else if (m === pb) pos.z = c.minZ - r; else pos.z = c.maxZ + r;
    }
  }
}
export function inRoom(x, z, margin = 0) {
  for (const k in rooms) { const r = rooms[k]; if (x >= r.minX + margin && x <= r.maxX - margin && z >= r.minZ + margin && z <= r.maxZ - margin) return true; }
  return false;
}
export function roomAt(x, z) { for (const k in rooms) { const r = rooms[k]; if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return k; } return null; }

// ---------- navigation: grid flow field (Dijkstra from the player) ----------
const NMAX = 180; // the grid covers the level's rooms; at 0.5 m cells that is up to 90 m a side
const NAV = { x0: -11, z0: -11, cs: 0.5, w: 2, h: 2 };
const blocked = new Uint8Array(NMAX * NMAX), dist = new Float32Array(NMAX * NMAX);
const heapI = new Int32Array(NMAX * NMAX * 8), heapD = new Float32Array(NMAX * NMAX * 8); let hs = 0;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
function hpush(i, d) { let k = hs++; heapI[k] = i; heapD[k] = d; while (k > 0) { const p = (k - 1) >> 1; if (heapD[p] <= heapD[k]) break; [heapI[p], heapI[k]] = [heapI[k], heapI[p]]; [heapD[p], heapD[k]] = [heapD[k], heapD[p]]; k = p; } }
function hpop() {
  const top = heapI[0]; hs--;
  if (hs > 0) {
    heapI[0] = heapI[hs]; heapD[0] = heapD[hs]; let k = 0;
    for (;;) { const l = k * 2 + 1, r = l + 1; let m = k; if (l < hs && heapD[l] < heapD[m]) m = l; if (r < hs && heapD[r] < heapD[m]) m = r; if (m === k) break; [heapI[m], heapI[k]] = [heapI[k], heapI[m]]; [heapD[m], heapD[k]] = [heapD[k], heapD[m]]; k = m; }
  }
  return top;
}
export function cellAt(x, z) { const i = Math.floor((x - NAV.x0) / NAV.cs), j = Math.floor((z - NAV.z0) / NAV.cs); if (i < 0 || j < 0 || i >= NAV.w || j >= NAV.h) return -1; return j * NAV.w + i; }
export function buildNav() {
  let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
  for (const k in rooms) { const r = rooms[k]; minX = Math.min(minX, r.minX); minZ = Math.min(minZ, r.minZ); maxX = Math.max(maxX, r.maxX); maxZ = Math.max(maxZ, r.maxZ); }
  if (minX > maxX) return;
  NAV.x0 = minX - 1; NAV.z0 = minZ - 1; NAV.w = Math.min(NMAX, Math.ceil((maxX - minX + 2) / NAV.cs)); NAV.h = Math.min(NMAX, Math.ceil((maxZ - minZ + 2) / NAV.cs));
  for (let j = 0; j < NAV.h; j++) for (let i = 0; i < NAV.w; i++) {
    const x = NAV.x0 + (i + 0.5) * NAV.cs, z = NAV.z0 + (j + 0.5) * NAV.cs;
    let b = !inRoom(x, z);
    if (!b) for (const c of colliders) { if (c.on && x > c.minX - 0.3 && x < c.maxX + 0.3 && z > c.minZ - 0.3 && z < c.maxZ + 0.3) { b = true; break; } }
    blocked[j * NAV.w + i] = b ? 1 : 0;
  }
}
export function computeFlow(px, pz) {
  dist.fill(1e9, 0, NAV.w * NAV.h);
  let s = cellAt(px, pz); if (s < 0) return;
  if (blocked[s]) { // player hugging a wall: seed from nearest open cells
    const si = s % NAV.w, sj = (s / NAV.w) | 0; let found = -1;
    for (let r = 1; r < 4 && found < 0; r++) for (let dj = -r; dj <= r && found < 0; dj++) for (let di = -r; di <= r; di++) { const i = si + di, j = sj + dj; if (i < 0 || j < 0 || i >= NAV.w || j >= NAV.h) continue; const n = j * NAV.w + i; if (!blocked[n]) { found = n; break; } }
    if (found < 0) return; s = found;
  }
  hs = 0; dist[s] = 0; hpush(s, 0);
  while (hs > 0) {
    const d = heapD[0]; const i = hpop(); if (d > dist[i]) continue;
    const ci = i % NAV.w, cj = (i / NAV.w) | 0;
    for (const [dx, dz, cost] of DIRS) {
      const ni = ci + dx, nj = cj + dz; if (ni < 0 || nj < 0 || ni >= NAV.w || nj >= NAV.h) continue;
      const n = nj * NAV.w + ni; if (blocked[n]) continue;
      if (dx && dz && (blocked[cj * NAV.w + ni] || blocked[nj * NAV.w + ci])) continue;
      const nd = d + cost; if (nd < dist[n]) { dist[n] = nd; hpush(n, nd); }
    }
  }
}
// distance (in cells) the flow field found from the player to a point; 1e9 = unreachable. Used to check generated levels.
export function flowDist(x, z) { const c = cellAt(x, z); return c < 0 ? 1e9 : dist[c]; }
function bestNeighbor(c) {
  const ci = c % NAV.w, cj = (c / NAV.w) | 0; let best = blocked[c] ? 1e12 : dist[c], bn = -1;
  for (const [dx, dz] of DIRS) {
    const ni = ci + dx, nj = cj + dz; if (ni < 0 || nj < 0 || ni >= NAV.w || nj >= NAV.h) continue;
    const n = nj * NAV.w + ni; if (blocked[n]) continue;
    if (dx && dz && (blocked[cj * NAV.w + ni] || blocked[nj * NAV.w + ci])) continue;
    if (dist[n] < best) { best = dist[n]; bn = n; }
  }
  return bn;
}
export function navDir(x, z, out) {
  const c = cellAt(x, z); if (c < 0) return false;
  let n = bestNeighbor(c); if (n < 0) return false;
  const n2 = bestNeighbor(n); if (n2 >= 0) n = n2; // look two cells ahead for smoother paths
  const tx = NAV.x0 + ((n % NAV.w) + 0.5) * NAV.cs, tz = NAV.z0 + (((n / NAV.w) | 0) + 0.5) * NAV.cs;
  out.set(tx - x, 0, tz - z); const l = out.length(); if (l < 1e-4) return false; out.divideScalar(l); return true;
}
export function navLOS(x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0; const n = Math.ceil(Math.hypot(dx, dz) / 0.25);
  for (let k = 1; k < n; k++) { const c = cellAt(x0 + (dx * k) / n, z0 + (dz * k) / n); if (c < 0 || blocked[c]) return false; }
  return true;
}
