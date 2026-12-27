import { AudioEngine, peaks, onlineBytes } from '../audio.js';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

class Node {
  constructor() {
    Object.assign(this,{gain:{},threshold:{},knee:{},ratio:{},attack:{},release:{}});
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
  async close() {}
  decodeAudioData(bytes,ok,fail) {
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
      this.ondataavailable({data:new Blob(['1'])});
      this.onstop();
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
let maxV=0;
const engine=new AudioEngine((name,time,levels)=>{
  if(state.at(-1)!==name) state.push(name);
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
await engine.play(clip,true);
const reversed=engine.job.source.buffer.getChannelData(0);
assert.deepEqual(reversed,original.slice().reverse());
engine.job.source.onended();
assert.equal(engine.state,'idle');
await engine.play(clip,false);
assert.deepEqual(engine.job.source.buffer.getChannelData(0),original);
engine.stop();
console.log('PASS pagehide, idempotent stop, peaks, playback, reverse of all '+original.length+' samples, original preserved');

const asClip=s=>({blob:new Blob([String(s)])});
const data=await onlineBytes(asClip(20));
assert.equal(data.length,640044);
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
await assert.rejects(onlineBytes(asClip(30)),/zu lang/);
assert.ok((await onlineBytes(asClip(28))).length<900000);
await assert.rejects(engine.play(asClip('bad')),/Invalid/);
assert.equal(engine.state,'idle');
console.log('PASS 20 s (640044 bytes), 28 s under 900 kB, 30 s rejected, mono PCM16, invalid clip');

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
assert.ok(active.every(s=>!s.active));
navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError');};
await engine.record();
assert.equal(completions.length,4);
assert.equal(completions[3].error.name,'NotAllowedError');
assert.equal(engine.state,'idle');
engine.destroy();
console.log('PASS auto-stop, time limit, track ended, late permission cancellation, permission denial');
