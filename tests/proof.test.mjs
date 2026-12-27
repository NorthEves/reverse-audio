import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_TEXT, verdict} from '../game.js';
import {makeProof, matchProof} from '../proof.js';

const round = 'Runde-A';

test('Nur Vergleichswerte im öffentlichen Datensatz, gebunden an eine Runde', async () => {
  const given = await makeProof(round, 'Fahrrad');
  assert.match(given.exact, /^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(given).sort(), ['exact', 'near']);
  assert.ok(given.near.every(value => /^[a-f0-9]{64}$/.test(value)));
  assert.notDeepEqual(await makeProof('Runde-B', 'Fahrrad'), given);
  assert.equal(await matchProof(round, 'FAHRRAD!', given), 'solved');
  assert.equal(await matchProof('Runde-B', 'FAHRRAD!', given), 'miss');
});

test('Dieselben Ergebnisse wie bei der Textprüfung, auch bei Umlauten, Emojis und mehreren Wörtern', async () => {
  for (const [solution, guesses] of [
    ['Fahrrad', ['Fahrad', 'Fahrrda', 'XFahrrad', 'Fahrrads', 'Fahrräder', 'Fahrart', 'Fahrrada']],
    ['Fu\u0308r dich!', ['für  dich', '„FÜR dich“', 'für dihc', 'für mich', 'für sich', 'für dichh', 'fu\u0308r dich.']],
    ['Hallo 🌎!', ['Hallo 🌠!', 'Hall 🌎', 'Hallö 🌑', 'Hallo 🌎🌎', 'Hallo 🌎']],
    ['Schöne Grüße', ['Scho\u0308ne Gru\u0308ße', 'SCHÖNE GRÜẞE', 'schöne Gruse', 'schöne Grüß']],
    ['Haus', ['Maus', 'Häus', 'Husa', 'Haus!']],
    ['an da', ['an ma', 'an da', 'anda']],
    ['abcde', ['abced', 'acdeb', 'abcd', 'acdb', 'caebd', 'abcdea', 'aabcde']]
  ]) {
    const proof = await makeProof(round, solution);
    for (const typed of guesses) {
      assert.equal(await matchProof(round, typed, proof), verdict(typed, solution), typed);
    }
  }
});

test('Alle Positionen mit Auslassung, Einfügung, Ersetzung und Buchstabendreher', async () => {
  const word = 'Kaffeetasse';
  const proof = await makeProof(round, word);
  for (let i = 0; i <= word.length; i++) {
    const left = word.slice(0, i);
    const right = word.slice(i + 1);
    const variants = [left + 'X' + word.slice(i), left + 'XY' + word.slice(i)];
    if (i < word.length) variants.push(left + right, left + 'Y' + right);
    if (i < word.length - 1) variants.push(left + word[i+1] + word[i] + word.slice(i + 2));
    for (const typed of variants) {
      assert.equal(await matchProof(round, typed, proof), verdict(typed, word), typed);
    }
  }
});

test('Lange Texte und ungültige Daten', async () => {
  const long = 'a'.repeat(MAX_TEXT);
  const proof = await makeProof(round, long);
  assert.equal(proof.near.length, 2 * MAX_TEXT);
  assert.equal(await matchProof(round, long.slice(1), proof), 'near');
  assert.equal(await matchProof(round, 'X' + long.slice(1), proof), 'near');
  await assert.rejects(makeProof(round, long + 'x'));
  await assert.rejects(makeProof(round, '...'));
  await assert.rejects(matchProof(round, '  ', proof));
  await assert.rejects(matchProof(round, 'Tipp', null));
});
