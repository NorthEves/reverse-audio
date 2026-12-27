import { summary } from './game.js';
import { esc, size, date, icon, stamp } from './ui.js';

const number = (value) => value.toLocaleString('de-DE');

function percent(value) {
  return value == null ? '–' : value + ' %';
}

function outcome(label, count, rate, won = false) {
  return `<div class="mx-result ${won ? 'mx-good' : ''}">
    <span>${label}</span><b>${number(count)}</b>
    <small>${percent(rate)}</small>
  </div>`;
}

function score(tally, sender, name) {
  const count = sender ? tally.total : tally.started;
  const heading = sender ? 'Selbst gestellt' : 'Selbst geraten';
  const action = sender ? 'Verschickt' : 'Versucht';
  const who = sender ? 'Von ' + name : 'Von dir';
  return `<section class="panel mx-score">
    <h2 class="mx-title">${icon(sender ? 'send' : 'chart', 19)}${heading}</h2>
    <div class="mx-counts">
      <span>${action} <b>${number(count)}</b></span>
      <span>Offen <b>${number(tally.open)}</b></span>
    </div>
    ${
      tally.completed
        ? `<div class="mx-bar" aria-hidden="true">
      <div style="width:${(100 * tally.solved) / tally.completed}%"></div></div>`
        : '<p class="muted">Noch kein gewertetes Ergebnis.</p>'
    }
    ${outcome(who + ' gelöst', tally.solved, tally.rate, true)}
    ${outcome(who + ' aufgegeben', tally.lost, tally.lostRate)}
    ${tally.cancelled ? `<small>Ohne Wertung abgebrochen · ${number(tally.cancelled)}</small>` : ''}
  </section>`;
}

export function statsHTML(rounds, uid, friendName) {
  const { received, sent } = summary(rounds, uid);
  return `<div class="stack mx">
    ${score(received, false, '')}
    ${score(sent, true, esc(friendName))}
    <small>Für die Quote zählen nur gelöste und aufgegebene Rätsel.
    Ein Rätsel gilt ab dem ersten Tipp oder beim Auflösen als versucht.</small>
  </div>`;
}

// Seven local calendar days including today. Calendar arithmetic avoids
// slipping by an hour on the day the clocks change.
function week(rounds, now) {
  const label = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now);
    day.setDate(day.getDate() - 6 + i);
    return { day, count: 0 };
  });
  const calendar = new Map(days.map((entry) => [entry.day.toDateString(), entry]));
  let total = 0;
  for (const { created } of rounds) {
    const entry = calendar.get(new Date(stamp(created)).toDateString());
    if (entry) {
      entry.count++;
      total++;
    }
  }
  const max = Math.max(1, ...days.map((entry) => entry.count));
  return `<section class="panel">
    <h2 class="mx-title">${icon('chart', 19)}Neue Runden</h2>
    <small>${number(total)} in den letzten sieben Tagen</small>
    <ol class="mx-week">${days
      .map(
        ({ day, count }, i) =>
          `<li title="${day.toLocaleDateString('de-DE')}">
        <b>${number(count)}</b>
        <div class="mx-track" aria-hidden="true"><div style="height:${(100 * count) / max}%"></div></div>
        <small>${i === 6 ? 'Heute' : label.format(day).replace('.', '')}</small>
      </li>`,
      )
      .join('')}
    </ol>
  </section>`;
}

function registrations(players, since) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  const recent = [...players].sort((a, b) => stamp(b.created) - stamp(a.created));
  const isNew = (p) => stamp(p.created) > since;
  const count = recent.filter(isNew).length;
  return `<section class="panel">
    <h2 class="mx-title">${icon('clock', 19)}Registrierungen</h2>
    ${
      players.length
        ? `<small>${since ? number(count) + ' neu seit deinem letzten Besuch' : 'Neueste zuerst'}</small>`
        : '<small>Bisher gibt es keine Spielerkonten.</small>'
    }
    <ul class="mx-feed">${recent
      .map((p) => {
        const by = p.invitedBy
          ? 'Eingeladen von ' + esc(names.get(p.invitedBy) || 'unbekannt')
          : 'Ohne Einladung';
        return `<li>
        <div><b>${esc(p.name)}</b>${since && isNew(p) ? '<span>Neu</span>' : ''}</div>
        <small>${by}</small>
        <small>${esc(date(p.created))}</small>
      </li>`;
      })
      .join('')}</ul>
  </section>`;
}

export function adminHTML({ players, rounds, bytes, paused }, sinceMillis = 0) {
  const now = Date.now();
  const active = players.filter((p) => stamp(p.active) >= now - 7 * 86400000).length;
  return `<div class="stack mx">
    <section class="panel">
      <h2 class="mx-title">${icon('users', 19)}Spielerkonten</h2>
      <div class="mx-players">
        <div><b>${number(players.length)}</b><small>Registriert</small></div>
        <div><b>${number(active)}</b><small>Aktiv · 7 Tage</small></div>
      </div>
      <div class="row between mx-space"><span>Audio auf dem Server</span><b>${size(bytes)}</b></div>
    </section>
    <section class="panel stack">
      <h2 class="mx-title">Neue Registrierungen</h2>
      <small>${paused ? 'Pausiert' : 'Mit Einladung möglich'}. Bestehende Konten können weiterspielen.</small>
      <button id="toggle" type="button" class="${paused ? 'primary' : 'soft'}">
        ${paused ? 'Wieder zulassen' : 'Registrierungen pausieren'}
      </button>
    </section>
    ${week(rounds, now)}
    ${registrations(players, sinceMillis)}
  </div>`;
}
