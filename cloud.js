import {clean, normalize, MAX_TEXT, changeRound, slotField, slotChange, shareAttempt} from './game.js';
import {makeProof, matchProof} from './proof.js';
import * as vault from './vault.js';

export const pairKey = (uid, other) => [uid,other].sort().join('~');
export const audioKey = (uid, pair, id, kind) => [uid,pair,id,kind].join('/');

export async function connect(config) {
  if (!config?.projectId || !config.apiKey || !config.authDomain) throw Error('Der Online-Modus ist noch nicht eingerichtet.');
  const {emulator,...options}=config;
  if (emulator && (!['127.0.0.1','localhost'].includes(location.hostname)
    || !options.projectId.startsWith('demo-'))) throw Error('Lokaler Testmodus gesperrt.');
  const base='https://www.gstatic.com/firebasejs/13.5.1/firebase-';
  const load=name=>import(base+name+'.js');
  // Let Firebase prepare its mobile popup and restore any persisted login
  // while the larger Firestore module is still downloading.
  const authReady=Promise.all([load('app'),load('auth')]).then(([{initializeApp},a])=>{
    const app=initializeApp(options);
    const auth=a.getAuth(app);
    if(emulator)a.connectAuthEmulator(auth,'http://127.0.0.1:9099');
    auth.languageCode='de';
    return {app,auth,a};
  });
  const [{app,auth,a},f]=await Promise.all([authReady,load('firestore')]);
  const db=f.getFirestore(app);
  if(emulator)f.connectFirestoreEmulator(db,'127.0.0.1',8080);
  return {
    listen:handler=>a.onAuthStateChanged(auth,user=>{
      // Ignore queued notifications superseded by a sign-out or account switch.
      const current=()=>auth.currentUser?.uid===user?.uid;
      if(current())handler(user ? account(f,db,user,a,current) : null);
    }),
    async signIn(){
      try { return await a.signInWithPopup(auth,new a.GoogleAuthProvider()); }
      catch(e){
        if(e.code==='auth/account-exists-with-different-credential') {
          throw Error('Melde dich zuerst per E-Mail-Link an. In den Einstellungen kannst du dein Google-Konto verbinden.');
        }
        throw e;
      }
    },
    sendLink(email,redirectUrl=location.href) {
      const url=new URL(redirectUrl,location.href);
      if(url.origin!==location.origin || url.pathname!==location.pathname) throw Error('Ungültiges Anmeldeziel.');
      for(const field of ['apiKey','mode','oobCode','lang','continueUrl','email']) url.searchParams.delete(field);
      return a.sendSignInLinkToEmail(auth,email.trim(),{url:url.href,handleCodeInApp:true});
    },
    isLink:(url=location.href)=>a.isSignInWithEmailLink(auth,url),
    finishLink:(email,url=location.href)=>a.signInWithEmailLink(auth,email.trim(),url),
    signOut:()=>a.signOut(auth)
  };
}

function value(snap) {return snap.exists()?{...snap.data(),id:snap.id}:null;}
function rows(snap) {return snap.docs.map(value);}
function validateWave(bytes) {
  const magic=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if (bytes.length<=44 || bytes.length>320044 || bytes.length%2 || magic(0,4)!=='RIFF' || magic(8,4)!=='WAVE'
    || magic(12,4)!=='fmt ' || magic(36,4)!=='data' || view.getUint16(20,true)!==1
    || view.getUint16(22,true)!==1 || view.getUint32(24,true)!==16000 || view.getUint16(34,true)!==16
    || view.getUint32(40,true)!==bytes.length-44) throw Error('Die Audiodatei ist beschädigt oder länger als zehn Sekunden.');
  return {blob:new Blob([bytes],{type:'audio/wav'}), duration:(bytes.length-44)/32000, created:Date.now()};
}
const checkedName=name=>{
  const result=clean(name);
  if (!/^[A-Za-z0-9._-]{3,24}$/.test(result) || /^__.*__$/.test(result) || /^\.+$/.test(result)) {
    throw Error('Wähle 3–24 Zeichen aus A–Z, a–z, Zahlen, Punkt, Unterstrich oder Bindestrich.');
  }
  return result;
};
const checkedCode=code=>{
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(code)) throw Error('Ungültiger Einladungslink.');
  return code;
};

