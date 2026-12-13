// Update checker shared by every build.
// The game files (this folder) are published as a "bundle" next to version.json on the public releases site.
// - Desktop (Electron, Windows/Linux/Mac): the app shell downloads the bundle zip, verifies it and reloads.
// - Android (Capacitor): the Capgo updater plugin downloads the zip and swaps to it.
// - Web / iPhone home-screen app: the service worker fetches the new files; we just reload.
// When the app shell itself is too old for a bundle (minShell), the player gets a link to the new installer.
import { lang } from './i18n.js';

export const SITE = 'https://jawadabuhalaweh.github.io/Hollow-Rounds-Releases/';
export const DOWNLOADS = SITE; // the landing page with every installer

const STR = {
  ar: { title: 'يوجد تحديث جديد للعبة', notes: 'الجديد في هذا التحديث:', avail: (v) => `تحديث جديد متوفر: ${v}`, now: 'حدّث الآن', later: 'لاحقًا', working: 'جارٍ التحديث…', fail: 'فشل التحديث، حاول لاحقًا', shell: (v) => `نسخة جديدة من التطبيق (${v}) لازم تنزّلها`, ready: 'التحديث جاهز', reload: 'أعد التشغيل', get: 'تنزيل', ver: 'الإصدار' },
  en: { title: 'A new update is available', notes: "What's new:", avail: (v) => `Update available: ${v}`, now: 'Update now', later: 'Later', working: 'Updating…', fail: 'Update failed, try later', shell: (v) => `A new app version (${v}) must be downloaded`, ready: 'Update ready', reload: 'Restart', get: 'Download', ver: 'Version' },
};
const s = () => STR[lang()];

// newer('1.2.0', '1.10.0') === true
export const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((y[i] || 0) !== (x[i] || 0)) return (y[i] || 0) > (x[i] || 0); } return false; };

const cap = () => window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? window.Capacitor : null;
export const platform = () => (window.hrShell ? 'desktop' : cap() ? 'android' : 'web');
// the dev server only: the installed Android app is itself served from https://localhost, so native shells never count
const isDev = () => platform() === 'web' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !new URLSearchParams(location.search).has('upd');

let local = null;
export async function localVersion() {
  if (!local) local = await fetch('version.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ version: '0.0.0' }));
  return local;
}

// centred window over the menu: title, old -> new version, what's new, and the buttons
let info = null; // { from, to, notes } of the update on offer
function banner(text, buttons) {
  let el = document.getElementById('updModal');
  if (!el) {
    el = document.createElement('div'); el.id = 'updModal';
    el.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.66);padding:16px';
    document.body.appendChild(el);
  }
  el.dir = lang() === 'ar' ? 'rtl' : 'ltr';
  el.innerHTML = '';
  const box = document.createElement('div');
  box.style.cssText = 'width:min(440px,100%);max-height:90vh;overflow:auto;background:linear-gradient(#1c0d0d,#0d0707);border:1px solid #c4161c;border-radius:14px;padding:20px 22px;font:500 15px "Segoe UI",Tahoma,system-ui,sans-serif;color:#eee;box-shadow:0 10px 40px #000;text-align:center';
  const h = document.createElement('div'); h.textContent = info ? s().title : text; h.style.cssText = 'font-size:21px;font-weight:700;color:#f2c14e;margin-bottom:8px'; box.appendChild(h);
  if (info) {
    const v = document.createElement('div'); v.dir = 'ltr'; v.textContent = (info.from ? 'v' + info.from + '  →  ' : '') + 'v' + info.to; v.style.cssText = 'font-size:14px;opacity:.75;margin-bottom:10px'; box.appendChild(v);
    if (text !== s().avail(info.to)) { const p = document.createElement('div'); p.textContent = text; p.style.cssText = 'margin:6px 0 10px'; box.appendChild(p); }
    if (info.notes) {
      const n = document.createElement('div'); n.style.cssText = 'text-align:start;background:rgba(255,255,255,.05);border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:14px;line-height:1.7;white-space:pre-line';
      const b = document.createElement('b'); b.textContent = s().notes; b.style.color = '#f2c14e'; n.appendChild(b); n.appendChild(document.createTextNode('\n' + info.notes)); box.appendChild(n);
    }
  }
  const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:6px';
  for (const [label, fn, main] of buttons) {
    const b = document.createElement('button'); b.textContent = label;
    b.style.cssText = `cursor:pointer;border:1px solid ${main ? '#c4161c' : '#555'};border-radius:8px;padding:9px 22px;margin:0;font:700 16px "Segoe UI",Tahoma,sans-serif;letter-spacing:0;color:#fff;background:${main ? '#c4161c' : '#2a2a2a'}`;
    b.onclick = fn; row.appendChild(b);
  }
  if (!buttons.length) { const sp = document.createElement('div'); sp.textContent = '⏳'; sp.style.fontSize = '22px'; row.appendChild(sp); }
  box.appendChild(row); el.appendChild(box);
  el.style.display = 'flex';
  return el;
}
const hide = () => { const el = document.getElementById('updModal'); if (el) el.style.display = 'none'; };
const openLink = (url) => (window.hrShell ? window.hrShell.openExternal(url) : window.open(url, '_blank'));

