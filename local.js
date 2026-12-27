import { $, button, screen, bind, ask, notify, player, recorder, speeds, icon } from './ui.js';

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
  const reset = button('restart', '', 'circle', 'repeat', 'aria-label="Neue Runde"');
  const current = screen(
    'Lokal spielen',
    home,
    `<div class="stack${solved ? '' : ' round-content'}">
  <div class="row between"><span class="step">${creating ? '01 / Rätsel' : solved ? '03 / Auflösung' : '02 / Nachsprechen'}</span>${speeds()}</div>
  <div><h1>${creating ? 'Sprich etwas ein' : solved ? 'So klang das Original' : 'Was hörst du?'}</h1>
   <p>${creating ? 'Dein Mitspieler darf noch nicht mithören.' : solved ? 'Vergleicht das Original mit deinem Versuch.' : 'Hör rückwärts rein und sprich die Laute nach.'}</p></div>
  ${creating ? b ? '<div id="prior"></div>' : '<img class="record-art" src="./tape.svg" alt="">' : ''}
  ${!creating ? '<section id="puzzle"></section>' : ''}
  ${solved ? '<section id="take"></section>' : ''}
  ${
    creating
      ? button('pass', 'Handy weitergeben ' + icon('next'), 'primary', '', a ? '' : 'disabled')
      : solved
        ? button('start', 'Neue Runde', 'primary', 'repeat')
        : button('reveal', 'Auflösen', 'primary')
  }
 </div>
 ${solved ? '' : '<section id="take"></section>'}`,
    reset,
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
      if (!state.a) return;
      // Immediately stop the preview and hide forward playback, even while
      // IndexedDB is still persisting the handoff.
      const saving = save({ phase: 'solve' });
      if (current()) local(home);
      return saving;
    });
  } else {
    player($('#puzzle'), a, solved ? 'Original' : 'Rätsel', { locked: !solved });
    if (solved) {
      if (b) player($('#take'), b, 'Dein Versuch');
      else $('#take').remove();
    } else {
      recorder($('#take'), b, (clip) => save({ b: clip }), { compact: true });
      bind('reveal', async () => {
        await save({ phase: 'reveal' });
        if (current()) local(home);
      });
    }
  }
}
