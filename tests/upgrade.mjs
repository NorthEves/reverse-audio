// Run from a clone containing the v2.2 commit with node --test tests/upgrade.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import test from 'node:test';
import { chromium } from 'playwright';

const root = new URL('../', import.meta.url);
const v2 = '726aeed7f9c1adb695f38a0fbb958c6b92f0acb4';
const mime = {
  html: 'text/html', js: 'text/javascript', css: 'text/css',
  json: 'application/json', svg: 'image/svg+xml', png: 'image/png',
};

// Keep one origin, one manifest start URL and one browser profile across releases.
async function serve(t) {
  const old = new Map();
  for (const file of ['index.html', 'sw.js', 'manifest.json', 'icon.svg', 'icon.png']) {
    old.set(file, execFileSync('git', ['show', v2 + ':' + file], { cwd: root }));
  }
  let release = 'old';
  const server = createServer(async (req, res) => {
    if (release === 'offline') return res.destroy();
    const file = /^\/reverse-audio\/([a-z0-9-]+\.(?:html|js|css|json|svg|png))?$/.exec(req.url);
    if (!file) return res.writeHead(404).end();
    const name = file[1] || 'index.html';
    if (release === 'interrupted' && name === 'vault.js') return res.writeHead(503).end();
    try {
      let body;
      if (release === 'old') body = old.get(name);
      else if (name === 'firebase-config.js') body = 'export const firebaseConfig = null;';
      else body = await readFile(new URL(name, root));
      if (!body) return res.writeHead(404).end();
      res.setHeader('content-type', mime[name.split('.').pop()]);
      res.setHeader('cache-control', 'no-store');
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const scope = 'http://127.0.0.1:' + server.address().port + '/reverse-audio/';
  const previous = JSON.parse(old.get('manifest.json'));
  const current = JSON.parse(await readFile(new URL('manifest.json', root)));
  assert.equal(current.scope, previous.scope);
  assert.equal(current.start_url, previous.start_url);
  return { url: new URL(previous.start_url, scope).href, publish(name) { release = name; } };
}

test('Dieselbe Kachel übernimmt die v2.2-Aufnahme und spielt sie in v3 offline ab', { timeout: 45000 }, async t => {
  const { url, publish } = await serve(t);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ permissions: ['microphone'] });
  await context.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  const page = await context.newPage();
  context.setDefaultTimeout(7000);
  await page.goto(url);
  await page.getByText('v2.2').waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.click('#rec');
  await page.getByText('00:01', { exact: true }).waitFor();
  await page.click('#rec');
  await page.getByText('Aufnahme gespeichert').waitFor();
  await page.click('#next');
  await page.waitForSelector('body[data-slot=b]');

  // The legacy worker fetches and caches HTML before all v3 modules arrive.
  publish('interrupted');
  await Promise.all([
    page.waitForResponse(r => r.url() === url + 'vault.js' && r.status() === 503),
    page.reload(),
  ]);
  const retry = page.getByRole('button', { name: 'Erneut laden' });
  await retry.waitFor();
  publish('offline');
  await context.setOffline(true);
  await page.reload();
  await retry.waitFor();

  publish('new');
  await context.setOffline(false);
  await retry.click();
  await page.getByText('Eure Runde fortsetzen').waitFor();
  await t.waitFor(async () => {
    const installed = await page.evaluate(async () =>
      (await caches.match('./app.js'))?.ok &&
      !(await caches.has('reverse-audio-v2.2')) &&
      (await navigator.serviceWorker.ready).active?.state === 'activated');
    assert.ok(installed, 'v3 must replace the old worker and its cache');
  }, { timeout: 10000 });
  await page.close();

  publish('offline');
  await context.setOffline(true);
  const reopened = await context.newPage();
  const response = await reopened.goto(url);
  assert.ok(response.fromServiceWorker());
  await reopened.click('#local');
  await reopened.waitForSelector('#puzzle [data-play=back]');
  assert.equal(await reopened.locator('#puzzle [data-play=forward]').count(), 0);
  await reopened.click('#puzzle [data-play=back]');
  await reopened.waitForSelector('#puzzle .played');
  await reopened.click('#reveal');
  await reopened.click('#dialog[open] #confirm');
  await reopened.click('#puzzle [data-play=forward]');
  await reopened.waitForSelector('#puzzle .played');
  await reopened.click('#back');
  await reopened.waitForSelector('#take .mic');
  assert.equal(await reopened.locator('#puzzle [data-play=forward]').count(), 0);
});
