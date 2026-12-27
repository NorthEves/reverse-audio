import { $, bind, button, icon, mem, modal, notify } from './ui.js';
import { hasLocal } from './local.js';

const installLabel = 'App installieren';
const standalone = matchMedia(
  '(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)',
);
let hidden = mem.get('hideInstall') === '1';
let pending;
let installed = false;

// Only choose a manual guide by browser. A real install button always
// requires an invitation from the browser, even on a known platform.
function instructions() {
  const ua = navigator.userAgent;
  if (/; wv\)|FBAN|FBAV|Instagram|GSA\/|Line\//i.test(ua)) return;
  const appleMobile = /iPhone|iPad|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const safari = /Version\/\d+.*Safari\//.test(ua) && !/Chrome\/|CriOS\/|FxiOS\/|EdgiOS\//.test(ua);
  if (appleMobile) {
    const chrome = /CriOS\//.test(ua);
    if (!chrome && !safari) return;
    return {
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
    if (!chrome && !firefox) return;
    return {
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
      steps: [
        'Öffne in Safari das Menü <b>Ablage</b>.',
        'Wähle <b>Zum Dock hinzufügen</b> und bestätige mit <b>Hinzufügen</b>.',
      ],
      note: 'Verfügbar ab macOS Sonoma 14.',
    };
  if (chrome)
    return {
      settingsOnly: true,
      steps: [
        'Öffne in Chrome das <b>Dreipunkt-Menü ⋮</b>.',
        'Wähle <b>Streamen, speichern und teilen</b> und dann <b>Seite als App installieren</b>.',
      ],
    };
}

function hideOffer() {
  hidden = true;
  mem.set('hideInstall', '1');
  showInstall();
}

async function install() {
  if (!pending) {
    const guide = instructions();
    if (!guide) return;
    const steps = guide.steps.map((step) => `<li>${step}</li>`).join('');
    const note = guide.note ? `<small>${guide.note}</small>` : '';
    modal(installLabel, `<ol class="install-steps">${steps}</ol>${note}`, 'Verstanden', hideOffer, null);
    return;
  }
  // prompt() must run in the click handler and can only be used once.
  const invitation = pending;
  pending = null;
  try {
    const result = await invitation.prompt();
    const choice = (await invitation.userChoice) || result;
    if (choice?.outcome === 'accepted') installed = true;
    hideOffer();
  } catch {
    showInstall();
    if ($('#installOffer, #installSettings')) notify('Die Installation ist gerade nicht verfügbar.');
  }
}

export function showInstall() {
  const offer = $('#installOffer');
  const slot = offer || $('#installSettings');
  if (!slot) return;
  const guide = instructions();
  const unavailable = !window.isSecureContext || window.top !== window || location.search || location.hash ||
    installed || navigator.standalone || standalone.matches || (offer && hidden) ||
    (!pending && (!guide || (offer && guide.settingsOnly)));
  slot.hidden = Boolean(unavailable);
  if (slot.hidden) {
    slot.replaceChildren();
    return;
  }
  // Keep the same button under the finger when a native offer arrives late.
  if (!slot.firstElementChild) {
    slot.innerHTML =
      button('installApp', installLabel, offer ? 'link' : 'soft', 'install') +
      (offer ? button('hideInstall', '', 'link', 'close', 'aria-label="Installationshinweis ausblenden"') : '');
    bind('installApp', install, slot);
    bind('hideInstall', hideOffer, slot);
  }
  const action = $('#installApp', slot);
  if (pending) action.removeAttribute('aria-haspopup');
  else action.setAttribute('aria-haspopup', 'dialog');
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  pending = event;
  installed = false;
  showInstall();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  pending = null;
  hideOffer();
});
standalone.addEventListener?.('change', showInstall);
window.addEventListener('storage', event => {
  if (event.key === 'ra3:hideInstall' && event.newValue === '1') {
    hidden = true;
    showInstall();
  }
});
