const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('残日数は昇順で同じ日を元の順序に保ち、日付なしを最後にする',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../app/family/home.js'),'utf8');
  const functions=source.slice(source.indexOf('function taskDateInfo('),source.indexOf('\nfunction reservationRange('));
  const sort=vm.runInNewContext(functions+'\nsortTasksByRemaining',{Date,Number,Math});
  const rows=[{id:1,fromdate:'2026-12-29'},{id:2,fromdate:null},{id:3,fromdate:'2026-12-25'},{id:4,fromdate:'2026-12-25'},{id:5,fromdate:'2026-12-28'}];
  assert.deepEqual(Array.from(sort(rows,'2026-12-28'),row=>row.id),[3,4,5,1,2]);
});

test('固定タスクの最新履歴を日・週・月・日数の周期で判定する',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../app/family/home.js'),'utf8');
  const fn=vm.runInNewContext('('+source.slice(source.indexOf('function fixedTaskStatus('),source.indexOf('\nfunction fixedTaskVisible('))+')',{Date,Number});
  const h=changeDate=>({changeDate,status:'over'}),today='2026-12-28';
  assert.equal(fn({cycleType:'daily'},h(today),today),'over');assert.equal(fn({cycleType:'daily'},h('2026-12-27'),today),'new');
  assert.equal(fn({cycleType:'week'},h('2026-12-28'),today),'over');assert.equal(fn({cycleType:'week'},h('2026-12-27'),today),'new');
  assert.equal(fn({cycleType:'month'},h('2026-12-01'),today),'over');assert.equal(fn({cycleType:'month'},h('2026-11-30'),today),'new');
  assert.equal(fn({cycleType:'days',cycleValue:'3'},h('2026-12-25'),today),'over');assert.equal(fn({cycleType:'days',cycleValue:'3'},h('2026-12-24'),today),'new');
  assert.equal(fn({cycleType:'daily'},h('2026-12-29'),today),'new');assert.equal(fn({cycleType:'daily'},null,today),'new');
});
test('固定タスクは周期ごとの期限と未完了の過去予定で表示を判定する',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../app/family/home.js'),'utf8');
  const functions=source.slice(source.indexOf('function fixedTaskStatus('),source.indexOf('\nfunction makeFixedTaskItem('));
  const visible=vm.runInNewContext(functions+'\nfixedTaskVisible',{Date,Number});const today='2026-12-28';
  const task=(cycleType,fromdate,cycleValue)=>({cycleType,fromdate,cycleValue});
  assert.equal(visible(task('daily','2026-12-29'),null,today),true);assert.equal(visible(task('daily','2026-12-30'),null,today),false);
  assert.equal(visible(task('week','2027-01-10'),null,today),true);assert.equal(visible(task('week','2027-01-11'),null,today),false);
  assert.equal(visible(task('week','2027-01-03'),null,'2026-12-27'),true);assert.equal(visible(task('week','2027-01-04'),null,'2026-12-27'),false);
  assert.equal(visible(task('month','2027-01-31'),null,today),true);assert.equal(visible(task('month','2027-02-01'),null,today),false);
  assert.equal(visible(task('month','2028-02-29'),null,'2028-01-05'),true);assert.equal(visible(task('month','2028-03-01'),null,'2028-01-05'),false);
  assert.equal(visible(task('month','2027-02-28'),null,'2027-01-05'),true);assert.equal(visible(task('month','2027-03-01'),null,'2027-01-05'),false);
  assert.equal(visible(task('days','2026-12-31','3'),null,today),true);assert.equal(visible(task('days','2027-01-01','3'),null,today),false);
  assert.equal(visible(task('daily','2026-12-27'),null,today),true);assert.equal(visible(task('daily','2026-12-27'),{changeDate:today,status:'over'},today),false);
  assert.equal(visible(task('daily',null),null,today),true);
  assert.equal(visible({...task('daily','2026-12-28'),todate:'2026-12-28'},null,today),true);
  assert.equal(visible({...task('daily','2026-12-27'),todate:'2026-12-27'},null,today),false);
});
test('固定タスクの完了時に次の日付を周期ごとに計算する',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../srv/family.js'),'utf8').replace(/\r\n/g,'\n');
  const fn=vm.runInNewContext('('+source.slice(source.indexOf('function nextFixedDate('),source.indexOf('\n\nasync function initialize'))+')',{Date,Number,validDate:value=>/^\d{4}-\d{2}-\d{2}$/.test(value||''),problem:message=>{throw new Error(message);}});
  assert.equal(fn({cycleType:'daily',fromdate:'2026-12-31'},'2026-12-28').date,'2026-12-29');
  assert.equal(fn({cycleType:'daily',fromdate:'2026-12-01'},'2026-12-28').date,'2026-12-29');
  assert.equal(fn({cycleType:'daily'},'2026-12-28').date,'2026-12-29');
  assert.equal(fn({cycleType:'week',cycleValue:'日'},'2026-12-28').date,'2027-01-10');
  assert.equal(fn({cycleType:'week',cycleValue:'月'},'2026-12-27').date,'2026-12-28');
  assert.equal(fn({cycleType:'month',cycleValue:'15'},'2026-12-28').date,'2027-01-15');
  assert.equal(fn({cycleType:'days',cycleValue:'3'},'2026-12-30').date,'2027-01-02');
  const clamped=fn({cycleType:'month',cycleValue:'31'},'2027-01-15');assert.equal(clamped.date,'2027-02-28');assert.match(clamped.warning,/月末/);
  assert.equal(fn({cycleType:'month',cycleValue:'31'},'2028-01-15').date,'2028-02-29');
});
test('当日タスクを種類と履歴から集めタスクIDの重複を除く',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../app/family/home.js'),'utf8');
  const fn=vm.runInNewContext('('+source.slice(source.indexOf('function todayTasks('),source.indexOf('\nfunction renderTodayTasks('))+')',{Set});
  const today='2026-12-28',rows=[{taskID:1,taskType:'important',fromdate:today},{taskID:2,taskType:'once',fromdate:today},{taskID:3,taskType:'once',fromdate:'2026-12-27'},{taskID:4,taskType:'loop',fromdate:'2026-12-27'},{taskID:5,taskType:'loop',fromdate:'2027-01-04'},{taskID:6,taskType:'loop',fromdate:'2027-01-04'},{taskID:4,taskType:'loop',fromdate:today}];
  const history=[{taskID:4,changeDate:today},{taskID:5,changeDate:today},{taskID:6,changeDate:'2026-12-27'}];
  assert.deepEqual(Array.from(fn(rows,history,today),row=>row.taskID),[1,2,4,5]);
  assert.equal(fn([{taskID:7,taskType:'loop',fromdate:'2026-12-20',todate:'2026-12-27'}],[{taskID:7,changeDate:today}],today).length,0);
  assert.equal(fn([{taskID:7,taskType:'loop',fromdate:'2026-12-20',todate:today}],[],today).length,1);
});

