import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const base = 'https://example.test/reverse-audio/';
const invite = '11111111-2222-4333-8444-555555555555';
const invited = base + '?invite=' + invite;
const config = { apiKey: 'demo', projectId: 'demo-game', authDomain: 'demo-game.firebaseapp.com' };
const email = 'player@example.test';
const action = 'https://' + config.authDomain + '/__/auth/action?mode=signIn&apiKey=demo&oobCode=example';
const mail = (url) => action + '&continueUrl=' + encodeURIComponent(url);

// Load the real login flow with only the UI and Firebase adapter replaced.
// Each restart gets a fresh module, without access to the previous listener.
let instance = 0;
async function openApp(href, mem = new Map(), offline = false) {
  const calls = { sent: [], signedIn: [], seen: [], popups: [], screens: [] };
  let handler, account, fields, actions;
  globalThis.location = new URL(href);
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  globalThis.history = {
    replaceState(_state, _title, url) {
      location.href = url;
    },
  };
  const client = {
    signIn() {
      const request = Promise.withResolvers();
      calls.popups.push(request);
      return request.promise;
    },
    isLink: () => true,
    sendLink: async (...args) => calls.sent.push(args),
    async finishLink(address, url) {
      calls.signedIn.push([address, url]);
      if (address !== email) throw Error('Falsche Adresse');
      account = { uid: 'demo' };
      handler?.(account); // May fire before the awaited promise settles.
    },
    listen(fn) {
      handler = fn;
      fn(account);
      return () => { handler = null; };
    },
  };
  globalThis.loginStubs = {
    connect: async () => {
      if (offline) throw Error('Offline');
      return client;
    },
    mem,
    esc: String,
    explain: String,
    button: (id) => `<button id="${id}"></button>`,
    $: (selector) => fields[selector.slice(1)],
    bind(id, fn) {
      if (fields[id]) actions[id] = fn;
    },
    screen(_title, _back, html) {
      calls.screens.push(html);
      fields = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, { value: '' }]));
      actions = {};
      const current = actions;
      return () => current === actions;
    },
  };
  const entry = new URL('../login.js?test=' + ++instance, import.meta.url).href;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL !== entry || !['./ui.js', './cloud.js'].includes(specifier))
        return next(specifier, context);
      const code = 'export const {connect,mem,esc,explain,button,$,bind,screen}=globalThis.loginStubs;';
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(code) + '#' + instance };
    },
  });
  let login, boot;
  try {
    ({ login, boot } = await import(entry));
  } finally {
    hooks.deregister();
    delete globalThis.loginStubs;
  }
  const show = () => login(() => {});
  const auth = (user) => (user ? calls.seen.push(location.href) : show());
  await boot(config, auth, show, show);
  return {
    ...calls,
    show,
    setSession(session, notify = true) {
      account = session;
      if (notify) handler?.(account);
    },
    tap(id) {
      return actions[id];
    },
    submit(id, values = {}) {
      for (const [field, value] of Object.entries(values)) fields[field].value = value;
      return actions[id]();
    },
    reconnect() {
      offline = false;
    },
  };
}

test('Kachel neu geöffnet: Mail-Link behält die Einladung und braucht keine zweite Mail', async () => {
  const mem = new Map();
  const first = await openApp(invited, mem);
  first.submit('emailLogin');
  await first.submit('signMail', { email });
  assert.deepEqual(first.sent, [[email, invited]]);
  const app = await openApp(base, mem);
  app.submit('emailLogin');
  app.submit('haveLink');
  await app.submit('pasteLink', { mailLink: mail(base + 'index.html?invite=' + invite) });
  assert.deepEqual(app.sent, []);
  assert.deepEqual(app.seen, [invited]);
  assert.deepEqual(app.signedIn, [[email, base + '?mode=signIn&apiKey=demo&oobCode=example']]);
});

test('iPhone meldet ein geschlossenes Popup und bestätigt 15 Sekunden später dieselbe Sitzung', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const mem = new Map([['sign-in-email', email]]);
  const app = await openApp(invited, mem);
  const tap = app.tap('google');
  const started = tap();
  await tap();
  app.show();
  assert.equal(app.tap('google'), undefined);
  assert.equal(app.tap('emailLogin'), undefined);
  assert.equal(app.popups.length, 1);
  app.popups[0].reject({ code: 'auth/popup-closed-by-user' });
  await started;
  t.mock.timers.tick(15000);
  assert.match(app.screens.at(-1), /Anmeldung wird geprüft/);
  assert.deepEqual(app.seen, []);
  app.setSession({ uid: 'demo' });
  t.mock.timers.tick(60000);
  assert.deepEqual(app.seen, [invited]);
  assert.ok(app.screens.every((html) => !html.includes('role="alert"')));
  assert.equal(mem.get('sign-in-email'), null);
});

