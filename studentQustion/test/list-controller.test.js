const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('一覧の初期条件とクリア後は復習回数を絞り込まない', async () => {
  let controller, initial, query;
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},{collection:async(_entity,params)=>{query=params;return[];},quote:x=>"'"+x+"'"},function(data){initial=data;})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','List.controller.js'),'utf8'),{sap});
  controller.getView=()=>({setModel:()=>{}});controller.router=()=>({getRoute:()=>({attachPatternMatched:()=>{}})});
  controller.onInit();
  assert.equal(initial.filter.reviewCnt,'');assert.equal(initial.filter.operator,'le');assert.equal('studyHistory' in initial.filter,false);
  controller.model=()=>({getProperty:()=>initial.filter,setProperty:()=>{}});
  await controller.search();assert.match(query.$filter,/^reviewStandardDate le \d{4}-\d{2}-\d{2}$/);assert.equal(initial.filter.recommended,true);assert.equal(initial.filter.sort,'reviewStandardDate');assert.equal(initial.filter.descending,true);assert.equal(query.$orderby,'reviewStandardDate desc,problemID');
  controller.model=()=>({setProperty:(key,value)=>{if(key==='/filter')initial.filter=value;},getProperty:()=>initial.filter});
  controller.onCourse=async()=>{};controller.onSearch=async()=>{await controller.search();};
  await controller.onClear();
  assert.equal(initial.filter.reviewCnt,'');assert.equal(initial.filter.userID,'');assert.equal(initial.filter.courseID,'');assert.equal(initial.filter.categoryID,'');assert.equal(initial.filter.categoryID2,'');assert.equal(initial.filter.commTxt,'');assert.equal(initial.filter.status,'');for(const field of ['createDateFrom','createDateTo','lastStudyFrom','lastStudyTo'])assert.equal(initial.filter[field],'');assert.equal(query.$filter,undefined);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  assert.equal(controller.formatElapsedDays(today),'0日');assert.equal(controller.formatElapsedDays(null),'—');assert.equal(controller.formatElapsedDays('2026-02-30'),'—');
});
test('日付の開始・終了を含む範囲検索と入力エラー',async()=>{
  let controller,query,calls=0;
  const api={collection:async(_entity,params)=>{query=params;calls++;return[];},quote:value=>"'"+value+"'"};
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},api,function(){})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','List.controller.js'),'utf8'),{sap});
  const filter={userID:'',courseID:'',categoryID:'',categoryID2:'',status:'',commTxt:'',reviewCnt:'',sort:'courseName',createDateFrom:'2026-01-01',createDateTo:'2026-01-31',lastStudyFrom:'2026-02-01',lastStudyTo:'2026-02-28'};
  controller.model=()=>({getProperty:()=>filter,setProperty:()=>{}});
  await controller.search();assert.equal(query.$filter,'createDate ge 2026-01-01 and createDate le 2026-01-31 and lastStudy ge 2026-02-01 and lastStudy le 2026-02-28');
  filter.createDateFrom='';filter.lastStudyTo='';await controller.search();assert.equal(query.$filter,'createDate le 2026-01-31 and lastStudy ge 2026-02-01');
  filter.createDateFrom='2026-02-01';await assert.rejects(controller.search(),/開始日/);assert.equal(calls,2);
  filter.createDateFrom='2026-02-30';await assert.rejects(controller.search(),/正しく/);assert.equal(calls,2);
});
test('ユーザーのデフォルトは初回に適用し、クリア後に戻っても復元しない', async () => {
  let controller;
  const api={users:async()=>[{userID:'A',userName:'Aさん',defalut:'X'},{userID:'B',userName:'Bさん'}],courses:async()=>[],statuses:async()=>[],categories2:async()=>[]};
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},api,function(){})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','List.controller.js'),'utf8'),{sap});
  const values={};controller.model=()=>({setProperty:(key,value)=>{values[key]=value;},setSizeLimit:()=>{}});controller.defaultUserApplied=false;controller.busy=()=>{};controller.loadCategories=async()=>{};controller.search=async()=>{};controller.error=e=>{throw e;};
  await controller.load();assert.equal(values['/filter/userID'],'A');assert.equal(values['/users'].length,2);assert.equal(values['/users'].some(user=>user.userID===''),false);
  values['/filter/userID']='';await controller.load();assert.equal(values['/filter/userID'],'');
  let pressed=false, searches=0;
  controller.onSearch=async()=>{searches++;};
  await controller.onUser({getSource:()=>({setPressed:value=>{pressed=value;},getBindingContext:()=>({getProperty:()=> 'B'})})});
  assert.equal(values['/filter/userID'],'B');assert.equal(pressed,true);
  assert.equal(searches,1);
});
