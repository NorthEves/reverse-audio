// Store audio independently of Firestore's cache and the existing local game.
// A successful write means the *transaction* committed, not just the IDB request.
let database;
function connect() {
  if (database) return database;
  database = new Promise((resolve,reject) => {
    const request = indexedDB.open('reverse-audio-online',1);
    request.onupgradeneeded = () => request.result.createObjectStore('audio');
    request.onblocked = request.onerror = () => reject(Error('Gerätespeicher blockiert. Bitte schließe weitere Tabs der App.'));
    request.onsuccess = () => {
      request.result.onversionchange = () => {request.result.close();database=null;};
      resolve(request.result);
    };
  }).catch(reason=>{database=null;throw reason;});
  return database;
}
async function run(mode, operation) {
  const db = await connect();
  return new Promise((resolve,reject) => {
    const tx = db.transaction('audio', mode);
    const request = operation(tx.objectStore('audio'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(Error('Das Gerät konnte die Aufnahme nicht speichern. Prüfe den freien Speicher.'));
  });
}
export const load = key => run('readonly', s=>s.get(key));
export const drop = key => run('readwrite', s=>s.delete(key));
export const keys = () => run('readonly', s=>s.getAllKeys());
export async function save(key, clip) {
  if (!clip?.blob?.size) throw Error('Die Aufnahme ist leer.');
  const bytes = await clip.blob.arrayBuffer();
  const data = {bytes, type:clip.blob.type, duration:clip.duration, created:clip.created};
  await run('readwrite', s=>s.put(data,key));
  const saved = await load(key);
  const source = new Uint8Array(bytes);
  if (!saved || saved.bytes.byteLength !== bytes.byteLength
      || new Uint8Array(saved.bytes).some((b,i)=>source[i]!==b)) {
    throw Error('Aufnahme konnte nicht bestätigt werden.');
  }
  return saved;
}
export async function clipAt(key) {
  const data=await load(key);
  if (!data) return null;
  return {blob:new Blob([data.bytes],{type:data.type}),duration:data.duration,created:data.created};
}