test('Beim Zurückkehren aus dem Hintergrund genügt eine von Firebase wiederhergestellte Sitzung', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = await openApp(base);
  const request = app.submit('google');
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  app.setSession({ uid: 'demo' });
  assert.deepEqual(app.seen, []);
  t.mock.timers.tick(90000);
  assert.equal(app.tap('reloadLogin'), undefined);
  app.setSession({ uid: 'demo' }, false);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(app.seen, [base]);
  app.popups[0].reject({ code: 'auth/popup-blocked' });
  await request;
  t.mock.timers.tick(60000);
  assert.deepEqual(app.seen, [base]);
  assert.ok(app.screens.every((html) => !html.includes('role="alert"')));
});

test('Ein Popup-Ergebnis allein öffnet kein Profil und ein blockiertes Fenster lässt sofort eine Alternative zu', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = await openApp(base);
  const first = app.submit('google');
  app.popups[0].resolve({ user: { uid: 'irrelevant' } });
  await first;
  assert.deepEqual(app.seen, []);
  t.mock.timers.tick(20000);
  assert.match(app.screens.at(-1), /Anmeldung nicht bestätigt/);
  const second = app.submit('google');
  app.popups[1].reject(Object.assign(Error('Popup blockiert'), { code: 'auth/popup-blocked' }));
  await second;
  assert.match(app.screens.at(-1), /Popup blockiert/);
  assert.ok(app.tap('emailLogin'));
  assert.deepEqual(app.seen, []);
});

test('Eine Kachel ohne Popup-Rückmeldung kann nach begrenzter Wartezeit neu laden', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = await openApp(invited);
  let reloaded;
  location.reload = () => { reloaded = location.href; };
  app.submit('google');
  t.mock.timers.tick(30000);
  assert.equal(app.tap('google'), undefined);
  app.submit('reloadLogin');
  assert.equal(reloaded, invited);
  assert.equal(app.popups.length, 1);
  assert.deepEqual(app.seen, []);
});

test('In einem anderen Browser wird die Adresse erneut abgefragt und nie aus der URL übernommen', async () => {
  const app = await openApp(invited + '&mode=signIn&apiKey=demo&oobCode=example&email=foreign@example.test');
  assert.equal(location.href, invited);
  assert.deepEqual(app.signedIn, []);
  await app.submit('signMail', { email });
  assert.deepEqual(app.seen, [invited]);
  assert.deepEqual(app.signedIn, [[email, base + '?mode=signIn&apiKey=demo&oobCode=example']]);
});

test('Bei fehlender Verbindung verschwindet der Code sofort und bleibt für den erneuten Versuch im Speicher', async () => {
  const mem = new Map([['sign-in-email', email]]);
  const app = await openApp(invited + '&mode=signIn&apiKey=demo&oobCode=example&lang=de', mem, true);
  assert.equal(location.href, invited);
  assert.deepEqual(app.signedIn, []);
  app.reconnect();
  app.submit('retryLogin');
  await new Promise(setImmediate);
  assert.deepEqual(app.seen, [invited]);
  assert.equal(mem.get('sign-in-email'), null);
});

test('Fremde Ziele, falsches Projekt und widersprüchliche Einladungen werden vor der Anmeldung abgewiesen', async () => {
  const app = await openApp(invited);
  app.submit('emailLogin');
  await app.submit('signMail', { email });
  for (const mailLink of [
    mail('https://elsewhere.test/'),
    mail(base + 'other/'),
    mail(base.replace('https://', 'https://user@')),
    mail(invited.replace(invite, 'invalid')),
    mail(invited.replace(invite, '2' + invite.slice(1))),
    mail(invited).replace('apiKey=demo', 'apiKey=wrong'),
    action + '&oobCode=other',
  ]) {
    await assert.rejects(app.submit('pasteLink', { mailLink }), /Anmeldelink/);
  }
  assert.deepEqual(app.signedIn, []);
  assert.equal(location.href, invited);
  await app.submit('pasteLink', { mailLink: action });
  assert.deepEqual(app.seen, [invited]);
});

test('Eine eingefügte Einladung erscheint erst nach erfolgreicher Bestätigung der E-Mail-Adresse', async () => {
  const app = await openApp(base + 'index.html');
  app.submit('emailLogin');
  app.submit('haveLink');
  const mailLink = invited + '&mode=signIn&apiKey=demo&oobCode=example';
  await assert.rejects(app.submit('pasteLink', { email: 'other@example.test', mailLink }), /Falsche Adresse/);
  assert.equal(location.href, base + 'index.html');
  await app.submit('pasteLink', { email, mailLink });
  assert.deepEqual(app.seen, [base + 'index.html?invite=' + invite]);
});
