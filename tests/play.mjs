// Run with a disposable demo-reverse-audio project in the local Firebase Suite.
// The two isolated browser profiles only see the local emulators and static files.
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const projectId = 'demo-reverse-audio';
const config = {
  apiKey: 'demo-test-local-only',
  projectId,
  authDomain: projectId + '.firebaseapp.com',
  appId: '1:123:web:abc',
  emulator: true,
};
const cdn = 'https://www.gstatic.com/firebasejs/13.5.1/';
const root = new URL('../', import.meta.url);

// Use a real local origin so the browser can connect to the loopback emulators.
async function serve(t, path) {
  const mime = {
    js: 'text/javascript',
    html: 'text/html',
    css: 'text/css',
    json: 'application/json',
    svg: 'image/svg+xml',
    png: 'image/png',
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, base);
    const file = url.pathname.slice(new URL(base).pathname.length) || 'index.html';
    if (!url.href.startsWith(base) || !/^[a-z0-9-]+\.(html|js|css|svg|png|json)$/.test(file))
      return res.writeHead(404).end();
    try {
      res.setHeader('content-type', mime[file.split('.').pop()]);
      if (file === 'firebase-config.js')
        return res.end('export const firebaseConfig=' + JSON.stringify(config));
      res.end(await readFile(new URL(file, root)));
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + path;
  return base;
}

async function profile(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    permissions: ['microphone'],
    serviceWorkers: 'block',
    locale: 'de-DE',
  });
  page.setDefaultTimeout(20000);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (['http://127.0.0.1:8080', 'http://127.0.0.1:9099'].includes(url.origin)) return route.continue();
    if (url.href.startsWith(cdn) && /\/firebase-(app|auth|firestore)\.js$/.test(url.pathname)) {
      const filename = url.pathname.split('/').pop();
      return route.fulfill({
        body: await readFile(new URL('node_modules/firebase/' + filename, root)),
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    }
    if (url.href.startsWith(base)) return route.continue();
    return route.abort();
  });
  return page;
}

async function signIn(page, base, name, start = base) {
  await page.goto(start);
  if (start === base) await page.click('#online');
  const email = name + '@example.com';
  await page.click('#emailLogin');
  await page.fill('#email', email);
  await page.click('#signMail button');
  await page.waitForSelector('#pasteLink,#toast.show');
  if (!(await page.locator('#pasteLink').count())) throw Error(await page.innerText('#toast'));
  const result = await fetch('http://127.0.0.1:9099/emulator/v1/projects/' + projectId + '/oobCodes');
  const { oobCode } = (await result.json()).oobCodes.find((c) => c.email === email);
  // The emulator issues a local code but does not open a mail app. Cover
  // both the normal redirect and pasting the hosted link after a restart.
  const url = start === base ? new URL(start) : new URL('https://' + config.authDomain + '/__/auth/action');
  for (const [k, v] of Object.entries({ mode: 'signIn', apiKey: config.apiKey, oobCode }))
    url.searchParams.set(k, v);
  if (start === base) {
    await page.goto(url.href);
    await page.waitForSelector('#refresh');
    const uid = await page.evaluate(
      async (sdk) => (await import(sdk)).getAuth().currentUser.uid,
      cdn + 'firebase-auth.js',
    );
    const admin = await fetch(
      'http://127.0.0.1:8080/v1/projects/' + projectId + '/databases/(default)/documents/admins/' + uid,
      {
        method: 'PATCH',
        headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { active: { booleanValue: true } } }),
      },
    );
    assert.ok(admin.ok);
    await page.click('#refresh');
  } else {
    url.searchParams.set('continueUrl', start);
    await page.goto(base);
    await page.click('#online');
    await page.click('#emailLogin');
    await page.click('#haveLink');
    assert.equal(await page.inputValue('#email'), email);
    await page.fill('#mailLink', url.href);
    await page.click('#pasteLink button');
    await page.waitForSelector('#username');
    assert.equal(page.url(), start);
  }
  await page.fill('#username', name);
  await page.click('#join .primary');
  await page.waitForSelector('#invite');
  assert.equal(page.url(), base);
}

async function record(page) {
  const mic = page.locator('#take .mic');
  await mic.scrollIntoViewIfNeeded();
  const box = await mic.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForSelector('.live');
  // Give the synthetic microphone a short, audible sample.
  await page.waitForTimeout(740);
  await page.mouse.up();
  await page.waitForSelector('#take [data-play=back]:enabled');
}

for (const path of ['/', '/reverse-audio/']) {
  test(`Zwei getrennte Spieler vom Anmeldelink bis zum letzten Sprechversuch unter ${path}`, { timeout: 120000 }, async (t) => {
    assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
    assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
    const base = await serve(t, path);
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    });
    t.after(() => browser.close());
    const a = await profile(browser, base),
      b = await profile(browser, base);
    const suffix = randomUUID().slice(0, 8);
    await signIn(a, base, 'anna' + suffix);
    const started = performance.now();
    await a.click('#invite');
    const invite = await a.inputValue('#share-url');
    t.diagnostic('Klick bis zum bestätigten Einladungslink im Emulator: ' +
      Math.round(performance.now() - started) + ' ms');
    assert.ok(invite.startsWith(base + '?invite='));
    await signIn(b, base, 'ben' + suffix, invite);
    await a.click('#back');
    await Promise.all([a, b].map((p) => p.click('#friend0')));
    await a.click('#newRound');
    await record(a);
    await a.fill('#answer', 'Fahrrad');
    await a.click('#send');
    await a.click('#confirm');
    await Promise.all([a, b].map((p) => p.click('[data-round][data-status=open]')));
    await b.waitForSelector('#puzzle [data-play=back]');
    assert.equal(await b.locator('#puzzle [data-play=forward]').count(), 0);
    await record(b);
    for (const text of ['Auto', 'Fahrad', 'FAHRRAD!']) {
      await b.fill('#guess', text);
      await b.click('#submitGuess');
      for (const page of [a, b]) await page.locator('.guess').filter({ hasText: text }).waitFor();
      if (text === 'Fahrad') await b.locator('#feedback').filter({ hasText: 'Fast richtig!' }).waitFor();
    }
    await b.waitForSelector('#puzzle [data-play=forward]');
    await a.waitForSelector('#take [data-play=forward]');
    for (const page of [a, b]) {
      await page.locator('#wrong').filter({ hasText: '1 Fehlversuch' }).waitFor();
      assert.match(await page.innerText('#solution'), /Fahrrad/);
      assert.equal(await page.locator('.guess').count(), 3);
      await page.click('#back');
      await page.waitForSelector('[data-round][data-status=solved]');
    }
  });
}
