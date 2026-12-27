import { firebaseConfig } from './firebase-config.js';
import { $, ask, bind, button, esc, explain, icon, mem, modal, notify, screen, size } from './ui.js';
import { restore, local, localBytes, hasLocal } from './local.js';
import { boot, login } from './login.js';
import { friends } from './friends.js';
import { rounds } from './online.js';
import { administration } from './manage.js';
import { showInstall } from './install.js';

const localReady = restore();
const query = () => new URL(location.href).searchParams;
let area = 'home',
  session = null,
  authPending = true;

function mode(id, label, description, symbol, style) {
  return `<button id="${id}" class="mode ${style}">
    <span class="mode-emblem">${icon(symbol, 25)}</span>
    <span class="grow">${label}<small>${description}</small></span>${icon('next')}
  </button>`;
}

function home() {
  area = 'home';
  const current = screen(
    '',
    null,
    `
    <div class="welcome">
      <img class="tape" src="./tape.svg" alt="">
      <div class="stack choose">
        <h1>Wie spielt ihr?</h1>
        ${mode('local', 'Lokal spielen', 'Zusammen an einem Handy', 'users', 'primary')}
        ${mode('online', 'Online spielen', 'Rätsel an Freunde schicken', 'globe', 'purple')}
        <div id="installOffer" hidden></div>
      </div>
    </div>
    ${button('help', 'So funktioniert’s', 'link', 'help')}`,
    button('settings', '', 'circle', 'settings', 'aria-label="Einstellungen"'),
  );
  localReady.then(() => {
    if (current() && hasLocal()) $('#local small').textContent = 'Eure Runde fortsetzen';
  });
  bind('local', async () => {
    await localReady;
    if (current()) {
      area = 'local';
      local(home);
    }
  });
  bind('online', online);
  bind('settings', () => settings(home));
  showInstall();
  bind('help', () =>
    modal(
      'So funktioniert’s',
      `
    <p><b>1 · Aufnehmen</b><br>Halte unten das Mikrofon gedrückt. Bei „Jetzt sprechen“ kannst du losreden. Lass zum Stoppen los und hör dir die Aufnahme mit den Tasten links und rechts an.</p>
    <p><b>2 · Weitergeben</b><br>Reiche das Handy weiter. Online tippst du zusätzlich die Lösung ein und schickst das Rätsel an einen Freund.</p>
    <p><b>3 · Raten</b><br>Hör rückwärts rein und sprich die Laute nach. Spiele deinen Versuch rückwärts ab. Erkennst du das Wort?</p>
    <p>Lokal ratet ihr mündlich. Nach dem Auflösen könnt ihr weiter nachsprechen. Online zählt Auflösen als verloren. Beim Lösen oder Aufgeben hört dein Freund deinen letzten Sprechversuch, falls du einen aufgenommen hast.</p>`,
      'Verstanden',
      null,
      null,
    ),
  );
  showNews();
}

function showNews() {
  if (!session?.news || area === 'local') return;
  notify(session.news);
  session.news = '';
}

async function newPlayers(s) {
  const key = 'admin-visit:' + s.account.uid;
  s.since = Number(mem.get(key)) || 0;
  const now = Date.now();
  if (s.since) {
    const { count, names, more } = await s.account.registrationsSince(s.since);
    if (s !== session) return;
    if (count) {
      s.news = count + (count === 1 ? ' neues Spielerkonto' : ' neue Spielerkonten');
      if (names.length) s.news += ' · Eingeladen von ' + names.join(', ') + (more ? ' und weiteren' : '');
      showNews();
    }
  }
  mem.set(key, String(now));
}

// Home, settings and the online view can ask at the same time. Share the
// in-flight read and only count one visit per authenticated session.
function profile(s) {
  if (!s.profile) {
    s.profile = s.account
      .identity()
      .then((info) => {
        if (session === s && info.player && !s.visited) {
          s.visited = true;
          s.account.touch().catch(() => {});
          if (info.admin) newPlayers(s).catch(() => {});
        }
        return info;
      })
      .catch((err) => {
        s.profile = null;
        throw err;
      });
  }
  return s.profile;
}

function logout() {
  const s = session;
  bind('logout', async () => {
    await s.auth.signOut();
    if (!session || session === s) home();
  });
}

function dismissInvite() {
  const url = new URL(location.href);
  url.searchParams.delete('invite');
  history.replaceState(history.state, '', url.href);
}

