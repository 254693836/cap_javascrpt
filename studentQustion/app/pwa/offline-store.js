'use strict';
(function(global){
  const DB='family-pwa-offline',STORE='records',CACHE='family-offline-v25';
  function open(){return new Promise((resolve,reject)=>{const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'key'});request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};request.onerror=()=>reject(request.error||new Error('端末の保存領域を開けません。'));request.onblocked=()=>reject(new Error('別の画面を閉じてから再度お試しください。'));});}
  async function transaction(mode,operation){const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,mode),request=operation(tx.objectStore(STORE));let result;request.onsuccess=()=>{result=request.result;};request.onerror=()=>reject(request.error);tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error||new Error('端末に保存できません。'));tx.onabort=()=>reject(tx.error||new Error('保存が中断されました。'));});}finally{db.close();}}
  async function prepare(){
    if(!global.isSecureContext||!('serviceWorker' in navigator)||!('caches' in global)||!('indexedDB' in global))throw new Error('HTTPSで開き、オフライン保存に対応したブラウザーをご利用ください。');
    const registration=await navigator.serviceWorker.register('/service-worker.js',{scope:'/'});await registration.update();
    const pending=registration.installing||registration.waiting;
    if(pending&&pending.state!=='activated')await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('オフライン画面の準備がタイムアウトしました。')),15000);const change=()=>{if(pending.state==='activated'){clearTimeout(timer);resolve();}else if(pending.state==='redundant'){clearTimeout(timer);reject(new Error('オフライン画面を準備できませんでした。'));}};pending.addEventListener('statechange',change);change();});
    await navigator.serviceWorker.ready;const cache=await caches.open(CACHE);await cache.addAll(['/pwa/offline.html','/pwa/offline-store.js','/pwa/offline-view.js']);
  }
  async function saveList(data){await prepare();await transaction('readwrite',store=>store.put({key:'list',kind:'list',savedAt:new Date().toISOString(),data}));}
  async function getImages(images){
    const saved=[];
    for(const image of images){const url=new URL(image.url,location.origin);if(url.origin!==location.origin)throw new Error('写真の保存先が不正です。');const response=await fetch(url.href,{cache:'no-store',credentials:'same-origin'});if(!response.ok)throw new Error(image.name+'を取得できませんでした。');const blob=await response.blob();if(!['image/jpeg','image/png'].includes(blob.type))throw new Error(image.name+'の形式が不正です。');saved.push({name:image.name,blob});}
    return saved;
  }
  async function saveStudentList(rows,details,home){
    if(!Array.isArray(rows)||!Array.isArray(details)||rows.length!==details.length||!home?.home)throw new Error('保存対象が不正です。');
    await prepare();const savedAt=new Date().toISOString(),records=[];
    for(let i=0;i<details.length;i++){
      const detail=details[i],id=rows[i].problemID;
      if(!id||detail.data.problemID!==id)throw new Error('問題の保存対象が不正です。');
      try{records.push({key:'problem:'+id,kind:'problem',savedAt,data:detail.data,images:await getImages(detail.images)});}
      catch(error){throw new Error('問題 '+id+'：'+error.message);}
    }
    const db=await open();
    try{await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),request=store.getAllKeys();
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('端末に保存できません。'));tx.onabort=()=>reject(tx.error||new Error('保存が中断されました。'));
      request.onsuccess=()=>{try{
        for(const key of request.result||[])if(typeof key==='string'&&(key==='list'||key==='studentList'||key.startsWith('problem:')))store.delete(key);
        for(const record of records)store.put(record);
        store.put({key:'list',kind:'list',savedAt,data:home});
        store.put({key:'studentList',kind:'studentList',savedAt,data:{problems:rows}});
      }catch(error){tx.abort();reject(error);}};
    });}finally{db.close();}
  }
  async function saveDetail(kind,id,data,images=[]){
    if(!['task','problem'].includes(kind)||!id)throw new Error('保存対象が不正です。');
    await prepare();const savedImages=await getImages(images);
    await transaction('readwrite',store=>store.put({key:kind+':'+id,kind,savedAt:new Date().toISOString(),data,images:savedImages}));
  }
  async function removeStudentList(){
    const db=await open();
    try{await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),request=store.getAllKeys();
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('保存データを削除できません。'));tx.onabort=()=>reject(tx.error||new Error('削除が中断されました。'));
      request.onsuccess=()=>{try{for(const key of request.result||[])if(typeof key==='string'&&(key==='list'||key==='studentList'||key.startsWith('problem:')))store.delete(key);}catch(error){tx.abort();reject(error);}};
    });}finally{db.close();}
  }
  global.OfflineStore={saveList,saveStudentList,saveDetail,hasHome:async()=>!!(await transaction('readonly',store=>store.get('list'))),list:()=>transaction('readonly',store=>store.getAll()),remove:key=>key==='studentList'?removeStudentList():transaction('readwrite',store=>store.delete(key))};
})(window);
