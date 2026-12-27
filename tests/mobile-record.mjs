// node --test tests/mobile-record.mjs (Playwright Chromium and WebKit)
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import test from 'node:test';
import { chromium, webkit } from 'playwright';

async function serve(t) {
  const root = new URL('../', import.meta.url);
  const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css',
    svg: 'image/svg+xml', png: 'image/png', json: 'application/json' };
  const server = createServer(async (req, res) => {
    const file = req.url.slice(1) || 'index.html';
    if (!/^[a-z0-9-]+\.(js|css|html|json|svg|png)$/.test(file)) return res.writeHead(404).end();
    try {
      res.setHeader('content-type', mime[file.split('.').pop()]);
      if (file === 'firebase-config.js') return res.end('export const firebaseConfig = null;');
      res.end(await readFile(new URL(file, root)));
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port + '/';
}

// Only the microphone is synthetic. Schedule notes on the source clock,
// independently of when the app considers the recording ready.
function delayedMic() {
  async function getUserMedia() {
    const ctx = new AudioContext();
    await ctx.resume();
    await new Promise(resolve => setTimeout(resolve, 250));
    const dest = ctx.createMediaStreamDestination();
    const silent = ctx.createMediaStreamDestination();
    const mute = ctx.createGain();
    mute.gain.value = 0;
    const oscillator = ctx.createOscillator();
    const start = ctx.currentTime;
    const onset = start + 0.7;
    oscillator.frequency.value = 800;
    oscillator.frequency.setValueAtTime(400, onset + 0.16);
    oscillator.connect(dest);
    oscillator.connect(mute).connect(silent);
    oscillator.start(onset);
    oscillator.stop(onset + 0.4);
    const stream = window.mode === 'silence' ? silent.stream : dest.stream;
    window.source = { ctx, start, track: stream.getAudioTracks()[0], silent };
    return stream;
  }
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia } });
  // In the failure case only the native encoder gets silence. The real
  // AudioWorklet receives both notes and must recover them on release.
  window.MediaRecorder = class extends MediaRecorder {
    constructor(stream, options) {
      const failed = window.mode === 'encoder';
      super(failed ? source.silent.stream : stream, options);
      if (failed) this.addEventListener('dataavailable', e => { source.raw = e.data; });
    }
  };
  new MutationObserver(() => {
    const s = window.source;
    if (s && document.querySelector('#take.live')) s.live ??= s.ctx.currentTime - s.start;
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    this.muted = true;
    window.playback = fetch(this.src).then(r => r.arrayBuffer());
    this.addEventListener('ended', () => { window.finished = true; }, { once: true });
    return play.call(this);
  };
}

async function signal(key = 'a') {
  const result = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function stored() {
    const db = await result(indexedDB.open('reverse-audio-local'));
    const clip = await result(db.transaction('clips').objectStore('clips').get(key));
    db.close();
    if (!clip) throw Error(document.querySelector('#toast').textContent || 'Noch nicht gespeichert');
    return clip.blob.arrayBuffer();
  }
  const decoder = new OfflineAudioContext(1, 1, 48000);
  const bytes = key === 'playback' ? window.playback : key === 'encoder' ? source.raw.arrayBuffer() : stored();
  const data = await decoder.decodeAudioData(await bytes);
  const pcm = data.getChannelData(0);
  if (key === 'encoder') return data.duration > 0 && pcm.every(sample => Math.abs(sample) < 1 / 32768);
  const first = pcm.findIndex(sample => Math.abs(sample) > 0.15);
  const last = pcm.findLastIndex(sample => Math.abs(sample) > 0.15);
  // Count upward zero crossings in an 80 ms window inside each note.
  function frequency(at) {
    let count = 0;
    for (let i = at; i < at + 3840; ++i) if (pcm[i] <= 0 && pcm[i + 1] > 0) count++;
    return count / 0.08;
  }
  return {
    duration: data.duration, leading: first / 48000, signal: (last - first) / 48000,
    first: frequency(first + 960), last: frequency(last - 4800),
  };
}

