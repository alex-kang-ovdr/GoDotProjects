// Original listing images stay in this browser, independently of JSON report snapshots.
let database;
const memory=new Map();
async function db(){
 if(database)return database;
 database=await new Promise((resolve,reject)=>{
  const q=indexedDB.open('releasegate-listing-assets',1);
  q.onupgradeneeded=()=>q.result.createObjectStore('assets');
  q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
  q.onblocked=()=>reject(new Error('이미지 저장소를 열 수 없습니다. 다른 탭을 닫고 다시 시도하세요.'));
 });return database;
}
export async function putListingAsset(hash,blob){
 if(!/^[a-f0-9]{64}$/.test(hash)||!(blob instanceof Blob))throw new Error('유효한 원본 파일과 SHA-256이 필요합니다.');
 try{const d=await db();await new Promise((resolve,reject)=>{const t=d.transaction('assets','readwrite');t.objectStore('assets').put(blob,hash);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});memory.delete(hash);return {persistent:true};}
 catch(error){memory.set(hash,blob);return {persistent:false,error:error?.message||'브라우저 저장 공간을 확인하세요.'};}
}
export async function getListingAsset(hash){
 if(memory.has(hash))return memory.get(hash);
 try{const d=await db();return await new Promise((resolve,reject)=>{const q=d.transaction('assets','readonly').objectStore('assets').get(hash);q.onsuccess=()=>resolve(q.result||null);q.onerror=()=>reject(q.error);});}catch{return null;}
}
export async function getListingAssetBytes(asset){const blob=await getListingAsset(asset.sha256);return blob?new Uint8Array(await blob.arrayBuffer()):null;}
