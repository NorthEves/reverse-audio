import {
  $,
  ask,
  bind,
  button,
  date,
  esc,
  explain,
  icon,
  leave,
  mem,
  modal,
  notify,
  player,
  recorder,
  screen,
  silence,
  speeds,
} from './ui.js';
import { onlineBytes } from './audio.js';
import { audioKey } from './cloud.js';
import { MAX_OPEN, MAX_TEXT, normalize } from './game.js';
import { statsHTML } from './metrics.js';
import * as vault from './vault.js';

const count = (n) => n + (n === 1 ? ' Fehlversuch' : ' Fehlversuche');
const near = 'Fast richtig! Überprüfe noch mal deine Schreibweise.';

// Keep in-flight attempts across navigation, scoped to the signed-in session.
const attemptWrites = new WeakMap();

function result(round, incoming) {
  switch (round.status) {
    case 'open':
      return incoming ? 'Für dich' : 'Von dir';
    case 'solved':
      return incoming ? 'Du hast gelöst' : 'Dein Rätsel wurde gelöst';
    case 'revealed':
      return incoming ? 'Aufgelöst · Verloren' : 'Dein Rätsel wurde aufgegeben';
    default:
      return 'Abgebrochen · Ohne Wertung';
  }
}

function retry(host, reason, again) {
  const id = 'retry-' + host.id;
  host.hidden = false;
  host.innerHTML = `<div class="panel stack"><p role="alert">${esc(explain(reason))}</p>
    ${button(id, 'Erneut versuchen', 'soft', 'repeat')}</div>`;
  bind(id, again, host);
}

// Block the microphone and the other actions together, even across a dialog.
// A different screen (for example after signing out) must never inherit the lock.
function lock(active) {
  const app = $('#app');
  let busy = false;
  leave(() => {
    if (busy) app.inert = false;
  });
  return async (task) => {
    if (!active() || busy) return;
    busy = true;
    silence();
    app.inert = true;
    try {
      await task();
    } catch (reason) {
      if (active()) notify(explain(reason));
    } finally {
      if (active()) app.inert = false;
      busy = false;
    }
  };
}

function stats(account, friend, back) {
  const active = screen(
    'Statistik mit ' + friend.name,
    back,
    '<div id="statsView"><p>Statistik wird geladen …</p></div>',
  );
  const host = $('#statsView');
  leave(
    account.watchHistory(
      friend.pair,
      (list) => {
        if (active()) host.innerHTML = statsHTML(list, account.uid, friend.name);
      },
      (reason) => {
        if (active()) retry(host, reason, () => stats(account, friend, back));
      },
    ),
  );
}

export function rounds(account, friend, back) {
  const refresh = () => rounds(account, friend, back);
  const active = screen(
    friend.name,
    back,
    `<div class="stack">
    ${button('newRound', 'Neues Rätsel', 'primary', 'plus', 'disabled')}
    <div id="history" class="stack"><p role="status">Runden werden geladen …</p></div>
  </div>`,
    button('stats', '', 'circle', 'chart', 'aria-label="Statistik"'),
  );
  const host = $('#history'),
    add = $('#newRound');
  bind('stats', () => stats(account, friend, refresh));
  bind('newRound', () => compose(account, friend, refresh));
  leave(
    account.watchHistory(
      friend.pair,
      (list) => {
        if (!active()) return;
        const incoming = [],
          outgoing = [],
          closed = [];
        // Firestore provides the latest puzzles first within each group.
        for (const round of list) {
          if (round.status !== 'open') closed.push(round);
          else if (round.to === account.uid) incoming.push(round);
          else outgoing.push(round);
        }
        const full = outgoing.length >= MAX_OPEN;
        add.disabled = full;
        const items = [];
        function section(title, rows, empty, open = true) {
          // Older pairs may still have four or five open rounds.
          const slots = rows.length > MAX_OPEN ? rows.length : `${rows.length} von ${MAX_OPEN}`;
          return `<section class="stack round-section">
        <div class="row between"><h3>${title}</h3><small>${open ? slots + ' offen' : rows.length}</small></div>
        ${
          rows.length
            ? rows
                .map((round) => {
                  const received = round.to === account.uid;
                  const i = items.push(round) - 1;
                  const direction = received ? 'Für dich' : 'Von dir';
                  return `<button id="round${i}" type="button" class="tile" data-round="${esc(round.id)}"
            data-direction="${received ? 'in' : 'out'}" data-status="${esc(round.status)}">
            <span class="avatar">${icon(received ? 'logo' : 'send')}</span>
            <span class="grow">
              <b>${open ? esc(date(round.created)) : result(round, received)}</b>
              <small>${open ? '' : direction + ' · ' + esc(date(round.created)) + ' · '}${count(round.wrong)}</small>
            </span>${icon('right')}
          </button>`;
                })
                .join('')
            : `<small>${empty}</small>`
        }
      </section>`;
        }
        host.innerHTML =
          (full
            ? `<p>Du kannst wieder senden, sobald weniger als ${MAX_OPEN} deiner Rätsel offen sind.</p>`
            : '') +
          section('Für dich', incoming, 'Gerade wartet kein Rätsel auf dich.') +
          section('Von dir', outgoing, 'Du kannst ein neues Rätsel schicken.') +
          section('Verlauf', closed, 'Abgeschlossene Runden erscheinen hier.', false);
        items.forEach((round, i) => bind('round' + i, () => detail(account, friend, round, refresh), host));
      },
      (reason) => {
        if (active()) {
          add.disabled = true;
          retry(host, reason, refresh);
        }
      },
    ),
  );
}

