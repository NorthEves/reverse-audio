import { connect } from './cloud.js';
import { $, bind, button, esc, explain, mem, screen } from './ui.js';

let config, client, startup, failure, pending, stop;
let onAuth, onLink, onError;
const emailKey = 'sign-in-email';

// Keep the invitation on the original app path. Never put the address in a link.
function returnUrl() {
  const url = new URL(location.pathname, location.origin);
  const invite = new URL(location.href).searchParams.get('invite');
  if (invite) url.searchParams.set('invite', invite);
  return url.href;
}

// Accept either the Firebase action URL copied from the mail or its redirect
// to this installation. Never navigate to a pasted URL.
function checkedLink(raw) {
  const invalid = Error('Das ist kein gültiger Anmeldelink für dieses Spiel.');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw invalid;
  }
  const app = (u) => u.origin === location.origin && u.pathname === location.pathname;
  const hosted = [config.authDomain, config.projectId + '.firebaseapp.com'].some(
    (domain) => url.origin === 'https://' + domain && url.pathname === '/__/auth/action',
  );
  const params = url.searchParams;
  if (
    url.username ||
    url.password ||
    (!app(url) && !hosted) ||
    params.get('apiKey') !== config.apiKey ||
    params.get('mode') !== 'signIn' ||
    !params.get('oobCode')
  )
    throw invalid;
  if (params.has('continueUrl')) {
    let dest;
    try {
      dest = new URL(params.get('continueUrl'));
    } catch {
      throw invalid;
    }
    if (!app(dest)) throw invalid;
  }
  const link = new URL(location.pathname, location.origin);
  for (const key of ['mode', 'apiKey', 'oobCode']) link.searchParams.set(key, params.get(key));
  if (!client.isLink(link.href)) throw invalid;
  return link.href;
}

function listen() {
  stop?.();
  stop = client.listen((account) => onAuth(account, client));
}
async function finish(email, link) {
  await client.finishLink(email, link);
  mem.set(emailKey, null);
  pending = null;
  listen();
}
async function start() {
  failure = null;
  try {
    client = await connect(config);
    const url = new URL(location.href);
    if (url.searchParams.get('mode') === 'signIn') {
      history.replaceState(history.state, '', returnUrl());
      pending = {};
      try {
        pending.link = checkedLink(url.href);
        const email = mem.get(emailKey);
        if (email) return await finish(email, pending.link);
      } catch (err) {
        pending.message = explain(err);
      }
      onLink();
    } else listen();
  } catch (err) {
    failure = err;
    onError(err);
  }
}
export function boot(options, authChanged, linkReceived, failed) {
  config = options;
  onAuth = authChanged;
  onLink = linkReceived;
  onError = failed;
  if (config) return (startup = start());
  onAuth(null, null);
}

const emailField =
  '<label for="email">E-Mail-Adresse</label><input id="email" type="email" required autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="du@beispiel.de">';

export function login(back) {
  if (!config) {
    screen(
      'Online spielen',
      back,
      `<section class="panel stack"><h2>Noch nicht verbunden</h2>
      <p>Der Online-Modus ist noch nicht eingerichtet. Auf einem Handy könnt ihr schon gemeinsam spielen.</p>
      ${button('offline', 'Zurück zur Startseite', 'soft')}</section>`,
    );
    bind('offline', back);
    return;
  }
  if (failure) {
    screen(
      'Online spielen',
      back,
      `<section class="panel stack"><h2>Verbindung fehlgeschlagen</h2>
      <p>${esc(explain(failure))}</p>${button('retryLogin', 'Erneut versuchen', 'primary', 'repeat')}</section>`,
    );
    bind('retryLogin', () => {
      startup = start();
      login(back);
    });
    return;
  }
  if (!client) {
    const active = screen('Online spielen', back, '<p role="status">Verbindung wird hergestellt …</p>');
    startup.then(() => {
      if (active()) login(back);
    });
    return;
  }
  if (pending) {
    function clear() {
      pending = null;
      listen();
    }
    screen(
      'Anmeldung',
      () => {
        clear();
        back();
      },
      `<section class="panel stack">
      <h2>${pending.link ? 'E-Mail bestätigen' : 'Link nicht erkannt'}</h2>
      ${pending.message ? `<p role="alert">${esc(pending.message)}</p>` : ''}
      ${
        pending.link
          ? `<p>Gib die Adresse ein, an die der Anmeldelink geschickt wurde.</p>
        <form id="signMail" class="stack">${emailField}<button class="primary">Anmelden</button></form>`
          : ''
      }
      ${button('instead', 'Andere Anmeldung wählen', 'link')}</section>`,
    );
    bind('signMail', () => finish($('#email').value.trim(), pending.link));
    bind('instead', () => {
      clear();
      login(back);
    });
    return;
  }
  screen(
    'Online spielen',
    back,
    `<section class="panel stack">
    <h2>Mit Freunden spielen</h2>
    <p>${new URL(location.href).searchParams.has('invite') ? 'Melde dich an, um deine Einladung anzunehmen.' : 'Beim ersten Mal brauchst du eine Einladung von einem Freund.'}</p>
    ${button('google', 'Mit Google anmelden', 'primary', 'globe')}
    ${button('emailLogin', 'Mit E-Mail anmelden', 'link', 'mail')}</section>`,
  );
  bind('google', async () => {
    await client.signIn();
    mem.set(emailKey, null);
  });
  bind('emailLogin', () => requestEmail(back));
}

function requestEmail(back) {
  const active = screen(
    'Mit E-Mail anmelden',
    () => login(back),
    `<form id="signMail" class="panel stack">
    <h2>Ohne Passwort</h2>
    <p>Du bekommst einen persönlichen Link zur Anmeldung.</p>
    ${emailField}<button class="primary">Anmeldelink senden</button></form>`,
  );
  $('#email').value = mem.get(emailKey) || '';
  bind('signMail', async () => {
    const email = $('#email').value.trim();
    await client.sendLink(email, returnUrl());
    mem.set(emailKey, email);
    if (active()) sent(email, back);
  });
}

function sent(email, back) {
  screen(
    'Mit E-Mail anmelden',
    () => requestEmail(back),
    `<section class="panel stack">
    <h2>Schau in dein Postfach</h2>
    <p>Öffne den Link in der E-Mail an <b>${esc(email)}</b>. Gib ihn niemals weiter.</p>
    <p class="muted">Spielst du über die Kachel auf deinem Handy? Dann kannst du den Link aus der Mail kopieren und direkt hier einfügen.</p>
    <form id="pasteLink" class="stack">
      <label for="mailLink">Anmeldelink</label>
      <input id="mailLink" type="url" required autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="Link hier einfügen">
      <button class="soft">Hier anmelden</button>
    </form>
    ${button('newEmail', 'Andere Adresse verwenden', 'link')}</section>`,
  );
  bind('pasteLink', async () => {
    const link = checkedLink($('#mailLink').value);
    $('#mailLink').value = '';
    // The existing listener will deliver this sign-in.
    await client.finishLink(email, link);
    mem.set(emailKey, null);
  });
  bind('newEmail', () => requestEmail(back));
}
