// Keep native recordings unless trimming or recovering a missed signal.
export const MAX_SECONDS = 10;
const decoded = new WeakMap();
const peaksCount = 48;
const sendRate = 16000;
const speeds = [0.5, 0.75, 1];

function assertSpeed(speed) {
  if (!speeds.includes(speed)) throw new RangeError('Ungültiges Wiedergabetempo.');
}

function route(type) {
  try {
    const session = navigator.audioSession;
    if (session && session.type !== type) session.type = type;
  } catch {
    // Optional on Safari. Other browsers select the route automatically.
  }
}

async function decode(blob, rate) {
  if (!blob?.size) throw new Error('Die Aufnahme ist leer.');
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const decoder = new Offline(1, 1, rate);
  const bytes = await blob.arrayBuffer();
  // WebKit can reject the returned promise in addition to invoking the
  // callback. Handle both forms, including older callback-only decoders.
  let deadline;
  const audio = await new Promise((ok, fail) => {
    deadline = setTimeout(() => fail(Error('Die Aufnahme konnte nicht gelesen werden. Versuche es erneut.')), 5000);
    decoder.decodeAudioData(bytes, ok, fail)?.catch(fail);
  }).finally(() => clearTimeout(deadline));
  if (!audio.length) throw new Error('Die Aufnahme ist leer.');
  return audio;
}

function recorderFor(stream) {
  // Some WebKit releases record fragmented AAC that decodeAudioData cannot
  // read back. Prefer a round-trippable codec where recording supports it.
  const mimeType = 'audio/webm;codecs=opus';
  if (MediaRecorder.isTypeSupported?.(mimeType)) {
    try { return new MediaRecorder(stream, {mimeType}); } catch {}
  }
  return new MediaRecorder(stream);
}

function read(clip) {
  const blob = clip?.blob;
  if (!blob?.size) return Promise.reject(new Error('Keine Aufnahme vorhanden.'));
  if (!decoded.has(blob)) {
    const pending = decode(blob, 48000).then(buffer => {
      // Recording and drawing the waveform both prepare this buffer. Keep
      // it available synchronously so play() can run inside the tap.
      decoded.set(blob, buffer);
      return buffer;
    }).catch(error => {
      decoded.delete(blob);
      throw error;
    });
    decoded.set(blob, pending);
  }
  return decoded.get(blob);
}

function channels(buffer) {
  return Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i));
}

function envelope(buffer, n) {
  const values = Array(n).fill(0);
  for (const samples of channels(buffer)) {
    for (let i = 0; i < n; i++) {
      const start = Math.floor(i * samples.length / n);
      const end = Math.floor((i + 1) * samples.length / n);
      let max = values[i];
      for (let j = start; j < end; j++) max = Math.max(max, Math.abs(samples[j]));
      values[i] = max;
    }
  }
  return values;
}

export async function peaks(clip, n = peaksCount) {
  if (!Number.isInteger(n) || n < 1 || n > 4096) throw new RangeError('Ungültige Balkenzahl.');
  if (!clip?.blob) return Array(n).fill(0);
  const values = envelope(await read(clip), n);
  const peak = Math.max(0.04, ...values);
  return values.map(v => Math.sqrt(v / peak));
}

