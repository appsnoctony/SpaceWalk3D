const DB='spacewalk-pwa-v1';
const request=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
export async function openStore(){
 const req=indexedDB.open(DB,2);
 req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('projects'))db.createObjectStore('projects',{keyPath:'id'});if(!db.objectStoreNames.contains('clips')){const clips=db.createObjectStore('clips',{keyPath:'id'});clips.createIndex('project','projectId');}if(!db.objectStoreNames.contains('models'))db.createObjectStore('models',{keyPath:'projectId'});};
 const db=await Promise.race([request(req),new Promise((_,reject)=>{req.onblocked=()=>reject(new Error("Cierra otras pestañas de SpaceWalk y vuelve a abrir la aplicación."));})]);db.onversionchange=()=>db.close();return db;
}
function transaction(db,stores,mode,fn){
 return new Promise((resolve,reject)=>{const tx=db.transaction(stores,mode);let result;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error||new Error('Almacenamiento cancelado'));tx.onerror=()=>reject(tx.error||new Error('Error de almacenamiento'));try{fn(tx,v=>result=v);}catch(e){tx.abort();reject(e);}});
}
export const getProjects=db=>transaction(db,['projects'],'readonly',(t,done)=>{const r=t.objectStore('projects').getAll();r.onsuccess=()=>done(r.result.sort((a,b)=>b.created-a.created));});
export const putProject=(db,p)=>transaction(db,['projects'],'readwrite',t=>t.objectStore('projects').put(p));
export const getClips=(db,id)=>transaction(db,['clips'],'readonly',(t,done)=>{const r=t.objectStore('clips').index('project').getAll(id);r.onsuccess=()=>done(r.result.sort((a,b)=>a.created-b.created));});
export const putClip=(db,c)=>transaction(db,['clips','projects'],'readwrite',t=>{const p=t.objectStore('projects').get(c.projectId);p.onsuccess=()=>{if(!p.result){t.abort();return;}t.objectStore('clips').put(c);};});
export const deleteClip=(db,id)=>transaction(db,['clips'],'readwrite',t=>t.objectStore('clips').delete(id));
export const deleteProject=(db,id)=>transaction(db,['projects','clips','models'],'readwrite',t=>{t.objectStore('projects').delete(id);t.objectStore('models').delete(id);const r=t.objectStore('clips').index('project').openKeyCursor(IDBKeyRange.only(id));r.onsuccess=()=>{const cursor=r.result;if(cursor){t.objectStore('clips').delete(cursor.primaryKey);cursor.continue();}};});
export function id(){return crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');}

export const putModel=(db,m)=>transaction(db,['models','projects'],'readwrite',t=>{const r=t.objectStore('projects').get(m.projectId);r.onsuccess=()=>{if(!r.result){t.abort();return;}t.objectStore('models').put(m);};});
export const getModel=(db,id)=>transaction(db,['models'],'readonly',(t,done)=>{const r=t.objectStore('models').get(id);r.onsuccess=()=>done(r.result);});
export const deleteModel=(db,id)=>transaction(db,['models'],'readwrite',t=>t.objectStore('models').delete(id));
