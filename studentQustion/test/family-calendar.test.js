const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const masters={types:[{code:'important',name:'重要'},{code:'once',name:'一時'},{code:'loop',name:'固定'}],cycles:[{code:'week',name:'週'},{code:'daily',name:'毎日'},{code:'month',name:'月'},{code:'days',name:'日数'}],statuses:['new','doing','over'].map(code=>({code,name:code}))};

test('カレンダーのタスクを選択すると全項目を表示して閉じられる',async()=>{
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.classList={add(){}};this.textContent='';}
    appendChild(child){this.children.push(child);return child;}
    replaceChildren(...children){this.children=children;}
    addEventListener(name,handler){this.events[name]=handler;}
    setAttribute(name,value){this[name]=value;}
    showModal(){this.open=true;}
    close(){this.open=false;}
  }
  const elements=Object.fromEntries(['month','calendar','calendarCycleFilters','previous','next','taskDetailsDialog','taskDetails','closeTaskDetails','saveTaskOffline','taskOfflineStatus','taskPhotoDialog','taskPhotoLarge','closeTaskPhoto','taskNavigation','previousTask','nextTask','taskPosition','newCalendarTask','newTaskFromDetails','editCalendarTask','cancelTaskEdit','taskEditForm'].map(id=>[id,new Element(id)]));
  elements.taskEditForm.elements={taskType:new Element('select'),cycleType:new Element('select')};
  const document={querySelector:selector=>elements[selector.slice(1)],createElement:tag=>new Element(tag)};
  const row={taskID:12,userID:'1',userName:'父',taskName:'歯医者',sortid:2,taskType:'loop',cycleType:'week',cycleValue:'月',comment:'持ち物',fromdate:'2026-12-10',calendarDate:'2026-12-10',startTime:'09:15:00',todate:'2026-12-11',endTime:'10:30:00',completedDate:null,status:'doing',visible:'X'};
  const early={...row,taskID:13,taskName:'朝の予定',startTime:'08:00'};
  const untimed={...row,taskID:14,taskName:'時間未定',startTime:null};
  const otherDay={...row,taskID:15,taskName:'別の日',fromdate:'2026-12-11',calendarDate:'2026-12-11',startTime:'07:00'};
  const rows=[row,untimed,early,otherDay];const api=async url=>url==='/task-masters'?masters:new URL(url,'http://localhost').searchParams.get('month')==='2026-12'?rows:[];
  const text=(tag,value,cls)=>{const element=new Element(tag);element.textContent=String(value??'');element.className=cls;return element;};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/family/calendar.js'),'utf8'),{document,URLSearchParams,location:{search:'?date=2026-12-10'},dateToday:()=> '2026-12-10',api,currentUser:async()=>({userID:'1'}),text,message:()=>{},Date,Set,Promise});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements.calendarCycleFilters.children.length,4);const daily=elements.calendarCycleFilters.children.find(label=>label.children[0].value==='daily').children[0];assert.equal(daily.checked,false);
  const days=elements.calendar.children.flatMap(week=>week.children),buttons=days.flatMap(day=>day.children[1]?.children||[]).flatMap(item=>item.children);
  assert.equal(buttons.length,4);assert.deepEqual(buttons.map(button=>button.textContent),['08:00 父 朝の予定','09:15 父 歯医者','父 時間未定','07:00 父 別の日']);
  buttons[1].events.click();assert.equal(elements.taskDetailsDialog.open,true);assert.equal(elements.taskPosition.textContent,'2 / 3');
  const values=Object.fromEntries(elements.taskDetails.children.reduce((pairs,item,index,array)=>{if(index%2===0)pairs.push([item.textContent,array[index+1].textContent]);return pairs;},[]));
  assert.deepEqual(values,{'タスクID':'12','ユーザーID':'1','ユーザー名':'父','タスク名':'歯医者','表示順':'2','種類':'固定','周期タイプ':'週','周期値':'月','コメント':'持ち物','開始日':'2026-12-10','開始時間':'09:15:00','終了日':'2026-12-11','完了時間':'10:30:00','完了日付':'—','ステータス':'doing','表示':'表示'});
  elements.previousTask.events.click();assert.equal(elements.taskPosition.textContent,'1 / 3');assert.equal(elements.previousTask.disabled,true);assert.equal(elements.taskDetails.children[1].textContent,'13');
  elements.nextTask.events.click();elements.nextTask.events.click();assert.equal(elements.taskPosition.textContent,'3 / 3');assert.equal(elements.nextTask.disabled,true);assert.equal(elements.taskDetails.children[1].textContent,'14');
  elements.closeTaskDetails.events.click();assert.equal(elements.taskDetailsDialog.open,false);
  buttons[3].events.click();assert.equal(elements.taskNavigation.hidden,true);assert.equal(elements.taskPosition.textContent,'1 / 1');
  rows.push({...row,taskID:16,taskName:'個別予約',taskType:'once',cycleType:null});
  rows.push({...row,taskID:17,taskName:'履歴の予定',fromdate:'2027-01-04',calendarDate:'2026-12-12',historyStatus:'over'});
  const week=elements.calendarCycleFilters.children[0].children[0];assert.equal(week.value,'week');assert.equal(week.checked,true);week.checked=false;week.events.change();await new Promise(resolve=>setImmediate(resolve));
  let visible=elements.calendar.children.flatMap(weekRow=>weekRow.children).flatMap(day=>day.children[1]?.children||[]).flatMap(item=>item.children);assert.deepEqual(visible.map(button=>button.textContent),['09:15 父 個別予約']);
  week.checked=true;week.events.change();await new Promise(resolve=>setImmediate(resolve));visible=elements.calendar.children.flatMap(weekRow=>weekRow.children).flatMap(day=>day.children[1]?.children||[]).flatMap(item=>item.children);assert.equal(visible.length,6);
  const historyButton=visible.find(button=>button.textContent.includes('履歴の予定'));assert.ok(historyButton.textContent.includes('履歴：over'));historyButton.events.click();const historyValues=Object.fromEntries(elements.taskDetails.children.reduce((pairs,item,index,array)=>{if(index%2===0)pairs.push([item.textContent,array[index+1].textContent]);return pairs;},[]));assert.equal(historyValues['開始日'],'2027-01-04');assert.equal(historyValues['履歴日'],'2026-12-12');assert.equal(historyValues['履歴ステータス'],'over');
  rows.push({...row,taskID:18,taskName:'毎日の予定',cycleType:'daily'},{...row,taskID:19,taskName:'周期未設定',cycleType:null});daily.checked=true;daily.events.change();await new Promise(resolve=>setImmediate(resolve));visible=elements.calendar.children.flatMap(weekRow=>weekRow.children).flatMap(day=>day.children[1]?.children||[]).flatMap(item=>item.children);assert.ok(visible.some(button=>button.textContent.includes('毎日の予定')));daily.checked=false;daily.events.change();await new Promise(resolve=>setImmediate(resolve));visible=elements.calendar.children.flatMap(weekRow=>weekRow.children).flatMap(day=>day.children[1]?.children||[]).flatMap(item=>item.children);assert.ok(!visible.some(button=>button.textContent.includes('毎日の予定')));assert.ok(visible.some(button=>button.textContent.includes('周期未設定')));
});