test('重要・臨時予約を2行で表示し、完了操作を反映する',async()=>{
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.events={};const classes=new Set();this.classList={add:name=>classes.add(name),contains:name=>classes.has(name),toggle(){},remove(){}};this.textContent='';}
    appendChild(child){this.children.push(child);return child;}
    replaceChildren(...children){this.children=children;}
    addEventListener(name,handler){this.events[name]=handler;}
    setAttribute(name,value){this[name]=value;}
  }
  const ids=['login','home','navigation','homeTitle','homeUserFilterLabel','homeUserFilter','topLinks','bottomLinks','tiles','loginForm','logout','addTask','cancelTask','taskName','taskForm','saveOffline','viewOffline','offlineSaveStatus'];
  const elements=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
  const document={getElementById:id=>elements[id],createElement:tag=>new Element(tag),title:''};
  const tasks=[
    {taskID:1,userID:'1',userName:'父',taskName:'運転免許証',taskType:'important',fromdate:'2026-12-31',startTime:'11:30:00'},
    {taskID:2,userID:'2',userName:'母',taskName:'予約',taskType:'once',fromdate:'2026-12-27',startTime:'09:00',status:'new'},
    {taskID:3,userName:'父',taskName:'完了済み',taskType:'once',fromdate:'2026-12-23',startTime:null,status:'over'},
    {taskID:4,userName:'父',taskName:'期限外',taskType:'once',fromdate:'2027-01-08',status:'new'},
    {taskID:5,userName:'父',taskName:'日付なし',taskType:'once',fromdate:null,status:'new'},
    {taskID:6,userID:'1',userName:'子1',taskName:'宿題',taskType:'loop',cycleType:'daily',fromdate:'2026-12-28',startTime:'11:30:00',status:'doing'}
  ];
  for(const task of tasks)task.photoPath=`task/${task.taskID}-photo.jpg`;
  const types=[{code:'important',name:'重要',sortid:1,beforeDays:50,afterDays:300},{code:'once',name:'一時',sortid:2,beforeDays:5,afterDays:10},{code:'loop',name:'固定',sortid:3,beforeDays:0,afterDays:30}],statuses=['new','doing','over'].map(code=>({code,name:code})),fixedHistory=[];
  const calls=[],api=async(url,options)=>{
    if(url==='/setup-status')return {setupRequired:false};if(url==='/me')return {userID:'1',userName:'父',userGroup:'admin'};
    if(url.startsWith('/offline-snapshot'))return {scope:url.includes('userID=2')?'母':'すべて',tasks:[],problems:[],studentMappingMissing:false};
    if(url==='/home'||url.startsWith('/home?userID=')){const selected=url.includes('?')?decodeURIComponent(url.split('=')[1]):'';return {today:'2026-12-28',links:[{displayLevel:'top',linkType:'web',linkName:'学生',linkTarget:'/student/'},{displayLevel:'top',linkType:'openweb',linkName:'Google',linkTarget:'https://www.google.com/'},{displayLevel:'top',linkType:'file',linkName:'旧ファイル',linkTarget:'\\old.xlsx'}],counts:[],tiles:[{tileID:2,tileName:'重要一覧'},{tileID:3,tileName:'臨時予約'},{tileID:5,tileName:'固定タスク'},{tileID:6,tileName:'当日タスク'}],tasks:selected?tasks.filter(task=>task.userID===selected):tasks,types,statuses,cycles:[{code:'daily',name:'毎日'}],fixedHistory,users:[{userID:'1',userName:'父'},{userID:'2',userName:'母'}]};}
    if(url==='/tasks/6/fixed-status'){const {status}=JSON.parse(options.body);fixedHistory.splice(0,fixedHistory.length,{taskID:6,changeDate:'2026-12-28',status});return {status};}
    if(url==='/task-master/types'){const data=JSON.parse(options.body);Object.assign(types.find(t=>t.code===data.code),data);return {ok:true};}
    if(url==='/tasks/2/status'){const {status}=JSON.parse(options.body);calls.push({url,method:options.method,status});tasks[1].status=status;return {status};}
    if(url==='/tasks/1/status'){const {status}=JSON.parse(options.body);calls.push({url,method:options.method,status});tasks[0].status=status;return {status};}
    throw new Error('unexpected '+url);
  };
  const text=(tag,value,cls)=>{const element=new Element(tag);element.textContent=String(value??'');element.className=cls;return element;};
  const saved=new Map(),localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
  const offlineSnapshots=[],windowEvents={},window={addEventListener:(name,fn)=>{windowEvents[name]=fn;},OfflineStore:{saveList:async data=>offlineSnapshots.push(data),hasHome:async()=>offlineSnapshots.length>0}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/family/home.js'),'utf8'),{window,document,api,text,localStorage,dateToday:()=> '2026-12-28',message:()=>{},setInterval:()=>0,setTimeout,clearTimeout,Date,Intl,encodeURIComponent});
  await new Promise(resolve=>setImmediate(resolve));
  const descendants=node=>[node,...node.children.flatMap(descendants)];
  assert.equal(descendants(elements.tiles).filter(node=>node.tag==='img').length,0);
  assert.equal(elements.topLinks.children.length,2);assert.equal(elements.topLinks.children[0].href,'/student/');assert.equal(elements.topLinks.children[0].target,undefined);assert.equal(elements.topLinks.children[1].href,'https://www.google.com/');assert.equal(elements.topLinks.children[1].target,'_blank');assert.equal(elements.topLinks.children[1].rel,'noopener noreferrer');
  const [important,once]=elements.tiles.children;
  const importantItem=important.children[1].children[0];assert.equal(importantItem.children[0].children[0].textContent,'父：運転免許証');assert.equal(importantItem.children[0].children[1].children[1].textContent,'3');assert.equal(importantItem.children[1].children[0].textContent,'26-12-31(木) 11:30');
  const onceItem=once.children[1].children[1];assert.equal(onceItem.children[0].children[0].textContent,'母：予約');assert.equal(onceItem.children[0].children[1].children[1].textContent,'-1');assert.equal(onceItem.children[0].children[1].children[1].className,'home-task-overdue');assert.equal(onceItem.children[1].children[0].textContent,'26-12-27(日) 09:00');assert.ok(onceItem.classList.contains('home-task-pending'));
  const doneItem=once.children[1].children[0];assert.equal(doneItem.children[0].children[0].textContent,'父：完了済み');assert.equal(doneItem.children[0].children[1].children[1].textContent,'-5');assert.equal(doneItem.children[1].children[0].textContent,'26-12-23(水)');assert.ok(doneItem.classList.contains('home-task-done'));assert.notEqual(doneItem.children[1].children[1].disabled,true);assert.equal(once.children[1].children.length,2);
  const select=onceItem.children[1].children[1];assert.deepEqual(select.children.map(option=>option.value),['new','doing','over']);select.value='over';await select.events.change();assert.equal(calls[0].status,'over');assert.equal(calls[0].method,'POST');
  const completedItem=elements.tiles.children[1].children[1].children[1];assert.ok(completedItem.classList.contains('home-task-done'));const completedSelect=completedItem.children[1].children[1];completedSelect.value='doing';await completedSelect.events.change();assert.equal(calls[1].status,'doing');assert.ok(elements.tiles.children[1].children[1].children[1].classList.contains('home-task-pending'));
  const heading=elements.tiles.children[1].children[0],after=heading.children[2];assert.equal(heading.children[0].value,'5');assert.equal(after.value,'10');after.value='11';await after.events.change();assert.equal(elements.tiles.children[1].children[1].children.length,3);assert.equal(types[1].afterDays,11);
  const importantHeading=elements.tiles.children[0].children[0];assert.equal(importantHeading.children[0].value,'50');assert.equal(importantHeading.children[2].value,'300');const importantSelect=elements.tiles.children[0].children[1].children[0].children[1].children[1];importantSelect.value='over';await importantSelect.events.change();assert.equal(calls[2].url,'/tasks/1/status');assert.ok(elements.tiles.children[0].children[1].children[0].classList.contains('home-task-done'));const before=elements.tiles.children[0].children[0].children[0];before.value='49';await before.events.change();assert.equal(types[0].beforeDays,49);assert.equal(types[1].afterDays,11);
  const fixed=elements.tiles.children[2];assert.equal(fixed.children[0].textContent,'固定タスク');assert.equal(fixed.children[1].textContent,'毎日');const fixedItem=fixed.children[2].children[0],fixedSelect=fixedItem.children[0].children[1];assert.equal(fixedItem.children[1].children[0].textContent,'次：26-12-28(月) 11:30');assert.equal(fixedItem.children[1].children[1].children[1].textContent,'0');assert.equal(fixedSelect.value,'new');fixedSelect.value='over';await fixedSelect.events.change();assert.equal(fixedHistory[0].status,'over');assert.equal(tasks.find(t=>t.taskID===6).status,'doing');assert.ok(elements.tiles.children[2].children[2].children[0].classList.contains('home-task-done'));assert.equal(elements.tiles.children[2].children[2].children[0].children[0].children[1].disabled,true);
  assert.equal(elements.tiles.children[3].children[1].children.length,1);assert.equal(elements.tiles.children[3].children[1].children[0].children[0].children[1].value,'over');assert.equal(elements.tiles.children[3].children[1].children[0].children[1].children[0].textContent,'毎日_次：26-12-28(月) 11:30');
  assert.equal(elements.homeTitle.textContent,'父26-12-28(月)');assert.equal(elements.homeUserFilter.children.length,3);elements.homeUserFilter.value='2';await elements.homeUserFilter.events.change();assert.equal(elements.tiles.children[1].children[1].children.length,1);assert.equal(elements.tiles.children[1].children[1].children[0].children[0].children[0].textContent,'母：予約');assert.equal(elements.tiles.children[3].children[1].textContent,'対象はありません。');
  assert.equal(elements.viewOffline.disabled,true);
  let finishOldCheck;window.OfflineStore.hasHome=()=>new Promise(resolve=>{finishOldCheck=resolve;});const oldCheck=windowEvents.pageshow();
  await elements.saveOffline.events.click();assert.equal(elements.viewOffline.disabled,false);finishOldCheck(false);await oldCheck;assert.equal(elements.viewOffline.disabled,false);
  window.OfflineStore.hasHome=async()=>offlineSnapshots.length>0;
  assert.equal(offlineSnapshots[0].scope,'母');assert.equal(offlineSnapshots[0].home.today,'2026-12-28');assert.equal(offlineSnapshots[0].home.tiles[0].tileName,'重要一覧');assert.deepEqual(Array.from(offlineSnapshots[0].tasks,row=>row.taskID),[2]);assert.equal(offlineSnapshots[0].tasks[0].photoPath,undefined);assert.equal(offlineSnapshots[0].problems.length,0);assert.match(elements.offlineSaveStatus.textContent,/保存しました：母/);
  elements.homeUserFilter.value='';await elements.homeUserFilter.events.change();assert.equal(elements.tiles.children[1].children[1].children.length,3);
  await elements.saveOffline.events.click();assert.deepEqual(Array.from(offlineSnapshots[1].tasks,row=>row.taskID),[1,2,3,4,6]);assert.ok(offlineSnapshots[1].tasks.every(row=>row.photoPath===undefined));assert.equal(offlineSnapshots[1].problems.length,0);
});
