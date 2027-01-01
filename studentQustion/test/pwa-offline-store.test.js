const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('一覧と明細・写真を端末に保存し、取得失敗時は以前の明細を保持する',async()=>{
  const records=new Map(),cached=[],fetched=[];let failImage=false,created=false;
  const db={createObjectStore(){},close(){},transaction(){
    let pending=0;const tx={objectStore(){return {
      put(value){return request(()=>{records.set(value.key,value);return value.key;});},
      get(key){return request(()=>records.get(key));},
      getAllKeys(){return request(()=>[...records.keys()]);},
      getAll(){return request(()=>[...records.values()]);},
      delete(key){return request(()=>records.delete(key));}
    };}};
    function request(action){const req={};pending++;setImmediate(()=>{try{req.result=action();req.onsuccess?.();if(--pending===0)tx.oncomplete?.();}catch(error){req.error=error;req.onerror?.();}});return req;}
    return tx;
  }};
  const indexedDB={open(){const req={};setImmediate(()=>{req.result=db;if(!created){created=true;req.onupgradeneeded?.();}req.onsuccess?.();});return req;}};
  const caches={open:async name=>({addAll:async files=>cached.push({name,files:Array.from(files)})})};
  const navigator={serviceWorker:{register:async()=>({update:async()=>{},installing:null,waiting:null}),ready:Promise.resolve()}};
  const window={isSecureContext:true,indexedDB,caches},location={origin:'https://home.test'};
  const fetch=async url=>{fetched.push(url);return failImage?{ok:false}:{ok:true,blob:async()=>new Blob(['image'],{type:'image/png'})};};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/pwa/offline-store.js'),'utf8'),{window,indexedDB,caches,navigator,location,URL,fetch,Promise,Date,setTimeout,clearTimeout});
  await window.OfflineStore.saveList({scope:'父',tasks:[{taskName:'予定'}],problems:[]});
  await window.OfflineStore.saveDetail('problem','123',{problemID:'123',commTxt:'説明'},[{name:'問題写真',url:'/api/problems/123/image/problem'}]);
  await window.OfflineStore.saveDetail('task','7',{taskID:7,taskName:'予約'},[]);
  let saved=await window.OfflineStore.list();assert.equal(saved.length,3);const problem=saved.find(row=>row.key==='problem:123');assert.equal(await problem.images[0].blob.text(),'image');assert.equal(fetched[0],'https://home.test/api/problems/123/image/problem');
  assert.ok(cached.every(entry=>entry.name==='family-offline-v25'&&entry.files.includes('/pwa/offline.html')));
  failImage=true;await assert.rejects(window.OfflineStore.saveDetail('problem','123',{commTxt:'変更後'},[{name:'問題写真',url:'/api/problems/123/image/problem'}]),/取得できません/);
  saved=await window.OfflineStore.list();assert.equal(saved.find(row=>row.key==='problem:123').data.commTxt,'説明');
  const home={scope:'父',home:{today:'2027-01-01'}};
  await assert.rejects(window.OfflineStore.saveStudentList([{problemID:'123'}],[{data:{problemID:'123',commTxt:'新しい説明'},images:[{name:'問題写真',url:'/api/problems/123/image/problem'}]}],home),/問題 123/);
  saved=await window.OfflineStore.list();assert.equal(saved.find(row=>row.key==='problem:123').data.commTxt,'説明');assert.equal(saved.some(row=>row.key==='studentList'),false);
  failImage=false;
  await window.OfflineStore.saveStudentList([{problemID:'123'}],[{data:{problemID:'123',commTxt:'新しい説明'},images:[{name:'問題写真',url:'/api/problems/123/image/problem'}]}],home);
  saved=await window.OfflineStore.list();assert.equal(saved.find(row=>row.key==='problem:123').data.commTxt,'新しい説明');assert.equal(saved.find(row=>row.key==='studentList').data.problems[0].problemID,'123');assert.equal(saved.find(row=>row.key==='list').data.home.today,'2027-01-01');assert.ok(saved.some(row=>row.key==='task:7'));
  await window.OfflineStore.saveStudentList([{problemID:'456'}],[{data:{problemID:'456'},images:[]}],home);
  saved=await window.OfflineStore.list();assert.equal(saved.some(row=>row.key==='problem:123'),false);assert.ok(saved.some(row=>row.key==='problem:456'));assert.ok(saved.some(row=>row.key==='task:7'));
  await assert.rejects(window.OfflineStore.saveDetail('task','8',{},[{name:'写真',url:'https://other.test/photo'}]),/不正/);
  await window.OfflineStore.saveDetail('problem','789',{problemID:'789'},[]);
  await window.OfflineStore.remove('studentList');
  saved=await window.OfflineStore.list();assert.equal(saved.some(row=>row.key==='studentList'||row.key==='problem:456'||row.key==='problem:789'||row.key==='list'),false);assert.ok(saved.some(row=>row.key==='task:7'));
  await window.OfflineStore.remove('task:7');assert.equal((await window.OfflineStore.list()).length,0);
});
