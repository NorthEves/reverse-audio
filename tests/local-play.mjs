// node --test tests/local-play.mjs (Playwright Chromium and WebKit)
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { chromium, webkit } from 'playwright';

const root = join(import.meta.dirname, '..');
const origin = 'https://reverse-audio.test/';
const mobile = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

// Keep the real MediaRecorder, codecs and playback implementation. Replace
// only the physical microphone with two consecutive notes, low then high.
function audioProbe(standalone) {
  if (standalone) Object.defineProperty(navigator, 'standalone', { value: true });
  async function getUserMedia() {
    const ctx = new AudioContext();
    await ctx.resume();
    const stream = ctx.createMediaStreamDestination();
    const tone = ctx.createOscillator();
    tone.frequency.value = 400;
    tone.frequency.setValueAtTime(900, ctx.currentTime + 0.75);
    tone.connect(stream);
    tone.start();
    tone.stop(ctx.currentTime + 3);
    window.recording = ctx;
    return stream.stream;
  }
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia } });

  // Measure the signal just before output. Mute only the test's own sink.
  const connect = AudioNode.prototype.connect;
  function observe(source, path) {
    const ctx = source.context;
    const meter = ctx.createAnalyser();
    meter.smoothingTimeConstant = 0;
    const silent = ctx.createGain();
    silent.gain.value = 0;
    connect.call(source, meter);
    connect.call(meter, silent);
    connect.call(silent, ctx.destination);
    const bins = new Float32Array(meter.frequencyBinCount);
    window.audioPath = path;
    window.frequency = () => {
      meter.getFloatFrequencyData(bins);
      const peak = Math.max(...bins);
      return peak > -35 ? bins.indexOf(peak) * ctx.sampleRate / meter.fftSize : 0;
    };
  }
  AudioNode.prototype.connect = function (target, ...args) {
    if (target !== this.context.destination) return connect.call(this, target, ...args);
    observe(this, 'web-audio');
    return target;
  };
  const play = HTMLMediaElement.prototype.play;
  const elements = new WeakMap();
  HTMLMediaElement.prototype.play = function () {
    if (!elements.has(this)) {
      const ctx = new AudioContext();
      ctx.resume();
      elements.set(this, ctx.createMediaElementSource(this));
    }
    observe(elements.get(this), 'media-element');
    return play.call(this);
  };
}

async function listen(page, section, direction, path) {
  const panel = page.locator(section);
  const button = panel.locator('[data-play=' + direction + ']');
  const back = direction === 'back';
  await page.evaluate(() => { window.frequency = null; });
  await button.click();
  const hear = hz => page.waitForFunction(n => Math.abs(window.frequency?.() - n) < 40, hz);
  await hear(back ? 900 : 400);
  assert.equal(await page.evaluate(() => window.audioPath), path);
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  await panel.locator('.wave i.played').first().waitFor();
  const edges = await panel.locator('.wave i').evaluateAll(bars =>
    [bars[0], bars.at(-1)].map(bar => bar.classList.contains('played')));
  assert.deepEqual(edges, [!back, back]);
  await hear(back ? 400 : 900);
}

const profiles = [
  { engine: chromium, name: 'Chromium', path: 'web-audio' },
  { engine: webkit, name: 'WebKit mit CriOS-Kennung', userAgent: mobile + ' CriOS/136.0.7103.91 Mobile/15E148 Safari/604.1' },
  { engine: webkit, name: 'WebKit mit iPhone-Kachelkennung', userAgent: mobile + ' Mobile/15E148', standalone: true },
];

for (const { engine, name, userAgent, standalone, path = 'media-element' } of profiles) {
  test(name + ' · Aufnahme, Tonfolge und Fortschritt vor und nach der Übergabe', { timeout: 45000 }, async t => {
    const browser = await engine.launch(engine === chromium ? { executablePath: process.env.CHROMIUM_PATH } : {});
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: userAgent ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      isMobile: !!userAgent, hasTouch: !!userAgent, reducedMotion: 'reduce', userAgent,
      serviceWorkers: 'block',
    });
    page.setDefaultTimeout(6000);
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith('blob:' + origin)) return route.continue();
      const file = url.slice(origin.length) || 'index.html';
      if (!url.startsWith(origin) || !/^[a-z0-9-]+\.(js|html|css|json|svg|png)$/.test(file))
        return route.abort();
      if (file === 'firebase-config.js')
        return route.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = null;' });
      return route.fulfill({ path: join(root, file) });
    });
    await page.addInitScript(audioProbe, !!standalone);
    await page.goto(origin);
    assert.ok(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
    await page.click('#local');
    await page.locator('#take .mic').hover();
    await page.mouse.down();
    await page.waitForSelector('#take.live');
    await page.waitForFunction(() => window.recording.currentTime > 1.55);
    await page.mouse.up();
    await listen(page, '#take', 'forward', path);
    await listen(page, '#take', 'back', path);
    await page.click('#pass');
    assert.equal(await page.locator('#puzzle [data-play=forward]').count(), 0);
    await listen(page, '#puzzle', 'back', path);
    await page.click('#reveal');
    await listen(page, '#puzzle', 'forward', path);
  });
}
