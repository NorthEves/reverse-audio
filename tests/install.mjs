// node --test tests/install.mjs · local files, disposable browser profiles.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { chromium, webkit } from 'playwright';

const origin = 'https://reverse-audio.test/';
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0 Mobile Safari/537.36';

async function open(t, engine, userAgent, mode) {
  const browser = await engine.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 320, height: 650 }, userAgent, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  });
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const url = route.request().url();
    const file = new URL(url).pathname.slice(1) || 'index.html';
    if (!url.startsWith(origin) || !/^[a-z0-9-]+\.(js|html|css|json|svg|png)$/.test(file)) return route.abort();
    if (file === 'firebase-config.js')
      return route.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = null;' });
    return route.fulfill({ path: join(import.meta.dirname, '..', file) });
  });
  await page.addInitScript(mode => {
    if (mode === 'ipad') {
      Object.defineProperty(navigator, 'platform', { value: 'MacIntel' });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
    }
    if (mode === 'ios-app') Object.defineProperty(navigator, 'standalone', { value: true });
    if (mode === 'android-app') {
      const match = window.matchMedia.bind(window);
      window.matchMedia = query => {
        const result = match(query);
        if (/display-mode:\s*standalone/.test(query)) Object.defineProperty(result, 'matches', { value: true });
        return result;
      };
    }
  }, mode);
  await page.goto(origin);
  await page.waitForSelector('#local');
  assert.equal(await page.isVisible('#dialog'), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1));
  return page;
}

for (const [name, ua, mode] of [
  ['iPhone Chrome', iphone + ' CriOS/136.0 Mobile/15E148 Safari/604.1'],
  ['iPhone Safari', iphone + ' Version/18.5 Mobile/15E148 Safari/604.1'],
  ['iPad Desktop', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15', 'ipad'],
]) {
  test(name + ' · Hinweis ausblenden, Anleitung in den Einstellungen behalten', async t => {
    const page = await open(t, webkit, ua, mode);
    await page.waitForSelector('#installOffer #installApp');
    assert.equal(await page.innerText('#installApp'), 'App installieren');
    await page.tap('#hideInstall');
    await page.reload();
    await page.waitForSelector('#settings');
    assert.equal(await page.isVisible('#installOffer'), false);
    await page.tap('#settings');
    await page.getByRole('button', { name: 'App installieren', exact: true }).tap();
    assert.equal(await page.innerText('#modal-heading'), 'App installieren');
    const help = await page.innerText('#dialog[open]');
    assert.match(help, /teilen/i);
    assert.match(help, /home[\s‑-]?(bildschirm|screen)|startbildschirm/i);
    await page.tap('#confirm');
    await page.tap('#back');
    assert.equal(await page.isVisible('#installOffer'), false);
  });
}

test('Android ohne Installationsereignis zeigt erst auf Wunsch eine Menüanleitung', async t => {
  const page = await open(t, chromium, android);
  assert.equal(await page.innerText('#installApp'), 'App installieren');
  await page.tap('#installOffer #installApp');
  const help = await page.innerText('#dialog[open]');
  assert.match(help, /menü|punkte|⋮/i);
  assert.match(help, /installieren|startbildschirm/i);
  await page.tap('#confirm');
  assert.equal(await page.isVisible('#dialog'), false);
  assert.equal(await page.isVisible('#installOffer'), false);
});

test('Android · Ablehnen bleibt auch nach neuem Browserangebot und Neustart wirksam', async t => {
  const page = await open(t, chromium, android);
  const offer = () => page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { window.prompted = true; };
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  const original = await page.locator('#installApp').elementHandle();
  assert.ok(await offer());
  assert.ok(await original.evaluate(button => button === document.querySelector('#installApp')));
  assert.equal(await page.innerText('#installApp'), 'App installieren');
  await page.tap('#installApp');
  await page.waitForSelector('#installOffer', { state: 'hidden' });
  await page.reload();
  await page.waitForSelector('#settings');
  assert.ok(await offer());
  assert.equal(await page.isVisible('#installOffer'), false);
  assert.equal(await page.evaluate(() => !!window.prompted), false);
  await page.tap('#settings');
  await page.tap('#installApp');
  assert.ok(await page.evaluate(() => window.prompted));
});

test('Keine Installationsanleitung in einem eingebetteten Android-Browser', async t => {
  const page = await open(t, chromium, android.replace('Pixel 9)', 'Pixel 9; wv)'));
  assert.equal(await page.isVisible('#installApp'), false);
  await page.tap('#settings');
  assert.equal(await page.isVisible('#installApp'), false);
});

test('Solange der Einladungslink in der Adresszeile steht, bleibt die Anleitung verborgen', async t => {
  const page = await open(t, webkit, iphone + ' Version/18.5 Mobile/15E148 Safari/604.1');
  await page.goto(origin + '?invite=example');
  await page.tap('#back');
  await page.waitForSelector('#settings');
  assert.equal(new URL(page.url()).search, '?invite=example');
  assert.equal(await page.isVisible('#installApp'), false);
  await page.tap('#settings');
  assert.equal(await page.isVisible('#installApp'), false);
});

test('Android merkt sich ein spätes Angebot beim Spielen und fragt erst nach Antippen', async t => {
  const page = await open(t, chromium, android);
  await page.tap('#local');
  await page.waitForSelector('#take .mic');
  const prevented = await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.prompts = 0;
    event.prompt = async () => { window.prompts++; };
    Object.defineProperty(event, 'userChoice', { get() {
      window.choiceRead = true;
      return Promise.resolve({ outcome: 'accepted', platform: 'web' });
    } });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.ok(prevented);
  assert.ok(await page.isVisible('#take .mic'));
  assert.equal(await page.locator('#installOffer:visible, #installApp:visible, #dialog[open]').count(), 0);
  await page.tap('#back');
  await page.waitForSelector('#installOffer #installApp');
  assert.equal(await page.evaluate(() => window.prompts), 0);
  await page.tap('#installApp');
  await page.waitForFunction(() => window.choiceRead);
  assert.equal(await page.evaluate(() => window.prompts), 1);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await page.waitForSelector('#installOffer', { state: 'hidden' });
  assert.equal(await page.isVisible('#dialog'), false);
  await page.tap('#settings');
  assert.equal(await page.isVisible('#installApp'), false);
});

for (const [engine, ua, mode] of [[webkit, iphone + ' Mobile/15E148', 'ios-app'], [chromium, android, 'android-app']]) {
  test(mode + ' · bereits installierte App ohne erneutes Angebot', async t => {
    const page = await open(t, engine, ua, mode);
    assert.equal(await page.isVisible('#installOffer'), false);
    await page.tap('#settings');
    await page.waitForSelector('#back');
    assert.equal(await page.isVisible('#installApp'), false);
  });
}
