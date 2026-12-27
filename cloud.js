import {clean, changeRound, slotChange} from './game.js';
import * as vault from './vault.js';

export const pairKey = (uid, other) => [uid,other].sort().join('~');
export const audioKey = (uid, pair, id, kind) => [uid,pair,id,kind].join('/');

export async function connect(config) {
  const base='https://www.gstatic.com/firebasejs/13.5.1/firebase-';
  const [{initializeApp},a,f] = await Promise.all(['app','auth','firestore'].map(name=>import(base+name+'.js')));
  const app=initializeApp(config);
  const auth=a.getAuth(app);
  const db=f.getFirestore(app);
  return {
    listen:handler=>a.onAuthStateChanged(auth, user=>handler(user ? account(f,db,user) : null)),
    signIn:()=>a.signInWithPopup(auth,new a.GoogleAuthProvider()),
    signOut:()=>a.signOut(auth)
  };
}

function value(snap) {return snap.exists()?{id:snap.id,...snap.data()}:null;}
function rows(snap) {return snap.docs.map(value);}
function validateWave(bytes) {
  const magic=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if (bytes.length<=44 || bytes.length>900000 || magic(0,4)!=='RIFF' || magic(8,4)!=='WAVE'
    || magic(12,4)!=='fmt ' || magic(36,4)!=='data' || view.getUint16(20,true)!==1
    || view.getUint16(22,true)!==1 || view.getUint32(24,true)!==16000 || view.getUint16(34,true)!==16
    || view.getUint32(40,true)!==bytes.length-44) throw Error('Die Audiodatei ist beschädigt.');
  return {blob:new Blob([bytes],{type:'audio/wav'}), duration:(bytes.length-44)/32000, created:Date.now()};
}
export function account(f,db,user) {
  const uid=user.uid;
  const stamp=()=>f.serverTimestamp();
  const doc=(...parts)=>f.doc(db,...parts), collection=(...parts)=>f.collection(db,...parts);
  const read=async ref=>value(await f.getDocFromServer(ref));
  const all=async ref=>rows(await f.getDocsFromServer(ref));
  const transaction=fn=>f.runTransaction(db,fn);
  const self=doc('players',uid);
  const friend=(a,b)=>doc('players',a,'friends',b);
  const pairDoc=id=>doc('pairs',id);
  const rounds=pair=>collection('pairs',pair,'rounds');
  const roundDoc=(pair,id)=>doc('pairs',pair,'rounds',id);
  const usage=(id,kind)=>doc('usage',id+'~'+kind);
  const sound=(pair,id,kind)=>doc('pairs',pair,'rounds',id,'audio',kind);
  function putSound(tx,pair,id,kind,bytes) {
    validateWave(bytes);
    tx.set(sound(pair,id,kind),{data:f.Bytes.fromUint8Array(bytes)});
    tx.set(usage(id,kind),{pair,round:id,kind,bytes:bytes.length});
  }
  async function pairing(other) {
    const pair = pairKey(uid,other);
    await transaction(async tx=>{
      const ref=pairDoc(pair);
      if (!(await tx.get(ref)).exists()) {
        const [a,b]=[uid,other].sort();
        tx.set(ref,{a,b,open:[],last:''});
      }
    });
    return pair;
  }
  async function join(code,name) {
    const pretty = clean(name);
    if (!pretty || pretty.length>32) throw Error('Wähle einen Namen mit 1 bis 32 Zeichen.');
    if (code && !/^[a-f0-9-]{36}$/.test(code)) throw Error('Dieser Einladungslink ist ungültig.');
    return transaction(async tx=>{
      const current=value(await tx.get(self));
      if (!code) {
        if (!current) tx.set(self,{name:pretty,created:stamp(),invitedBy:'',invite:''});
        return;
      }
      const ref=doc('invites',code);
      const invite=value(await tx.get(ref));
      if (!invite || invite.usedBy) throw Error('Diese Einladung ist ungültig oder schon eingelöst.');
      const by=invite.by;
      if (by===uid) throw Error('Diese Einladung stammt von dir. Teile sie mit einem Freund.');
      if ((await tx.get(friend(uid,by))).exists()) throw Error('Ihr seid bereits befreundet. Der Link bleibt unbenutzt.');
      if (!current) tx.set(self,{name:pretty,created:stamp(),invitedBy:by,invite:code});
      tx.update(ref,{usedBy:uid});
      for (const link of [friend(uid,by),friend(by,uid)]) tx.set(link,{since:stamp(),invite:code});
    });
  }
  // Download only on opening a round. A failed quota check or local readback
  // leaves the server copy intact. Retrying after a failed delete is safe.
  async function receive(pair,id,kind) {
    const key=audioKey(uid,pair,id,kind), ref=sound(pair,id,kind);
    const local=await vault.clipAt(key);
    let incoming;
    try {incoming=await read(ref);}
    catch (e) {if (local) return {clip:local,retry:true}; throw e;}
    if (!incoming) return {clip:local};
    const clip=validateWave(incoming.data.toUint8Array());
    await vault.save(key,clip);
    const checked=await vault.load(key);
    validateWave(new Uint8Array(checked.bytes));
    const batch=f.writeBatch(db);
    batch.delete(ref);
    batch.delete(usage(id,kind));
    try {await batch.commit();return {clip};}
    catch {return {clip,retry:true};}
  }
  async function send(other,bytes,answer) {
    answer=clean(answer);
    if (!answer || answer.length>80) throw Error('Trage zuerst dein Lösungswort ein.');
    const pair=pairKey(uid,other), id=crypto.randomUUID();
    const key=audioKey(uid,pair,id,'original');
    await vault.save(key,validateWave(bytes));
    await transaction(async tx=>{
      const ref=pairDoc(pair), before=value(await tx.get(ref));
      if (!before) throw Error('Bitte öffne die Freundschaft erneut.');
      tx.update(ref,{open:slotChange(before.open,id,true),last:id});
      tx.set(roundDoc(pair,id),{from:uid,to:other,created:stamp(),answer,guesses:[],status:'open',closed:null});
      putSound(tx,pair,id,'original',bytes);
    }).catch(async error=>{await vault.drop(key).catch(()=>{});throw error;});
    return id;
  }
  async function respond(pair,id,action,input,attempt) {
    return transaction(async tx=>{
      const ref=roundDoc(pair,id);
      const round=value(await tx.get(ref));
      if (!round) throw Error('Rätsel nicht gefunden.');
      const next=changeRound(round,action,input,uid);
      if (next.near) return next;
      if (next.status!=='open') {
        const parent=pairDoc(pair);
        const before=value(await tx.get(parent));
        // Explicit closure discards a remaining, undeliverable original.
        const original=sound(pair,id,'original');
        const pending=await tx.get(original);
        if (pending.exists()) {
          tx.delete(original);
          tx.delete(usage(id,'original'));
        }
        next.closed=stamp();
        tx.update(parent,{open:slotChange(before.open,id,false),last:id});
        if (attempt && next.status!=='cancelled') putSound(tx,pair,id,'attempt',attempt);
      }
      tx.update(ref,next);
      return next;
    });
  }
  return {
    uid, suggestedName:user.displayName?.split(' ')[0]?.slice(0,32)||'',
    identity:async()=>({admin:!!(await read(doc('admins',uid))),player:await read(self)}),
    async invite(){
      const code=crypto.randomUUID();
      await f.setDoc(doc('invites',code),{by:uid,usedBy:'',created:stamp()});
      return code;
    },
    join, pairing, send, respond, receive,
    async friends(){
      const links=await all(collection('players',uid,'friends'));
      return Promise.all(links.map(async l=>{
        const profile=await read(doc('players',l.id)), pair=pairKey(uid,l.id);
        const state=await read(pairDoc(pair));
        return {id:l.id,name:profile?.name||'Spieler',open:state?.open.length||0,pair};
      }));
    },
    async history(pair){return all(rounds(pair));},
    async correct(pair,id,answer,accept=false) {
      answer=clean(answer);
      if (!answer || answer.length>80) throw Error('Bitte gib eine gültige Lösung ein.');
      return f.updateDoc(roundDoc(pair,id),accept?{answer,status:'solved'}:{answer});
    },
    players:()=>all(collection('players')),
    storage:()=>all(collection('usage'))
  };
}