function compose(account, friend, back) {
  let clip;
  const active = screen(
    'Neues Rätsel',
    back,
    `<div class="stack round-content">
    <div class="row between"><b class="grow">Für ${esc(friend.name)}</b>${speeds()}</div>
    <img class="record-art" src="./tape.svg" alt="">
    <form class="stack" id="sendForm">
      <label for="answer">Deine Lösung</label>
      <input id="answer" required maxlength="${MAX_TEXT}" autocomplete="off" placeholder="Was hast du gesagt?">
      <button id="send" class="primary" disabled>${icon('send')} Prüfen und senden</button>
    </form>
  </div>
  <section id="take"></section>`,
  );
  const run = lock(active);
  const answer = $('#answer'),
    send = $('#send');
  const update = () => {
    send.disabled = !clip || !normalize(answer.value);
  };
  recorder($('#take'), null, (data) => {
    clip = data;
    update();
  });
  answer.oninput = update;
  bind('sendForm', () => {
    if (send.disabled) return;
    const text = answer.value;
    silence();
    modal(
      'An ' + friend.name + ' senden?',
      `<p>Deine Lösung</p><p><b dir="auto">${esc(text)}</b></p><p>Nach dem Senden kannst du sie nicht mehr ändern.</p>`,
      'Absenden',
      () =>
        run(async () => {
          const bytes = await onlineBytes(clip, true);
          if (!active()) return;
          await account.send(friend.id, bytes, text);
          if (active()) {
            back();
            notify('Rätsel verschickt.');
          }
        }),
      'Bearbeiten',
    );
  });
}

function guesses(host, list) {
  const labels = { solved: 'Richtig', miss: 'Falsch', near: 'Fast richtig' };
  host.innerHTML = list.length
    ? [...list]
        .reverse()
        .map(
          (guess) =>
            `<div class="guess row"><span class="grow" dir="auto">${esc(guess.text)}</span><small class="${guess.result === 'solved' ? 'good' : guess.result === 'near' ? 'near' : ''}">${labels[guess.result]}</small></div>`,
        )
        .join('')
    : '<small>Noch keine Tipps.</small>';
}

