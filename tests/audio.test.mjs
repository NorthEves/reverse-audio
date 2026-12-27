import { AudioEngine, peaks, onlineBytes, MAX_SECONDS } from '../audio.js';
import assert from 'node:assert/strict';
import {setImmediate, setTimeout as delay} from 'node:timers/promises';
import {resolveObjectURL} from 'node:buffer';
import test from 'node:test';

class Node {
  connect(node) { return node; }
  disconnect() {}
  getFloatTimeDomainData(arr) { arr[0]=0.5; }
}
class AudioBuffer {
  constructor(n,length,sampleRate) {
    Object.assign(this,{numberOfChannels:n,length,sampleRate,duration:length/sampleRate});
    this.data=Array.from({length:n},()=>new Float32Array(length));
  }
  getChannelData(i) { return this.data[i]; }
}
class AudioContext {
  constructor(n,length,rate=48000) { this.sampleRate=rate; this.state='running'; this.currentTime=0; }
  createBuffer(...args) {return new AudioBuffer(...args);}
  createAnalyser() {return new Node();}
  createMediaStreamSource() {return new Node();}
  async close() {this.state='closed';}
  decodeAudioData(bytes,ok,fail) {
    if(new TextDecoder().decode(bytes.slice(0,4))==='RIFF'){
      const frames=new Int16Array(bytes,44);
      const buffer=this.createBuffer(1,frames.length,this.sampleRate);
      buffer.data[0].set(Float32Array.from(frames,x=>x/32768));
      return ok(buffer);
    }
    if(new TextDecoder().decode(bytes)==='silent') return ok(this.createBuffer(1,48000,48000));
    const seconds=Number(new TextDecoder().decode(bytes));
    if(!seconds) return fail(new Error('Invalid data'));
    const buffer=this.createBuffer(2,seconds*this.sampleRate,this.sampleRate);
    for(const channel of buffer.data){
      channel.set([1,-1,0,0.5,-0.5]);
      channel[channel.length-1]=0.25;
    }
    buffer.data[1][2]=1;
    ok(buffer);
  }
}
class Recorder {
  constructor() {this.state='inactive'; this.mimeType='audio/mock';}
  start(){this.state='recording';}
  stop(){
    this.state='inactive';
    queueMicrotask(()=>{
      this.ondataavailable?.({data:new Blob([String(this.seconds ?? 1)])});
      this.onstop?.();
    });
  }
}
class Media {
  currentTime = 0;
  preservesPitch = false;
  play() {
    this.played = true;
    return Promise.resolve();
  }
  pause() { this.paused = true; }
  removeAttribute(name) { delete this[name]; }
  load() {}
}

class Stream {
  active=true;
  track={stop:()=>this.active=false};
  getAudioTracks(){return [this.track];}
  getTracks(){return [this.track];}
}
globalThis.document = new EventTarget();
globalThis.window = Object.assign(new EventTarget(),{AudioContext,OfflineAudioContext:AudioContext,MediaRecorder:Recorder,Audio:Media});
globalThis.MediaRecorder=Recorder;
const active=[];
navigator.mediaDevices={getUserMedia:async()=>{const stream=new Stream();active.push(stream);return stream;}};
navigator.audioSession={type:'auto'};

const state=[], completions=[];
let lastPosition=0;
let maxV=0;
const engine=new AudioEngine((name,time,levels)=>{
  if(state.at(-1)!==name) state.push(name);
  if(name==='playing') lastPosition=time;
  if(levels){assert.equal(levels.length,48);maxV=Math.max(maxV,...levels);}
},(clip,error)=>completions.push({clip,error}));
await engine.record();
await delay(100);
assert.ok(maxV>0 && maxV<=1);
assert.equal(navigator.audioSession.type,'play-and-record');
window.dispatchEvent(new Event('pagehide'));
engine.stop();
await delay(1);
assert.deepEqual(state,['starting','recording','saving','idle']);
assert.equal(navigator.audioSession.type,'playback');
assert.equal(completions.length,1);
const {clip,error}=completions[0];
assert.equal(error,null);
assert.equal(clip.duration,1);
assert.equal(clip.blob.type,'audio/mock');
const levels=await peaks(clip,17);
assert.equal(levels.length,17);
assert.equal(levels[0],1);
assert.equal(levels.at(-1),0.5);
await engine.play(clip,false);
const samples = async job => new Int16Array(await resolveObjectURL(job.url).arrayBuffer(),44);
const original = await samples(engine.job);
await engine.play(clip,true,0.5);
const player = engine.job.media;
assert.equal(player.playbackRate,0.5);
assert.equal(player.preservesPitch,true);
assert.deepEqual(await samples(engine.job),original.slice().reverse());
player.currentTime=0.25;
engine.setSpeed(0.75);
assert.equal(engine.job.media,player);
assert.equal(player.currentTime,0.25);
assert.equal(player.playbackRate,0.75);
assert.equal(player.preservesPitch,true);
player.currentTime=0.625;
await delay(100);
assert.equal(lastPosition,0.625);
assert.throws(()=>engine.setSpeed(0), RangeError);
assert.equal(player.playbackRate,0.75);
engine.setSpeed(1);
assert.equal(player.playbackRate,1);
player.onended();
assert.equal(engine.state,'idle');
await engine.play(clip,false);
assert.deepEqual(await samples(engine.job),original);
engine.stop();
console.log('PASS pagehide, idempotent stop, peaks, playback, reverse of all '+original.length+' samples, original preserved');