function gate(s, info, message) {
  const existing = info.player || info.admin;
  screen(
    'Online spielen',
    home,
    `<section class="panel stack">
    <h2>${message ? 'Einladung nicht verfügbar' : 'Einladung erforderlich'}</h2>
    <p>${esc(message || 'Bitte einen Freund um einen persönlichen Einladungslink und öffne ihn auf diesem Gerät.')}</p>
    <small>Angemeldet als ${esc(s.account.email)}</small>
    ${existing ? button('skip', 'Ohne Einladung weiter') : ''}
    ${button('refresh', 'Erneut prüfen', 'soft', 'repeat')}
    ${button('logout', 'Abmelden', 'link')}
  </section>`,
  );
  bind('skip', () => {
    dismissInvite();
    return online();
  });
  bind('refresh', () => {
    s.profile = null;
    return online();
  });
  logout();
}

function setup(s, info, code, inviter) {
  const current = screen(
    code ? 'Einladung' : 'Spielerkonto',
    home,
    `
    <form class="panel stack" id="join">
      <h2>${code ? 'Mit ' + esc(inviter) + ' spielen?' : 'Dein Benutzername'}</h2>
      ${code ? '<p>Wenn du die Einladung annimmst, seid ihr direkt befreundet.</p>' : ''}
      <small>Angemeldet als ${esc(info.player?.name || s.account.email)}</small>
      ${
        info.player
          ? ''
          : `<label for="username">Benutzername</label>
        <input id="username" minlength="3" maxlength="24" required autocomplete="off" autocapitalize="off" spellcheck="false"
          value="${esc(s.account.suggestedName)}">
        <small>3–24 Zeichen aus A–Z, a–z, Ziffern, Punkt, Bindestrich oder Unterstrich. Mitspieler sehen nur diesen Namen.</small>`
      }
      <button class="primary">${code ? 'Einladung annehmen' : 'Profil erstellen'}</button>
      ${code ? button('skip', 'Jetzt nicht', 'soft') : ''}
      ${button('logout', 'Abmelden', 'link')}
    </form>`,
  );
  bind('skip', () => {
    dismissInvite();
    if (info.player) return online();
    home();
  });
  bind('join', async () => {
    await s.account.join(code, info.player?.name || $('#username').value.trim());
    s.profile = null;
    if (!current()) return;
    if (code) dismissInvite();
    await online();
  });
  logout();
}

async function online() {
  area = 'online';
  if (!authPending && !session) return login(home);
  const status = authPending ? 'Anmeldung wird geprüft …' : 'Angemeldet. Dein Spielerkonto wird geladen …';
  const current = screen('Online spielen', home, `<p role="status">${status}</p>`);
  if (authPending) return;
  const s = session;
  try {
    const info = await profile(s);
    if (!current()) return;
    const code = query().get('invite') || '';
    if (code) {
      let invite;
      try {
        invite = await s.account.inviteInfo(code);
      } catch (err) {
        if (!err.code && current()) return gate(s, info, explain(err));
        throw err;
      }
      if (!current()) return;
      if (!invite || invite.usedBy) return gate(s, info, 'Dieser Link ist ungültig oder schon eingelöst.');
      if (invite.by === s.account.uid)
        return gate(s, info, 'Dieser Link ist für eine andere Person bestimmt.');
      if (!info.player && info.paused)
        return gate(s, info, 'Neue Registrierungen sind pausiert. Dein Link bleibt gültig.');
      return setup(s, info, code, invite.name);
    }
    if (!info.player) return info.admin ? setup(s, info, '') : gate(s, info);
    friends(s.account, info, home, settings, (friend, back) => rounds(s.account, friend, back));
    showNews();
  } catch (err) {
    if (!current()) return;
    screen(
      'Online spielen',
      home,
      `<section class="panel stack">
      <p role="alert">${esc(explain(err))}</p>
      ${button('refresh', 'Erneut versuchen', 'soft', 'repeat')}${button('logout', 'Abmelden', 'link')}
    </section>`,
    );
    bind('refresh', online);
    logout();
  }
}

