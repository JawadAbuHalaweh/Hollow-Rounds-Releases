// Keeps every menu panel inside the screen on any device (phones in landscape are only ~360px tall).
// A panel that is too big is shrunk with CSS zoom, down to MIN; anything still taller than the screen scrolls
// (the .overlay itself is scrollable, see index.html).
const MIN = 0.62, PAD = 12;

function fitOne(o) {
  const p = o.firstElementChild;
  if (!p || o.classList.contains('hidden')) return;
  p.style.zoom = '';
  const h = p.offsetHeight, w = p.offsetWidth;
  if (!h || !w) return;
  const s = Math.max(MIN, Math.min(1, (innerHeight - PAD) / h, (innerWidth - PAD) / w));
  if (s < 0.99) p.style.zoom = s.toFixed(3);
}

let queued = false;
export function fitPanels() {
  if (queued) return; queued = true;
  // setTimeout, not requestAnimationFrame: rAF stalls while the page is in the background, and the panel must already fit when it comes back
  setTimeout(() => { queued = false; for (const o of document.querySelectorAll('.overlay')) fitOne(o); }, 0);
}

export function initFit() {
  addEventListener('resize', fitPanels);
  addEventListener('orientationchange', fitPanels);
  // overlays open/close by class, and their content is rebuilt (level tabs, upgrades, menu info): refit on both
  const mo = new MutationObserver(fitPanels);
  for (const o of document.querySelectorAll('.overlay')) mo.observe(o, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true, characterData: true });
  if (document.fonts) document.fonts.ready.then(fitPanels);
  fitPanels();
}
