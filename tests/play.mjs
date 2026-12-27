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

// One round uses a delayed, short two-tone "word" so we can inspect what
// actually arrives at the other player's device in both directions.
function microphone(first) {
  const getUserMedia = async () => {
    const ctx = new AudioContext();
    await ctx.resume();
    await new Promise(resolve => setTimeout(resolve, 220));
    const out = ctx.createMediaStreamDestination(), tone = ctx.createOscillator();
    const when = ctx.currentTime + 0.6;
    tone.frequency.value = first;
    tone.frequency.setValueAtTime(first * 2, when + 0.18);
    tone.connect(out);
    tone.start(when);
    tone.stop(when + 0.36);
    window.source = { ctx, end: when + 0.44 };
    return out.stream;
  };
  Object.defineProperty(navigator, 'mediaDevices', {value: {getUserMedia}});
}

async function received(page, kind, expected) {
  const clip = await page.evaluate(async kind => {
    const vault = await import('./vault.js');
    const keys = (await vault.keys()).filter(key => key.endsWith('/' + kind));
    if (keys.length !== 1) throw Error('Empfangene Aufnahme fehlt oder ist doppelt.');
    const { bytes } = await vault.load(keys[0]);
    const pcm = new Int16Array(bytes, 44);
    const start = pcm.findIndex(n => Math.abs(n) > 4000);
    const end = pcm.findLastIndex(n => Math.abs(n) > 4000);
    function hz(at) {
      let n = 0;
      for (let i = at; i < at + 1600; i++) if (pcm[i] <= 0 && pcm[i+1] > 0) n++;
      return n * 10;
    }
    return {duration: pcm.length / 16000, notes: [hz(start + 320), hz(end - 1920)]};
  }, kind);
  assert.ok(clip.duration > 0.4 && clip.duration < 0.76, JSON.stringify(clip));
  assert.ok(expected.every((n, i) => Math.abs(n - clip.notes[i]) <= 30), JSON.stringify(clip));
  return clip.notes.join(' → ') + ' Hz, ' + clip.duration.toFixed(2) + ' s';
}

// Check the actual hit target. A fixed recorder can obscure an element that
// Playwright still reports as visible, even after scrolling to the field.
async function reachable(page, selector, stage) {
  const control = page.locator(selector);
  await control.waitFor({ state: 'visible' });
  const box = await control.evaluate((el) => {
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
    const x = left + width / 2, y = top + height / 2;
    return {
      x, y, width: innerWidth, height: innerHeight,
      inside: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight,
      hit: el.contains(document.elementFromPoint(x, y)) && !el.disabled && !el.closest('[inert]'),
    };
  });
  assert.ok(box.inside && box.hit, `${stage} · ${selector} nicht erreichbar · ${JSON.stringify(box)}`);
  return box;
}

async function recordingButton(page, stage) {
  // Deliberately avoid auto-scrolling before measuring the recording button.
  const box = await reachable(page, '#take .mic:visible', stage);
  assert.equal(await page.locator('.mic:visible').count(), 1, stage);
  const offset = box.height - box.y;
  assert.ok(Math.abs(box.x - box.width / 2) <= 5, `${stage} · Mikrofon bei x=${box.x}`);
  assert.ok(offset >= 50 && offset <= 140, `${stage} · Mikrofon ${offset}px über dem unteren Rand`);
  return box;
}

async function checkForm(page, selectors) {
  const original = page.viewportSize();
  for (const height of [original.height, 568]) {
    if (height !== original.height) await page.setViewportSize({ width: original.width, height });
    for (const selector of selectors) {
      await page.locator(selector).evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await reachable(page, selector, 'Formular nach Scrollen');
    }
    await page.locator('.round-content').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await recordingButton(page, `Nach Scrollen bis zum Ende bei ${height}px Höhe`);
  }
  await page.setViewportSize(original);
  await recordingButton(page, 'Nach Rückkehr zur vollen Höhe');
}

async function record(page, delayed, role) {
  const { x, y } = await recordingButton(page, role + ' vor der Aufnahme');
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (delayed) {
    assert.equal(await page.innerText('#take .capture-label'), 'Mikrofon startet …');
    assert.equal(await page.locator('#take.live').count(), 0);
  }
  await page.waitForSelector('.live');
  assert.equal(await page.innerText('#take .capture-label'), 'Jetzt sprechen');
  if (delayed) await page.waitForFunction(() => source.ctx.currentTime >= source.end);
  else await page.waitForTimeout(740);
  await page.mouse.up();
  await page.waitForSelector('#take [data-play=back]:enabled');
  await recordingButton(page, role + ' nach der Aufnahme');
}

// Recorder buttons carry the fill on their circular icon. Players can use
// the whole button instead. Compare the rendered fill across both profiles.
async function playbackColors(page, panel, reverse, locked = false) {
  const controls = page.locator(panel);
  await controls.locator('[data-play=back]:enabled').waitFor();
  if (!locked) await controls.locator('[data-play=forward]:enabled').waitFor();
  const colors = await controls.locator('[data-play]:visible').evaluateAll(buttons => buttons.map(button => {
    const icon = getComputedStyle(button.querySelector('.play-icon')).backgroundColor;
    const fill = icon === 'rgba(0, 0, 0, 0)' ? getComputedStyle(button).backgroundColor : icon;
    return [button.dataset.play, fill];
  }));
  assert.deepEqual(colors.map(([direction]) => direction).sort(), locked ? ['back'] : ['back', 'forward']);
  for (const [direction, fill] of colors) {
    const [r, g, b, alpha = 1] = fill.match(/[\d.]+/g).map(Number);
    const high = Math.max(r, g, b), low = Math.min(r, g, b);
    assert.ok(alpha >= 0.9, `${panel} · ${direction} ohne deckende Fläche · ${fill}`);
    if (direction === 'back') {
      assert.ok(high - low >= 40, `${panel} · Rückwärts deutlich farbig · ${fill}`);
      reverse ??= fill;
      assert.equal(fill, reverse, panel + ' · Einheitliche Rückwärtsfarbe');
    } else {
      assert.ok(high - low <= 16 && low >= 20 && high <= 230, `${panel} · Vorwärts grau · ${fill}`);
    }
  }
  return reverse;
}