function detail(account, friend, round, back) {
  const { pair } = friend;
  const { id, status } = round;
  const incoming = round.to === account.uid;
  const open = status === 'open',
    cancelled = status === 'cancelled';
  const solving = incoming && open;
  const key = (kind) => audioKey(account.uid, pair, id, kind);
  const active = screen(
    friend.name,
    back,
    `<div class="stack${solving ? ' round-content' : ''}">
    <div class="row between">
      <span class="grow"><b class="step">${result(round, incoming)}</b><br><small>${esc(date(round.created))}</small></span>
      ${cancelled ? '' : speeds()}
    </div>
    <div id="roundError" hidden></div>
    ${!solving && !cancelled ? '<section id="solution" class="panel stack"><small>Lösung wird geladen …</small></section>' : ''}
    ${
      cancelled
        ? '<p>Das Rätsel war nicht mehr verfügbar. Diese Runde zählt für niemanden.</p>'
        : '<div id="audio" class="stack"><p role="status">Aufnahme wird geladen …</p></div>'
    }
    <section class="panel stack">
      <div class="row between"><h3>Tipps</h3><small id="wrong">${count(round.wrong)}</small></div>
      <div id="guesses"><small>Tipps werden geladen …</small></div>
    </section>
  </div>
  ${solving ? '<section id="take"></section>' : ''}`,
  );
  const run = lock(active);
  const reload = () => detail(account, friend, round, back);
  const failed = (reason) => {
    if (active()) retry($('#roundError'), reason, reload);
  };
  // The transaction can finish before the round listener receives its update.
  // Keep the latest counters and reconcile them with the actual guess history.
  let latest = round;
  leave(
    account.watchGuesses(
      pair,
      id,
      (list) => {
        if (!active()) return;
        guesses($('#guesses'), list);
        if (list.length >= latest.count) {
          latest = { ...latest, count: list.length, wrong: list.filter((g) => g.result === 'miss').length };
          $('#wrong').textContent = count(latest.wrong);
        }
      },
      failed,
    ),
  );
  if (open) {
    leave(
      account.watchRound(
        pair,
        id,
        (updated) => {
          if (!active()) return;
          if (!updated) return;
          if (updated.status !== status) detail(account, friend, updated, back);
          else if (updated.count >= latest.count) {
            latest = updated;
            $('#wrong').textContent = count(updated.wrong);
          }
        },
        failed,
      ),
    );
  }
  if (cancelled) return;
  if (!solving) {
    account
      .answer(pair, id)
      .then((answer) => {
        if (active()) $('#solution').innerHTML = `<small>Lösung</small><h2 dir="auto">${esc(answer)}</h2>`;
      })
      .catch(failed);
  }

  const attemptKey = key('attempt');
  const marker = 'saving:' + attemptKey;
  if (!attemptWrites.has(account)) attemptWrites.set(account, new Map());
  const writes = attemptWrites.get(account);
  let attempt, saving;
  function submit(action, text = '') {
    if (saving && action !== 'cancelled') return;
    return run(async () => {
      // Encoding stays on this device. respond only writes a clip for a win or reveal.
      const bytes = attempt && action !== 'cancelled' ? await onlineBytes(attempt, false) : null;
      if (!active()) return;
      const next = await account.respond(pair, id, action, text, bytes);
      if (!active()) return;
      if (next.status !== 'open') {
        detail(account, friend, { ...latest, status: next.status }, back);
        return;
      }
      const close = next.guesses.at(-1).result === 'near';
      const feedback = $('#feedback');
      feedback.textContent = close ? near : 'Leider falsch. Versuch es noch einmal.';
      feedback.className = close ? 'near' : 'muted';
      feedback.scrollIntoView?.({ block: 'nearest' });
      if (!close) $('#guess').value = '';
    });
  }

  function solve(pending) {
    $('#actions').innerHTML = `<div id="saveAttempt" role="status" hidden></div>
    <form id="guessForm" class="stack">
      <div class="row between"><label for="guess">Dein Tipp</label>${button('reveal', 'Auflösen', 'link')}</div>
      <div class="row"><input id="guess" class="grow" required maxlength="${MAX_TEXT}" autocomplete="off" placeholder="Was hörst du?">
        <button id="submitGuess" class="primary">Prüfen</button></div>
      <p id="feedback" role="status"></p>
    </form>`;
    const status = $('#saveAttempt');
    function setSaving(entry) {
      saving = entry;
      $('#submitGuess').disabled = $('#reveal').disabled = !!entry;
      status.hidden = true;
      if (!entry) return;
      status.textContent = 'Dein Versuch wird gespeichert …';
      // Avoid moving the form for writes that finish in a few frames.
      const notice = setTimeout(() => {
        if (active() && saving === entry) status.hidden = false;
      }, 300);
      entry.done.then(() => {
        clearTimeout(notice);
        if (!active() || saving !== entry) return;
        if (!entry.failed) return setSaving(null);
        status.hidden = false;
        status.innerHTML = `<div class="stack">
          <small>Dein neuer Versuch konnte nicht gespeichert werden. Du kannst ihn hier noch anhören oder neu aufnehmen.</small>
          ${button('retryAttempt', 'Erneut speichern', 'soft', 'repeat')}
          ${button('omitAttempt', 'Ohne Versuch fortfahren', 'link')}</div>`;
        bind('retryAttempt', () => save(attempt));
        bind('omitAttempt', () => {
          silence();
          writes.delete(attemptKey);
          attempt = null;
          setSaving(null);
          recorder($('#take'), null, save, { compact: true });
        });
      });
    }
    function save(clip) {
      // Playback and the next recording can start immediately. Serialize IDB
      // writes so a slow earlier take cannot replace a newer one on disk.
      attempt = clip;
      const previous = writes.get(attemptKey);
      const entry = { clip };
      writes.set(attemptKey, entry);
      const token = crypto.randomUUID();
      mem.set(marker, token);
      entry.done = Promise.resolve(previous?.done).then(async () => {
        if (writes.get(attemptKey) !== entry) return;
        try {
          await vault.save(attemptKey, clip);
          if (writes.get(attemptKey) === entry) writes.delete(attemptKey);
          if (mem.get(marker) === token) mem.set(marker, null);
        } catch {
          entry.failed = true;
        }
      });
      setSaving(entry);
    }
    recorder($('#take'), attempt, save, { compact: true });
    setSaving(pending);
    bind('guessForm', () => submit('guess', $('#guess').value));
    bind('reveal', () =>
      ask(
        'Rätsel auflösen?',
        'Das zählt als verlorene Runde.' + (attempt ? ' Dein letzter Sprechversuch wird mitgeschickt.' : ''),
        'Auflösen',
        () => submit('revealed'),
      ),
    );
  }

  async function audio() {
    const original = incoming
      ? await account.receive(pair, id, 'original')
      : { clip: await vault.clipAt(key('original')) };
    if (!active()) return;
    const host = $('#audio');
    if (solving && !original.clip) {
      host.innerHTML = `<section class="panel stack">
        <h2>Aufnahme fehlt</h2>
        <p>Weder auf diesem Gerät noch auf dem Server liegt das Rätsel. Vielleicht hast du es schon auf einem anderen Gerät geöffnet.</p>
        ${button('cancelRound', 'Runde abbrechen', 'soft')}
      </section>`;
      bind('cancelRound', () =>
        modal(
          'Runde abbrechen?',
          '<p>Die Runde bleibt ohne Wertung. Es wird kein Versuch gesendet und die Lösung bleibt verborgen.</p>',
          'Runde abbrechen',
          () => submit('cancelled'),
          'Runde behalten',
        ),
      );
      return;
    }
    // After an interrupted or failed replacement, never silently send the
    // older on-disk clip, even if the app has since been restarted.
    const pending = solving && writes.get(attemptKey);
    const response = incoming
      ? { clip: pending?.clip || (mem.get(marker) ? null : await vault.clipAt(attemptKey)) }
      : open
        ? {}
        : await account.receive(pair, id, 'attempt');
    if (!active()) return;
    attempt = response.clip;
    host.innerHTML = `<section id="puzzle"></section>
      ${
        original.retry || response.retry
          ? `<div class="stack">
        <small>Die Aufnahme ist lokal gespeichert. Das Löschen der Serverkopie steht noch aus.</small>
        ${button('retryAudio', 'Noch einmal versuchen', 'soft', 'repeat')}</div>`
          : ''
      }
      ${solving ? `<small>Nachsprechen ist freiwillig. Bei Treffer oder Auflösung hört ${esc(friend.name)} deinen letzten Versuch.</small>` : ''}
      ${!solving && attempt ? '<section id="take"></section>' : ''}
      ${solving ? '<div class="stack" id="actions"></div>' : ''}
      ${!incoming && open ? `<p>${esc(friend.name)} kann dieses Rätsel jetzt lösen.</p>` : ''}`;
    bind('retryAudio', reload);
    if (original.clip)
      player($('#puzzle'), original.clip, solving ? 'Rätsel' : 'Original', {
        locked: solving,
        flipped: true,
      });
    else $('#puzzle').innerHTML = '<p>Das Original ist auf diesem Gerät nicht mehr verfügbar.</p>';
    if (solving) solve(pending);
    else if (attempt) player($('#take'), attempt, incoming ? 'Dein Versuch' : 'Versuch von ' + friend.name);
  }
  audio().catch((reason) => {
    if (active()) retry($('#audio'), reason, reload);
  });
}