test('カレンダーの新規ポップアップから複数ユーザーと周期を保存する',async()=>{
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.classList={add(){},toggle(){}};this.textContent='';this.value='';}
    appendChild(child){this.children.push(child);return child;}
    replaceChildren(...children){this.children=children;}
    addEventListener(name,handler){this.events[name]=handler;}
    setAttribute(name,value){this[name]=value;}
    showModal(){this.open=true;}
    close(){this.open=false;}
  }
  const ids=['month','calendar','calendarCycleFilters','previous','next','taskDetailsDialog','taskDetails','closeTaskDetails','saveTaskOffline','taskOfflineStatus','taskPhotoDialog','taskPhotoLarge','closeTaskPhoto','taskNavigation','previousTask','nextTask','taskPosition','newCalendarTask','newTaskFromDetails','editCalendarTask','cancelTaskEdit','taskEditForm','taskEditDialog','taskEditTitle','calendarUserChoices','calendarUserLabel','calendarUser','calendarUsers','calendarStatus','calendarCycleChoice','calendarCycleDays','calendarCycleTypeLabel','calendarCycleValueLabel','calendarTaskPhoto','taskEditError','saveCalendarTask'];
  const elements=Object.fromEntries(ids.map(id=>[id,new Element(id)])),form=elements.taskEditForm;
  form.elements=Object.fromEntries(['taskName','sortid','taskType','cycleType','comment','fromdate','startTime','todate','endTime','completedDate','visible'].map(name=>[name,new Element(name)]));form.elements.status=elements.calendarStatus;
  const document={querySelector:selector=>elements[selector.slice(1)],createElement:tag=>new Element(tag),querySelectorAll:selector=>selector==='#calendarUsers input:checked'?elements.calendarUsers.children.flatMap(label=>label.children).filter(input=>input.type==='checkbox'&&input.checked):[]};
  const existing={taskID:12,userID:'2',userName:'母',taskName:'既存の予定',sortid:2,taskType:'loop',cycleType:'month',cycleValue:'15',comment:'メモ',fromdate:'2026-12-10',calendarDate:'2026-12-10',startTime:'09:15',todate:'2026-12-11',endTime:'10:30',completedDate:null,status:'doing',visible:'X'};
  existing.photoPath='task/12-old.jpg';
  const requests=[],api=async(url,options)=>{if(url==='/task-masters')return masters;if(url==='/users')return [{userID:'1',userName:'父',delFlag:false},{userID:'2',userName:'母',delFlag:false}];if(url==='/calendar-task'){const data=JSON.parse(options.body);requests.push(data);if(data.operation==='update'){existing.photoPath='task/12-new.jpg';existing.taskName=data.taskName;}return {taskIDs:[1,2]};}if(url.includes('month=2026-12'))return [existing];return [];};
  const text=(tag,value,cls)=>{const element=new Element(tag);element.textContent=String(value??'');element.className=cls;return element;};
  const taskPhotoUrl=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/family/common.js'),'utf8')+'\ntaskPhotoUrl');
  const offlineSaves=[],window={OfflineStore:{saveDetail:async(...args)=>offlineSaves.push(args)}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/family/calendar.js'),'utf8'),{document,window,URLSearchParams,location:{search:'?date=2026-12-10'},dateToday:()=> '2026-12-10',api,currentUser:async()=>({userID:'1',userGroup:'admin'}),text,message:()=>{},taskPhotoUrl,createTaskPhotoPicker:()=>({element:new Element('div'),destroy(){}}),taskPhotoRequest:data=>({method:'POST',body:JSON.stringify(data)}),Date,Set,Promise});
  await new Promise(resolve=>setImmediate(resolve));
  const emptyDay=elements.calendar.children.flatMap(week=>week.children).find(day=>day.children[0].textContent==='12');
  assert.equal(emptyDay.children[2]['aria-label'],'2026-12-12のタスクを新規登録');await emptyDay.events.click();
  assert.equal(elements.taskEditDialog.open,true);assert.equal(form.elements.fromdate.value,'2026-12-12');
  elements.calendarUsers.children[1].children[0].checked=true;
  form.elements.taskType.value='loop';form.elements.taskType.events.change();assert.equal(form.elements.cycleType.required,true);form.elements.cycleType.value='daily';form.elements.cycleType.events.change();assert.equal(elements.calendarCycleChoice.value,'1');assert.equal(elements.calendarCycleChoice.children.length,1);
  form.elements.taskName.value='家族の予定';form.elements.taskType.value='loop';form.elements.taskType.events.change();form.elements.cycleType.value='week';form.elements.cycleType.events.change();elements.calendarCycleChoice.value='火';elements.calendarStatus.value='doing';
  await form.events.submit({preventDefault(){},currentTarget:form});
  assert.equal(requests.length,1);assert.deepEqual(requests[0].userIDs,['1','2']);assert.equal(requests[0].taskName,'家族の予定');assert.equal(requests[0].cycleType,'week');assert.equal(requests[0].cycleValue,'火');assert.equal(requests[0].status,'doing');assert.equal(elements.taskEditDialog.open,false);
  const buttons=elements.calendar.children.flatMap(week=>week.children).flatMap(day=>day.children[1]?.children||[]).flatMap(item=>item.children);
  buttons.find(button=>button.textContent.includes('既存の予定')).events.click();
  const photoButton=elements.taskDetails.children.at(-1).children[0];
  assert.match(photoButton.children[0].src,/^\/family\/api\/tasks\/12\/photo\?v=task%2F12-old.jpg&view=/);
  photoButton.events.click();assert.equal(elements.taskPhotoDialog.open,true);assert.equal(elements.taskPhotoLarge.src,photoButton.children[0].src);
  elements.closeTaskPhoto.events.click();assert.equal(elements.taskPhotoDialog.open,false);assert.equal(elements.taskDetailsDialog.open,true);
  await elements.editCalendarTask.events.click();
  assert.equal(elements.taskEditDialog.open,true);assert.equal(elements.calendarUser.value,'2');assert.equal(form.elements.taskName.value,'既存の予定');assert.equal(elements.calendarCycleChoice.value,'15');
  form.elements.taskName.value='更新後の予定';await form.events.submit({preventDefault(){},currentTarget:form});
  assert.equal(requests.length,2);assert.equal(requests[1].operation,'update');assert.equal(requests[1].taskID,12);assert.equal(requests[1].userID,'2');assert.equal(requests[1].taskName,'更新後の予定');assert.equal(requests[1].cycleType,'month');assert.equal(requests[1].cycleValue,'15');
  const updatedButtons=elements.calendar.children.flatMap(week=>week.children).flatMap(day=>day.children[1]?.children||[]).flatMap(item=>item.children);
  updatedButtons.find(button=>button.textContent.includes('更新後の予定')).events.click();
  const updatedPhoto=elements.taskDetails.children.at(-1).children[0];assert.match(updatedPhoto.children[0].src,/^\/family\/api\/tasks\/12\/photo\?v=task%2F12-new.jpg&view=/);
  updatedPhoto.events.click();assert.equal(elements.taskPhotoLarge.src,updatedPhoto.children[0].src);
  await elements.saveTaskOffline.events.click();assert.equal(offlineSaves[0][0],'task');assert.equal(offlineSaves[0][1],'12');assert.equal(offlineSaves[0][2].taskName,'更新後の予定');assert.equal(offlineSaves[0][3][0].name,'タスク写真');assert.match(elements.taskOfflineStatus.textContent,/保存しました/);
});
