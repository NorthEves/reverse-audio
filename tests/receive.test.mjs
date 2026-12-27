import assert from 'node:assert/strict';
import test from 'node:test';
import { account, audioKey } from '../cloud.js';
import { clipAt } from '../vault.js';

// Keep the dependency-free local suite usable without the Firebase test packages.
let skip = false;
try {
  await import('fake-indexeddb/auto');
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  skip = 'Install fake-indexeddb to check offline receipt';
}

// One sample, mono PCM at 16 kHz.
const wave = Buffer.from('UklGRiYAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQIAAAAXAA==', 'base64');
const pair = 'anna~ben';

function receiver(commit) {
  const sdk = {
    doc: (_, ...parts) => parts.join('/'),
    getDocFromServer: async () => ({
      exists: () => true,
      data: () => ({ data: { toUint8Array: () => wave } }),
    }),
    writeBatch() {
      const paths = [];
      return { delete: (path) => paths.push(path), commit: () => commit(paths) };
    },
  };
  return account(sdk, {}, { uid: 'ben' });
}

test('Lokal bestätigtes Audio bleibt bei ausstehendem Löschen abspielbar', { skip }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const started = Promise.withResolvers();
  const pending = Promise.withResolvers();
  const player = receiver((paths) => {
    started.resolve(paths);
    return pending.promise;
  });
  const result = player.receive(pair, 'r1', 'original');
  assert.deepEqual(await started.promise, [
    'pairs/anna~ben/rounds/r1/audio/original',
    'usage/r1~original',
  ]);
  t.mock.timers.tick(2000);
  const { clip, retry } = await result;
  assert.equal(retry, true);
  assert.deepEqual(Buffer.from(await clip.blob.arrayBuffer()), wave);
  pending.reject(Error('Verbindung abgebrochen'));
  const local = await clipAt(audioKey('ben', pair, 'r1', 'original'));
  assert.deepEqual(Buffer.from(await local.blob.arrayBuffer()), wave);
});

test('Rückaudio meldet einen Löschfehler und bestätigt den nächsten erfolgreichen Versuch', { skip }, async () => {
  let commits = 0;
  const player = receiver(async () => {
    if (++commits === 1) throw Error('Verbindung abgebrochen');
  });
  const first = await player.receive(pair, 'r2', 'attempt');
  assert.equal(first.retry, true);
  assert.deepEqual(Buffer.from(await first.clip.blob.arrayBuffer()), wave);
  const second = await player.receive(pair, 'r2', 'attempt');
  assert.ok(!second.retry);
  assert.equal(commits, 2);
  assert.deepEqual(Buffer.from(await second.clip.blob.arrayBuffer()), wave);
});
