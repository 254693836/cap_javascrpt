const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('Service Workerは共通画面だけをキャッシュし、個人データのAPIをキャッシュしない',async()=>{
  const events={},stored=[],cache={addAll:async urls=>stored.push(...urls)};
  const caches={open:async()=>cache,keys:async()=>[],match:async url=>url==='/pwa/offline.html'?'offline page':undefined,delete:async()=>true};
  const self={location:{origin:'https://example.test'},clients:{claim:async()=>{}},skipWaiting:async()=>{},addEventListener:(name,fn)=>events[name]=fn};
  const fetch=async()=>{throw new Error('offline');};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/pwa/service-worker.js'),'utf8'),{self,caches,fetch,URL,Response,Promise,AbortController,setTimeout,clearTimeout});
  let pending;events.install({waitUntil:value=>pending=value});await pending;assert.deepEqual(stored,['/pwa/offline.html','/pwa/offline-store.js','/pwa/offline-view.js']);
  let response;events.fetch({request:{method:'GET',mode:'navigate',url:'https://example.test/family/'},respondWith:value=>response=value});assert.equal(await response,'offline page');
  response=undefined;events.fetch({request:{method:'GET',mode:'navigate',url:'https://example.test/student/'},respondWith:value=>response=value});assert.equal(await response,'offline page');
  let intercepted=false;events.fetch({request:{method:'GET',mode:'cors',url:'https://example.test/family/api/home'},respondWith:()=>intercepted=true});assert.equal(intercepted,false);
  events.fetch({request:{method:'POST',mode:'cors',url:'https://example.test/api/problems'},respondWith:()=>intercepted=true});assert.equal(intercepted,false);
});

test('サーバーへの接続が長時間応答しない場合も保存画面を表示する',async()=>{
  const events={},cache={match:async()=> 'cached script'},caches={match:async()=> 'offline page',open:async()=>cache};let aborted=false,fetches=0;
  class Controller{constructor(){this.signal={};}abort(){aborted=true;}}
  const self={location:{origin:'https://example.test'},addEventListener:(name,fn)=>events[name]=fn};
  const fetch=()=>{fetches++;return new Promise(()=>{});};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/pwa/service-worker.js'),'utf8'),{self,caches,fetch,URL,Response,Promise,AbortController:Controller,setTimeout:fn=>{queueMicrotask(fn);return 1;},clearTimeout(){}});
  let response;events.fetch({request:{method:'GET',mode:'navigate',url:'https://example.test/family/'},respondWith:value=>response=value});assert.equal(await response,'offline page');assert.equal(aborted,true);
  response=undefined;events.fetch({request:{method:'GET',mode:'same-origin',url:'https://example.test/pwa/offline-view.js'},respondWith:value=>response=value});assert.equal(await response,'cached script');assert.equal(fetches,1);
});

test('端末がオフラインの場合はネットワークを待たず保存画面を表示する',async()=>{
  const events={},caches={match:async()=> 'offline page'};let fetches=0;
  const self={navigator:{onLine:false},location:{origin:'https://example.test'},addEventListener:(name,fn)=>events[name]=fn};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/pwa/service-worker.js'),'utf8'),{self,caches,fetch:()=>{fetches++;},URL,Response,Promise,AbortController,setTimeout,clearTimeout});
  let response;events.fetch({request:{method:'GET',mode:'navigate',url:'https://example.test/student/'},respondWith:value=>response=value});assert.equal(await response,'offline page');assert.equal(fetches,0);
});
