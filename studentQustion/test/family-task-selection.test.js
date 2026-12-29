const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('管理者がマスタ管理を開くと新規登録を表示する',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../app/family/master.js'),'utf8');
  const startup=source.slice(source.lastIndexOf('currentUser().then('));const calls=[];
  const context={currentUser:async()=>({userGroup:'admin'}),loadLookups:async()=>calls.push('lookups'),setupFilters:()=>calls.push('filters'),loadList:async()=>calls.push('list'),showDetail:row=>calls.push(row===null?'create':'detail'),message:error=>{throw error;}};
  await vm.runInNewContext(startup,context);assert.deepEqual(calls,['lookups','filters','list','create']);
});

test('タスク一覧で複数選択し、ページ更新で選択を解除する',async()=>{
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.classList={toggle(){}};}
    appendChild(child){this.children.push(child);return child;}
    replaceChildren(...children){this.children=children;}
    addEventListener(name,handler){this.events[name]=handler;}
    setAttribute(name,value){this[name]=value;}
  }
  const elements=Object.fromEntries(['listTitle','count','tableHead','records','empty','pageInfo','previous','next','deleteSelectedTasks'].map(id=>[id,new Element(id)]));
  const rows=[{taskID:1,taskName:'過去の予定'},{taskID:2,taskName:'別の予定'}];
  const source=fs.readFileSync(path.join(__dirname,'../app/family/master.js'),'utf8');
  const load=source.slice(source.indexOf('async function loadList(){'),source.indexOf("\n$('tabs').addEventListener"));
  const context={document:{createElement:tag=>new Element(tag)},$:id=>elements[id],text:(tag,value,cls)=>Object.assign(new Element(tag),{textContent:value,className:cls}),api:async()=>({rows,total:2}),URLSearchParams,loadSequence:0,kind:'tasks',query:{},pageSize:25,offset:0,total:0,users:[],defs:{tasks:{title:'タスク',name:'taskName',columns:[['taskID','タスクID']]}},selectedTaskIDs:new Set(),showDetail(){},message(){}};
  await vm.runInNewContext(load+'\nloadList()',context);
  const all=elements.tableHead.children[0].children[0].children[0],checks=elements.records.children.map(row=>row.children[0].children[0]);
  checks[0].checked=true;checks[0].events.change();assert.equal(context.selectedTaskIDs.size,1);assert.equal(all.indeterminate,true);assert.equal(elements.deleteSelectedTasks.disabled,false);
  all.checked=true;all.events.change();assert.equal(context.selectedTaskIDs.size,2);assert.ok(checks.every(check=>check.checked));
  await context.loadList();assert.equal(context.selectedTaskIDs.size,0);assert.equal(elements.deleteSelectedTasks.disabled,true);
});
