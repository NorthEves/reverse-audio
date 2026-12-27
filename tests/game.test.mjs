import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_OPEN, MAX_TEXT, normalize, verdict, changeRound, shareAttempt, wrongCount,
  slotChange, slotField, summary
} from '../game.js';

const open = {to: 'b', from: 'a', guesses: [], answer: 'Fahrrad', status: 'open'};
const submit = (round, typed) => ({...round, ...changeRound(round, 'guess', typed, 'b')});

test('Kasus, Leerzeichen, Umlaute und Satzzeichen im ganzen Satz', () => {
  for (const [typed, solution] of [
    ['  FÜR    Dich ', 'fu\u0308r dich'], ['FAHRRAD!', 'Fahrrad'],
    ['Hallo Welt!', '„Hallo, Welt…“'], ['Na – wie geht’s?', 'na wie\tgehts'],
    ['Das ist\u00a0  groß.', 'DAS IST GROẞ'], ['E-Bike', 'ebike']
  ]) assert.equal(verdict(typed, solution), 'solved', typed);
  assert.equal(normalize('  „Du?“,  sagte er. '), 'du sagte er');
  assert.equal(verdict('schon', 'schön'), 'near');
  assert.equal(verdict('!!', '...'), 'miss');
});

test('Genau ein Fehler ab fünf Buchstaben, inklusive Anfang, Ende, Dreher', () => {
  for (const text of ['Fahrad', 'Fahrrda', 'XFahrrad', 'ahrRad', 'FAHRRA', 'Fahrrads', 'Fahrrat', 'aFhrrad']) {
    assert.equal(verdict(text, 'Fahrrad'), 'near', text);
  }
  assert.equal(verdict('Katz', 'Katze'), 'near');
  assert.equal(verdict('Löze', 'Löwe'), 'miss');
  assert.equal(verdict('Maus', 'Haus'), 'miss');
  assert.equal(verdict('an ma', 'an da!'), 'miss'); // four letters plus one space
  assert.equal(verdict('Matte', 'Katze'), 'miss');
  assert.equal(verdict('acdbe', 'abcde'), 'miss');
  assert.equal(verdict('ahrra', 'Fahrrad'), 'miss');
});

test('Chronologie, originale Eingaben und genau ein gezählter Fehler bei drei Tipps', () => {
  const miss = submit(open, 'Esel');
  const near = submit(miss, 'Fahrad');
  assert.equal(near.status, 'open');
  assert.equal(wrongCount(near), 1);
  const win = submit(near, '  FAHRRAD! ');
  assert.equal(win.status, 'solved');
  assert.deepEqual(win.guesses, [
    {text: 'Esel', result: 'miss'},
    {text: 'Fahrad', result: 'near'},
    {text: '  FAHRRAD! ', result: 'solved'}
  ]);
  assert.equal(wrongCount(win), 1);
  assert.equal(miss.guesses.length, 1);
  assert.deepEqual(open.guesses, []);
  assert.throws(() => submit(win, 'neuer Tipp'));
});

test('Freier Satz, kein festes 80-Zeichen- oder 2.000-Tipps-Limit', () => {
  const long = 'Ein Frosch hüpft auf dem Weg nach Hause in eine schöne große Pfütze mitten auf dem Waldweg.';
  const old = Array.from({length: 2000}, () => ({text: 'Frosch', result: 'miss'}));
  const result = submit({...open, answer: long, guesses: old}, long);
  assert.equal(result.status, 'solved');
  assert.equal(result.guesses.length, 2001);
  for (const text of ['', ' ... ', null, 'a'.repeat(MAX_TEXT + 1)]) {
    assert.throws(() => submit(open, text));
  }
});

test('Nur der Empfänger darf tippen oder auflösen, ein Ergebnis kann nicht umgewertet werden', () => {
  for (const uid of ['a', 'c']) {
    for (const action of ['guess', 'revealed', 'cancelled']) {
      assert.throws(() => changeRound(open, action, open.answer, uid, {missingAudio: true}));
    }
  }
  assert.throws(() => changeRound(open, 'solved', '', 'b'));
  const revealed = {...open, ...changeRound(open, 'revealed', '', 'b')};
  assert.equal(revealed.status, 'revealed');
  assert.deepEqual(revealed.guesses, []);
  assert.throws(() => submit(revealed, open.answer));
});

