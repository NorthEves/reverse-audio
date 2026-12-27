import { AudioEngine, peaks, MAX_SECONDS } from './audio.js';

const paths = {
  logo: 'M11 5v14l-9-7zM22 5v14l-9-7z',
  settings:
    'M9 4l1-2h4l1 2 2 1 2-.3 2 3.5-1.6 1.8v4l1.6 1.8-2 3.5-2-.3-2 1-1 2h-4l-1-2-2-1-2 .3-2-3.5L4.6 14v-4L3 8.2l2-3.5L7 5z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  back: 'M20 12H4m7-7-7 7 7 7',
  right: 'm9 6 6 6-6 6',
  next: 'M4 12h16m-7-7 7 7-7 7',
  close: 'M6 6l12 12M6 18 18 6',
  users:
    'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2 21v-2a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v2 M17 4.5a3.5 3.5 0 0 1 0 7M19 15a5 5 0 0 1 3 5',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01',
  mic: 'M8 6a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6',
  play: 'M7 4v16l13-8z',
  stop: 'M5 5h14v14H5z',
  send: 'M21.5 2.5 15 21l-4-8-8-4zM11 13 21.5 2.5',
  repeat: 'M20 11a8 8 0 1 0-1.5 5M20 5v6h-6',
  check: 'm4 12 5 5L20 6',
  storage: 'M3 6a9 3.5 0 1 1 18 0v12a9 3.5 0 1 1-18 0zM3 6a9 3.5 0 0 0 18 0M3 12a9 3.5 0 0 0 18 0',
  chart: 'M5 20v-7m7 7V4m7 16V9',
  plus: 'M5 12h14M12 5v14',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 15v2',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  share: 'M12 15V2m-5 5 5-5 5 5M6 10H4v11h16V10h-2',
  install: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  mail: 'M2 5h20v14H2zM3 6l9 7 9-7',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  copy: 'M9 9h12v12H9zM15 5V3H3v12h2',
  wave: 'M2 10v4m4-8v12m4-15v18m4-13v8m4-11v14m4-9v4',
  trash: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
};
export function icon(name, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${['play', 'stop', 'logo'].includes(name) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
export const $ = (selector, root = document) => root.querySelector(selector);
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export function button(id, label, cls = 'primary', ico = '', attrs = '') {
  return `<button type="button" class="${cls}" id="${id}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`;
}
export const size = (bytes) =>
  bytes >= 1e6 ? (bytes / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.ceil(bytes / 1000) + ' KB';
export const stamp = (t) => t?.toMillis?.() ?? Number(t || 0);
export const date = (t) =>
  t
    ? new Date(stamp(t)).toLocaleString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Gerade eben';
export const mem = {
  get(k) {
    try {
      return localStorage.getItem('ra3:' + k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      if (v === null) localStorage.removeItem('ra3:' + k);
      else localStorage.setItem('ra3:' + k, v);
    } catch {}
  },
};
let timer;
export function notify(msg) {
  clearTimeout(timer);
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  timer = setTimeout(() => el.classList.remove('show'), 3400);
}
export function explain(err) {
  const messages = {
    'auth/internal-error':
      'Google konnte nicht geladen werden. Prüfe deine Verbindung oder melde dich per E-Mail an.',
    'auth/popup-blocked': 'Erlaube Pop-ups für die Anmeldung oder nutze den E-Mail-Link.',
    'auth/popup-closed-by-user': 'Anmeldung abgebrochen.',
    'auth/unauthorized-domain': 'Diese Adresse fehlt in den zugelassenen Firebase-Domains.',
    'auth/operation-not-allowed': 'Diese Anmeldemethode ist noch nicht freigeschaltet.',
    'auth/quota-exceeded': 'Das tägliche E-Mail-Limit ist erreicht. Nutze Google oder versuche es morgen.',
    'auth/too-many-requests': 'Zu viele Anfragen. Versuche es später erneut.',
    'auth/expired-action-code': 'Der Link ist abgelaufen. Fordere einen neuen an.',
    'auth/invalid-action-code': 'Der Anmeldelink ist ungültig oder schon benutzt.',
    'auth/invalid-email': 'Prüfe deine E-Mail-Adresse.',
    'auth/network-request-failed': 'Verbindung fehlgeschlagen. Prüfe deinen Internetzugang.',
    'permission-denied': 'Zugriff verweigert. Prüfe deine Einladung oder die Freigabe in Firebase.',
    unavailable: 'Keine Verbindung zum Spielserver. Versuche es erneut.',
    'resource-exhausted': 'Das kostenlose Kontingent ist momentan ausgeschöpft.',
  };
  if (err?.name === 'NotAllowedError') return 'Erlaube den Mikrofonzugriff in den Website-Einstellungen.';
  return messages[err?.code] || err?.message || 'Das hat nicht geklappt. Versuch es erneut.';
}
export const error = (e) => notify(explain(e));
export function modal(title, html, ok, cb, other = 'Abbrechen') {
  const el = $('#dialog');
  el.innerHTML = `<h2 id="modal-heading">${esc(title)}</h2>${html}<div class="stack">${button('confirm', ok)}${other ? button('dismiss', other, 'soft') : ''}</div>`;
  $('#confirm').onclick = () => {
    el.close();
    if (cb)
      try {
        Promise.resolve(cb()).catch(error);
      } catch (e) {
        error(e);
      }
  };
  if (other) $('#dismiss').onclick = () => el.close();
  if (!el.open) el.showModal();
}
export const ask = (title, text, ok, cb) => modal(title, `<p>${esc(text)}</p>`, ok, cb);
export function bind(id, fn, root = document) {
  const el = $('#' + id, root);
  if (!el) return;
  const event = el.tagName === 'FORM' ? 'submit' : 'click';
  el.addEventListener(event, async (e) => {
    e.preventDefault();
    if (capture || el.hasAttribute('aria-busy')) return;
    el.setAttribute('aria-busy', 'true');
    try {
      await fn(el, e);
    } catch (ex) {
      error(ex);
    } finally {
      el.removeAttribute('aria-busy');
    }
  });
}
let counter = 0,
  disposers = [];
export const leave = (fn) => disposers.push(fn);
export const active = () => {
  const v = counter;
  return () => counter === v;
};
export function screen(title, back, html, aside = '') {
  counter++;
  disposers.splice(0).forEach((fn) => fn());
  silence();
  $('#dialog').close();
  document.body.classList.toggle('home', !back);
  $('#app').innerHTML =
    `<header>${back ? button('back', '', 'circle', 'back', 'aria-label="Zurück"') + `<b>${esc(title)}</b>` : `<div class="brand">${icon('logo', 27)}Reverse Audio</div>`}${aside}</header>${html}`;
  if (back) bind('back', back);
  window.scrollTo(0, 0);
  return active();
}
let playback,
  capture,
  finished,
  speed = 1;
function clock(v) {
  return (v || 0).toFixed(1).replace('.', ',') + ' s';
}
function draw(panel, values = []) {
  panel.querySelectorAll('.wave i').forEach((el, i) => {
    const height = Math.max(5, Math.min(100, Math.round((values[i] || 0) * 100))) + '%';
    if (el.style.height !== height) el.style.height = height;
  });
}
function display(panel, clip, flipped = false) {
  const stamp = String(Number(panel.dataset.job || 0) + 1);
  panel.dataset.job = stamp;
  $('.timer', panel).textContent = clip ? clock(clip.duration) : 'Max. 10 s';
  if (!clip) {
    draw(panel, []);
    return;
  }
  // Prepare restored clips before the first tap. WebKit needs to start
  // media playback directly inside that tap without awaiting a decoder.
  const controls = panel.querySelectorAll('[data-play]');
  controls.forEach(btn => { btn.disabled = true; });
  peaks(clip, 48)
    .then((levels) => {
      if (panel.dataset.job !== stamp || panel === capture?.el) return;
      // Online puzzles arrive reversed. Keep the waveform in the original
      // recording's orientation, even when playback changes direction.
      draw(panel, flipped ? levels.slice().reverse() : levels);
    })
    .catch(() => {}) // A tap can retry an unavailable decoder and report the error.
    .finally(() => {
      if (panel.dataset.job === stamp && panel !== capture?.el) controls.forEach(btn => { btn.disabled = false; });
    });
}
function position({ el, clip, back }, elapsed) {
  const progress = Math.min(1, Math.max(0, elapsed / clip.duration));
  const fraction = back ? 1 - progress : progress;
  const bars = el.querySelectorAll('.wave i');
  bars.forEach((bar, i) => {
    const index = back ? bars.length - 1 - i : i;
    bar.classList.toggle('played', index < progress * bars.length);
  });
  $('.wave', el).style.setProperty('--position', fraction * 100 + '%');
  $('.timer', el).textContent = clock(fraction * clip.duration);
}
function resetPlayback() {
  if (!playback) return;
  const { btn, el, clip } = playback;
  playback = null;
  btn.setAttribute('aria-pressed', 'false');
  delete el.dataset.playing;
  el.querySelectorAll('.wave i').forEach((bar) => bar.classList.remove('played'));
  $('.timer', el).textContent = clock(clip.duration);
}

// Keep the readiness cue above the finger. Only the meter and countdown
// change on a recording tick, without repeating the live announcement.
function showCapture(state, elapsed, levels) {
  const { el, mic, id, label, hint, timer } = capture;
  if (capture.state !== state) {
    capture.state = state;
    el.dataset.capture = state;
    el.classList.toggle('live', state === 'recording');
    mic.setAttribute('aria-pressed', String(state !== 'saving'));
    if (state === 'starting') {
      label.textContent = 'Mikrofon startet …';
      hint.textContent = 'Gedrückt halten …';
      timer.textContent = 'Max. 10 s';
      draw(el);
      el.querySelectorAll('[data-play]').forEach(btn => { btn.disabled = true; });
    } else if (state === 'recording') {
      label.textContent = 'Jetzt sprechen';
      hint.textContent = id === 'key' ? 'Esc zum Abbrechen' : '← Zum Abbrechen wischen';
    } else if (state === 'saving') {
      label.textContent = 'Speichere …';
      hint.textContent = 'Aufnahme beendet';
      timer.textContent = clock(elapsed);
    }
  }
  if (state === 'recording') {
    draw(el, levels);
    const remaining = clock(Math.max(0, MAX_SECONDS - elapsed));
    if (timer.textContent !== remaining) timer.textContent = remaining;
  }
}
const engine = new AudioEngine(
  (state, t, data) => {
    if (state === 'idle') {
      resetPlayback();
      if (capture) {
        const { el, clip, mic, label, hint, title } = capture;
        capture = null;
        document.body.classList.remove('holding');
        el.classList.remove('live');
        delete el.dataset.capture;
        mic.setAttribute('aria-pressed', 'false');
        label.textContent = title;
        hint.textContent = holdText(clip);
        display(el, clip);
      }
      return;
    }
    if (playback) {
      if (state === 'playing') position(playback, t);
    } else if (capture) showCapture(state, t, data);
  },
  (clip, err) => {
    const fn = finished;
    finished = null;
    if (err) resetPlayback();
    if (fn) Promise.resolve(fn(clip, err)).catch(error);
    else if (err) error(err);
  },
);
export function silence() {
  finished = null;
  engine.cancel();
}
export function speeds() {
  return `<div class="speed" role="group" aria-label="Wiedergabetempo">${[0.5, 0.75, 1].map((n) => `<button type="button" data-speed="${n}" aria-pressed="${speed === n}">${String(n).replace('.', ',')}×</button>`).join('')}</div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-speed]');
  if (!b || capture) return;
  speed = Number(b.dataset.speed);
  engine.setSpeed(speed);
  document
    .querySelectorAll('[data-speed]')
    .forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.speed) === speed)));
});
const wave = () => '<div class="wave" aria-hidden="true">' + '<i></i>'.repeat(48) + '</div>';
function controls(locked, disabled = false) {
  const play = (back, title) =>
    `<button type="button" class="${back ? 'purple' : 'soft'}" data-play="${back ? 'back' : 'forward'}" aria-pressed="false" ${disabled ? 'disabled' : ''}><span class="play-icon">${icon('play', 16)}${icon('stop', 16)}</span>${title}</button>`;
  return `<div class="row controls">${locked ? play(true, 'Rückwärts anhören') : play(true, 'Rückwärts') + play(false, 'Vorwärts')}</div>`;
}
function attach(panel, clip, flipped = false, locked = false) {
  display(panel, clip, flipped);
  panel.querySelectorAll('[data-play]').forEach((btn) => {
    const back = locked || btn.dataset.play === 'back';
    btn.onclick = async () => {
      if (capture || !clip || !btn.isConnected || btn.closest('[inert]')) return;
      const same = playback?.btn === btn;
      silence();
      if (same) return;
      playback = { el: panel, btn, clip, back };
      btn.setAttribute('aria-pressed', 'true');
      panel.dataset.playing = back ? 'back' : 'forward';
      position(playback, 0);
      try {
        await engine.play(clip, back !== flipped, speed);
      } catch (e) {
        if (capture || (playback && playback.btn !== btn)) return;
        resetPlayback();
        error(e);
      }
    };
  });
}
export function player(el, clip, title, { locked = false, flipped = false } = {}) {
  el.className = 'panel player';
  el.innerHTML = `<div class="row between"><b>${locked ? icon('lock', 16) : icon('wave', 16)} ${esc(title)}</b><small class="timer"></small></div>${wave()}${controls(locked)}`;
  attach(el, clip, flipped, locked);
}
const holdText = (clip) => clip ? 'Zum Neuaufnehmen halten' : 'Zum Aufnehmen halten';
export function recorder(el, initial, onClip, { compact = false } = {}) {
  const title = compact ? 'Dein Versuch' : 'Deine Aufnahme';
  let warning;
  function render(clip) {
    el.className = 'panel recorder' + (compact ? ' compact' : '');
    el.innerHTML = `<div class="row between"><b>${icon('wave', 17)}<span class="capture-label" role="status">${title}</span></b><small class="timer"></small></div>${wave()}
  <div class="pressarea">
    <button type="button" class="mic" aria-pressed="false" aria-label="Zum Aufnehmen gedrückt halten">${icon('mic', 34)}</button>
    ${controls(false, !clip)}
    <span class="holdtext">${holdText(clip)}</span>
  </div>`;
    attach(el, clip);
    const mic = $('.mic', el);
    function rejected(message) {
      warning = clip ? message + ' Deine bisherige Aufnahme bleibt erhalten.' : message;
      notify(warning);
    }
    function begin(id, x) {
      if (capture || !mic.isConnected || el.closest('[inert]')) return;
      silence();
      if (warning && $('#toast').textContent === warning) $('#toast').classList.remove('show');
      warning = null;
      capture = {
        el, id, x, clip, mic, title,
        label: $('.capture-label', el), hint: $('.holdtext', el), timer: $('.timer', el),
      };
      document.body.classList.add('holding');
      finished = (data, reason) => {
        if (!el.isConnected) return;
        if (reason) return rejected(explain(reason));
        const focused = id === 'key' && document.activeElement === mic;
        render(data);
        if (focused) $('.mic', el).focus({ preventScroll: true });
        return onClip(data);
      };
      engine.record();
    }
    function stop() {
      // The native recorder can already contain a short word before the
      // first meter update. Only discard a release before capture started.
      if (engine.state === 'starting' && !engine.hasInput)
        return cancel('Mikrofon noch nicht bereit. Halte die Taste bis „Jetzt sprechen“ gedrückt.');
      engine.stop();
    }
    function cancel(message = 'Aufnahme verworfen.') {
      if (engine.state === 'saving') return;
      silence();
      rejected(message);
    }
    mic.oncontextmenu = (e) => e.preventDefault();
    mic.onpointerdown = (e) => {
      if (capture || !e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      mic.setPointerCapture(e.pointerId);
      begin(e.pointerId, e.clientX);
    };
    mic.onpointermove = (e) => {
      if (capture?.id !== e.pointerId) return;
      // Keep swipe-to-cancel reachable even at high zoom.
      const distance = Math.min(62, Math.max(24, capture.x - 16));
      if (capture.x - e.clientX >= distance) cancel();
    };
    mic.onpointerup = (e) => {
      if (capture?.id === e.pointerId) {
        capture.id = null;
        stop();
      }
    };
    mic.onpointercancel = mic.onlostpointercapture = (e) => {
      if (capture?.id === e.pointerId) cancel();
    };
    mic.onkeydown = (e) => {
      if (e.key === 'Escape') {
        if (capture) cancel();
        return;
      }
      if (['Enter', ' '].includes(e.key)) {
        e.preventDefault();
        if (!e.repeat) begin('key', 0);
      }
    };
    mic.onkeyup = (e) => {
      if (capture?.id === 'key' && ['Enter', ' '].includes(e.key)) stop();
    };
    mic.onblur = () => {
      if (capture?.id === 'key' && engine.state !== 'saving') cancel();
    };
  }
  render(initial);
}
