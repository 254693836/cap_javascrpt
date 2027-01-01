const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('課題一覧から全問題の明細と写真をまとめて保存する',async()=>{
  let controller,saved,error;let fail=false;
  const api={request:async url=>url==='/family/api/me'?{userID:'1',userGroup:'admin'}:{today:'2027-01-01'},problem:async id=>{if(fail&&id==='2')throw new Error('取得失敗');return {problemID:id,hasAnswer:id==='1'};},image:(id,kind)=>`/image/${id}/${kind}`};
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},api,function(){},{show(){}})}};
  const window={OfflineStore:{saveStudentList:async(...args)=>{saved=args;}},OfflineHomeSnapshot:{create:(data,user,selected)=>({home:data,selected})}};
  const sessionStorage={getItem:()=>JSON.stringify({owner:'1',userID:'2'})};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','List.controller.js'),'utf8'),{sap,window,sessionStorage});
  const values={'/rows':[{problemID:'1',userID:'A'},{problemID:'2',userID:'A'}],'/users':[{userID:'A',userName:'Aさん'}],'/categories2':[]};
  controller.model=()=>({getProperty:p=>values[p]});controller.busy=()=>{};controller.error=e=>{error=e;};
  await controller.onSaveOffline();assert.equal(saved[0].length,2);assert.equal(saved[1][0].data.userName,'Aさん');assert.deepEqual(Array.from(saved[1][0].images,image=>image.name),['問題写真','回答写真']);assert.equal(saved[1][1].images.length,1);assert.equal(saved[2].selected,'2');
  saved=undefined;fail=true;await controller.onSaveOffline();assert.match(error.message,/問題 2/);assert.equal(saved,undefined);
});

test('ステータス選択は編集値を保存後に次へ進み、失敗時は移動しない', async () => {
  let controller, calls=[], navigation=[], fail=false, error;
  const item={problemID:'0202000001',userID:'A',courseID:'02',categoryID:'02',categoryID2:'01',commTxt:'編集内容',status:'01'};
  const api={action:async(name,data)=>{calls.push({name,data});if(fail)throw new Error('保存失敗');},problem:async()=>({...item,status:'03',studyHistory:'-★'})};
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},api,function(){},{show:()=>{}})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','Detail.controller.js'),'utf8'),{sap});
  assert.equal(controller.formatCreateDate('2026-12-13'),'新規12/13日');
  assert.equal(controller.formatLastStudy('2026-12-14'),'復習12/14月');
  assert.equal(controller.formatCreateDate(null),'');
  assert.equal(controller.formatLastStudy('2026-02-30'),'');
  const model={getProperty:p=>p==='/item'?item:p==='/item/status'?item.status:p==='/item/problemID'?item.problemID:undefined,setProperty:(p,value)=>{if(p==='/item')Object.assign(item,value);}};
  controller.model=()=>model;controller.busy=()=>{};controller.error=e=>{error=e;};controller.router=()=>({navTo:(route,args)=>navigation.push({route,id:args.id})});
  const event={getSource:()=>({setPressed:()=>{},getBindingContext:()=>({getProperty:()=> '03'})})};
  controller.nextId='0202000002';controller.dirty=true;
  await controller.onStatus(event);
  assert.equal(calls[0].name,'updateProblem');assert.equal(calls[0].data.userID,'A');assert.equal(calls[0].data.commTxt,'編集内容');assert.equal(calls[0].data.status,'03');assert.equal(navigation[0].id,'0202000002');assert.equal(controller.dirty,false);
  fail=true;controller.dirty=true;await controller.onStatus(event);
  assert.equal(navigation.length,1);assert.equal(error.message,'保存失敗');assert.equal(controller.dirty,true);
  fail=false;controller.nextId=undefined;await controller.onStatus(event);
  assert.equal(navigation.length,1);assert.equal(item.studyHistory,'-★');
});

test('科目・分類・分類2を同じ折り返し領域の順番にまとめる', () => {
  let controller;
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},{},function(){},{})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','Detail.controller.js'),'utf8'),{sap});
  const data={users:[{userID:'A',userName:'Aさん'}],courses:[{courseID:'01',courseName:'国語'}],categories:[{categoryID:'02',categoryName:'読解'}],categories2:[{categoryID2:'01',categoryName:'学校'}]};
  controller.model=()=>({getProperty:p=>data[p.slice(1)],setProperty:(p,v)=>{data[p.slice(1)]=v;}});
  controller.syncChoices();
  assert.equal(data.choices.map(x=>x.kind).join(','),'user,course,category,category2');
  assert.equal(data.choices.map(x=>x.label).join(','),'Aさん,国語,読解,学校');
});

test('更新ボタンは編集内容のみ保存し、画面にとどまる', async () => {
  let controller, fail=false, error, navigation=0, saved;
  const item={problemID:'0202000001',userID:'A',courseID:'02',categoryID:'02',categoryID2:'01',commTxt:'変更',status:'02',reviewCnt:3};
  const api={action:async (name,data)=>{saved={name,data};if(fail)throw new Error('保存失敗');},problem:async()=>({...item,studyHistory:'-▲'})};
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},api,function(){},{show:()=>{}})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','Detail.controller.js'),'utf8'),{sap});
  const model={getProperty:p=>p==='/item'?item:undefined,setProperty:(p,value)=>{if(p==='/item')Object.assign(item,value);}};
  controller.model=()=>model;controller.busy=()=>{};controller.error=e=>{error=e;};controller.router=()=>({navTo:()=>navigation++});controller.dirty=true;
  await controller.onUpdate();
  assert.equal(saved.name,'updateProblemDetails');assert.equal(saved.data.commTxt,'変更');assert.equal('status' in saved.data,false);assert.equal(item.reviewCnt,3);assert.equal(navigation,0);assert.equal(controller.dirty,false);
  fail=true;controller.dirty=true;await controller.onUpdate();
  assert.equal(error.message,'保存失敗');assert.equal(controller.dirty,true);assert.equal(navigation,0);
  const view=fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','view','Detail.view.xml'),'utf8');
  assert.ok(view.indexOf('press=".onStatus"')<view.indexOf('press=".onUpdate"'));
  assert.ok(view.indexOf('press=".onNext"')<view.indexOf('press=".onUpdate"'));
});

test('明細を開いても復習回数を増やさず、新規ステータスをボタンに表示しない', async () => {
  let controller, calls=0;
  const item={problemID:'0202000001',courseID:'02',categoryID:'02',reviewCnt:5,hasAnswer:false};
  const api={problem:async()=>({...item}),users:async()=>[],courses:async()=>[],statuses:async()=>[{statusID:'01',statusName:'新規'},{statusID:'02',statusName:'復習中'},{statusID:'03',statusName:'理解済み'}],categories2:async()=>[],categories:async()=>[],image:()=>'/image',action:async()=>{calls++;}};
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},api,function(){},{})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','Detail.controller.js'),'utf8'),{sap});
  const data={};controller.model=()=>({getProperty:p=>data[p],setProperty:(p,v)=>{data[p]=v;}});controller.busy=()=>{};controller.error=e=>{throw e;};controller.getOwnerComponent=()=>({getModel:()=>({getProperty:()=>['0202000001']})});
  await controller.load({getParameter:()=>({id:'0202000001'})});
  assert.equal(calls,0);assert.equal(data['/item'].reviewCnt,5);assert.equal(data['/statuses'].map(x=>x.statusID).join(','),'02,03');
});