async function checkSlots(sender, receiver, count) {
  for (const [page, title] of [[sender, 'Von dir'], [receiver, 'Für dich']]) {
    const section = page.locator('#history .round-section').filter({
      has: page.getByRole('heading', { name: title, exact: true }),
    });
    await section.getByText(`${count} von 3 offen`, { exact: true }).waitFor();
    assert.equal(await section.locator('[data-status=open]').count(), count, title);
    assert.equal(await page.isDisabled('#newRound'), page === sender && count === 3, title);
  }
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
    const delayed = path === '/';
    if (delayed) {
      await a.addInitScript(microphone, 360);
      await b.addInitScript(microphone, 440);
    }
    const suffix = randomUUID().slice(0, 8);
    await signIn(a, base, 'anna' + suffix);
    // Let the first friends snapshot replace the loading line before clicking.
    // The taller empty state can otherwise move the invite button during a tap.
    await a.locator('#friends').getByRole('heading', { name: 'Noch keine Freunde' }).waitFor();
    const started = performance.now();
    await a.click('#invite');
    await a.waitForSelector('#invite-link');
    await a.waitForSelector('#share-url, #invite-link [role=alert]');
    if (await a.locator('#invite-link [role=alert]').count())
      assert.fail(await a.innerText('#invite-link [role=alert]'));
    const invite = await a.inputValue('#share-url');
    t.diagnostic('Klick bis zum bestätigten Einladungslink im Emulator: ' +
      Math.round(performance.now() - started) + ' ms');
    assert.ok(invite.startsWith(base + '?invite='));
    await signIn(b, base, 'ben' + suffix, invite);
    await a.click('#back');
    await Promise.all([a, b].map((p) => p.click('#friend0')));
    await checkSlots(a, b, 0);
    await a.click('#newRound');
    await a.waitForSelector('#answer');
    assert.doesNotMatch(await a.textContent('#app'), /Prüfe die Schreibweise/i);
    await record(a, delayed, 'Rätsel');
    const reverse = await playbackColors(a, '#take');
    await a.fill('#answer', 'Fahrrad');
    await checkForm(a, ['#answer', '#send']);
    await a.click('#send');
    await a.click('#confirm');
    await checkSlots(a, b, 1);
    const first = await a.getAttribute('[data-round][data-status=open]', 'data-round');
    // Fill the sender's remaining places on the primary route. Keep playing
    // the original round by id, independent of the order of live updates.
    const total = path === '/' ? 3 : 1;
    for (let count = 2; count <= total; count++) {
      await a.click('#newRound');
      await record(a, delayed, 'Rätsel ' + count);
      await a.fill('#answer', 'Rätsel ' + count);
      await a.click('#send');
      await a.click('#confirm');
      await checkSlots(a, b, count);
    }
    await Promise.all([a, b].map((p) => p.click(`[data-round="${first}"][data-status=open]`)));
    await playbackColors(a, '#puzzle', reverse);
    await playbackColors(b, '#puzzle', reverse, true);
    assert.equal(await b.locator('#puzzle [data-play=forward]').count(), 0);
    if (delayed) t.diagnostic('Empfangenes Rätsel · ' + await received(b, 'original', [720, 360]));
    await record(b, delayed, 'Sprechversuch');
    await playbackColors(b, '#take', reverse);
    await b.click('#reveal');
    await b.waitForSelector('#dialog[open]');
    await b.click('#dismiss');
    assert.equal(await b.locator('.guess').count(), 0, 'Auflösen öffnet nur die Rückfrage');
    for (const text of ['Auto', 'Fahrad', 'FAHRRAD!']) {
      await b.fill('#guess', text);
      await b.click('#submitGuess');
      for (const page of [a, b]) await page.locator('.guess').filter({ hasText: text }).waitFor();
      if (text === 'FAHRRAD!') continue;
      await b.waitForSelector('#app:not([inert]) #submitGuess:enabled');
      await recordingButton(b, 'Nach Tipp ' + text);
      if (text === 'Fahrad') {
        await b.locator('#feedback').filter({ hasText: 'Fast richtig!' }).waitFor();
        await checkForm(b, ['#guess', '#submitGuess', '#reveal']);
      }
    }
    await b.waitForSelector('#puzzle [data-play=forward]');
    await a.waitForSelector('#take [data-play=forward]');
    if (delayed) t.diagnostic('Empfangener Versuch · ' + await received(a, 'attempt', [440, 880]));
    for (const page of [a, b]) {
      assert.equal(await page.locator('.mic:visible').count(), 0, 'Nach Rundenende keine Aufnahmetaste');
      await playbackColors(page, '#puzzle', reverse);
      await playbackColors(page, '#take', reverse);
      await page.locator('#wrong').filter({ hasText: '1 Fehlversuch' }).waitFor();
      assert.match(await page.innerText('#solution'), /Fahrrad/);
      assert.equal(await page.locator('.guess').count(), 3);
      await page.click('#back');
      await page.waitForSelector('[data-round][data-status=solved]');
    }
    await checkSlots(a, b, total - 1);
  });
}