// Measure before Playwright has a chance to scroll a misplaced button into view.
async function checkMic(page, stage, reference) {
  const mic = page.locator('#take .mic');
  await mic.waitFor({ state: 'visible' });
  const { width, height } = page.viewportSize();
  for (const bottom of [false, true]) {
    const box = await mic.evaluate(async (button, bottom) => {
      const doc = document.scrollingElement;
      const content = document.querySelector('.round-content');
      content.scrollTop = bottom ? content.scrollHeight : 0;
      await new Promise(resolve => requestAnimationFrame(resolve));
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      return {
        x, y, top: rect.top, bottom: rect.bottom,
        overflow: Math.max(doc.scrollWidth - doc.clientWidth, content.scrollWidth - content.clientWidth),
        reachable: !button.disabled && button.contains(document.elementFromPoint(x, y)),
      };
    }, bottom);
    const info = stage + (bottom ? ' unten' : ' oben') + ' · ' + JSON.stringify(box);
    assert.ok(box.overflow <= 1, 'Horizontaler Überlauf · ' + info);
    assert.ok(box.reachable && box.top >= 0 && box.bottom <= height, 'Taste verdeckt · ' + info);
    assert.ok(Math.abs(box.x - width / 2) <= 5, 'Taste nicht mittig · ' + info);
    assert.ok(height - box.y >= 50 && height - box.y <= 140, 'Abstand zum unteren Rand · ' + info);
    reference ??= box;
    assert.ok(Math.hypot(box.x - reference.x, box.y - reference.y) <= 3, 'Taste verschoben · ' + info);
  }
  return reference;
}

async function hold(page, mode) {
  await page.evaluate(value => { window.source = null; window.mode = value; }, mode);
  const mic = page.locator('#take .mic');
  const label = page.locator('#take .capture-label');
  await mic.hover();
  const initial = await mic.boundingBox();
  await page.mouse.down();
  assert.match(await label.innerText(), /Mikrofon startet/);
  await page.waitForFunction(() => window.source && source.ctx.currentTime - source.start >= 0.55);
  assert.equal(await label.innerText(), 'Jetzt sprechen');
  const active = await mic.boundingBox();
  assert.ok(Math.hypot(active.x - initial.x, active.y - initial.y) < 2, 'Aufnahmetaste verschoben');
  assert.ok((await label.boundingBox()).y < active.y);
  await page.waitForFunction(() => window.source && source.ctx.currentTime - source.start >= 1.18);
  await page.mouse.up();
  await page.waitForFunction(() => source.track.readyState === 'ended');
  return page.evaluate(() => source.live);
}

function checkNotes(t, clip, label) {
  const ms = time => Math.round(time * 1000) + ' ms';
  t.diagnostic(label + ' · ' + ms(clip.duration) + ' gesamt · ' + ms(clip.leading) +
    ' Vorlauf · ' + ms(clip.signal) + ' Signal · ' + clip.first + ' → ' + clip.last + ' Hz');
  assert.ok(Math.abs(clip.first - 800) < 40 && Math.abs(clip.last - 400) < 40);
  assert.ok(clip.signal > 0.34 && clip.signal < 0.45);
  assert.ok(clip.leading > 0.05 && clip.leading < 0.2);
  assert.ok(clip.duration > 0.45 && clip.duration < 0.8);
}

// On the recorder the round icon carries the fill. Players use the entire button.
async function checkColors(page, reverse) {
  const colors = await page.locator('[data-play]').evaluateAll(buttons => buttons.map(button => {
    const icon = getComputedStyle(button.querySelector('.play-icon')).backgroundColor;
    const fill = icon === 'rgba(0, 0, 0, 0)' ? getComputedStyle(button).backgroundColor : icon;
    return [button.dataset.play, fill];
  }));
  for (const [direction, fill] of colors) {
    const [r, g, b, alpha = 1] = fill.match(/[\d.]+/g).map(Number);
    assert.ok(alpha > 0, 'Fehlende Farbfläche · ' + direction);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (direction === 'back') {
      assert.ok(spread > 25, 'Rückwärts farbig · ' + fill);
      reverse ??= fill;
      assert.equal(fill, reverse, 'Einheitliche Rückwärtsfarbe');
    } else assert.ok(spread < 16, 'Vorwärts grau · ' + fill);
  }
  return reverse;
}

