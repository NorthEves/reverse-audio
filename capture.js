// A short, local safety copy from the microphone, independent of the
// MediaRecorder encoder. Nothing is routed back to the speakers.
class Capture extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.samples = new Float32Array(Math.ceil(sampleRate * processorOptions.seconds));
    this.length = 0;
    this.port.onmessage = () => this.finish();
  }

  finish() {
    if (!this.samples) return;
    const data = this.samples.subarray(0, this.length);
    this.port.postMessage(data, [data.buffer]);
    this.samples = null;
  }

  process(inputs) {
    if (!this.samples) return false;
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    const count = Math.min(samples.length, this.samples.length - this.length);
    this.samples.set(count === samples.length ? samples : samples.subarray(0, count), this.length);
    this.length += count;
    if (this.length === this.samples.length) this.finish();
    return !!this.samples;
  }
}

registerProcessor('capture', Capture);
