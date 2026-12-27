import { $, bind, button, icon, modal, notify } from './ui.js';
import { hasLocal } from './local.js';

const installLabel = 'App installieren';
const standalone = matchMedia(
  '(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)',
);
let pending;

// The launch mode determines visibility. The browser only determines the steps.
function instructions() {
  if (location.search || location.hash) {
    // Only the clean homepage belongs on a device's home screen.
    return {
      hint: 'Über die Startseite installieren',
      steps: [
        'Öffne die <a href="./" target="_blank" rel="noopener noreferrer">Startseite ohne persönliche Links</a> in einem neuen Tab.',
        'Tippe dort auf <b>App installieren</b>.',
      ],
    };
  }
  const ua = navigator.userAgent;
  const appleMobile = /iPhone|iPad|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const embedded = window.top !== window || /; wv\)|FBAN|FBAV|Instagram|GSA\/|Line\//i.test(ua);
  const external = appleMobile ? 'Safari' : 'Chrome';
  const openInBrowser = {
    hint: `Öffne das Spiel in ${external}`,
    steps: [
      `Öffne diese Seite in <b>${external}</b>. Du kannst die Adresse dazu kopieren und dort einfügen.`,
      'Wähle auf der Startseite <b>App installieren</b>.',
    ],
  };
  if (embedded) return openInBrowser;
  if (pending) return { hint: 'Antippen und im Browser bestätigen', invitation: pending };
  const safari = /Version\/\d+.*Safari\//.test(ua) && !/Chrome\/|CriOS\/|FxiOS\/|EdgiOS\//.test(ua);
  if (appleMobile) {
    const chrome = /CriOS\//.test(ua);
    if (!chrome && !safari) return openInBrowser;
    return {
      hint: chrome ? 'Teilen → Zum Startbildschirm hinzufügen' : 'Teilen → Zu Home-Bildschirm hinzufügen',
      steps: [
        chrome
          ? `Tippe in Chrome rechts in der Adressleiste auf ${icon('share', 18)} <b>Teilen</b>.`
          : `Tippe in Safari auf ${icon('share', 18)} <b>Teilen</b>. Je nach Ansicht findest du es unter <b>Mehr</b>.`,
        chrome
          ? 'Wähle <b>Zum Startbildschirm hinzufügen</b> oder <b>Zu Home-Bildschirm hinzufügen</b>.'
          : 'Wähle <b>Zu Home-Bildschirm hinzufügen</b>.',
        'Aktiviere <b>Als Web-App öffnen</b>, falls verfügbar. Tippe auf <b>Hinzufügen</b>.',
      ],
      note: hasLocal()
        ? 'Deine laufende lokale Runde findest du weiterhin in diesem Browser.'
        : 'Starte das Spiel danach über die Kassette.',
    };
  }
  const chrome = /Chrome\//.test(ua) && !/Edg|OPR\/|SamsungBrowser|Vivaldi|DuckDuckGo/.test(ua);
  if (/Android/.test(ua)) {
    const firefox = /Firefox\//.test(ua);
    if (!chrome && !firefox) return openInBrowser;
    return {
      hint: firefox ? 'Menü ⋮ → Installieren' : 'Menü ⋮ → Zum Startbildschirm hinzufügen',
      steps: [
        `Öffne in ${firefox ? 'Firefox' : 'Chrome'} das <b>Dreipunkt-Menü ⋮</b>.`,
        firefox
          ? 'Tippe auf <b>Installieren</b>.'
          : 'Wähle <b>Installieren und Verknüpfung erstellen</b> oder <b>Zum Startbildschirm hinzufügen</b>.',
        firefox
          ? 'Bestätige mit <b>Automatisch hinzufügen</b>.'
          : 'Tippe auf <b>Installieren</b> oder <b>Hinzufügen</b>.',
      ],
    };
  }
  if (safari && /Macintosh/.test(ua) && Number(ua.match(/Version\/(\d+)/)?.[1]) >= 17)
    return {
      hint: 'Ablage → Zum Dock hinzufügen',
      steps: [
        'Öffne in Safari das Menü <b>Ablage</b>.',
        'Wähle <b>Zum Dock hinzufügen</b> und bestätige mit <b>Hinzufügen</b>.',
      ],
      note: 'Verfügbar ab macOS Sonoma 14.',
    };
  if (chrome)
    return {
      hint: 'Menü ⋮ → Streamen, speichern und teilen',
      steps: [
        'Öffne in Chrome das <b>Dreipunkt-Menü ⋮</b>.',
        'Wähle <b>Streamen, speichern und teilen</b> und dann <b>Seite als App installieren</b>.',
      ],
    };
  return openInBrowser;
}

async function install() {
  const guide = instructions();
  if (!guide.invitation) {
    const steps = guide.steps.map((step) => `<li>${step}</li>`).join('');
    const note = guide.note ? `<small>${guide.note}</small>` : '';
    modal(installLabel, `<ol class="install-steps">${steps}</ol>${note}`, 'Verstanden', null, null);
    return;
  }
  // prompt() must run in the click handler and can only be used once.
  pending = null;
  try {
    await guide.invitation.prompt();
    await guide.invitation.userChoice;
  } catch {
    if ($('#installOffer, #installSettings')) notify('Die Installation ist gerade nicht verfügbar.');
  } finally {
    showInstall();
  }
}

export function showInstall() {
  const offer = $('#installOffer');
  const slot = offer || $('#installSettings');
  if (!slot) return;
  slot.hidden = Boolean(navigator.standalone || standalone.matches);
  if (slot.hidden) {
    if ($('#dialog[open] .install-steps')) $('#dialog').close();
    slot.replaceChildren();
    return;
  }
  // Keep the same button under the finger when a native offer arrives late.
  if (!slot.firstElementChild) {
    slot.innerHTML =
      button('installApp', installLabel, offer ? 'link' : 'soft', 'install',
        offer ? 'aria-describedby="installHint"' : '') +
      (offer ? '<small id="installHint"></small>' : '');
    bind('installApp', install, slot);
  }
  const guide = instructions();
  if (offer) $('#installHint', offer).textContent = guide.hint;
  const action = $('#installApp', slot);
  if (guide.invitation) action.removeAttribute('aria-haspopup');
  else action.setAttribute('aria-haspopup', 'dialog');
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  pending = event;
  showInstall();
});
window.addEventListener('appinstalled', () => {
  pending = null;
  showInstall();
});
standalone.addEventListener?.('change', showInstall);
window.addEventListener('pageshow', showInstall);
window.addEventListener('hashchange', showInstall);
window.addEventListener('popstate', showInstall);