const profiles = [
  [chromium, 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Mobile Safari/537.36'],
  [webkit, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'],
];

for (const [engine, userAgent] of profiles) {
  test(engine.name() + ' · Position der Aufnahmetaste, verspätete Freigabe und stummer Vorlauf', { timeout: 30000 }, async t => {
    const origin = await serve(t);
    // A disposable, non-private profile lets WebKit persist IndexedDB blobs.
    const context = await engine.launchPersistentContext('', {
      viewport: engine === chromium ? { width: 320, height: 650 } : { width: 390, height: 844 },
      isMobile: true, hasTouch: true, reducedMotion: 'reduce', userAgent, serviceWorkers: 'block',
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.route('**/*', route => {
      const url = route.request().url();
      return url.startsWith(origin) || url.startsWith('blob:' + origin) ? route.continue() : route.abort();
    });
    await page.addInitScript(delayedMic);
    await page.goto(origin);
    await page.tap('#local');

    const position = await checkMic(page, 'Vor der Aufnahme');
    await page.tap('#take .mic');
    await page.waitForFunction(() => window.source?.track.readyState === 'ended');
    assert.ok(await page.isDisabled('#pass'));

    const live = await hold(page, 'normal');
    await page.waitForSelector('#pass:enabled');
    await checkMic(page, 'Mit Original', position);
    const reverse = await checkColors(page);
    const clip = await t.waitFor(() => page.evaluate(signal), { timeout: 2000 });
    checkNotes(t, clip, 'Bereit nach ' + Math.round(live * 1000) + ' ms');
    assert.ok(live >= 0.04 && live < 0.7);

    await hold(page, 'silence');
    await page.locator('#toast.show').filter({ hasText: /bisherige Aufnahme bleibt erhalten/i }).waitFor();
    assert.match(await page.innerText('#toast'), /keinen Ton|still/i);
    assert.deepEqual(await page.evaluate(signal), clip);
    await checkMic(page, 'Nach verworfener Aufnahme', position);
    await page.tap('#take [data-play=back]');
    await page.waitForFunction(() => window.finished);
    const reversed = await page.evaluate(signal, 'playback');
    assert.ok(Math.abs(reversed.first - 400) < 40 && Math.abs(reversed.last - 800) < 40);
    assert.ok(Math.abs(reversed.duration - clip.duration) < 0.01);
    await page.tap('#pass');
    await page.waitForSelector('#puzzle');
    await checkMic(page, 'Nach der Übergabe', position);
    await hold(page, 'encoder');
    assert.ok(await page.evaluate(signal, 'encoder'), 'Der simulierte Encoderfehler muss eine stumme Datei liefern');
    const recovered = await t.waitFor(() => page.evaluate(signal, 'b'), { timeout: 2000 });
    checkNotes(t, recovered, 'Wiederhergestellt');

    async function checkAttempt(stage) {
      await checkMic(page, stage, position);
      await page.waitForSelector('#puzzle [data-play=back]:enabled');
      await page.waitForSelector('#take [data-play=forward]:enabled');
      assert.equal(await page.locator('#puzzle [data-play=forward]').count(), 0);
      assert.deepEqual(await page.evaluate(signal), clip);
      assert.deepEqual(await page.evaluate(signal, 'b'), recovered);
      await checkColors(page, reverse);
    }
    await checkAttempt('Mit Sprechversuch');
    await page.tap('#reveal');
    await page.tap('#dialog[open] #dismiss');
    await checkAttempt('Nach Abbruch');
    for (const action of ['#back', '#tryAgain']) {
      await page.tap('#reveal');
      await page.waitForSelector('#dialog[open]');
      assert.equal(await page.locator('#puzzle [data-play=forward]').count(), 0);
      await page.tap('#confirm');
      await page.waitForSelector('#tryAgain');
      if (action === '#back') {
        await page.reload();
        await page.tap('#local');
      }
      await page.waitForSelector('.step');
      assert.equal(await page.innerText('.step'), '03 / Auflösung', 'Auflösung vor ' + action);
      await page.waitForSelector('#puzzle [data-play=forward]:enabled');
      await page.waitForSelector('#take [data-play=forward]:enabled');
      await checkColors(page, reverse);
      await page.tap(action);
      await checkAttempt('Nach ' + action);
      await page.reload();
      await page.tap('#local');
      await checkAttempt('Fortgesetzt nach ' + action);
    }
  });
}
