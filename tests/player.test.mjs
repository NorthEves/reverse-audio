import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { AudioEngine } from '../audio.js';

// Keep the clock deterministic. The test decoder exposes a louder first bar
// so that flipping the waveform on each tap cannot go unnoticed.
const toast = { classList: { add() {}, remove() {} } };
globalThis.document = Object.assign(new EventTarget(), { querySelector: () => toast });
globalThis.window = new EventTarget();
window.OfflineAudioContext = class {
  decodeAudioData(bytes, done) {
    done({ length: 48, numberOfChannels: 1, getChannelData: () => new Float32Array(bytes) });
  }
};
const { player } = await import('../ui.js');

function panel(t, { locked, flipped }) {
  const samples = new Float32Array(48);
  samples[0] = 1;
  samples[47] = 0.25;
  const clip = { duration: 4, blob: new Blob([flipped ? samples.reverse() : samples]) };
  const buttons = {}, timer = {}, style = { setProperty(key, value) { this[key] = value; } };
  const bars = Array.from({ length: 48 }, () => ({
    style: {},
    classList: {
      toggle(key, on) { this[key] = on; },
      remove(key) { delete this[key]; },
    },
  }));
  const el = {
    dataset: {},
    set innerHTML(html) {
      for (const [, play] of html.matchAll(/data-play="([^"]+)"/g)) {
        buttons[play] = {
          dataset: { play }, isConnected: true, closest: () => null,
          setAttribute(key, value) { this[key] = value; },
        };
      }
    },
    querySelector: (selector) => selector === '.timer' ? timer : { style },
    querySelectorAll: (selector) => selector === '.wave i' ? bars : Object.values(buttons),
  };
  const calls = [];
  let audio;
  t.mock.method(AudioEngine.prototype, 'play', function (source, reverse) {
    audio = this;
    calls.push(reverse);
    assert.equal(source, clip);
  });
  t.mock.method(AudioEngine.prototype, 'cancel', function () { this.onState('idle'); });
  player(el, clip, 'Rätsel', { locked, flipped });
  return {
    buttons, calls, style, timer, bars,
    tick: (seconds) => audio.onState('playing', seconds, []),
    fail: () => audio.onFinish(null, Error('Wiedergabe unterbrochen')),
  };
}

for (const flipped of [false, true]) {
  const label = flipped ? 'Online' : 'Lokal';
  test(label + ' · Richtung wechselt sofort, Welle bleibt in Originalrichtung', async (t) => {
    const { buttons, calls, style, timer, bars, tick } = panel(t, { flipped });
    const { back, forward } = buttons;
    const start = back.onclick();
    assert.deepEqual(calls, [!flipped], 'Start innerhalb der Nutzergeste');
    await start;
    await setImmediate();
    tick(1);
    assert.equal(back['aria-pressed'], 'true');
    assert.equal(style['--position'], '75%');
    assert.equal(timer.textContent, '3,0 s');
    assert.equal(bars[0].classList.played, false);
    assert.equal(bars[47].classList.played, true);
    assert.equal(bars[0].style.height, '100%');
    assert.equal(bars[47].style.height, '50%');
    await forward.onclick();
    assert.equal(back['aria-pressed'], 'false');
    assert.equal(forward['aria-pressed'], 'true');
    tick(1);
    assert.equal(style['--position'], '25%');
    assert.equal(timer.textContent, '1,0 s');
    assert.equal(bars[0].classList.played, true);
    assert.equal(bars[47].classList.played, false);
    assert.equal(bars[0].style.height, '100%');
    await forward.onclick();
    assert.deepEqual(calls, [!flipped, flipped], 'Erneuter Tipp stoppt');
    assert.equal(forward['aria-pressed'], 'false');
    assert.equal(timer.textContent, '4,0 s');
  });

  test(label + ' · Gesperrtes Rätsel bleibt nach Wiedergabefehler geschützt', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { buttons, calls, fail } = panel(t, { locked: true, flipped });
    assert.deepEqual(Object.keys(buttons), ['back']);
    await buttons.back.onclick();
    fail();
    assert.equal(toast.textContent, 'Wiedergabe unterbrochen');
    assert.equal(buttons.back['aria-pressed'], 'false');
    await buttons.back.onclick();
    assert.deepEqual(calls, [!flipped, !flipped]);
    await buttons.back.onclick();
  });
}
