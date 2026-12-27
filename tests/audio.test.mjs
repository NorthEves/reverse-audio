import { AudioEngine, peaks, onlineBytes, MAX_SECONDS } from '../audio.js';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {resolveObjectURL} from 'node:buffer';
import test from 'node:test';

class Node {
  constructor() {
    Object.assign(this,{gain:{},threshold:{},knee:{},ratio:{},attack:{},release:{},playbackRate:{value:1}});
  }
  connect(node) { return node; }
  disconnect() {}
  start() {}
  stop() {}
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
  createBufferSource() {return new Node();}
  createGain() {return new Node();}
  createWaveShaper() {return new Node();}
  createDynamicsCompressor() {return new Node();}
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
class Stream {
  active=true;
  track={stop:()=>this.active=false};
  getAudioTracks(){return [this.track];}
  getTracks(){return [this.track];}
}
globalThis.document = new EventTarget();
globalThis.window = Object.assign(new EventTarget(),{AudioContext,OfflineAudioContext:AudioContext,MediaRecorder:Recorder});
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
const original=engine.job.source.buffer.getChannelData(0).slice();
await engine.play(clip,true,0.5);
assert.equal(engine.job.source.playbackRate.value,0.5);
const reversed=engine.job.source.buffer.getChannelData(0);
assert.deepEqual(reversed,original.slice().reverse());
engine.context.currentTime=0.5;
engine.setSpeed(0.75);
assert.equal(engine.job.source.playbackRate.value,0.75);
engine.context.currentTime=1;
await delay(100);
assert.equal(lastPosition,0.625);
assert.throws(()=>engine.setSpeed(0), RangeError);
assert.equal(engine.job.source.playbackRate.value,0.75);
engine.setSpeed(1);
engine.job.source.onended();
assert.equal(engine.state,'idle');
await engine.play(clip,false);
assert.deepEqual(engine.job.source.buffer.getChannelData(0),original);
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

class Media {
  currentTime = 0;
  play() {
    this.played = true;
    return Promise.resolve();
  }
  pause() { this.paused = true; }
  removeAttribute(name) { delete this[name]; }
  load() {}
}

for (const browser of ['iPhone CriOS/131.0 Mobile', 'iPhone Mobile', 'iPad desktop']) {
  test(browser + ' spielt ohne Mikrofonverbindung und verwirft die temporäre Datei', async t => {
    const ipad = browser === 'iPad desktop';
    Object.defineProperties(navigator, {
      userAgent: {configurable:true, value: ipad ? 'Macintosh' : browser},
      platform: {configurable:true, value: ipad ? 'MacIntel' : 'iPhone'},
      maxTouchPoints: {configurable:true, value:5},
    });
    window.Audio = Media;
    const stream = new Stream();
    navigator.mediaDevices.getUserMedia = async () => stream;
    const results = [];
    const device = new AudioEngine(undefined,(clip,error) => results.push({clip,error}));
    t.after(() => {
      device.destroy();
      delete window.Audio;
      for (const key of ['userAgent','platform','maxTouchPoints']) delete navigator[key];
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
    const url = first.src;
    const forward = new Int16Array(await resolveObjectURL(url).arrayBuffer(),44);
    assert.ok(forward.some(n => n !== 0));
    first.currentTime = 0.2;
    device.setSpeed(0.5);
    assert.equal(first.playbackRate,0.5);
    assert.equal(device.position(device.job),0.2);
    await device.play(clip, true);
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
