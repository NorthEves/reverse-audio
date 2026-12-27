// Run only against a local emulator. The configured demo project is disposable.
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --test tests/cloud.test.mjs
// Test dependencies: firebase, @firebase/rules-unit-testing and fake-indexeddb.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {account,audioKey,pairKey} from '../cloud.js';
import {makeProof} from '../proof.js';
import * as vault from '../vault.js';
const host=process.env.FIRESTORE_EMULATOR_HOST;
const skip=!host?'Set FIRESTORE_EMULATOR_HOST to a local Firestore emulator':false;

function sound(value=30) {
  const b=new Uint8Array(64),v=new DataView(b.buffer),str=(i,s)=>b.set(new TextEncoder().encode(s),i);
  str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data');
  for(const [i,n] of [[4,56],[16,16],[24,16000],[28,32000],[40,20]])v.setUint32(i,n,true);
  for(const [i,n] of [[20,1],[22,1],[32,2],[34,16],[44,value]])v.setUint16(i,n,true);
  return b;
}
test('Spark rules, direction quotas, consent, scoring, recovery and privacy', {skip,timeout:90000}, async t=>{
  assert.match(host,/^(?:127\.0\.0\.1|localhost):[0-9]+$/);
  const {initializeTestEnvironment,assertFails}=await import('@firebase/rules-unit-testing');
  const f=await import('firebase/firestore');
  await import('fake-indexeddb/auto');
  f.setLogLevel('silent');
  const env=await initializeTestEnvironment({projectId:'demo-reverse-audio',firestore:{
    host:host.split(':')[0],port:Number(host.split(':')[1]),
    rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')
  }});
  // The browser test shares this loopback demo database. A paused signup
  // or existing player from this suite must not affect its invitations.
  t.after(async()=>{
    try { await env.clearFirestore(); }
    finally { await env.cleanup(); }
  });
  await env.clearFirestore();
  const context=(uid,provider='google.com',verified=true)=>env.authenticatedContext(uid,
    {email_verified:verified,firebase:{sign_in_provider:provider}}).firestore();
  const a=context('alice'),b=context('bob','password'),c=context('clara');
  const A=account(f,a,{uid:'alice'}),B=account(f,b,{uid:'bob'}),C=account(f,c,{uid:'clara'});
  const write=(db,path,value)=>f.setDoc(f.doc(db,path),value);
  const read=(db,path)=>f.getDocFromServer(f.doc(db,path));
  const pair=pairKey('alice','bob');
  let rid;
  await env.withSecurityRulesDisabled(ctx=>write(ctx.firestore(),'admins/alice',{active:true}));
  await t.test('Owner access, invitation race, unique handles and registration pause',async()=>{
    assert.equal((await A.identity()).admin,true);
    await assertFails(read(context('unverified','password',false),'settings/registration'));
    await assertFails(write(b,'admins/bob',{active:true}));
    await A.join('','Alice');
    await assertFails(A.invite('FalscherName'));
    const [code,reopened]=await Promise.all([A.invite('Alice'),A.invite('Alice')]);
    assert.equal(code,reopened);
    assert.equal((await B.inviteInfo(code)).usedBy,'');
    await assert.rejects(B.join(code,'alice'));
    assert.equal((await B.inviteInfo(code)).usedBy,'');
    await A.setPaused(true);
    await assert.rejects(B.join(code,'Bob'));
    await assertFails(B.setPaused(false));
    await A.setPaused(false);
    await B.join(code,'Bob');
    await assert.rejects(C.join(code,'Clara'));
    const second=await A.invite('Alice');
    assert.notEqual(second,code);
    await C.join(second,'Clara');
    const shared=await B.invite('Bob');
    const compete=uid=>account(f,context(uid),{uid}).join(shared,uid);
    const results=await Promise.allSettled([compete('davina'),compete('elise')]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((await A.adminStats()).players.length,4);
    await assertFails(B.adminStats());
    const news=await A.registrationsSince(0);
    assert.equal(news.count,4);
    assert.deepEqual(news.names.sort(),['Alice','Bob']);
    assert.equal(news.more,false);
    await assertFails(B.registrationsSince(0));
    await assertFails(f.getDocs(f.collection(c,'handles')));
    await assertFails(read(b,'players/alice'));
  });
  await t.test('Friendships require acceptance',async()=>{
    await assertFails(B.pairing('clara'));
    await assert.rejects(B.request('Clar'));
    await B.request('Clara');
    await assertFails(B.pairing('clara'));
    await C.accept('bob');
    assert.equal(await C.pairing('bob'),'bob~clara');
    await A.setPaused(true);
    await B.touch();
  });
  await t.test('Incoming live changes and mutually independent quotas under simultaneous sends',async()=>{
    const friend=await new Promise((resolve,reject)=>{
      const off=B.watchFriends(items=>{
        if(items.some(item=>item.id==='alice')){off();resolve(items.find(item=>item.id==='alice'))}
      },reject);
    });
    assert.equal(friend.name,'Alice');
    await Promise.all(Array.from({length:2},()=>C.send('bob',sound(),'Wald')));
    const secondDevice=account(f,context('clara'),{uid:'clara'});
    const results=await Promise.allSettled([C.send('bob',sound(),'Wiese'),secondDevice.send('bob',sound(),'Baum')]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((await B.history('bob~clara')).length,3);
    assert.equal((await A.adminStats()).rounds.length,3);
  });
  const base=(id=rid)=>'pairs/'+pair+'/rounds/'+id;
  await t.test('Three in each direction and unconstrained other pairs',async()=>{
    const ids=[];
    for(let i=0;i<3;i++)ids.push(await A.send('bob',sound(),'Fahrrad'));
    rid=ids[0];
    await assert.rejects(A.send('bob',sound(),'Fahrrad'),/höchstens 3/);
    for(let i=0;i<3;i++)await B.send('alice',sound(),'Haus');
    await assert.rejects(B.send('alice',sound(),'Haus'),/höchstens 3/);
    await A.send('clara',sound(),'Apfel');
    assert.equal((await A.history(pair)).length,6);
    assert.equal((await A.adminStats()).bytes,10*64);
    await assertFails(C.history(pair));
    await assertFails(B.answer(pair,rid));
    assert.equal(await A.answer(pair,rid),'Fahrrad');
    await assertFails(read(c,base()+'/audio/original'));
    await assertFails(read(a,base()+'/audio/original'));
    await assertFails(f.updateDoc(f.doc(a,base()),{status:'solved'}));
    await assertFails(f.updateDoc(f.doc(a,'pairs/'+pair),{openA:[]}));
  });
  await t.test('Readback, typed attempts, automatic final clip and immutable result',async()=>{
    await assert.rejects(B.respond(pair,rid,'cancelled'));
    const store=globalThis.IDBObjectStore.prototype,put=store.put;
    try{
      store.put=()=>{throw new DOMException('Speicher voll','QuotaExceededError')};
      await assert.rejects(B.receive(pair,rid,'original'));
      assert.equal((await read(b,base()+'/audio/original')).exists(),true);
    }finally{store.put=put}
    const clip=(await B.receive(pair,rid,'original')).clip;
    assert.equal(clip.blob.size,64);
    assert.equal((await read(b,base()+'/audio/original')).exists(),false);
    await assert.rejects(B.respond(pair,rid,'cancelled'));
    for(const [text,result] of [['Bär','miss'],['Fahrad','near'],['FAHRRAD!','solved']]){
      const next=await B.respond(pair,rid,'guess',text,sound(100+text.length));
      assert.equal(next.guesses[0].result,result);
      assert.equal((await read(a,base()+'/audio/attempt')).exists(),result==='solved');
    }
    const r=(await read(a,base())).data();
    assert.deepEqual([r.status,r.wrong,r.count],['solved',1,3]);
    assert.equal((await read(a,base()+'/guesses/2')).data().result,'near');
    const guesses=await new Promise((resolve,reject)=>{
      const off=A.watchGuesses(pair,rid,rows=>{if(rows.length===3){off();resolve(rows)}},reject);
    });
    assert.deepEqual(guesses.map(g=>g.text),['Bär','Fahrad','FAHRRAD!']);
    assert.equal(await B.answer(pair,rid),'Fahrrad');
    assert.equal(new Uint8Array(await (await A.receive(pair,rid,'attempt')).clip.blob.arrayBuffer())[44],108);
    await assert.rejects(B.respond(pair,rid,'revealed'));
    await assertFails(f.updateDoc(f.doc(a,base()+'/secret/solution'),{answer:'geändert'}));
    await assertFails(f.updateDoc(f.doc(b,base()+'/guesses/1'),{text:'falsch'}));
    await assert.rejects(B.send('alice',sound(),'Haus'),/höchstens 3/);
    await A.send('bob',sound(),'Katze');
  });
  await t.test('A receiver cannot forge a win or directly consume a live slot',async()=>{
    const open=(await B.history(pair)).find(r=>r.status==='open'&&r.to==='bob');
    const p=(await read(b,'pairs/'+pair)).data();
    const batch=f.writeBatch(b);
    batch.update(f.doc(b,'pairs/'+pair),{openA:p.openA.filter(id=>id!==open.id),last:open.id});
    batch.update(f.doc(b,base(open.id)),{status:'solved',closed:f.serverTimestamp(),count:1});
    batch.set(f.doc(b,base(open.id)+'/guesses/1'),{number:1,text:'Geheim',normal:'geheim',result:'solved'});
    await assertFails(batch.commit());
    await assertFails(f.updateDoc(f.doc(b,base(open.id)),{status:'cancelled',closed:f.serverTimestamp()}));
  });
  await t.test('Missing clip, no audio return, voluntary reveal, selective cleanup',async()=>{
    const [missing,direct,giveUp]=(await A.history(pair)).filter(r=>r.from==='alice' && r.status==='open');
    await B.receive(pair,missing.id,'original');
    await vault.drop(audioKey('bob',pair,missing.id,'original'));
    await B.respond(pair,missing.id,'cancelled','',sound());
    assert.equal((await read(a,base(missing.id)+'/audio/attempt')).exists(),false);
    await assertFails(B.answer(pair,missing.id));
    await B.receive(pair,direct.id,'original');
    await B.respond(pair,direct.id,'guess',await A.answer(pair,direct.id));
    assert.equal((await read(a,base(direct.id)+'/audio/attempt')).exists(),false);
    await B.receive(pair,giveUp.id,'original');
    await B.respond(pair,giveUp.id,'revealed','',sound());
    assert.equal((await A.receive(pair,giveUp.id,'attempt')).clip.blob.size,64);
    assert.ok((await B.localStorage()).removable>0);
    const state=await B.localStorage(true);
    assert.equal(state.bytes,3*64);
    assert.equal((await A.localStorage()).removable>0,true);
  });
  await t.test('Legacy rounds can close from five down to two without reopening a fourth slot',async()=>{
    const pair='alice~clara', path='pairs/'+pair;
    const slots=async()=>(await read(a,path)).data();
    // Send a complete batch without the new client's quota check, as an
    // older installed copy could. Verify the very same writes at 2 and 3.
    async function legacySend(db) {
      const id=crypto.randomUUID(), ref=path+'/rounds/'+id, bytes=sound();
      const batch=f.writeBatch(db);
      batch.update(f.doc(db,path),{openA:f.arrayUnion(id),last:id});
      batch.set(f.doc(db,ref),{from:'alice',to:'clara',created:f.serverTimestamp(),
        status:'open',count:0,wrong:0,closed:null});
      batch.set(f.doc(db,ref+'/secret/solution'),{answer:'Apfel',normal:'apfel'});
      batch.set(f.doc(db,ref+'/verify/matching'),await makeProof(id,'Apfel'));
      batch.set(f.doc(db,ref+'/audio/original'),{data:f.Bytes.fromUint8Array(bytes)});
      batch.set(f.doc(db,'usage/'+id+'~original'),{pair,round:id,kind:'original',bytes:bytes.length});
      batch.set(f.doc(db,'activity/'+id),{pair,created:f.serverTimestamp()});
      await batch.commit();
    }
    await A.send('clara',sound(),'Apfel');
    await legacySend(a);
    await assertFails(legacySend(a));
    // The pair already existed before the limit changed. Seed only the two
    // additional historic rounds with emulator admin rights.
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      await legacySend(db);
      await legacySend(db);
    });
    const original=(await slots()).openA;
    assert.equal(original.length,5);
    const other=await C.send('alice',sound(),'Wald');
    for(let n=5;n>=3;n--){
      await assert.rejects(A.send('clara',sound(),'Apfel'),/höchstens 3/);
      await assertFails(legacySend(a));
      const id=original[n-1];
      assert.equal((await C.receive(pair,id,'original')).clip.blob.size,64);
      assert.equal((await C.respond(pair,id,'guess','Birne')).status,'open');
      if(n===4) await C.respond(pair,id,'revealed');
      else await C.respond(pair,id,'guess','Apfel');
      const next=await slots();
      assert.deepEqual(next.openA,original.slice(0,n-1));
      assert.deepEqual(next.openB,[other]);
    }
    const fresh=await A.send('clara',sound(),'Apfel');
    assert.deepEqual((await slots()).openA,[...original.slice(0,2),fresh]);
    assert.equal((await A.history(pair)).length,7);
  });
});
