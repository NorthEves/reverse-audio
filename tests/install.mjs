// node --test tests/install.mjs · local files, disposable browser profiles.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { chromium, webkit } from 'playwright';

const origin = 'https://reverse-audio.test/';
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const safari = iphone + ' Version/18.5 Mobile/15E148 Safari/604.1';
const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0 Mobile Safari/537.36';
const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0 Safari/537.36';

async function open(t, engine, userAgent, mode) {
  const browser = await engine.launch();
  t.after(() => browser.close());
  const mobile = mode !== 'desktop';
  const page = await browser.newPage({
    viewport: mobile ? { width: 320, height: 650 } : { width: 1280, height: 800 },
    userAgent, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
  });
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const url = route.request().url();
    const file = new URL(url).pathname.slice(1) || 'index.html';
    if (!url.startsWith(origin) || !/^[a-z0-9-]+\.(js|html|css|json|svg|png)$/.test(file)) return route.abort();
    // Exercise the real signed-out login screen without loading any SDK.
    if (file === 'firebase-config.js')
      return route.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' });
    if (file === 'cloud.js')
      return route.fulfill({
        contentType: 'text/javascript',
        body: 'export const audioKey = () => {}, connect = async () => ({ listen(next) { next(null); } });',
      });
    return route.fulfill({ path: join(import.meta.dirname, '..', file) });
  });
  await page.addInitScript(mode => {
    if (mode === 'ipad') {
      Object.defineProperty(navigator, 'platform', { value: 'MacIntel' });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
    }
    if (mode === 'ios-app') {
      Object.defineProperty(navigator, 'standalone', { value: true, writable: true });
      window.setStandalone = value => {
        navigator.standalone = value;
        window.dispatchEvent(new Event('pageshow'));
      };
    }
    if (mode === 'android-app') {
      let standalone = true;
      const match = window.matchMedia.bind(window);
      const queries = [];
      window.matchMedia = query => {
        const result = match(query);
        if (/display-mode:\s*standalone/.test(query)) {
          Object.defineProperty(result, 'matches', { get: () => standalone });
          queries.push(result);
        }
        return result;
      };
      window.setStandalone = value => {
        standalone = value;
        for (const q of queries) q.dispatchEvent(new MediaQueryListEvent('change', { matches: value, media: q.media }));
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

async function offer(page) {
  await page.waitForSelector('#installOffer #installApp');
  assert.equal(await page.innerText('#installApp'), 'App installieren');
  assert.equal(await page.locator('#installOffer button').count(), 1);
  assert.equal(await page.isVisible('#dialog'), false);
  await page.waitForSelector('#installHint');
  const hint = await page.innerText('#installHint');
  assert.ok(hint.trim());
  return hint;
}

async function settings(page) {
  await page.click('#settings');
  await page.waitForSelector('#back');
  await page.getByRole('button', { name: 'App installieren', exact: true }).waitFor();
  assert.equal(await page.isVisible('#dialog'), false);
}

async function noOffer(page) {
  assert.equal(await page.locator('#installOffer:visible, #installApp:visible, #installHint:visible, #dialog[open]').count(), 0);
}

for (const [name, ua, mode] of [
  ['iPhone Chrome', iphone + ' CriOS/136.0 Mobile/15E148 Safari/604.1'],
  ['iPhone Safari', safari],
  ['iPad Desktop', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15', 'ipad'],
]) {
  test(name + ' · Teilen bleibt nach altem Ausblenden, Lesen und Neuladen sichtbar', async t => {
    const page = await open(t, webkit, ua, mode);
    await page.evaluate(() => localStorage.setItem('ra3:hideInstall', '1'));
    await page.reload();
    assert.match(await offer(page), /teilen/i);
    await page.tap('#installApp');
    const help = await page.innerText('#dialog[open]');
    assert.equal(await page.innerText('#modal-heading'), 'App installieren');
    assert.match(help, /teilen/i);
    assert.match(help, /home[\s‑-]?(bildschirm|screen)|startbildschirm/i);
    await page.tap('#confirm');
    await offer(page);
    await settings(page);
    await page.tap('#installApp');
    await page.tap('#confirm');
    await page.tap('#back');
    await page.reload();
    assert.match(await offer(page), /teilen/i);
  });
}

for (const [name, ua, instructions, mode] of [
  ['Android Chrome', android, /menü|punkte|⋮/i],
  ['Desktop Chrome', desktop, /menü|punkte|⋮/i, 'desktop'],
  ['Android WebView', android.replace('Pixel 9)', 'Pixel 9; wv)'), /browser|chrome/i],
  ['Unbekannter Browser', 'UnknownBrowser/1.0', /browser|chrome|safari/i],
]) {
  test(name + ' · ohne Browserangebot erscheint die Anleitung erst auf Wunsch', async t => {
    const page = await open(t, chromium, ua, mode);
    assert.match(await offer(page), instructions);
    await page.click('#installApp');
    const help = await page.innerText('#dialog[open]');
    assert.match(help, instructions);
    if (ua === android || ua === desktop) assert.match(help, /seite als app installieren|startbildschirm/i);
    else assert.match(help, /öffne|öffnen|aufrufen|wechsle/i);
    await page.click('#confirm');
    await offer(page);
    await settings(page);
  });
}

async function invite(page, outcome) {
  const prevented = await page.evaluate(outcome => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.prompts = 0;
    window.choiceRead = false;
    event.prompt = async () => { window.prompts++; };
    Object.defineProperty(event, 'userChoice', { get() {
      window.choiceRead = true;
      return Promise.resolve({ outcome, platform: 'web' });
    } });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }, outcome);
  assert.ok(prevented);
  assert.equal(await page.evaluate(() => window.prompts), 0);
}

async function promptOnce(page) {
  await page.tap('#installApp');
  await page.waitForFunction(() => window.choiceRead);
  assert.equal(await page.evaluate(() => window.prompts), 1);
}

test('Android · Abbrechen, erneutes Browserangebot und Neuladen lassen die Taste sichtbar', async t => {
  const page = await open(t, chromium, android);
  await offer(page);
  const original = await page.locator('#installApp').elementHandle();
  await invite(page, 'dismissed');
  assert.ok(await original.evaluate(button => button === document.querySelector('#installApp')));
  await offer(page);
  await promptOnce(page);
  await offer(page);
  await page.reload();
  await offer(page);
  await invite(page, 'dismissed');
  await settings(page);
  await promptOnce(page);
  await page.tap('#back');
  await offer(page);
});

test('Einladung und Login bleiben ungestört, danach verweist die Hilfe auf ein neutrales Ziel', async t => {
  const page = await open(t, webkit, safari);
  await page.goto(origin + '?invite=example');
  await page.waitForSelector('#emailLogin');
  await noOffer(page);
  await page.tap('#emailLogin');
  await page.waitForSelector('#email');
  await noOffer(page);
  await page.tap('#back');
  await page.tap('#back');
  const hint = await offer(page);
  assert.equal(new URL(page.url()).search, '?invite=example');
  await page.tap('#installApp');
  const dialog = page.locator('#dialog[open]');
  assert.doesNotMatch(hint + await dialog.innerHTML(), /example|invite=/i);
  const link = dialog.locator('a');
  assert.equal(await link.evaluate(a => a.href), origin);
  assert.match(await link.getAttribute('rel'), /noreferrer/);
  const help = await dialog.innerText();
  assert.match(help, /startseite|reverse[-.]|spieladresse/i);
  assert.doesNotMatch(help, /(?:home[\s‑-]?bildschirm|startbildschirm) hinzufügen/i);
});

test('Android merkt sich ein spätes Angebot beim Spielen und bleibt im Browser nach appinstalled sichtbar', async t => {
  const page = await open(t, chromium, android);
  await page.tap('#local');
  await page.waitForSelector('#take .mic');
  await invite(page, 'accepted');
  assert.ok(await page.isVisible('#take .mic'));
  await noOffer(page);
  await page.tap('#back');
  await offer(page);
  assert.equal(await page.evaluate(() => window.prompts), 0);
  await promptOnce(page);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await offer(page);
  await settings(page);
  await page.tap('#back');
  await page.reload();
  await offer(page);
});

for (const [engine, ua, mode] of [[webkit, iphone + ' Mobile/15E148', 'ios-app'], [chromium, android, 'android-app']]) {
  test(mode + ' · Angebot folgt dem Wechsel zwischen App und Browser', async t => {
    const page = await open(t, engine, ua, mode);
    await noOffer(page);
    await page.evaluate(() => window.setStandalone(false));
    await offer(page);
    await page.evaluate(() => window.setStandalone(true));
    await noOffer(page);
    await page.tap('#settings');
    await page.waitForSelector('#back');
    await noOffer(page);
    await page.evaluate(() => window.setStandalone(false));
    await page.waitForSelector('#installApp');
    await page.evaluate(() => window.setStandalone(true));
    await noOffer(page);
  });
}
