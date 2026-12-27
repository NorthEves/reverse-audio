import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const scope = 'https://example.test/reverse-audio/';
const read = (file) => readFile(new URL(file, root), 'utf8');

async function shell() {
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
  const manifest = JSON.parse(await read('manifest.json'));
  assert.equal(new URL(manifest.start_url, scope).href, scope);
  assert.equal(new URL(manifest.scope, scope).href, scope);
  const { urls } = await shell();
  for (const name of [
    'index.html',
    'app.js',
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

test('Links mit Anmeldecode oder Einladung laden nur das neutrale HTML. Der Service Worker lässt fremde Anfragen durch.', async () => {
  const { urls, route } = await shell();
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
