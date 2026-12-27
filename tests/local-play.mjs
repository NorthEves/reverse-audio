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

  // Sample the browser's decoded output after time stretching. Only the
  // gain after the analyser is muted, so no test tones reach the speakers.
  const play = HTMLMediaElement.prototype.play;
  let ctx;
  HTMLMediaElement.prototype.play = function () {
    ctx ??= new AudioContext();
    ctx.resume();
    const meter = ctx.createAnalyser();
    meter.fftSize = 4096;
    meter.smoothingTimeConstant = 0;
    const silent = ctx.createGain();
    silent.gain.value = 0;
    ctx.createMediaElementSource(this).connect(meter).connect(silent).connect(ctx.destination);
    const bins = new Float32Array(meter.frequencyBinCount);
    const trace = window.trace = { samples: [] };
    const initial = this.playbackRate;
    this.addEventListener('ratechange', () => {
      if (this.playbackRate !== initial) trace.changedAt ??= this.currentTime;
    });
    const timer = setInterval(() => {
      trace.position = this.currentTime;
      meter.getFloatFrequencyData(bins);
      const peak = Math.max(...bins);
      if (peak > -35) {
        const hz = bins.indexOf(peak) * ctx.sampleRate / meter.fftSize;
        trace.samples.push({ hz, time: performance.now() / 1000 });
      }
    }, 30);
    this.addEventListener('ended', () => {
      clearInterval(timer);
      meter.disconnect();
      trace.duration = this.duration;
    }, { capture: true, once: true });
    return play.call(this);
  };
}

function medianPitch(samples) {
  const values = samples.map(s => s.hz).sort((a, b) => a - b);
  return Math.round(values[Math.floor(values.length / 2)]);
}

async function listen(t, page, section, direction, speed, switchTo) {
  const setSpeed = rate => page.click('[data-speed="' + rate + '"]');
  await setSpeed(speed);
  const panel = page.locator(section);
  const button = panel.locator('[data-play=' + direction + ']');
  const back = direction === 'back';
  await page.evaluate(() => { window.trace = null; });
  await button.click();
  await page.waitForFunction(() => window.trace?.samples.length > 2);
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  await panel.locator('.wave i.played').first().waitFor();
  const edges = await panel.locator('.wave i').evaluateAll(bars =>
    [bars[0], bars.at(-1)].map(bar => bar.classList.contains('played')));
  assert.deepEqual(edges, [!back, back]);
  if (switchTo) {
    await page.waitForFunction(() => window.trace.position >= 0.25);
    await setSpeed(switchTo);
  }
  await page.waitForFunction(() => window.trace.duration > 0);
  const { samples, duration, changedAt } = await page.evaluate(() => window.trace);
  if (switchTo) assert.ok(changedAt > 0 && changedAt < duration, 'Laufenden Ton umschalten');
  const expected = switchTo
    ? changedAt / speed + (duration - changedAt) / switchTo
    : duration / speed;
  const elapsed = samples.at(-1).time - samples[0].time;
  // WebKit can pause output to rebuffer on a live rate change. Count any
  // missing signal separately from audible time. Never relax fixed-rate timing.
  let gap = 0;
  if (switchTo) {
    for (let i = 1; i < samples.length; ++i) {
      const interval = samples[i].time - samples[i - 1].time;
      if (interval > 0.1) gap += interval - 0.03;
    }
  }
  const active = elapsed - gap;
  const third = Math.floor(samples.length / 3);
  const first = medianPitch(samples.slice(0, third));
  const last = medianPitch(samples.slice(-third));
  const tempo = switchTo ? speed + '× → ' + switchTo : speed;
  const result = section + ' ' + direction + ' ' + tempo + '× · ' + first + ' → ' + last +
    ' Hz · ' + active.toFixed(2) + ' s (Soll ' + expected.toFixed(2) + ' s)' +
    (switchTo ? ' · Signallücke ca. ' + gap.toFixed(2) + ' s' : '');
  t.diagnostic(result);
  assert.ok(samples.length > expected * 12, 'Zu wenig Signal · ' + result);
  assert.ok(gap < 0.5, 'Zu lange Unterbrechung · ' + result);
  assert.ok(Math.abs(active - expected) < expected * 0.14, 'Dauer · ' + result);
  assert.ok(Math.abs(first - (back ? 900 : 400)) < 25, 'Erster Ton · ' + result);
  assert.ok(Math.abs(last - (back ? 400 : 900)) < 25, 'Zweiter Ton · ' + result);
}

const profiles = [
  { engine: chromium, name: 'Chromium' },
  { engine: webkit, name: 'WebKit mit CriOS-Kennung', userAgent: mobile + ' CriOS/136.0.7103.91 Mobile/15E148 Safari/604.1' },
  { engine: webkit, name: 'WebKit mit iPhone-Kachelkennung', userAgent: mobile + ' Mobile/15E148', standalone: true },
];

for (const { engine, name, userAgent, standalone } of profiles) {
  test(name + ' · Tonhöhe, Dauer und Fortschritt vor und nach der Übergabe', { timeout: 60000 }, async t => {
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
    await listen(t, page, '#take', 'forward', 1);
    await listen(t, page, '#take', 'back', 1, 0.5);
    await page.click('#pass');
    assert.equal(await page.locator('#puzzle [data-play=forward]').count(), 0);
    for (const speed of [0.5, 0.75, 1]) await listen(t, page, '#puzzle', 'back', speed);
    await page.click('#reveal');
    await page.click('#dialog[open] #dismiss');
    assert.ok(await page.isVisible('#take .mic'));
    assert.equal(await page.locator('#puzzle [data-play=forward]').count(), 0);
    await page.click('#reveal');
    await page.click('#dialog[open] #confirm');
    for (const speed of [0.5, 0.75, 1]) await listen(t, page, '#puzzle', 'forward', speed);
    await page.click('#tryAgain');
    await page.waitForSelector('#take .mic');
    assert.equal(await page.locator('#puzzle [data-play=forward]').count(), 0);
    assert.ok(await page.isDisabled('#take [data-play=forward]'));
  });
}