export function account(f,db,user,authSDK,isCurrent=()=>true) {
  const uid=user.uid;
  const stamp=()=>f.serverTimestamp();
  const doc=(...parts)=>f.doc(db,...parts), collection=(...parts)=>f.collection(db,...parts);
  const read=async ref=>value(await f.getDocFromServer(ref));
  const all=async ref=>rows(await f.getDocsFromServer(ref));
  const watch=(ref,cb,err)=>f.onSnapshot(ref,s=>cb(rows(s)),err);
  const transaction=fn=>f.runTransaction(db,fn);
  const self=doc('players',uid);
  const friend=(a,b)=>doc('players',a,'friends',b);
  const requestRef=(to,from)=>doc('players',to,'requests',from);
  const settings=doc('settings','registration');
  const pairDoc=id=>doc('pairs',id);
  const rounds=pair=>collection('pairs',pair,'rounds');
  const roundDoc=(pair,id)=>doc('pairs',pair,'rounds',id);
  const usage=(id,kind)=>doc('usage',id+'~'+kind);
  const sound=(pair,id,kind)=>doc('pairs',pair,'rounds',id,'audio',kind);
  const paused=async()=>!!(await read(settings))?.paused;
  let pendingInvite;
  async function createInvite(name){
    if(navigator.onLine===false)throw Error('Für die Einladung brauchst du eine Internetverbindung.');
    const code=crypto.randomUUID();
    const ref=doc('invites',code);
    try {
      // The immutable name was read at sign-in. Rules verify it on create.
      // A write-only transaction uses one direct commit, without waiting for
      // the realtime write stream to connect or drain unrelated writes.
      await f.runTransaction(db,async tx=>{
        tx.set(ref,{by:uid,name,usedBy:'',created:stamp()});
      },{maxAttempts:1});
    } catch (error) {
      // A lost response can mask a successful create. Replaying a create
      // would be an update, which the rules must reject.
      if(!isCurrent() || !['unavailable','deadline-exceeded','unknown'].includes(error.code))throw error;
      const saved=await read(ref);
      if(saved?.by!==uid || saved.name!==name || saved.usedBy!=='')throw error;
    }
    if(!isCurrent())throw Error('Das angemeldete Konto hat sich geändert.');
    return code;
  }
  async function invite(name){
    if(!isCurrent())throw Error('Das angemeldete Konto hat sich geändert.');
    // Reopening the screen while the request is in flight must not create
    // two invitations. A subsequent deliberate request gets a fresh code.
    if(!pendingInvite)pendingInvite=createInvite(checkedName(name)).finally(()=>{pendingInvite=null;});
    return pendingInvite;
  }
  async function identity(){
    // On return from Google, Safari can resume before the Firestore connection.
    // Only retry a transient read, never a permission error or a previous UID.
    let timer,done=false;
    async function load(ref){
      try{return await read(ref);}
      catch(err){
        if(done || !isCurrent() || !['unavailable','deadline-exceeded'].includes(err.code))throw err;
        await new Promise(resolve=>setTimeout(resolve,1000));
        if(done || !isCurrent())throw err;
        return read(ref);
      }
    }
    try{
      const [admin,player,registration]=await Promise.race([
        Promise.all([load(doc('admins',uid)),load(self),load(settings)]),
        new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('Das Spielerkonto konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.')),25000);
        })
      ]);
      if(!isCurrent())throw Error('Das angemeldete Konto hat sich geändert. Öffne den Online-Modus erneut.');
      return {admin:!!admin,player,paused:!!registration?.paused};
    } finally {done=true;clearTimeout(timer);}
  }
  const byName=async name=>{
    const ref=doc('handles',checkedName(name).toLowerCase());
    const match=await f.getDocFromServer(ref);
    return match.exists()?match.data():null;
  };

  function putSound(tx,pair,id,kind,bytes) {
    validateWave(bytes);
    tx.set(sound(pair,id,kind),{data:f.Bytes.fromUint8Array(bytes)});
    tx.set(usage(id,kind),{pair,round:id,kind,bytes:bytes.length});
  }
  function link(tx,other,name,otherName,invite='') {
    tx.set(friend(uid,other),{since:stamp(),name:otherName,invite});
    tx.set(friend(other,uid),{since:stamp(),name,invite});
  }
  async function pairing(other) {
    const pair = pairKey(uid,other);
    await transaction(async tx=>{
      const ref=pairDoc(pair);
      if (!(await tx.get(ref)).exists()) {
        const [a,b]=[uid,other].sort();
        tx.set(ref,{a,b,openA:[],openB:[],last:''});
      }
    });
    return pair;
  }
  async function join(code,name) {
    if(code)checkedCode(code);
    try {
      return await transaction(async tx=>{
        const current=value(await tx.get(self));
        if(current&&!code)return;
        const pretty=current?.name || checkedName(name);
        let invite;
        if(code){
          const ref=doc('invites',code);
          invite=value(await tx.get(ref));
          if (!invite || invite.usedBy) throw Error('Diese Einladung ist ungültig oder schon eingelöst.');
          if (invite.by===uid) throw Error('Diese Einladung stammt von dir.');
          if ((await tx.get(friend(uid,invite.by))).exists()) throw Error('Ihr seid bereits befreundet.');
        }
        if(!current){
          if(code && (await tx.get(settings)).data()?.paused)throw Error('Neue Registrierungen sind gerade pausiert.');
          tx.set(self,{name:pretty,created:stamp(),active:stamp(),invitedBy:invite?.by||'',invite:code||''});
          // Creation is protected by rules. If the name already exists, all
          // writes including invitation consumption roll back atomically.
          tx.set(doc('handles',pretty.toLowerCase()),{name:pretty,id:uid});
        }
        if(invite){
          tx.update(doc('invites',code),{usedBy:uid});
          link(tx,invite.by,pretty,invite.name,code);
        }
      });
    } catch (e) {
      if(e.code==='permission-denied')throw Error('Name vergeben oder Zugang nicht freigegeben. Prüfe deine Einladung und wähle ggf. einen anderen Namen.');
      throw e;
    }
  }
  async function request(name){
    const target=await byName(name);
    if(!target)throw Error('Dieser Benutzername wurde nicht gefunden.');
    if(target.id===uid)throw Error('Das ist dein eigener Benutzername.');
    const me=await read(self);
    if(await read(friend(uid,target.id)))throw Error('Ihr seid bereits befreundet.');
    if(await read(requestRef(uid,target.id)))throw Error('Du hast von dieser Person bereits eine Anfrage bekommen.');
    try{
      await f.setDoc(requestRef(target.id,uid),{created:stamp(),name:me.name});
    }catch(e){
      if(e.code==='permission-denied')throw Error('Anfrage schon verschickt oder nicht möglich.');
      throw e;
    }
    return target.name;
  }
  async function accept(other){
    await transaction(async tx=>{
      const ref=requestRef(uid,other);
      const req=value(await tx.get(ref)), me=value(await tx.get(self));
      if(!req)throw Error('Diese Anfrage ist nicht mehr offen.');
      const already=(await tx.get(friend(uid,other))).exists();
      tx.delete(ref);
      if(!already)link(tx,other,me.name,req.name);
    });
  }
  function watchFriends(cb,err){
    const live=new Map();
    const emit=()=>cb([...live.values()].map(item=>item.data).filter(Boolean));
    const off=f.onSnapshot(collection('players',uid,'friends'),snap=>{
      for(const change of snap.docChanges()){
        const {id,name}=value(change.doc);
        live.get(id)?.stop();
        live.delete(id);
        if(change.type==='removed')continue;
        const pair=pairKey(uid,id);
        const item={};
        live.set(id,item);
        item.stop=f.onSnapshot(pairDoc(pair),state=>{
          const p=state.data();
          item.data={id,name,pair,incoming:p?p[slotField(p,id)].length:0,outgoing:p?p[slotField(p,uid)].length:0};
          emit();
        },err);
      }
      emit();
    },err);
    return ()=>{off();for(const item of live.values())item.stop();live.clear()};
  }
  // An audio read never consumes the copy by itself. After IndexedDB commits,
  // re-read the bytes and compare before acknowledging receipt by deletion.
  async function receive(pair,id,kind) {
    const key=audioKey(uid,pair,id,kind), ref=sound(pair,id,kind);
    const local=await vault.clipAt(key);
    let incoming;
    try {incoming=await read(ref);}
    catch (e) {if (local) return {clip:local,retry:true}; throw e;}
    if (!incoming) return {clip:local};
    const bytes=incoming.data.toUint8Array();
    const clip=validateWave(bytes);
    await vault.save(key,clip);
    const batch=f.writeBatch(db);
    batch.delete(ref);
    batch.delete(usage(id,kind));
    // Firestore may queue writes until the network returns. Bound only the
    // wait for acknowledgement; keep the atomic deletion queued in the SDK.
    let timer;
    try {
      return await Promise.race([
        batch.commit().then(()=>({clip})),
        new Promise(resolve=>{timer=setTimeout(()=>resolve({clip,retry:true}),2000);})
      ]);
    } catch {return {clip,retry:true};}
    finally {clearTimeout(timer);}
  }
  // Local taps targeting the same pair are serialized. Separate devices
  // still contend through Firestore transactions and the direction cap.
  const sends=new Map();
  function send(other,bytes,answer){
    const pending=(sends.get(other)||Promise.resolve()).then(()=>sendOne(other,bytes,answer));
    const done=pending.catch(()=>{}).finally(()=>{if(sends.get(other)===done)sends.delete(other)});
    sends.set(other,done);
    return pending;
  }
  async function sendOne(other,bytes,answer) {
    answer=clean(answer);
    if (!normalize(answer) || answer.length>MAX_TEXT) throw Error('Trage zuerst deine Lösung ein (bis 500 Zeichen).');
    const pair=await pairing(other), id=crypto.randomUUID();
    const key=audioKey(uid,pair,id,'original');
    const proof=await makeProof(id,answer);
    await vault.save(key,validateWave(bytes));
    await transaction(async tx=>{
      const ref=pairDoc(pair), before=value(await tx.get(ref));
      if (!before) throw Error('Bitte öffne die Freundschaft erneut.');
      const field=slotField(before,uid);
      tx.update(ref,{[field]:slotChange(before[field],id,true),last:id});
      tx.set(roundDoc(pair,id),{from:uid,to:other,created:stamp(),count:0,wrong:0,status:'open',closed:null});
      tx.set(doc('pairs',pair,'rounds',id,'secret','solution'),{answer,normal:normalize(answer)});
      tx.set(doc('pairs',pair,'rounds',id,'verify','matching'),proof);
      tx.set(doc('activity',id),{pair,created:stamp()});
      putSound(tx,pair,id,'original',bytes);
    }).catch(async error=>{await vault.drop(key).catch(()=>{});throw error;});
    return id;
  }
  async function respond(pair,id,action,input,attempt) {
    let guess;
    if(action==='guess'){
      if(typeof input!=='string'||!normalize(input)||input.length>MAX_TEXT)throw Error('Gib einen Tipp ein (bis 500 Zeichen).');
      const proof=await read(doc('pairs',pair,'rounds',id,'verify','matching'));
      const result=await matchProof(id,input,proof);
      guess={text:input,normal:normalize(input),result};
    }
    return transaction(async tx=>{
      const ref=roundDoc(pair,id);
      const round=value(await tx.get(ref));
      if (!round || round.status!=='open'|| round.to!==uid) throw Error('Dieses Rätsel ist nicht mehr offen.');
      let missingAudio=false;
      if(action==='cancelled') {
        const pending=await tx.get(sound(pair,id,'original'));
        missingAudio=!pending.exists() && !(await vault.clipAt(audioKey(uid,pair,id,'original')));
      }
      const next=guess?{status:guess.result==='solved'?'solved':'open',guesses:[guess]}:
        changeRound(round,action,input,uid,{missingAudio});
      const patch={status:next.status};
      if (next.status!=='open') {
        const parent=pairDoc(pair), before=value(await tx.get(parent));
        const field=slotField(before,round.from);
        patch.closed=stamp();
        tx.update(parent,{[field]:slotChange(before[field],id,false),last:id});
        const bytes=shareAttempt(next.status,attempt);
        if(bytes)putSound(tx,pair,id,'attempt',bytes);
      }
      if(guess){
        patch.count=round.count+1;
        patch.wrong=round.wrong+Number(guess.result==='miss');
        tx.set(doc('pairs',pair,'rounds',id,'guesses',String(patch.count)),{...guess,number:patch.count});
      }
      tx.update(ref,patch);
      return next;
    });
  }
  async function localStorage(clear=false){
    const keys=(await vault.keys()).filter(key=>typeof key==='string' && key.startsWith(uid+'/'));
    const openByPair=new Map();
    let bytes=0,removable=0,removed=0;
    for(const key of keys){
      const [,pair,id]=key.split('/');
      const clip=await vault.load(key);
      if(!clip)continue;
      bytes+=clip.bytes.byteLength;
      if(!openByPair.has(pair)){
        try {
          const state=await read(pairDoc(pair));
          openByPair.set(pair,state?new Set([...state.openA,...state.openB]):null);
        } catch {openByPair.set(pair,null)}
      }
      const open=openByPair.get(pair);
      if(open&&!open.has(id)){
        removable+=clip.bytes.byteLength;
        if(clear){
          // An IDB key can be present before the send transaction completes.
          // Only a positively confirmed final status permits local deletion.
          const round=await read(roundDoc(pair,id));
          if(['solved','revealed','cancelled'].includes(round?.status)){
            await vault.drop(key);
            removed+=clip.bytes.byteLength;
          }
        }
      }
    }
    return clear?{bytes:bytes-removed,removed,removable:removable-removed}:{bytes,removable};
  }
  async function adminStats(){
    const [players,rounds,meters,pausedNow]=await Promise.all([
      all(collection('players')),
      all(f.query(collection('activity'),f.where('created','>=',new Date(Date.now()-8*86400000)))),
      all(collection('usage')),paused()
    ]);
    return {players,rounds,bytes:meters.reduce((n,m)=>n+m.bytes,0),paused:pausedNow};
  }
  // On launch the owner only needs changes since the previous visit, not
  // all player profiles, usage records and eight days of round activity.
  async function registrationsSince(since){
    const added=await all(f.query(collection('players'),f.where('created','>',new Date(since))));
    const inviters=new Set(added.map(p=>p.invitedBy).filter(Boolean));
    const people=await Promise.all([...inviters].slice(0,3).map(id=>read(doc('players',id))));
    return {count:added.length,names:people.filter(Boolean).map(p=>p.name),more:inviters.size>3};
  }
  return {
    get googleLinked(){return !!user.providerData?.some(p=>p.providerId==='google.com')},
    async linkGoogle(){
      if(!user.emailVerified||!user.email||!authSDK)throw Error('Bitte bestätige zuerst deine E-Mail-Adresse.');
      const provider=new authSDK.GoogleAuthProvider();
      provider.setCustomParameters({login_hint:user.email});
      const email=user.email.toLowerCase();
      const mismatch=Error('Wähle das Google-Konto mit derselben bestätigten E-Mail-Adresse.');
      // login_hint only suggests an account. Reauthenticate first so a different
      // Google identity cannot be attached to this profile by a popup selection.
      try{
        const result=await authSDK.reauthenticateWithPopup(user,provider);
        if(result.user.uid!==uid || !result.user.emailVerified || result.user.email?.toLowerCase()!==email)
          throw mismatch;
        if(!result.user.providerData.some(p=>p.providerId==='google.com' && p.email?.toLowerCase()===email))
          throw Error('Google wurde nicht verbunden. Melde dich erneut mit deiner bestätigten Adresse an.');
      }catch(e){
        if(e.code==='auth/user-mismatch')throw mismatch;
        // Providers without automatic linking require a separate Firebase
        // credential from this exact popup, never an address typed in the UI.
        if(e.code==='auth/account-exists-with-different-credential'){
          const credential=authSDK.GoogleAuthProvider.credentialFromError(e);
          if(!credential || credential.providerId!=='google.com' ||
            e.customData?.email?.toLowerCase()!==email)throw mismatch;
          await authSDK.linkWithCredential(user,credential);
          return;
        }
        throw e;
      }
    },
    uid,email:user.email,suggestedName:user.displayName?.split(' ')[0]?.replace(/[^A-Za-z0-9_.-]/g,'').slice(0,24)||'',
    identity,
    invite,
    inviteInfo:code=>read(doc('invites',checkedCode(code))),
    join,request,accept,decline:other=>f.deleteDoc(requestRef(uid,other)),
    watchFriends,watchRequests:(cb,err)=>watch(collection('players',uid,'requests'),cb,err),
    pairing,send,respond,receive,localStorage,adminStats,
    touch:()=>f.updateDoc(self,{active:stamp()}),setPaused:paused=>f.setDoc(settings,{paused}),registrationsSince,
    answer:async(pair,id)=>(await read(doc('pairs',pair,'rounds',id,'secret','solution')))?.answer,
    watchHistory:(pair,cb,err)=>watch(f.query(rounds(pair),f.orderBy('created','desc')),cb,err),
    watchRound:(pair,id,cb,err)=>f.onSnapshot(roundDoc(pair,id),snap=>cb(value(snap)),err),
    watchGuesses:(pair,id,cb,err)=>watch(f.query(collection('pairs',pair,'rounds',id,'guesses'),f.orderBy('number')),cb,err),
    history:pair=>all(f.query(rounds(pair),f.orderBy('created','desc')))
  };
}
