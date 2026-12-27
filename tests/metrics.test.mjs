import test from 'node:test';
import assert from 'node:assert/strict';

// ui.js registers media lifecycle listeners when imported. The two view
// functions below only emit markup, so no browser or microphone is needed.
globalThis.window = new EventTarget();
globalThis.document = new EventTarget();
const { statsHTML, adminHTML } = await import('../metrics.js');

test('Zwei Quoten, ohne erfundene Prozentwerte bei ungewerteten Runden', () => {
  const empty = statsHTML([], 'a', 'Lea');
  assert.doesNotMatch(empty, /%|NaN|undefined/);
  const rounds = [
    { from: 'a', to: 'b', status: 'solved' },
    { from: 'a', to: 'b', status: 'revealed' },
    { from: 'b', to: 'a', status: 'solved' },
    { from: 'b', to: 'a', status: 'open' },
  ];
  const html = statsHTML(rounds, 'a', '<Lea>');
  assert.match(html, /Selbst geraten.*100\s%.*Selbst gestellt.*50\s%/s);
  assert.match(html, /Von &lt;Lea&gt; aufgegeben/);
  assert.doesNotMatch(html, /<Lea>/);
});

test('Neue Profile, Einladende, Audio und Aktivität des Betreibers', () => {
  const now = Date.now();
  const week = 7 * 86400000;
  const players = [
    { id: 'p', name: '<Mia>', created: now - 10000, active: now - week - 500 },
    { id: 'q', name: 'Jan', created: { toMillis: () => now }, invitedBy: 'p', active: now },
  ];
  const rounds = [{ created: now - 2 * week }, { created: now }, { created: { toMillis: () => now } }];
  const data = { players, rounds, bytes: 25000000, paused: true };
  const html = adminHTML(data, now - 1000);
  assert.match(html, /1 neu seit/);
  assert.match(html, /2 in den letzten sieben Tagen/);
  assert.match(html, /25,0 MB/);
  assert.match(html, /Wieder zulassen/);
  assert.match(html, /<b>Jan<\/b>.*Eingeladen von &lt;Mia&gt;.*<b>&lt;Mia&gt;<\/b>/s);
  assert.doesNotMatch(html, /<Mia>/);
  assert.match(adminHTML({ ...data, paused: false }), /Registrierungen pausieren/);
  assert.equal(players[0].id, 'p');
});