async function storage(s, back) {
  const current = screen(
    'Speicher aufräumen',
    back,
    '<div id="usage" class="panel stack"><p role="status">Speicher wird geprüft …</p></div>',
  );
  const host = $('#usage');
  try {
    const usage = await s.account.localStorage();
    if (!current()) return;
    host.innerHTML = `
      <h2>${size(usage.bytes)} auf diesem Gerät</h2>
      <p>Davon entfallen ${size(usage.removable)} auf abgeschlossene Online-Runden. Offene Runden, Textverlauf und Statistiken bleiben erhalten.</p>
      <small>Entfernte Aufnahmen lassen sich auf diesem Gerät nicht wiederherstellen. Die Kopien deiner Freunde bleiben erhalten.</small>
      ${button('cleanup', 'Aufnahmen löschen', 'soft', 'trash', usage.removable ? '' : 'disabled')}`;
    bind('cleanup', (el) =>
      ask(
        'Aufnahmen löschen?',
        'Alle lokal gespeicherten Audios abgeschlossener Online-Runden werden dauerhaft von diesem Gerät entfernt.',
        'Löschen',
        async () => {
          if (!current()) return;
          el.disabled = true;
          try {
            const { removed } = await s.account.localStorage(true);
            if (current()) {
              notify(size(removed) + ' freigegeben.');
              await storage(s, back);
            }
          } finally {
            el.disabled = false;
          }
        },
      ),
    );
  } catch (err) {
    if (!current()) return;
    host.innerHTML = `<p role="alert">${esc(explain(err))}</p>${button('retry', 'Erneut versuchen', 'soft', 'repeat')}`;
    bind('retry', () => storage(s, back));
  }
}

async function settings(back) {
  area = 'settings';
  const refresh = () => settings(back);
  const current = screen(
    'Einstellungen',
    () => {
      area = back === home ? 'home' : 'online';
      back();
    },
    `
    <div class="stack">
      <section id="account" class="panel stack"><p role="status">Spielerkonto wird geladen …</p></section>
      <section class="panel stack">
        <h2>Lokale Runde</h2>
        <p>Die Aufnahmen auf dem gemeinsamen Handy bleiben auf diesem Gerät. Mit „Neue Runde“ im lokalen Spiel löschst du sie.</p>
        <small id="localSize"></small>
      </section>
      <div id="installSettings" hidden></div>
      <small class="center">Reverse Audio · Version 3.0.10</small>
    </div>`,
  );
  showInstall();
  localReady.then(() => {
    if (current()) $('#localSize').textContent = 'Belegter Speicher · ' + size(localBytes());
  });
  if (authPending) return;
  const host = $('#account'),
    s = session;
  if (!s) {
    host.innerHTML = '<h2>Online spielen</h2>' + button('enter', 'Zum Online-Modus', 'soft', 'globe');
    bind('enter', online);
    return;
  }
  try {
    const info = await profile(s);
    if (!current()) return;
    host.innerHTML = `
      <h2>${esc(info.player?.name || 'Spielerkonto')}</h2>
      <small>${esc(s.account.email)}</small>
      ${!info.player ? button('enter', 'Profil einrichten', 'primary', 'users') : ''}
      ${info.admin ? button('admin', 'Administration', 'soft', 'chart') : ''}
      ${info.player ? button('storage', 'Speicher aufräumen', 'soft', 'storage') : ''}
      ${!s.account.googleLinked ? button('linkGoogle', 'Google-Konto verbinden', 'soft', 'globe') : ''}
      ${button('logout', 'Abmelden', 'link')}`;
    bind('enter', online);
    bind('admin', () => administration(s.account, s.since || 0, refresh));
    bind('storage', () => storage(s, refresh));
    bind('linkGoogle', async () => {
      await s.account.linkGoogle();
      if (current()) {
        notify('Google-Konto verbunden.');
        await refresh();
      }
    });
  } catch (err) {
    if (!current()) return;
    host.innerHTML = `<p role="alert">${esc(explain(err))}</p>
      ${button('retry', 'Erneut versuchen', 'soft', 'repeat')}${button('logout', 'Abmelden', 'link')}`;
    bind('retry', refresh);
  }
  logout();
}

// A background sign-in (including another tab) must never replace a local game.
function authorized(account, auth) {
  authPending = false;
  session = account ? { account, auth } : null;
  if (session) profile(session).catch(() => {});
  if (area === 'online') online();
  else if (area === 'settings') settings(home);
}
function needsLogin() {
  authPending = false;
  if (area === 'online') login(home);
  else if (area === 'settings') settings(home);
}

home();
if (query().has('invite') || query().get('mode') === 'signIn') online();
boot(firebaseConfig, authorized, needsLogin, needsLogin);
