const SCOPE = new URL(self.registration.scope);
const PREFIX = 'metabolic-shell-v9:' + encodeURIComponent(SCOPE.href) + ':';
const CACHE = PREFIX + 'METABOLIC_BUILD_ID';
const resolve = path => new URL(path, SCOPE).href;
const SHELL = ['./', './index.html', './style.css', './metabolism.mjs', './aurora.mjs', './planner.mjs', './somniel.mjs', './journal-sync.mjs', './somniel-identity.mjs', './somniel-panel.mjs', './somniel-account-manager.mjs', './media/aurora.svg', './motion.mjs', './dev-preview.mjs', './app.mjs', './core.mjs',
  './catalog.mjs', './catalog-config.mjs', './scanner.mjs',
  './icon.svg', './brand.svg', './brand-dark.svg', './media/strength.jpg', './media/bodyweight.jpg', './media/cardio.jpg', './media/lower-body.jpg', './manifest.webmanifest'].map(resolve);
const URLS = new Set([...SHELL, ...['./catalog.json', './exercises.json',
  './zxing-browser.min.js'].map(resolve)]);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(PREFIX) && key !== CACHE)
    .map(key => caches.delete(key)))));
  // Keep the normal waiting lifecycle; neither take over nor reload an open diary.
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  const index = resolve('./index.html');
  const shellNavigation = request.mode === 'navigate' &&
    (url.origin + url.pathname === SCOPE.href || url.origin + url.pathname === index);
  const staticAsset = URLS.has(request.url);
  if (request.method !== 'GET' || !(staticAsset || shellNavigation)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Unversioned shell and config must use the deployed bytes when online.
      // Network First also lets catalog/vendor content refresh at its own pace.
      const response = await fetch(request, { cache: 'no-cache' });
      if (staticAsset && response.ok && response.type === 'basic' && !response.redirected) {
        try { await cache.put(request, response.clone()); } catch { /* Quota may be full. */ }
      }
      return response;
    } catch (error) {
      const saved = await cache.match(request) || (shellNavigation ? await cache.match(index) : undefined);
      if (saved) return saved;
      throw error;
    }
  })());
});
