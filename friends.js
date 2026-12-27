import { $, bind, button, esc, explain, icon, leave, notify, screen } from './ui.js';
import { invite } from './manage.js';

function addFriend(account, back) {
  const active = screen(
    'Freund hinzufügen',
    back,
    `<form id="requestForm" class="panel stack">
    <h2>Freundschaft anfragen</h2>
    <p>Gib den vollständigen Benutzernamen ein. Sobald die andere Person annimmt, könnt ihr euch Rätsel schicken.</p>
    <label for="friendName">Benutzername</label>
    <input id="friendName" required minlength="3" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false">
    <button class="primary">${icon('send')} Anfrage senden</button>
  </form>`,
  );
  bind('requestForm', async () => {
    const name = await account.request($('#friendName').value.trim());
    if (active()) {
      back();
      notify('Anfrage an ' + name + ' gesendet.');
    }
  });
}

function friendList(host, friends, open) {
  if (!friends.length) {
    host.innerHTML = `<section class="panel stack"><h3>Noch keine Freunde</h3>
      <p>Lade jemanden über einen persönlichen Link ein oder schicke eine Anfrage per Benutzername.</p></section>`;
    return;
  }
  const sorted = [...friends].sort((a, b) => b.incoming - a.incoming || a.name.localeCompare(b.name, 'de'));
  host.innerHTML = sorted
    .map(
      ({ name, incoming, outgoing }, i) => `
    <button type="button" class="tile" id="friend${i}">
      <span class="avatar" aria-hidden="true">${esc(name[0].toUpperCase())}</span>
      <span class="grow">
        <b>${esc(name)}</b>
        <small><span class="${incoming ? 'lavender' : ''}">${incoming} für dich</span> · ${outgoing} von dir</small>
      </span>
      ${icon('right')}
    </button>`,
    )
    .join('');
  sorted.forEach((friend, i) => bind('friend' + i, () => open(friend), host));
}

function incomingRequests(host, items, handle) {
  host.hidden = !items.length;
  host.innerHTML = items.length
    ? `<h2>Freundschaftsanfragen</h2>` +
      items
        .map(
          ({ name }, i) => `
    <section class="panel stack">
      <b>${esc(name)}</b>
      <div class="row">
        ${button('accept' + i, 'Annehmen', 'primary grow')}
        ${button('decline' + i, 'Ablehnen', 'soft grow')}
      </div>
    </section>`,
        )
        .join('')
    : '';
  items.forEach((item, i) => {
    for (const action of ['accept', 'decline']) {
      bind(
        action + i,
        async (el) => {
          const buttons = el.closest('section').querySelectorAll('button');
          buttons.forEach((b) => (b.disabled = true));
          try {
            await handle(item, action);
          } finally {
            buttons.forEach((b) => (b.disabled = false));
          }
        },
        host,
      );
    }
  });
}

export function friends(account, identity, home, settings, openFriend) {
  const refresh = () => friends(account, identity, home, settings, openFriend);
  const active = screen(
    'Online spielen',
    home,
    `
    <div class="stack">
      <small>Angemeldet als <b>${esc(identity.player.name)}</b></small>
      <div id="friendError" hidden></div>
      <div class="stack" id="requests" hidden></div>
      <h2>Deine Freunde</h2>
      <div class="stack" id="friends"><small role="status">Freunde werden geladen …</small></div>
      ${button('invite', 'Freund einladen', 'primary', 'share')}
      ${button('addFriend', 'Per Benutzername hinzufügen', 'link', 'plus')}
    </div>`,
    button('settings', '', 'circle', 'settings', 'aria-label="Einstellungen"'),
  );
  bind('settings', () => settings(refresh));
  bind('invite', () => invite(account, identity.player.name, refresh));
  bind('addFriend', () => addFriend(account, refresh));
  const list = $('#friends'),
    requests = $('#requests');
  const fail = (reason) => {
    if (!active()) return;
    const host = $('#friendError');
    host.hidden = false;
    host.innerHTML = `<div class="panel stack"><p role="alert">${esc(explain(reason))}</p>
      ${button('retryFriends', 'Erneut versuchen', 'soft', 'repeat')}</div>`;
    bind('retryFriends', refresh);
  };
  leave(
    account.watchFriends((items) => {
      if (active()) friendList(list, items, (friend) => openFriend(friend, refresh));
    }, fail),
  );
  leave(
    account.watchRequests((items) => {
      if (active())
        incomingRequests(requests, items, async ({ id, name }, action) => {
          await account[action](id);
          if (active())
            notify(action === 'accept' ? 'Du und ' + name + ' seid jetzt befreundet.' : 'Anfrage abgelehnt.');
        });
    }, fail),
  );
}
