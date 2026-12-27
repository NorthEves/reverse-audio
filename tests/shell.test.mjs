import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildHosting } from '../tools/build-hosting.mjs';

const root = new URL('../', import.meta.url);
const pagesScope = 'https://example.test/reverse-audio/';
const hostingScope = 'https://reverse.peacefulsooth.com/';
const read = (file) => readFile(new URL(file, root), 'utf8');

async function shell(scope) {
  const handlers = {};
  const urls = new Set();
  const self = {
    registration: { scope },
    addEventListener(name, fn) {
      handlers[name] = fn;
    },
    skipWaiting() {},
  };
  const caches = {
    keys: async () => [],
    open: async () => ({
      addAll: async (items) => items.forEach((item) => urls.add(item.url)),
      match: async (key) => (urls.has(key) ? key : undefined),
    }),
  };
  runInNewContext(await read('sw.js'), { self, caches, URL, Request });
  let install;
  handlers.install({
    waitUntil(task) {
      install = task;
    },
  });
  await install;
  function route(path, mode = 'navigate', method = 'GET') {
    let result;
    handlers.fetch({
      request: { url: new URL(path, scope).href, mode, method },
      respondWith(task) {
        result = task;
      },
    });
    return result;
  }
  return { urls, route };
}

test('Die alte Kachel führt auf die App. Alle statischen Module und Motive liegen im Offline-Cache.', async () => {
  const scope = pagesScope;
  const manifest = JSON.parse(await read('manifest.json'));
  assert.equal(new URL(manifest.start_url, scope).href, scope);
  assert.equal(new URL(manifest.scope, scope).href, scope);
  const { urls } = await shell(scope);
  for (const name of [
    'index.html',
    'app.js',
    'capture.js',
    'style.css',
    'tape.svg',
    'manifest.json',
    ...manifest.icons.map((icon) => icon.src),
  ]) {
    assert.ok(urls.has(new URL(name, scope).href), name);
  }
  for (const url of urls) {
    assert.ok(url.startsWith(scope));
    const name = url.slice(scope.length);
    const file = await readFile(new URL(name, root));
    assert.ok(file.byteLength > 0, name);
    if (!/\.(js|html)$/.test(name)) continue;
    const refs = file.toString().matchAll(/(?:from\s*|src=|href=)['"](\.\/[^'"]+)['"]/g);
    for (const [, reference] of refs) {
      assert.ok(urls.has(new URL(reference, url).href), name + ' benötigt ' + reference);
    }
  }
});

test('App-Symbole für Browser, iOS und Android passen zu Manifest und Startseite', async () => {
  const manifest = JSON.parse(await read('manifest.json'));
  const html = await read('index.html');
  assert.equal(manifest.display, 'standalone');
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\.\/icon-apple\.png"/);
  assert.match(html, /rel="icon"[^>]+href="\.\/icon-192\.png"/);
  for (const [file, side, purpose] of [
    ['icon-apple.png', 180],
    ['icon-192.png', 192, 'any'],
    ['icon.png', 512, 'any'],
    ['icon-maskable.png', 512, 'maskable'],
  ]) {
    const png = await readFile(new URL(file, root));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16), side);
    assert.equal(png.readUInt32BE(20), side);
    if (!purpose) continue;
    const item = manifest.icons.find(icon => icon.src === file);
    assert.equal(item.sizes, side + 'x' + side);
    assert.equal(item.type, 'image/png');
    assert.equal(item.purpose || 'any', purpose);
  }
});

test('Firebase Hosting enthält nur den Service Worker und alle Dateien für den Offline-Start', async t => {
  const scope = hostingScope;
  const { hosting } = JSON.parse(await read('firebase.json'));
  assert.equal(hosting.site, 'reverse-audio-8336f');
  assert.equal(hosting.public, '.firebase/public');
  const temp = await mkdtemp(join(tmpdir(), 'reverse-hosting-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const output = await buildHosting(temp);
  await writeFile(join(output, 'stale.log'), 'stale');
  await buildHosting(temp);
  const { urls } = await shell(scope);
  const expected = ['sw.js', ...Array.from(urls, url => url.slice(scope.length))];
  assert.deepEqual((await readdir(output)).sort(), expected.sort());
  for (const file of expected) {
    assert.deepEqual(await readFile(join(output, file)), await readFile(new URL(file, root)));
  }
});

test('Die Kachel am Domainstamm startet offline und überlässt die Authentifizierung Firebase', async () => {
  const scope = hostingScope;
  const manifest = JSON.parse(await read('manifest.json'));
  const start = new URL(manifest.start_url, scope).href;
  assert.equal(new URL(manifest.scope, scope).href, scope);
  assert.equal(start, scope);
  const { route, urls } = await shell(scope);
  assert.equal(await route(start), scope + 'index.html');
  assert.equal(await route('/?invite=example'), scope + 'index.html');
  assert.equal(await route('/?mode=signIn&oobCode=example'), scope + 'index.html');
  assert.equal(route('/__/auth/action?mode=signIn&oobCode=example'), undefined);
  assert.equal(route('/__/auth/handler'), undefined);
  for (const url of urls) {
    assert.ok(url.startsWith(scope));
    assert.equal(new URL(url).search, '');
    assert.ok(!new URL(url).pathname.startsWith('/__/'));
  }
});

test('Links mit Anmeldecode oder Einladung laden nur das neutrale HTML. Der Service Worker lässt fremde Anfragen durch.', async () => {
  const scope = pagesScope;
  const { urls, route } = await shell(scope);
  for (const path of ['./', './?invite=example', 'index.html?mode=signIn&oobCode=example']) {
    assert.equal(await route(path), scope + 'index.html');
  }
  for (const url of urls) assert.equal(new URL(url).search, '');
  assert.equal(await route('./app.js', 'cors'), scope + 'app.js');
  assert.equal(route('../other-app/'), undefined);
  assert.equal(route('https://accounts.example.test/'), undefined);
  assert.equal(route('index.html', 'navigate', 'POST'), undefined);
  assert.equal(route('firebase-config.js?code=example', 'cors'), undefined);
  assert.equal(route('firestore.rules', 'cors'), undefined);
});
