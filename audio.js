// Device recordings stay in their native format. Only outgoing clips become WAV.
const decoded = new WeakMap();
const peaksCount = 48;
const sendRate = 16000;
const maxBytes = 899999;

function route(type) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = type;
  } catch {
    // Optional on Safari. Other browsers select the route automatically.
  }
}

async function decode(blob, rate, context) {
  if (!blob?.size) throw new Error('Die Aufnahme ist leer.');
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const decoder = context || new Offline(1, 1, rate);
  const bytes = await blob.arrayBuffer();
  const audio = await new Promise((ok, fail) => decoder.decodeAudioData(bytes, ok, fail));
  if (!audio.length) throw new Error('Die Aufnahme ist leer.');
  return audio;
}

function read(clip, context) {
  const blob = clip?.blob;
  if (!blob?.size) return Promise.reject(new Error('Keine Aufnahme vorhanden.'));
  if (!decoded.has(blob)) {
    const pending = decode(blob, 48000, context).catch(error => {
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

function monoWav(buffer, frames = buffer.length) {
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
  for (let i = 0; i < frames; i++) {
    let mix = 0;
    for (const samples of data) mix += samples[i];
    const sample = Math.max(-1, Math.min(1, mix / data.length));
    view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return bytes;
}

export async function onlineBytes(clip) {
  // The decoder resamples before the downmix, including WebM and iPhone AAC.
  const buffer = await decode(clip?.blob, sendRate);
  if (44 + buffer.length * 2 > maxBytes) {
    throw new Error('Aufnahme zu lang. Bitte nimm eine kürzere Nachricht auf.');
  }
  return monoWav(buffer);
}

function playbackChain(context, buffer, reverse) {
  const source = context.createBufferSource();
  if (reverse) {
    const reversed = context.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    channels(buffer).forEach((input, i) => {
      const output = reversed.getChannelData(i);
      for (let j = 0; j < input.length; j++) output[j] = input[input.length - 1 - j];
    });
    source.buffer = reversed;
  } else {
    source.buffer = buffer;
  }
  const values = envelope(source.buffer, peaksCount);
  const max = Math.max(...values);
  const gain = context.createGain();
  gain.gain.value = Math.min(5, 0.94 / Math.max(0.0001, max));
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 12;
  limiter.ratio.value = 4;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  const makeup = context.createGain();
  makeup.gain.value = 1.45;
  const ceiling = context.createWaveShaper();
  ceiling.curve = Float32Array.from({length: 4097},
    (_, i) => Math.max(-0.96, Math.min(0.96, i / 2048 - 1)));
  const chain = [source, gain, limiter, makeup, ceiling];
  chain.reduce((node, next) => node.connect(next)).connect(context.destination);
  return {source, chain, levels: values.map(v => Math.sqrt(v / Math.max(0.04, max)))};
}

function release(job) {
  clearInterval(job.timer);
  clearTimeout(job.deadline);
  clearTimeout(job.watchdog);
  if (job.source) {
    job.source.onended = null;
    try { job.source.stop(); } catch {}
  }
  job.chain?.forEach(node => node.disconnect());
  job.stream?.getTracks().forEach(track => {
    track.onended = null;
    track.stop();
  });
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

  end(job) {
    if (this.job !== job) return;
    this.job = null;
    release(job);
    route('playback');
    this.update('idle');
  }

  fail(job, error) {
    if (this.job !== job) return;
    this.end(job);
    this.onFinish(null, error);
  }

  stop() {
    const job = this.job;
    if (!job || this.state === 'saving') return;
    if (this.state !== 'recording') {
      this.end(job);
      return;
    }
    clearInterval(job.timer);
    clearTimeout(job.deadline);
    this.update('saving', (performance.now() - job.start) / 1000);
    // Keep tracks alive until the recorder delivers its final audio packet.
    job.watchdog = setTimeout(() => {
      this.fail(job, new Error('Aufnahme konnte nicht beendet werden.'));
    }, 5000);
    try {
      if (job.recorder.state !== 'inactive') job.recorder.stop();
    } catch (error) {
      this.fail(job, error);
    }
  }

  async play(clip, reverse = false) {
    if (this.state === 'playing') this.stop();
    if (this.state !== 'idle') return;
    const job = this.job = {};
    this.update('starting');
    try {
      route('playback');
      const context = this.getContext();
      if (context.state !== 'running') await context.resume();
      if (this.job !== job) return;
      const buffer = await read(clip, context);
      if (this.job !== job) return;
      Object.assign(job, playbackChain(context, buffer, reverse));
      job.source.onended = () => this.end(job);
      const start = context.currentTime;
      job.source.start();
      job.timer = setInterval(() => {
        if (this.job === job) this.update('playing', context.currentTime - start, job.levels);
      }, 80);
      this.update('playing', 0, job.levels);
    } catch (error) {
      if (this.job !== job) return;
      this.end(job);
      throw error;
    }
  }

  async record(maxSeconds = 0) {
    if (this.state === 'playing') this.stop();
    if (this.state !== 'idle') return;
    const job = this.job = {maxSeconds};
    this.update('starting');
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('Aufnahme benötigt HTTPS und einen Browser mit Mikrofonzugriff.');
      }
      route('play-and-record');
      const context = this.getContext();
      // Unlock during the tap. Permission prompts can outlive user activation.
      if (context.state !== 'running') context.resume().catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (this.job !== job) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      job.stream = stream;
      const recorder = job.recorder = new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = event => this.fail(job, event.error || new Error('Aufnahme unterbrochen.'));
      recorder.onstop = () => this.save(job, chunks);
      stream.getAudioTracks().forEach(track => { track.onended = () => {
        if (this.job === job) this.stop();
      }; });
      const levels = Array(peaksCount).fill(0);
      let analyser, samples;
      try {
        const input = context.createMediaStreamSource(stream);
        analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        samples = new Float32Array(analyser.fftSize);
        input.connect(analyser);
        job.chain = [input, analyser];
      } catch {
        analyser = null; // Recording can proceed without a live meter.
      }
      recorder.start();
      job.start = performance.now();
      if (maxSeconds > 0) {
        job.deadline = setTimeout(() => {
          if (this.job === job) this.stop();
        }, maxSeconds * 1000);
      }
      job.timer = setInterval(() => {
        if (this.job !== job || this.state !== 'recording') return;
        if (analyser) {
          analyser.getFloatTimeDomainData(samples);
          let value = 0;
          for (const sample of samples) value = Math.max(value, Math.abs(sample));
          levels.shift();
          levels.push(Math.min(1, Math.sqrt(value * 1.8)));
        }
        this.update('recording', (performance.now() - job.start) / 1000, levels.slice());
      }, 80);
      this.update('recording', 0, levels.slice());
    } catch (error) {
      this.fail(job, error);
    }
  }

  async save(job, chunks) {
    if (this.job !== job) return;
    release(job);
    route('playback');
    if (this.state !== 'saving') this.update('saving', (performance.now() - job.start) / 1000);
    let clip;
    try {
      const type = job.recorder.mimeType || chunks[0]?.type;
      clip = {blob: new Blob(chunks, {type}), created: Date.now()};
      const buffer = await read(clip, this.context);
      clip.duration = buffer.duration;
      // Timer delays and codec padding must not extend a time-limited take.
      if (job.maxSeconds > 0 && clip.duration > job.maxSeconds) {
        const frames = Math.floor(job.maxSeconds * buffer.sampleRate);
        clip.blob = new Blob([monoWav(buffer, frames)], {type: 'audio/wav'});
        clip.duration = frames / buffer.sampleRate;
      }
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
