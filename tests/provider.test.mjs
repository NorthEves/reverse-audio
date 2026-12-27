import test from 'node:test';
import assert from 'node:assert/strict';
import { account } from '../cloud.js';

const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const projectId = 'demo-reverse-audio';
const email = 'player@example.test';
const firestore = { doc: (_, ...parts) => parts.join('/') };

test('Google nach E-Mail-Link erhält die UID und lehnt ein anderes Konto ab', {
  skip: !host && 'Requires the local Auth emulator',
}, async (t) => {
  assert.equal(host, '127.0.0.1:9099');
  const { initializeApp, deleteApp } = await import('firebase/app');
  const sdk = await import('firebase/auth');
  const app = initializeApp({ projectId, apiKey: 'demo-test-local-only' });
  t.after(() => deleteApp(app));
  const auth = sdk.getAuth(app);
  const local = 'http://' + host;
  sdk.connectAuthEmulator(auth, local, { disableWarnings: true });
  const url = 'http://127.0.0.1:4173/';
  await sdk.sendSignInLinkToEmail(auth, email, { url, handleCodeInApp: true });
  const codes = await fetch(local + '/emulator/v1/projects/' + projectId + '/oobCodes');
  const action = (await codes.json()).oobCodes.find(c => c.email === email);
  const { user } = await sdk.signInWithEmailLink(auth, email, action.oobLink);
  const uid = user.uid;
  assert.equal(user.emailVerified, true);

  // The headless Node SDK has no Google popup. Use the Auth emulator's mock
  // Google accounts but let Firebase itself decide which UID they belong to.
  let address = 'other@example.test';
  const player = account(firestore, {}, user, {
    ...sdk,
    reauthenticateWithPopup(current, provider) {
      assert.equal(provider.providerId, 'google.com');
      const mock = { sub: address, email: address, email_verified: true };
      return sdk.reauthenticateWithCredential(current, sdk.GoogleAuthProvider.credential(JSON.stringify(mock)));
    },
  });
  await assert.rejects(player.linkGoogle(), /derselben bestätigten/);
  assert.equal(auth.currentUser.uid, uid);
  assert.equal(player.googleLinked, false);
  address = email;
  await player.linkGoogle();
  assert.equal(auth.currentUser.uid, uid);
  assert.equal(player.googleLinked, true);
});

test('Nur die für das bestätigte Konto erhaltene Google-Anmeldung darf verknüpft werden', async () => {
  const user = { uid: 'demo', email, emailVerified: true };
  const credential = { providerId: 'google.com' };
  const linked = [];
  let address = 'other@example.test';
  const player = account(firestore, {}, user, {
    GoogleAuthProvider: class {
      setCustomParameters(params) { assert.equal(params.login_hint, email); }
      static credentialFromError(error) { return error.credential; }
    },
    async reauthenticateWithPopup() {
      throw Object.assign(Error(), { code: 'auth/account-exists-with-different-credential',
        customData: { email: address }, credential });
    },
    async linkWithCredential(...args) { linked.push(args); },
  });
  await assert.rejects(player.linkGoogle(), /derselben bestätigten/);
  assert.equal(linked.length, 0);
  address = email;
  await player.linkGoogle();
  assert.deepEqual(linked, [[user, credential]]);
});
