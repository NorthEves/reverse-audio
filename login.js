import { connect } from './cloud.js';
import { $, bind, button, esc, explain, mem, screen } from './ui.js';

let config, client, startup, failure, pending, stop;
let onAuth, onLink, onError;
let finishing = false;
const emailKey = 'sign-in-email';
const invitePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Keep the invitation on the original app path. Never put the address in a link.
function activeInvite() {
  const invite = new URL(location.href).searchParams.get('invite');
  return invitePattern.test(invite) ? invite : null;
}
function returnUrl(invite = activeInvite()) {
  const url = new URL(location.origin + location.pathname);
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
  const scope = new URL('./', location.href);
  const app = (u) =>
    !u.username &&
    !u.password &&
    u.origin === scope.origin &&
    (u.pathname === scope.pathname || u.pathname === scope.pathname + 'index.html');
  const hosted = [config.authDomain, config.projectId + '.firebaseapp.com'].some(
    (domain) => url.origin === 'https://' + domain && url.pathname === '/__/auth/action',
  );
  const params = url.searchParams;
  if (
    url.username ||
    url.password ||
    (!app(url) && !hosted) ||
    ['apiKey', 'mode', 'oobCode', 'continueUrl'].some((key) => params.getAll(key).length > 1) ||
    params.get('apiKey') !== config.apiKey ||
    params.get('mode') !== 'signIn' ||
    !params.get('oobCode')
  )
    throw invalid;
  const invites = params.getAll('invite');
  if (params.has('continueUrl')) {
    let dest;
    try {
      dest = new URL(params.get('continueUrl'));
    } catch {
      throw invalid;
    }
    if (!app(dest)) throw invalid;
    invites.push(...dest.searchParams.getAll('invite'));
  }
  if (invites.some((invite) => !invitePattern.test(invite))) throw invalid;
  const current = activeInvite();
  if (current) invites.push(current);
  if (new Set(invites).size > 1)
    throw Error('Dieser Anmeldelink gehört zu einer anderen Einladung. Öffne die passende Einladung.');
  const link = new URL(returnUrl(null));
  for (const key of ['mode', 'apiKey', 'oobCode']) link.searchParams.set(key, params.get(key));
  if (!client.isLink(link.href)) throw invalid;
  return { href: link.href, invite: invites[0] };
}

function listen() {
  stop?.();
  // Firebase may notify the listener before finishLink resolves. Restore the
  // invitation first so the app always sees it when checking the profile.
  stop = client.listen((account) => {
    if (!finishing) onAuth(account, client);
  });
}
async function finish(email, { href, invite }) {
  if (finishing) return;
  finishing = true;
  try {
    await client.finishLink(email, href);
    if (invite) history.replaceState(history.state, '', returnUrl(invite));
    mem.set(emailKey, null);
    pending = null;
  } finally {
    finishing = false;
  }
  listen();
}
async function start() {
  failure = null;
  try {
    client = await connect(config);
    if (pending?.raw) {
      const raw = pending.raw;
      pending = {};
      try {
        pending.link = checkedLink(raw);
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
  // Strip action codes even when the SDK is offline. Keep the link only in
  // memory so a connection retry can finish the same sign-in.
  const url = new URL(location.href);
  const signingIn = url.searchParams.get('mode') === 'signIn';
  if (signingIn || url.searchParams.has('oobCode')) {
    history.replaceState(history.state, '', returnUrl());
    if (signingIn && config) pending = { raw: url.href };
  }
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
    `<section class="panel stack">
    <h2>Ohne Passwort</h2>
    <p>Du bekommst einen persönlichen Link zur Anmeldung.</p>
    <form id="signMail" class="stack">
      ${emailField}<button class="primary">Anmeldelink senden</button>
    </form>
    ${button('haveLink', 'Ich habe schon einen Anmeldelink', 'link')}</section>`,
  );
  $('#email').value = mem.get(emailKey) || '';
  bind('haveLink', () => pasteLink(back));
  bind('signMail', async () => {
    const email = $('#email').value.trim();
    await client.sendLink(email, returnUrl());
    mem.set(emailKey, email);
    if (active()) pasteLink(back, email);
  });
}

function pasteLink(back, sentTo) {
  const address = $('#email').value.trim();
  screen(
    'Mit E-Mail anmelden',
    () => requestEmail(back),
    `<section class="panel stack">
    ${
      sentTo
        ? `<h2>Schau in dein Postfach</h2>
        <p>Öffne den Link in der E-Mail an <b>${esc(sentTo)}</b> oder kopiere ihn direkt hierher.</p>
        <p>Keine E-Mail im Posteingang? Schau auch im Spamordner nach.</p>`
        : '<h2>Anmeldelink einfügen</h2><p>Gib die Adresse ein, an die der Link geschickt wurde.</p>'
    }
    <p class="muted">Verwende nur deinen eigenen, unbenutzten Link. Gib ihn niemals weiter.</p>
    <form id="pasteLink" class="stack">
      ${sentTo ? '' : emailField}
      <label for="mailLink">Anmeldelink</label>
      <input id="mailLink" type="url" required autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="Link hier einfügen">
      <button class="soft">Hier anmelden</button>
    </form>
    ${sentTo ? button('newEmail', 'Andere Adresse verwenden', 'link') : ''}</section>`,
  );
  if (!sentTo) $('#email').value = address;
  bind('pasteLink', async () => {
    const raw = $('#mailLink').value;
    $('#mailLink').value = '';
    await finish(sentTo || $('#email').value.trim(), checkedLink(raw));
  });
  bind('newEmail', () => requestEmail(back));
}
