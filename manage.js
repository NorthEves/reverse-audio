import { $, ask, bind, button, esc, explain, notify, screen } from './ui.js';
import { adminHTML } from './metrics.js';

function retry(host, reason, action) {
  host.innerHTML = `<section class="panel stack">
    <p role="alert">${esc(explain(reason))}</p>
    ${button('retry', 'Erneut versuchen', 'soft', 'repeat')}
  </section>`;
  bind('retry', action);
}

export async function invite(account, name, back) {
  const active = screen(
    'Freunde einladen',
    back,
    `
    <section class="panel stack">
      <h2>Ein Link für eine Person</h2>
      <p>Schick diesen Link privat an einen Freund. Sobald er die Einladung annimmt,
        seid ihr befreundet und der Link ist verbraucht.</p>
      <div id="invite-link" class="stack" aria-live="polite">
        <small>Dein Einladungslink wird erstellt …</small>
      </div>
    </section>`,
  );
  const host = $('#invite-link');

  // Create the link before the tap. Mobile browsers need transient user
  // activation for navigator.share and may reject it after a network request.
  async function generate() {
    const url = new URL('./', location.href);
    const pending = document.createElement('small');
    pending.setAttribute('role', 'status');
    const timer = setTimeout(() => {
      if (!active()) return;
      pending.textContent = 'Warte auf die Bestätigung vom Spielserver …';
      if (!$('#share-url')) host.replaceChildren();
      host.append(pending);
    }, 2500);
    try {
      url.searchParams.set('invite', await account.invite(name));
    } finally {
      clearTimeout(timer);
      pending.remove();
    }
    if (!active()) return;

    const data = { title: 'Reverse Audio', text: 'Spiel mit mir Reverse Audio!', url: url.href };
    const shareable =
      typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data));
    host.innerHTML = `
      <input id="share-url" type="text" readonly aria-label="Einladungslink" value="${esc(url.href)}">
      ${shareable ? button('share', 'Einladung teilen', 'primary', 'share') : ''}
      ${button('copy', 'Link kopieren', shareable ? 'soft' : 'primary', 'copy')}
      ${button('another', 'Link für eine weitere Person', 'link', 'plus')}`;
    const field = $('#share-url');
    field.onclick = () => field.select();

    bind('share', async () => {
      try {
        await navigator.share(data);
      } catch (reason) {
        if (active() && reason.name !== 'AbortError') {
          notify('Teilen ist in diesem Browser nicht möglich. Kopiere den Link stattdessen.');
        }
      }
    });
    bind('copy', async () => {
      try {
        await navigator.clipboard.writeText(url.href);
        if (active()) notify('Einladungslink kopiert.');
      } catch {
        if (!active()) return;
        field.focus();
        field.select();
        notify('Der Link ist markiert. Wähle „Kopieren“.');
      }
    });
    // Keep the existing link available if a subsequent write fails.
    bind('another', async () => {
      await generate();
      if (active()) notify('Der neue Link ist bereit. Ältere Links bleiben bis zur Einlösung gültig.');
    });
  }

  try {
    await generate();
  } catch (reason) {
    if (active()) retry(host, reason, () => invite(account, name, back));
  }
}

export async function administration(account, sinceMillis, back) {
  const active = screen(
    'Administration',
    back,
    `
    <div id="admin"><p class="muted" role="status">Übersicht wird geladen …</p></div>`,
  );
  const host = $('#admin');
  const reload = () => administration(account, sinceMillis, back);
  try {
    const data = await account.adminStats();
    if (!active()) return;
    host.innerHTML = adminHTML(data, sinceMillis);
    const pause = !data.paused;
    bind('toggle', (el) =>
      ask(
        pause ? 'Registrierungen pausieren?' : 'Registrierungen wieder zulassen?',
        pause
          ? 'Niemand kann ein neues Spielerkonto anlegen. Bestehende Konten können weiterspielen.'
          : 'Mit einer gültigen Einladung können wieder neue Spieler beitreten.',
        pause ? 'Pausieren' : 'Wieder zulassen',
        async () => {
          if (!active()) return;
          el.disabled = true;
          try {
            await account.setPaused(pause);
            if (active()) await reload();
          } finally {
            el.disabled = false;
          }
        },
      ),
    );
  } catch (reason) {
    if (active()) retry(host, reason, reload);
  }
}
