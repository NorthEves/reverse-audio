import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { setImmediate } from 'node:timers/promises';

// Drive the online round with controlled storage completions, no network or microphone.
let instance = 0;
async function round() {
  const writes = [], responses = [], mem = new Map(), app = { inert: false };
  let generation = 0, fields, actions, record, shown, stored = 'alt';
  const $ = (id) => (fields[id] ??= { id: id.slice(1) });
  const noop = () => {};
  globalThis.attemptStubs = {
    $, mem, ask: (_title, _text, _label, accept) => accept(), button: noop, date: noop, esc: String,
    explain: String, icon: noop, leave: noop, modal: noop, notify: assert.fail, player: noop,
    silence: noop, speeds: noop, statsHTML: noop,
    bind(id, fn) { actions[id] = fn; },
    screen() {
      fields = { '#app': app };
      actions = {};
      const current = ++generation;
      return () => current === generation;
    },
    recorder(_host, clip, callback) {
      shown = clip;
      record = callback;
    },
    async onlineBytes(clip) { return clip; },
    async clipAt() { return stored; },
    async save(key, clip) {
      const task = Promise.withResolvers();
      writes.push({ key, clip, ...task });
      await task.promise;
      stored = clip;
    },
  };
  const entry = new URL('../online.js?test=' + ++instance, import.meta.url).href;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const stubs = ['./ui.js', './vault.js', './audio.js', './metrics.js'];
      if (context.parentURL !== entry || !stubs.includes(specifier)) return next(specifier, context);
      const code = 'export const {' + Object.keys(globalThis.attemptStubs) + '}=globalThis.attemptStubs;';
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(code) + '#' + instance };
    },
  });
  let rounds;
  try {
    ({ rounds } = await import(entry));
  } finally {
    hooks.deregister();
    delete globalThis.attemptStubs;
  }
  let account = {
    uid: 'ben',
    watchHistory(_pair, cb) { cb([{ id: 'r', to: 'ben', status: 'open', wrong: 0 }]); },
    watchGuesses: noop,
    watchRound: noop,
    receive: async () => ({ clip: 'Rätsel' }),
    async respond(_pair, _id, _action, _text, clip) {
      responses.push(clip);
      return { status: 'open', guesses: [{ result: 'miss' }] };
    },
  };
  async function open(restart = false) {
    if (restart) account = { ...account };
    rounds(account, { pair: 'anna~ben', name: 'Anna' }, noop);
    actions.round0();
    await setImmediate();
    return shown;
  }
  assert.equal(await open(), 'alt');
  return { $, open, writes, responses, record: (clip) => record(clip), tap: (id) => actions[id]() };
}

test('Schnelle Sprechversuche sperren nur den Abschluss und bleiben beim Ansichtswechsel geordnet', async () => {
  const { $, writes, responses, open, record, tap } = await round();
  record('eins');
  await setImmediate();
  record('zwei');
  record('drei');
  assert.equal($('#app').inert, false);
  assert.equal($('#submitGuess').disabled, true);
  assert.equal($('#reveal').disabled, true);
  assert.equal(await open(), 'drei');
  await tap('guessForm');
  assert.deepEqual(responses, []);
  assert.equal(writes.length, 1);
  writes[0].resolve();
  await setImmediate();
  assert.deepEqual(writes.map((w) => w.clip), ['eins', 'drei']);
  assert.equal($('#submitGuess').disabled, true);
  writes[1].resolve();
  await setImmediate();
  assert.equal($('#submitGuess').disabled, false);
  assert.equal(await open(), 'drei');
  await tap('guessForm');
  assert.deepEqual(responses, ['drei']);
});

test('Bei vollem Speicher bleibt der neue Versuch hörbar und lässt sich erneut sichern', async () => {
  const { $, writes, responses, open, record, tap } = await round();
  record('neu');
  await setImmediate();
  writes[0].reject(Error('Speicher voll'));
  await setImmediate();
  assert.equal(await open(), 'neu');
  assert.equal($('#app').inert, false);
  await tap('reveal');
  assert.deepEqual(responses, []);
  tap('retryAttempt');
  await setImmediate();
  assert.equal(writes[1].clip, 'neu');
  writes[1].resolve();
  await setImmediate();
  await tap('reveal');
  assert.deepEqual(responses, ['neu']);
});

test('Nach Speicherfehler und Verzicht oder Neustart wird kein älterer Versuch versendet', async () => {
  for (const restart of [false, true]) {
    const { writes, responses, open, record, tap } = await round();
    record('neu');
    await setImmediate();
    writes[0].reject(Error('Speicher voll'));
    await setImmediate();
    if (!restart) tap('omitAttempt');
    assert.equal(await open(restart), null);
    await tap('guessForm');
    assert.deepEqual(responses, [null]);
  }
});
