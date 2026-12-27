import { $, button, screen, bind, ask, modal, notify, player, recorder, speeds, icon, silence } from './ui.js';

// Keep v2's database name, object store and clip keys. Persist phase changes
// in the same transaction so resuming can't unlock the original by accident.
let database;
let state = { a: null, b: null, phase: 'create' };
export const localBytes = () => [state.a, state.b].reduce((n, c) => n + (c?.blob?.size || 0), 0);
export const hasLocal = () => !!(state.a || state.b);

function transaction(fn, mode = 'readonly') {
  return new Promise((ok, no) => {
    const t = database.transaction('clips', mode);
    const items = fn(t.objectStore('clips'));
    t.oncomplete = () => ok(items?.map((q) => q.result));
    t.onabort = () => no(t.error);
  });
}
export async function restore() {
  try {
    database = await new Promise((ok, no) => {
      const q = indexedDB.open('reverse-audio-local', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('clips');
      q.onsuccess = () => ok(q.result);
      q.onerror = q.onblocked = () => no(q.error);
    });
    const [a, b, phase] = await transaction((s) => ['a', 'b', 'phase'].map((k) => s.get(k)));
    let oldB = false;
    try {
      oldB = localStorage.getItem('reverse-slot') === 'b';
    } catch {}
    state = {
      a,
      b,
      phase: !a
        ? 'create'
        : phase === 'reveal'
          ? 'reveal'
          : phase === 'solve' || (!phase && (oldB || b))
            ? 'solve'
            : 'create',
    };
  } catch {
    database = null;
  }
}
let pending = Promise.resolve();
async function save(patch) {
  Object.assign(state, patch);
  if (!database) {
    notify('Die Runde bleibt nur bis zum Schließen der App gespeichert.');
    return;
  }
  pending = pending
    .then(() =>
      transaction((s) => {
        for (const [k, v] of Object.entries(patch)) {
          if (v == null) s.delete(k);
          else s.put(v, k);
        }
      }, 'readwrite'),
    )
    .catch(() => {
      notify('Änderung nur vorübergehend gespeichert. Prüfe deinen Gerätespeicher.');
    });
  await pending;
}
export function local(home) {
  const { a, b, phase } = state,
    creating = phase === 'create',
    solved = phase === 'reveal';
  // Stop the original immediately. Commit the step before showing the next
  // screen so reopening it can't restore the previous playback permissions.
  async function changePhase(phase) {
    if (!current()) return;
    silence();
    const app = $('#app');
    app.inert = true;
    try {
      await save({ phase });
    } finally {
      app.inert = false;
    }
    if (current()) local(home);
  }
  const practice = () => changePhase('solve');
  const reset = button('restart', '', 'circle', 'repeat', 'aria-label="Neue Runde"');
  const current = screen(
    'Lokal spielen',
    solved ? practice : home,
    `<div class="stack ${solved ? 'local-result' : 'round-content'}">
  <div class="row between"><span class="step">${creating ? '01 / Rätsel' : solved ? '03 / Auflösung' : '02 / Nachsprechen'}</span>${speeds()}</div>
  ${
    creating
      ? `<div><h1>Sprich etwas ein</h1><p>Dein Mitspieler darf noch nicht mithören.</p></div>
        ${b ? '<div id="prior"></div>' : '<img class="record-art" src="./tape.svg" alt="">'}
        ${button('pass', 'Handy weitergeben ' + icon('next'), 'primary', '', a ? '' : 'disabled')}`
      : solved
        ? `<div><h1>So klang das Original</h1>
          <p>${b ? 'Vergleicht eure Aufnahmen.' : 'Hör dir das Original jetzt vorwärts an.'}</p></div>
          <section id="puzzle"></section>
          ${b ? '<section id="take"></section>' : ''}
          ${button('tryAgain', b ? 'Noch mal nachsprechen' : 'Zurück zum Nachsprechen', 'soft', 'mic')}
          ${button('start', 'Neue Runde', 'primary', 'repeat')}`
        : `<div class="solve-title row between">
            <h1>Was hörst du?</h1>
            ${button('reveal', 'Auflösen', 'link', 'eye', 'aria-haspopup="dialog"')}
          </div>
          <section id="puzzle"></section>
          <p id="solveHint" role="status"></p>`
  }
 </div>
 ${solved ? '' : '<section id="take"></section>'}`,
    solved ? '' : reset,
  );
  function restart() {
    if (!hasLocal()) return notify('Du kannst direkt aufnehmen.');
    ask(
      'Neue Runde starten?',
      'Alle Aufnahmen dieser lokalen Runde werden gelöscht.',
      'Neue Runde',
      async () => {
        await save({ a: null, b: null, phase: 'create' });
        if (current()) local(home);
      },
    );
  }
  bind('restart', restart);
  bind('start', restart);
  if (creating) {
    recorder($('#take'), a, (clip) => {
      $('#pass').disabled = false;
      return save({ a: clip });
    });
    if (b) player($('#prior'), b, 'Gespeicherter Versuch');
    bind('pass', () => {
      if (state.a) return practice();
    });
  } else {
    player($('#puzzle'), a, solved ? 'Original' : 'Rätsel', { locked: !solved });
    if (solved) {
      if (b) player($('#take'), b, 'Dein Versuch');
      bind('tryAgain', practice);
    } else {
      const hint = $('#solveHint');
      const next = () => {
        hint.innerHTML = state.b
          ? 'Hör deinen Versuch <b class="lavender">rückwärts</b> an.<br>Erkennst du die Lösung?'
          : 'Halte das Mikrofon gedrückt und sprich die Laute nach.';
      };
      next();
      recorder($('#take'), b, (clip) => {
        const saving = save({ b: clip });
        next();
        return saving;
      }, { compact: true });
      bind('reveal', () => {
        silence();
        modal(
          'Jetzt auflösen?',
          '<p>Du kannst das Original vorwärts anhören und weiter nachsprechen.</p>',
          'Auflösen',
          () => changePhase('reveal'),
          'Weiter raten',
        );
        $('#dismiss').focus({ preventScroll: true });
      });
    }
  }
}