function monoWav(buffer, frames = buffer.length, reverse = false, gain = 1, start = 0) {
  const data = channels(buffer);
  const rate = buffer.sampleRate;
  const bytes = new Uint8Array(44 + 2 * frames);
  const view = new DataView(bytes.buffer);
  const label = (at, text) => {
    for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i);
  };
  label(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  label(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, 'data');
  view.setUint32(40, bytes.length - 44, true);
  let strongest = 0, loudest = 0, mixPeak = 0;
  for (let i = 0; i < frames; i++) {
    let mix = 0;
    const position = start + (reverse ? frames - 1 - i : i);
    for (let k = 0; k < data.length; k++) {
      const sample = data[k][position];
      mix += sample;
      if (Math.abs(sample) > strongest) {
        strongest = Math.abs(sample);
        loudest = k;
      }
    }
    mix /= data.length;
    mixPeak = Math.max(mixPeak, Math.abs(mix));
    const sample = Math.max(-1, Math.min(1, gain * mix));
    view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  // Opposite microphone channels can almost cancel during the mono mix.
  if (data.length > 1 && mixPeak < strongest * 0.05) {
    return monoWav({numberOfChannels: 1, sampleRate: rate, getChannelData: () => data[loudest]},
      frames, reverse, gain, start);
  }
  return bytes;
}

function signalPeak(buffer) {
  const peak = Math.max(...envelope(buffer, peaksCount));
  if (!(peak >= 1 / 32768)) {
    throw new Error('Die Aufnahme enthält keinen Ton. Warte auf „Jetzt sprechen“ und halte die Taste beim Sprechen gedrückt.');
  }
  return peak;
}

// Only trim a long quiet lead-in on NEW takes. Keep 120 ms before the
// first sound, including quiet consonants. Never cut gaps between words.
function trimStart(buffer, limit, peak) {
  const rate = buffer.sampleRate;
  const guard = Math.round(rate * 0.12);
  const width = Math.round(rate * 0.01);
  const threshold = Math.min(0.004, peak * 0.02);
  const data = channels(buffer);
  // Measure 10 ms windows so an occasional noise spike in a quiet room
  // won't preserve the entire wait. Err on the side of keeping speech.
  for (let i = 0; i < limit; i += width) {
    const end = Math.min(i + width, limit);
    for (const channel of data) {
      let energy = 0;
      for (let j = i; j < end; j++) energy += channel[j] ** 2;
      if (energy >= threshold ** 2 * (end - i)) return i < 2 * guard ? 0 : i - guard;
    }
  }
  return 0;
}

// Run in parallel with the native encoder. Some devices return an empty or
// silent file for a quick press, even when the input graph received speech.
// Never delay the start of the recorder to download or initialise this module.
function captureBackup(job, context, input) {
  const node = job.worklet = new window.AudioWorkletNode(context, 'capture', {
    channelCount: 1, channelCountMode: 'explicit',
    processorOptions: { seconds: job.maxSeconds },
  });
  job.direct = new Promise(resolve => {
    node.port.onmessage = ({ data }) => resolve(data);
    node.onprocessorerror = () => resolve(null);
  });
  input.connect(node);
  // The processor has a silent output. Keep the graph running in WebKit.
  node.connect(context.destination);
}

async function finishBackup(job) {
  if (!job.worklet) return null;
  // A suspended audio graph must not block a working native recording.
  let timer;
  try {
    return await Promise.race([
      job.direct,
      new Promise(resolve => { timer = setTimeout(() => resolve(null), 100); }),
    ]);
  } finally { clearTimeout(timer); }
}

async function newTake(blob, direct, sampleRate, maxSeconds) {
  const clip = {blob, created: Date.now()};
  let buffer, peak, recovered = false;
  try {
    buffer = await read(clip);
    peak = signalPeak(buffer);
  } catch (error) {
    if (!direct?.length) throw error;
    recovered = true;
  }
  // A nominally non-empty codec packet can still contain only residual
  // noise. Prefer the safety copy only when the difference is substantial.
  if (!recovered && direct?.some(sample => Math.abs(sample) > peak * 32)) recovered = true;
  if (recovered) {
    buffer = new window.AudioBuffer({length: direct.length, numberOfChannels: 1, sampleRate});
    buffer.copyToChannel(direct, 0);
    peak = signalPeak(buffer);
  }
  const limit = Math.min(buffer.length, Math.floor(maxSeconds * buffer.sampleRate));
  const start = trimStart(buffer, limit, peak);
  clip.duration = (limit - start) / buffer.sampleRate;
  if (recovered || start || limit < buffer.length) {
    const wav = monoWav(buffer, limit - start, false, 1, start);
    clip.blob = new Blob([wav], {type: 'audio/wav'});
    signalPeak(await read(clip));
  }
  return clip;
}

// Reverse the samples first. The media player then stretches that signal
// at a positive rate in either direction, without transposing the voice.
function prepareTempo(media, speed) {
  media.preservesPitch = true;
  if ('webkitPreservesPitch' in media) media.webkitPreservesPitch = true;
  if ('mozPreservesPitch' in media) media.mozPreservesPitch = true;
  media.defaultPlaybackRate = speed;
  media.playbackRate = speed;
}

// The WAV and its URL exist only during playback, never in saved data.
function startMedia(job, buffer, reverse, ended, failed) {
  const gain = Math.min(5, 0.94 / signalPeak(buffer));
  const pcm = monoWav(buffer, buffer.length, reverse, gain);
  const media = job.media = new window.Audio();
  job.url = URL.createObjectURL(new Blob([pcm], {type: 'audio/wav'}));
  media.onended = ended;
  media.onerror = failed;
  media.src = job.url;
  prepareTempo(media, job.speed);
  return media.play();
}

// Reverse only the PCM frames of a puzzle, leaving its header intact. The
// private original on the sender's device remains available for preview.
export async function onlineBytes(clip, reverse = false) {
  // The decoder resamples before the downmix, including WebM and iPhone AAC.
  const buffer = await decode(clip?.blob, sendRate);
  if (buffer.length > sendRate * MAX_SECONDS) {
    throw new Error('Aufnahme zu lang. Bitte nimm eine kürzere Nachricht auf.');
  }
  return monoWav(buffer, buffer.length, reverse);
}

function stopTracks(job) {
  job.stream?.getTracks().forEach(track => {
    track.onended = null;
    track.stop();
  });
  job.stream = null;
}

function release(job) {
  clearInterval(job.timer);
  clearTimeout(job.deadline);
  clearTimeout(job.watchdog);
  if (job.worklet) {
    job.worklet.port.close();
    job.worklet.disconnect();
    job.worklet = null;
  }
  if (job.media) {
    job.media.onended = job.media.onerror = null;
    job.media.pause();
    job.media.removeAttribute('src');
    job.media.load();
    if (job.url) URL.revokeObjectURL(job.url);
    job.media = null;
  }
  if (job.recorder) {
    // Cancel can race the final chunk and onstop, including during decoding.
    job.recorder.ondataavailable = job.recorder.onerror = job.recorder.onstop = null;
    if (job.recorder.state !== 'inactive') {
      try { job.recorder.stop(); } catch {}
    }
  }
  job.chain?.forEach(node => node.disconnect());
  job.chain = null;
  stopTracks(job);
}

export class AudioEngine {
  constructor(onState = () => {}, onFinish = () => {}) {
    this.state = 'idle';
    this.onState = onState;
    this.onFinish = onFinish;
    this.job = null;
    this.context = null;
    this.onHide = () => { if (document.hidden) this.stop(); };
    this.onLeave = () => this.stop();
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pagehide', this.onLeave);
  }

  update(state, elapsed = 0, levels) {
    this.state = state;
    this.onState(state, elapsed, levels);
  }

  getContext() {
    if (!this.context || this.context.state === 'closed') {
      const Context = window.AudioContext || window.webkitAudioContext;
      this.context = new Context();
    }
    return this.context;
  }

  releaseCapture(job) {
    if (job.playback || job.released) return;
    job.released = true;
    // The meter's input context can retain the microphone route after the
    // last track stops. Do not reuse it for playback or the next capture.
    if (this.context) {
      this.context.close().catch(() => {});
      this.context = null;
    }
    route('playback');
  }

  end(job) {
    if (this.job !== job) return;
    this.job = null;
    release(job);
    this.releaseCapture(job);
    this.update('idle');
  }

  fail(job, error) {
    if (this.job !== job) return;
    this.end(job);
    this.onFinish(null, error);
  }

  cancel() {
    if (this.job) this.end(this.job);
  }

  get hasInput() {
    return this.job?.start != null;
  }

  stop() {
    const job = this.job;
    if (!job || this.state === 'saving') return;
    if (job.playback || job.start == null) {
      this.end(job);
      return;
    }
    clearTimeout(job.timer);
    clearTimeout(job.deadline);
    this.update('saving', Math.min(job.maxSeconds, (performance.now() - job.start) / 1000));
    // Keep tracks alive until the recorder delivers its final audio packet.
    job.watchdog = setTimeout(() => {
      this.fail(job, new Error('Aufnahme konnte nicht beendet werden.'));
    }, 5000);
    try { job.worklet?.port.postMessage('finish'); } catch {}
    try {
      if (job.recorder.state !== 'inactive') job.recorder.stop();
    } catch (error) {
      this.fail(job, error);
    }
  }

  setSpeed(speed) {
    assertSpeed(speed);
    const job = this.job;
    if (!job?.playback) return;
    if (job.media && speed !== job.speed) job.media.playbackRate = speed;
    job.speed = speed;
  }

  async play(clip, reverse = false, speed = 1) {
    assertSpeed(speed);
    if (this.job?.playback) this.cancel();
    if (this.state !== 'idle') return;
    const job = this.job = {playback: true, speed};
    this.update('starting');
    try {
      route('playback');
      const failed = () => this.fail(job, new Error('Wiedergabe unterbrochen. Tippe noch einmal zum Abspielen.'));
      job.watchdog = setTimeout(failed, 5000);
      const prepared = read(clip);
      const buffer = prepared instanceof Promise ? await prepared : prepared;
      if (this.job !== job) return;
      await startMedia(job, buffer, reverse, () => this.end(job), failed);
      if (this.job !== job) return;
      clearTimeout(job.watchdog);
      let last = 0, advanced = performance.now();
      job.timer = setInterval(() => {
        if (this.job !== job) return;
        const position = job.media.currentTime;
        if (position > last) advanced = performance.now();
        if (performance.now() - advanced > 3000) return failed();
        last = position;
        this.update('playing', position);
      }, 80);
      this.update('playing');
    } catch (error) {
      if (this.job !== job) return;
      this.end(job);
      if (error?.name === 'NotAllowedError') throw new Error('Tippe noch einmal direkt auf die Wiedergabetaste.');
      throw error;
    }
  }

  async record(maxSeconds = MAX_SECONDS) {
    if (this.job?.playback) this.cancel();
    if (this.state !== 'idle') return;
    maxSeconds = Number.isFinite(maxSeconds) && maxSeconds > 0
      ? Math.min(MAX_SECONDS, maxSeconds) : MAX_SECONDS;
    const job = this.job = {maxSeconds};
    this.update('starting');
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('Aufnahme benötigt HTTPS und einen Browser mit Mikrofonzugriff.');
      }
      route('play-and-record');
      // Start hardware access in the press itself. Playback has stopped, so
      // prefer unfiltered mono input for quiet sounds and short syllables.
      const request = navigator.mediaDevices.getUserMedia({audio: {
        channelCount: {ideal: 1}, latency: {ideal: 0.01},
        echoCancellation: false, noiseSuppression: false,
      }});
      let context, module;
      try {
        context = this.getContext();
        if (context.state !== 'running') context.resume().catch(() => {});
        if (context.audioWorklet && window.AudioWorkletNode) {
          module = context.audioWorklet.addModule(new URL('./capture.js', import.meta.url))
            .then(() => true, () => false);
        }
      } catch {} // The native recorder also works without a meter.
      const stream = await request;
      if (this.job !== job) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      job.stream = stream;
      const recorder = job.recorder = recorderFor(stream);
      const chunks = [];
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = event => {
        if (this.job !== job) return;
        if (!job.worklet) return this.fail(job, event.error || new Error('Aufnahme unterbrochen.'));
        // An encoder error can precede its final stop event. Use the raw
        // signal once and ignore the later, possibly incomplete file.
        recorder.onstop = null;
        if (this.state !== 'saving') this.stop();
        this.save(job, []);
      };
      recorder.onstop = () => this.save(job, chunks);
      const tracks = stream.getAudioTracks();
      tracks.forEach(track => { track.onended = () => {
        if (this.job === job) this.stop();
      }; });
      recorder.start();
      job.start = performance.now();
      job.deadline = setTimeout(() => {
        if (this.job === job) this.stop();
      }, maxSeconds * 1000);
      const levels = Array(peaksCount).fill(0);
      let analyser, samples;
      try {
        const input = context.createMediaStreamSource(stream);
        analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        samples = new Float32Array(analyser.fftSize);
        input.connect(analyser);
        job.chain = [input, analyser];
        module?.then(loaded => {
          if (loaded && this.job === job && this.state !== 'saving') captureBackup(job, context, input);
        }).catch(() => {}); // The optional safety copy must never block recording.
      } catch {
        analyser = null; // Recording can proceed without a live meter.
      }
      // A fulfilled permission request is not proof of microphone input.
      // Capture immediately, show "Jetzt sprechen" with the first signal,
      // or after a short settling period for a genuinely quiet room.
      const tick = () => {
        if (this.job !== job || this.state === 'saving') return;
        const elapsed = (performance.now() - job.start) / 1000;
        if (elapsed >= maxSeconds) return this.stop();
        let value = 0;
        if (analyser) {
          analyser.getFloatTimeDomainData(samples);
          for (const sample of samples) value = Math.max(value, Math.abs(sample));
        }
        if (this.state === 'starting' && (tracks.every(t => t.muted) || (!value && elapsed < 0.12))) {
          job.timer = setTimeout(tick, 20);
          return;
        }
        levels.shift();
        levels.push(Math.min(1, Math.sqrt(value * 1.8)));
        this.update('recording', elapsed, levels.slice());
        job.timer = setTimeout(tick, 60);
      };
      tick();
    } catch (error) {
      this.fail(job, error);
    }
  }

  async save(job, chunks) {
    if (this.job !== job) return;
    stopTracks(job);
    const sampleRate = this.context?.sampleRate;
    const direct = await finishBackup(job);
    if (this.job !== job) return;
    release(job);
    this.releaseCapture(job);
    if (this.state !== 'saving') this.update('saving', Math.min(job.maxSeconds, (performance.now() - job.start) / 1000));
    let clip;
    try {
      const type = job.recorder.mimeType || chunks[0]?.type;
      clip = await newTake(new Blob(chunks, {type}), direct, sampleRate, job.maxSeconds);
    } catch (error) {
      this.fail(job, error);
      return;
    }
    if (this.job !== job) return;
    this.end(job);
    this.onFinish(clip, null);
  }

  destroy() {
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pagehide', this.onLeave);
    if (this.job) this.end(this.job);
    this.context?.close().catch(() => {});
  }
}
