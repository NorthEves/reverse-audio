// Bump the release together with every change to the files in the shell.
const scope = self.registration.scope;
const prefix = 'reverse-audio-shell:' + scope + ':';
const release = prefix + '3.0.8-2';
const index = new URL('index.html', scope).href;
const shell = new Set(
  [
    'index.html',
    'manifest.json',
    'icon-apple.png',
    'icon-maskable.png',
    'icon.png',
    'icon-192.png',
    'tape.svg',
    'style.css',
    'metrics.css',
    'app.js',
    'install.js',
    'ui.js',
    'audio.js',
    'capture.js',
    'local.js',
    'online.js',
    'friends.js',
    'login.js',
    'manage.js',
    'metrics.js',
    'firebase-config.js',
    'cloud.js',
    'game.js',
    'proof.js',
    'vault.js',
  ].map((path) => new URL(path, scope).href),
);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(release);
      // addAll is atomic. If one file is missing the previous app keeps working.
      await cache.addAll([...shell].map((url) => new Request(url, { cache: 'reload' })));
      // v2 was a single inline page. Later versions import modules, so keep
      // their worker active until all tabs using that release have closed.
      const olderShell = (await caches.keys()).some((k) => k.startsWith(prefix) && k !== release);
      if (!olderShell) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== release) await caches.delete(key);
        // v2 used a shared cache name. Only remove entries from this app's path.
        if (/^reverse-audio-v[12](?:\.\d+)*$/.test(key)) {
          const old = await caches.open(key);
          for (const req of await old.keys()) {
            if (req.url.startsWith(scope)) await old.delete(req);
          }
          if (!(await old.keys()).length) await caches.delete(key);
        }
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  let key = request.url;
  if (request.mode === 'navigate') {
    // Serve the canonical HTML without caching login codes or invitations.
    // The address bar keeps the full URL so the page can handle those links.
    const page = new URL(key);
    page.search = page.hash = '';
    if (page.href !== scope && page.href !== index) return;
    key = index;
  }
  if (!shell.has(key)) return;
  event.respondWith(
    caches
      .open(release)
      .then((cache) => cache.match(key))
      .then((hit) => hit || fetch(request)),
  );
});