const asClip=s=>({blob:new Blob([String(s)])});
assert.equal(MAX_SECONDS,10);
const data=await onlineBytes(asClip(10));
assert.equal(data.length,320044);
const view=new DataView(data.buffer);
const text=(start,size)=>new TextDecoder().decode(data.slice(start,start+size));
assert.equal(text(0,4),'RIFF');
assert.equal(text(8,8),'WAVEfmt ');
assert.equal(text(36,4),'data');
assert.equal(view.getUint32(4,true),data.length-8);
assert.equal(view.getUint16(20,true),1);
assert.equal(view.getUint16(22,true),1);
assert.equal(view.getUint32(24,true),16000);
assert.equal(view.getUint16(34,true),16);
assert.equal(view.getUint32(40,true),data.length-44);
assert.deepEqual([44,46,48,50,52].map(i=>view.getInt16(i,true)),[32767,-32768,16384,16384,-16384]);
const backwards=await onlineBytes(asClip(10),true);
assert.deepEqual(backwards.slice(0,44),data.slice(0,44));
assert.deepEqual(new Int16Array(backwards.buffer,44),new Int16Array(data.buffer,44).slice().reverse());
await assert.rejects(onlineBytes(asClip(10.01)),/zu lang/);
await assert.rejects(onlineBytes(asClip(11),true),/zu lang/);
await assert.rejects(engine.play(asClip('bad')),/Invalid/);
assert.equal(engine.state,'idle');
console.log('PASS tempo changes track position, reversed puzzle and regular attempt, 10 s (320044 bytes), invalid clip');

await engine.record(0.1);
await delay(130);
assert.equal(completions[1].clip.duration,0.1);
assert.equal(completions[1].clip.blob.size,2*4800+44);
await engine.record();
engine.job.stream.track.onended();
await delay(1);
assert.equal(completions.length,3);
const pending=engine.record();
engine.stop();
await pending;
for(const limit of [undefined,0,20,NaN]) {
  await engine.record(limit);
  assert.equal(engine.job.maxSeconds,10);
  engine.cancel();
  await delay(1);
  assert.equal(engine.state,'idle');
}
await engine.record();
engine.stop();
engine.cancel();
await delay(1);
assert.equal(completions.length,3,'discarded clip must not replace the previous attempt');
await engine.record(60);
engine.job.recorder.seconds=10.05;
engine.stop();
await delay(10);
assert.equal(completions[3].clip.duration,10);
assert.equal(completions[3].clip.blob.size,2*48000*10+44);
assert.ok(active.every(s=>!s.active));
navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError');};
await engine.record();
assert.equal(completions.length,5);
assert.equal(completions[4].error.name,'NotAllowedError');
assert.equal(engine.state,'idle');
engine.destroy();
console.log('PASS auto-stop, time limit, track ended, late permission cancellation, permission denial');

test('Nur langer leiser Vorlauf wird gekürzt, leiser Wortanfang, Pause und Ende bleiben', async t => {
  const raw = new Float32Array(48000);
  raw.fill(0.0007, 0, 24000);
  raw[200] = 0.008; // brief noise, not a word
  raw.fill(0.002, 22000, 24000); // soft consonant before the first vowel
  raw.fill(0.25, 24000, 26400);
  raw.fill(-0.15, 43200);
  const decode = AudioContext.prototype.decodeAudioData;
  t.mock.method(AudioContext.prototype, 'decodeAudioData', function(bytes, done, fail) {
    if (bytes.byteLength !== 1) return decode.call(this, bytes, done, fail);
    const b = this.createBuffer(1, raw.length, this.sampleRate);
    b.data[0].set(raw);
    done(b);
  });
  navigator.mediaDevices.getUserMedia = async () => new Stream();
  const result = Promise.withResolvers();
  const device = new AudioEngine(undefined, (clip, error) => error ? result.reject(error) : result.resolve(clip));
  t.after(() => device.destroy());
  await device.record();
  device.stop();
  const clip = await result.promise;
  const samples = new Int16Array(await clip.blob.arrayBuffer(), 44);
  assert.equal(clip.duration, 0.62);
  assert.equal(samples.length, 29760);
  assert.ok(samples[4500] > 45);
  assert.equal(samples[5760], 8192);
  assert.equal(samples[15000], 0);
  assert.ok(samples.at(-1) < -4000);
});

