import assert from 'node:assert/strict';
import test from 'node:test';
import { account } from '../cloud.js';

function player(commit, recover, current) {
  return account({
    doc: (_, ...path) => path.join('/'),
    serverTimestamp: () => 'server-time',
    getDocFromServer: async ref => {
      assert.match(ref, /^invites\//, 'Das Spielerprofil darf nicht erneut abgerufen werden.');
      const data = await recover(ref);
      return { exists: () => !!data, data: () => data };
    },
    async runTransaction(_, write, options) {
      assert.equal(options.maxAttempts, 1);
      let payload;
      await write({ set: (ref, data) => { payload = { ref, data }; } });
      await commit(payload);
    },
  }, {}, { uid: 'one' }, null, current);
}

test('Nur ein Schreibzugriff bei erneutem Öffnen. Keine Freigabe vor Serverbestätigung.', async () => {
  const ack = Promise.withResolvers();
  const writes = [];
  const user = player(async request => { writes.push(request); await ack.promise; });
  let visible = false;
  const first = user.invite('Alice').then(code => { visible = true; return code; });
  const reopened = user.invite('Alice');
  await new Promise(setImmediate);
  assert.equal(visible, false);
  assert.equal(writes.length, 1);
  ack.resolve();
  const code = await first;
  assert.equal(await reopened, code);
  assert.deepEqual(writes[0], {
    ref: 'invites/' + code,
    data: { by: 'one', name: 'Alice', usedBy: '', created: 'server-time' },
  });
  assert.notEqual(await user.invite('Alice'), code);
  assert.equal(writes.length, 2);
});

test('Bei verlorener Bestätigung zählt nur die eigene, noch ungenutzte Einladung', async () => {
  for (const result of ['ok', 'missing', 'used', 'wrong']) {
    let request;
    const user = player(async data => {
      request = data;
      throw Object.assign(Error('Keine Bestätigung'), {code: 'unavailable'});
    }, ref => {
      assert.equal(ref, request.ref);
      if (result === 'missing') return null;
      if (result === 'used') return {...request.data, usedBy: 'other'};
      if (result === 'wrong') return {...request.data, by: 'other'};
      return request.data;
    });
    if (result === 'ok') assert.equal('invites/' + await user.invite('Alice'), request.ref);
    else await assert.rejects(user.invite('Alice'), /Keine Bestätigung/);
  }
});

test('Keine Einladung aus einem abgemeldeten Konto oder bei abgelehntem Zugriff', async () => {
  let current = true;
  const user = player(async () => { current = false; }, null, () => current);
  await assert.rejects(user.invite('Alice'), /Konto/);
  await assert.rejects(user.invite('Alice'), /Konto/);
  const denied = player(async () => {
    throw Object.assign(Error('Abgelehnt'), {code: 'permission-denied'});
  });
  await assert.rejects(denied.invite('Alice'), /Abgelehnt/);
});