async function apply(remote) {
  banner(s().working, []);
  try {
    const p = platform();
    if (p === 'desktop') await window.hrShell.applyUpdate({ url: SITE + remote.bundle, sha256: remote.sha256, version: remote.version });
    else if (p === 'android') {
      const U = cap().Plugins.CapacitorUpdater;
      const b = await U.download({ url: SITE + remote.bundle, version: remote.version, checksum: remote.sha256 });
      await U.set({ id: b.id }); // reloads into the new bundle
    } else {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.update();
      location.reload();
    }
  } catch (e) {
    console.warn('update failed', e);
    banner(s().fail, [[s().later, hide]]);
  }
}

// Only the menu calls this, so an update never interrupts a match.
let checked = false;
export async function checkForUpdates({ force = false } = {}) {
  if ((checked && !force) || isDev()) return null;
  checked = true;
  const p = platform();
  if (p === 'android') cap().Plugins.CapacitorUpdater?.notifyAppReady().catch(() => {}); // tells the plugin this bundle booted fine (else it rolls back)
  try {
    const [mine, remote] = await Promise.all([localVersion(), fetch(SITE + 'version.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json())]);
    if (!newer(mine.version, remote.version)) return null;
    const nt = remote.notes && (remote.notes[lang()] || remote.notes.en || remote.notes.ar);
    info = { from: mine.version, to: remote.version, notes: typeof nt === 'string' ? nt : '' };
    const shellV = p === 'desktop' ? window.hrShell.shellVersion : p === 'android' ? (await cap().Plugins.CapacitorUpdater.getBuiltinVersion?.().catch(() => null))?.version || mine.shell || '1.0.0' : null;
    if (shellV && remote.minShell && newer(shellV, remote.minShell)) {
      banner(s().shell(remote.version), [[s().now, () => { openLink(DOWNLOADS); hide(); }, true], [s().later, hide]]);
    } else {
      banner(s().avail(remote.version), [[s().now, () => apply(remote), true], [s().later, hide]]);
    }
    return remote;
  } catch (e) { return null; } // offline: play the installed version
}

// Web / iPhone: register the offline cache. Native shells serve files themselves.
export function registerServiceWorker() {
  if (platform() !== 'web' || isDev() || !('serviceWorker' in navigator)) return;
  const hadWorker = !!navigator.serviceWorker.controller;
  // a new worker took over: the new files are cached, the page still runs the old ones until a reload
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker) { info = null; banner(s().ready, [[s().reload, () => location.reload(), true], [s().later, hide]]); } });
  navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
}
