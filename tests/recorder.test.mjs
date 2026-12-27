import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { AudioEngine } from '../audio.js';

function classList() {
  const names = new Set();
  return {
    add: name => names.add(name),
    remove: name => names.delete(name),
    contains: name => names.has(name),
    toggle: (name, value) => value ? names.add(name) : names.delete(name),
  };
}
const toast = { classList: classList() };
globalThis.document = Object.assign(new EventTarget(), {
  body: { classList: classList() }, querySelector: () => toast,
});
globalThis.window = new EventTarget();
window.OfflineAudioContext = class {
  decodeAudioData(bytes, done) {
    done({ length: 48, numberOfChannels: 1, getChannelData: () => new Float32Array(bytes) });
  }
};
const { recorder } = await import('../ui.js');
const clip = { duration: 2, blob: new Blob([new Float32Array(48).fill(0.5)]) };

// Drive readiness, capture and completion independently of permission prompts
// and real time. Count live-region changes to catch repeated announcements.
function setup(t, previous = null) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let audio;
  t.mock.method(AudioEngine.prototype, 'record', function () {
    audio = this;
    this.job = {};
    this.update('starting');
  });
  t.mock.method(AudioEngine.prototype, 'cancel', function () { this.update('idle'); });
  t.mock.method(AudioEngine.prototype, 'stop', function () { this.update('saving', 2); });
  const accepted = [], hint = {}, timer = {}, bar = { style: {} };
  const buttons = ['back', 'forward'].map(play => ({ dataset: { play }, disabled: !previous }));
  const announcements = [];
  const label = { set textContent(value) { announcements.push(value); } };
  const mic = {
    isConnected: true, setPointerCapture() {},
    setAttribute(name, value) { this[name] = value; },
    focus() { document.activeElement = this; },
  };
  const panel = {
    classList: classList(), dataset: {}, isConnected: true, closest: () => null,
    querySelector: key => ({ '.mic': mic, '.timer': timer, '.capture-label': label, '.holdtext': hint })[key],
    querySelectorAll: key => key === '.wave i' ? [bar] : buttons,
  };
  recorder(panel, previous, data => accepted.push(data), { compact: !!previous });
  const event = { pointerId: 1, button: 0, isPrimary: true, clientX: 59, preventDefault() {} };
  return {
    mic, hint, panel, announcements, timer, accepted, bar, buttons,
    down: () => mic.onpointerdown(event),
    up: () => mic.onpointerup(event),
    input: () => { audio.job.start = 0; },
    lost: () => mic.onlostpointercapture(event),
    move: x => mic.onpointermove({ ...event, clientX: x }),
    key: key => mic.onkeydown({ ...event, key }),
    tick: () => audio.update('recording', 1, [0.8]),
    finish(err) {
      audio.update('idle');
      audio.onFinish(err ? null : clip, err);
    },
  };
}

test('Sofortige Rückmeldung, eine Sprechaufforderung und kein Live-Hinweis beim Speichern', t => {
  const r = setup(t);
  r.down();
  assert.equal(r.mic['aria-pressed'], 'true');
  assert.equal(r.panel.dataset.capture, 'starting');
  assert.equal(r.panel.classList.contains('live'), false);
  assert.match(r.hint.textContent, /halten/);
  r.tick();
  r.tick();
  assert.deepEqual(r.announcements, ['Mikrofon startet …', 'Jetzt sprechen']);
  assert.equal(r.panel.classList.contains('live'), true);
  assert.equal(r.timer.textContent, '9,0 s');
  assert.equal(r.bar.style.height, '80%');
  assert.match(r.hint.textContent, /wischen/);
  r.up();
  assert.equal(r.panel.dataset.capture, 'saving');
  assert.equal(r.mic['aria-pressed'], 'false');
  assert.equal(r.panel.classList.contains('live'), false);
  assert.equal(r.announcements.at(-1), 'Speichere …');
  r.finish();
  assert.equal(r.panel.dataset.capture, undefined);
  assert.deepEqual(r.accepted, [clip]);
});

test('Zu früh losgelassen, Wischabbruch am linken Rand und stummer Versuch behalten die letzte Aufnahme', async t => {
  const r = setup(t, clip);
  r.down();
  assert.ok(r.buttons.every(btn => btn.disabled));
  r.up();
  assert.match(toast.textContent, /noch nicht bereit/);
  assert.equal(r.timer.textContent, '2,0 s');
  r.down();
  assert.equal(toast.classList.contains('show'), false);
  r.tick();
  r.move(51);
  assert.equal(r.panel.dataset.capture, 'recording');
  r.move(12);
  r.up();
  assert.match(toast.textContent, /verworfen/);
  r.down();
  r.tick();
  r.up();
  r.finish(Error('Die Aufnahme enthält keinen Ton.'));
  await setImmediate();
  assert.match(toast.textContent, /keinen Ton.*bisherige Aufnahme bleibt/);
  assert.equal(r.timer.textContent, '2,0 s');
  assert.equal(r.bar.style.height, '100%');
  assert.ok(r.buttons.every(btn => !btn.disabled));
  assert.deepEqual(r.accepted, []);
});

test('Tastaturabbruch und abgelehnte Freigabe lassen keine laufende Aufnahme zurück', t => {
  const r = setup(t);
  r.key(' ');
  r.tick();
  assert.match(r.hint.textContent, /Esc/);
  r.key('Escape');
  assert.equal(r.panel.dataset.capture, undefined);
  r.key('Enter');
  r.finish(new DOMException('Denied', 'NotAllowedError'));
  assert.match(toast.textContent, /Mikrofonzugriff/);
  assert.doesNotMatch(toast.textContent, /bisherige Aufnahme/);
  assert.equal(r.mic['aria-pressed'], 'false');
  assert.equal(document.body.classList.contains('holding'), false);
  assert.deepEqual(r.accepted, []);
});

test('Kurzes Wort vor dem ersten Pegel bleibt beim Loslassen erhalten, bei Kontaktverlust wird es verworfen', t => {
  const r = setup(t);
  r.down();
  r.input();
  r.lost();
  assert.equal(r.panel.dataset.capture, undefined);
  assert.deepEqual(r.accepted, []);
  r.down();
  r.input();
  r.up();
  r.lost(); // Normal release also fires lostpointercapture.
  assert.equal(r.panel.dataset.capture, 'saving');
  r.finish();
  assert.deepEqual(r.accepted, [clip]);
  r.key(' ');
  r.input();
  r.mic.onkeyup({ key: ' ' });
  assert.equal(r.panel.dataset.capture, 'saving');
  r.finish();
  assert.deepEqual(r.accepted, [clip, clip]);
});