test('Abbruch erfordert bestätigten Audioverlust, kein automatisches Ergebnis', () => {
  const tried = submit(open, 'Moped');
  for (const state of [undefined, {}, {missingAudio: false}, {missingAudio: 'offline'}]) {
    assert.throws(() => changeRound(tried, 'cancelled', '', 'b', state));
  }
  const closed = changeRound(tried, 'cancelled', '', 'b', {missingAudio: true});
  assert.equal(closed.status, 'cancelled');
  assert.deepEqual(closed.guesses, tried.guesses);
  assert.throws(() => submit({...tried, ...closed}, 'Fahrrad'));
});

test('Optionaler Sprechversuch bleibt bis zum Treffer oder Auflösen privat', () => {
  assert.equal(shareAttempt(submit(open, 'Fahrrad').status), null);
  assert.equal(shareAttempt('revealed', null), null);
  let current = new Uint8Array([1]);
  const miss = submit(open, 'Hase');
  assert.equal(shareAttempt(miss.status, current), null);
  current = new Uint8Array([2]);
  const near = submit(miss, 'Fahrad');
  assert.equal(shareAttempt(near.status, current), null);
  current = new Uint8Array([3]);
  assert.equal(shareAttempt(submit(near, 'Fahrrad').status, current), current);
  assert.equal(shareAttempt(changeRound(near, 'revealed', '', 'b').status, current), current);
  assert.equal(shareAttempt('cancelled', current), null);
});

test('Drei offene Rätsel je Richtung und Freund. Einseitiges Schließen gibt nur dort Platz frei', () => {
  assert.equal(MAX_OPEN, 3);
  const ab = {a: 'a', b: 'b', openA: [], openB: []};
  const ac = {...ab, b: 'c'};
  function adjust(pair, sender, id, add = true) {
    const field = slotField(pair, sender);
    pair[field] = slotChange(pair[field], id, add);
  }
  for (const sender of ['a', 'b']) {
    for (let i = 0; i < MAX_OPEN; i++) adjust(ab, sender, sender + i);
    assert.throws(() => adjust(ab, sender, sender + 3), /höchstens 3/);
  }
  adjust(ac, 'a', 'thirdFriend');
  assert.equal(ab.openA.length + ab.openB.length, 6);
  adjust(ab, 'a', 'a1', false);
  assert.equal(ab.openA.length, 2);
  assert.throws(() => adjust(ab, 'a', 'a1', false));
  assert.throws(() => adjust(ab, 'a', 'a0'));
  assert.throws(() => adjust(ab, 'b', 'b3'));
  adjust(ab, 'a', 'a3');
  assert.deepEqual(ab.openA, ['a0', 'a2', 'a3']);
  assert.deepEqual(ac.openA, ['thirdFriend']);
  assert.throws(() => adjust(ab, 'c', 'c0'));
});

test('Fünf bisher offene Rätsel bleiben spielbar. Erst unter drei ist wieder Platz', () => {
  let ids = ['a', 'b', 'c', 'd', 'e'];
  for (const id of ['d', 'b', 'e']) {
    assert.throws(() => slotChange(ids, 'neu', true), /höchstens 3/);
    ids = slotChange(ids, id, false);
  }
  assert.deepEqual(slotChange(ids, 'neu', true), ['a', 'c', 'neu']);
});

test('Statistik getrennt je Richtung, offene und abgebrochene Runden bleiben ungewertet', () => {
  const incoming = [
    ...Array.from({length: 4}, () => ({...open, status: 'solved', count: 1, wrong: 0})),
    {...open, status: 'revealed'},
    {...open, status: 'cancelled', count: 10, wrong: 10},
    {...open, count: 2, wrong: 1}, open
  ];
  const outgoing = {...open, from: 'b', to: 'a', status: 'revealed'};
  const all = [...incoming, outgoing];
  const b = summary(all, 'b');
  assert.deepEqual(b.received, {
    total: 8, started: 6, open: 2, solved: 4, lost: 1, cancelled: 1,
    completed: 5, rate: 80, lostRate: 20, guesses: 6, wrong: 1
  });
  assert.equal(b.sent.lost, 1);
  assert.equal(b.sent.rate, 0);
  assert.equal(b.sent.lostRate, 100);
  assert.equal(summary(all, 'a').received.solved, 0);
  assert.deepEqual(summary(all, 'a').sent, b.received);
  assert.equal(summary([open], 'b').received.rate, null);
  assert.equal(summary([], 'b').sent.lostRate, null);
});