test('Gegenphasige Kanäle bleiben im verschickten Rätsel und im Rückaudio hörbar', async t => {
  t.mock.method(AudioContext.prototype, 'decodeAudioData', function(_bytes, done) {
    const b = this.createBuffer(2, 1600, this.sampleRate);
    b.data[0].fill(0.4, 100, 400);
    b.data[1].fill(-0.4, 100, 400);
    done(b);
  });
  const clip = asClip(0.1);
  const forward = new Int16Array((await onlineBytes(clip)).buffer, 44);
  const reverse = new Int16Array((await onlineBytes(clip, true)).buffer, 44);
  assert.ok(Math.abs(forward[300]) > 12000);
  assert.deepEqual(reverse, forward.reverse());
});

test('Hängende Dekodierung gibt den Recorder und das Mikrofon wieder frei', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  t.mock.method(AudioContext.prototype, 'decodeAudioData', () => new Promise(() => {}));
  const stream = new Stream();
  navigator.mediaDevices.getUserMedia = async () => stream;
  const results = [];
  const device = new AudioEngine(undefined, (clip, error) => results.push({clip, error}));
  t.after(() => device.destroy());
  await device.record();
  device.stop();
  await setImmediate();
  assert.equal(stream.active, false);
  assert.equal(device.state, 'saving');
  t.mock.timers.tick(5000);
  await setImmediate();
  assert.equal(device.state, 'idle');
  assert.equal(results.length, 1);
  assert.match(results[0].error.message, /nicht gelesen/);
});

for (const property of ['preservesPitch', 'webkitPreservesPitch', 'mozPreservesPitch']) {
  test(property + ' bleibt bei Tempo- und Richtungswechsel aktiv und gibt temporäre Dateien frei', async t => {
    window.Audio = class extends Media {
      constructor() {
        super();
        this[property] = false;
      }
    };
    const stream = new Stream();
    navigator.mediaDevices.getUserMedia = async () => stream;
    const results = [];
    const device = new AudioEngine(undefined,(clip,error) => results.push({clip,error}));
    t.after(() => {
      device.destroy();
      window.Audio = Media;
    });
    await device.record();
    const meter = device.context;
    device.stop();
    await t.waitFor(() => assert.equal(results.length,1));
    assert.equal(results[0].error,null);
    assert.equal(meter.state,'closed');
    assert.equal(stream.active,false);
    assert.equal(navigator.audioSession.type,'playback');
    const {clip} = results[0];
    const start = device.play(clip, false, 0.75);
    assert.ok(device.job.media.played, 'play must run in the tap, before returning a promise');
    await start;
    const first = device.job.media;
    assert.equal(first.playbackRate,0.75);
    assert.equal(first[property],true);
    const url = first.src;
    const forward = new Int16Array(await resolveObjectURL(url).arrayBuffer(),44);
    assert.ok(forward.some(n => n !== 0));
    first.currentTime = 0.2;
    device.setSpeed(0.5);
    assert.equal(first.playbackRate,0.5);
    assert.equal(first[property],true);
    assert.equal(first.currentTime,0.2);
    await device.play(clip, true, 0.5);
    assert.equal(device.job.media[property],true);
    assert.equal(device.job.media.playbackRate,0.5);
    assert.ok(first.paused);
    assert.equal(resolveObjectURL(url),undefined);
    const reverse = new Int16Array(await resolveObjectURL(device.job.url).arrayBuffer(),44);
    assert.deepEqual(reverse,forward.reverse());
    const second = device.job.url;
    device.job.media.onended();
    assert.equal(resolveObjectURL(second),undefined);
    assert.equal(device.state,'idle');
    await device.play(clip);
    device.job.media.onerror();
    assert.match(results[1].error.message,/Wiedergabe/);
    assert.equal(device.state,'idle');
    await device.play(clip);
    window.dispatchEvent(new Event('pagehide'));
    assert.equal(device.state,'idle');
    await device.record();
    device.job.recorder.seconds='silent';
    device.stop();
    await t.waitFor(() => assert.equal(results.length,3));
    assert.equal(results[2].clip,null);
    assert.match(results[2].error.message,/keinen Ton/);
    await device.play(clip);
    assert.equal(device.state,'playing');
  });
}
