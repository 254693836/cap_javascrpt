'use strict';
const params=new URLSearchParams(location.search), initial=params.get('date')||dateToday();
let month=/^\d{4}-(0[1-9]|1[0-2])/.test(initial)?initial.slice(0,7):dateToday().slice(0,7);
let detailRows=[],detailIndex=0,calendarUser=null,editingTask=null,taskMasters={types:[],statuses:[],cycles:[]},selectedCycles=new Set(),renderSequence=0,calendarTaskPhoto=null;
function setupCycleFilters(){
  const container=document.querySelector('#calendarCycleFilters');container.replaceChildren();
  for(const cycle of taskMasters.cycles){
    const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=cycle.code;input.checked=cycle.code!=='daily';if(input.checked)selectedCycles.add(cycle.code);
    input.addEventListener('change',()=>{if(input.checked)selectedCycles.add(cycle.code);else selectedCycles.delete(cycle.code);render().catch(message);});
    label.appendChild(input);label.appendChild(text('span',cycle.name));container.appendChild(label);
  }
}
function showTaskDetails(rows,index){
  detailRows=rows;detailIndex=index;const row=rows[index];
  document.querySelector('#taskOfflineStatus').textContent='';
  const labels=[['taskID','タスクID'],['userID','ユーザーID'],['userName','ユーザー名'],['taskName','タスク名'],['sortid','表示順'],['taskType','種類'],['cycleType','周期タイプ'],['cycleValue','周期値'],['comment','コメント'],['fromdate','開始日'],['startTime','開始時間'],['todate','終了日'],['endTime','完了時間'],['completedDate','完了日付'],['status','ステータス'],['visible','表示']];
  const detail=document.querySelector('#taskDetails');detail.replaceChildren();
  for(const [name,label] of labels){
    let value=row[name];
    if(name==='taskType')value=taskMasters.types.find(x=>x.code===value)?.name||value;
    if(name==='cycleType')value=taskMasters.cycles.find(x=>x.code===value)?.name||value;
    if(name==='status')value=taskMasters.statuses.find(x=>x.code===value)?.name||value;
    if(name==='visible')value=value?'表示':'非表示';
    detail.appendChild(text('dt',label));detail.appendChild(text('dd',value==null||value===''?'—':String(value)));
  }
  if(row.historyStatus!=null){detail.appendChild(text('dt','履歴日'));detail.appendChild(text('dd',row.calendarDate));detail.appendChild(text('dt','履歴ステータス'));detail.appendChild(text('dd',taskMasters.statuses.find(x=>x.code===row.historyStatus)?.name||row.historyStatus));}
  if(row.photoPath){const cell=document.createElement('dd'),button=document.createElement('button'),photo=document.createElement('img');button.type='button';button.className='task-photo-open';button.setAttribute('aria-label','タスク写真を拡大');photo.className='task-photo-preview';photo.alt='タスク写真';photo.src=taskPhotoUrl(row);button.addEventListener('click',()=>{document.querySelector('#taskPhotoLarge').src=photo.src;document.querySelector('#taskPhotoDialog').showModal();});button.appendChild(photo);cell.appendChild(button);detail.appendChild(text('dt','写真'));detail.appendChild(cell);}
  const navigation=document.querySelector('#taskNavigation');navigation.hidden=rows.length<2;
  document.querySelector('#previousTask').disabled=index===0;
  document.querySelector('#nextTask').disabled=index===rows.length-1;
  document.querySelector('#taskPosition').textContent=`${index+1} / ${rows.length}`;
  const dialog=document.querySelector('#taskDetailsDialog');if(!dialog.open)dialog.showModal();
}
async function render(){
  const sequence=++renderSequence;
  const [year,number]=month.split('-').map(Number),first=new Date(Date.UTC(year,number-1,1)), start=new Date(first);start.setUTCDate(1-first.getUTCDay());
  const end=new Date(Date.UTC(year,number,1));end.setUTCDate(end.getUTCDate()+(7-end.getUTCDay())%7);
  const last=new Date(end);last.setUTCDate(last.getUTCDate()-1);
  const months=[...new Set([start.toISOString().slice(0,7),month,last.toISOString().slice(0,7)])];
  const rows=(await Promise.all(months.map(value=>api('/calendar-entries?month='+encodeURIComponent(value))))).flat();
  if(sequence!==renderSequence)return;
  document.querySelector('#month').textContent=`${year}年${number}月`;
  const body=document.querySelector('#calendar');body.replaceChildren();let tr;
  for(let day=new Date(start);day<end;day.setUTCDate(day.getUTCDate()+1)){
    if(day.getUTCDay()===0){tr=document.createElement('tr');body.appendChild(tr);}
    const key=day.toISOString().slice(0,10),td=document.createElement('td');if(key.slice(0,7)!==month)td.classList.add('outside');if(key===dateToday())td.classList.add('today');if(params.get('date')===key)td.classList.add('selected');
    td.appendChild(text('strong',day.getUTCDate()));const list=document.createElement('ul');
    const dayRows=rows.filter(r=>r.calendarDate===key&&(r.taskType!=='loop'||!r.cycleType||selectedCycles.has(r.cycleType))).sort((a,b)=>(a.startTime||'99:99').localeCompare(b.startTime||'99:99'));
    for(const [index,row] of dayRows.entries()){const time=row.startTime?row.startTime.slice(0,5)+' ':'',history=row.historyStatus==null?'':'（履歴：'+(taskMasters.statuses.find(x=>x.code===row.historyStatus)?.name||row.historyStatus)+'）';const item=document.createElement('li'),button=text('button',`${time}${row.userName} ${row.taskName}${history}`,'calendar-task');button.type='button';button.addEventListener('click',()=>showTaskDetails(dayRows,index));item.appendChild(button);list.appendChild(item);}td.appendChild(list);
    if(!dayRows.length){const add=text('button','＋','calendar-add-task');add.type='button';add.setAttribute('aria-label',`${key}のタスクを新規登録`);td.classList.add('calendar-empty');td.appendChild(add);td.addEventListener('click',()=>openTaskEditor(null,key));}
    tr.appendChild(td);
  }
}
function move(n){const [y,m]=month.split('-').map(Number);month=new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);render().catch(message);}
function fillCycleValue(value=''){
  const form=document.querySelector('#taskEditForm'),type=form.elements.cycleType.value;
  const choice=document.querySelector('#calendarCycleChoice'),days=document.querySelector('#calendarCycleDays');
  choice.replaceChildren();if(type!=='daily'){const placeholder=text('option','選択してください');placeholder.value='';placeholder.disabled=true;choice.appendChild(placeholder);}
  const values=type==='week'?['月','火','水','木','金','土','日']:type==='month'?Array.from({length:31},(_,i)=>String(i+1)):type==='daily'?['1']:[];
  for(const value of values){const option=text('option',value);option.value=value;choice.appendChild(option);}
  choice.value=type==='daily'?'1':value||'';days.value=type==='days'?(value||''):'';
  choice.classList.toggle('hidden',type==='days');days.classList.toggle('hidden',type!=='days');choice.disabled=!['week','month','daily'].includes(type);days.disabled=type!=='days';
}
function showCycleControls(){
  const form=document.querySelector('#taskEditForm'),fixed=form.elements.taskType.value==='loop',type=form.elements.cycleType.value;
  for(const id of ['calendarCycleTypeLabel','calendarCycleValueLabel'])document.querySelector('#'+id).classList.toggle('hidden',!fixed);
  form.elements.cycleType.required=fixed;
  document.querySelector('#calendarCycleChoice').disabled=!fixed||!['week','month','daily'].includes(type);document.querySelector('#calendarCycleChoice').required=fixed&&['week','month','daily'].includes(type);
  document.querySelector('#calendarCycleDays').disabled=!fixed||type!=='days';document.querySelector('#calendarCycleDays').required=fixed&&type==='days';
}
async function openTaskEditor(row,defaultDate){
  try{
    const users=(await api('/users')).filter(user=>!user.delFlag&&(calendarUser.userGroup==='admin'||user.userID===calendarUser.userID));
    const form=document.querySelector('#taskEditForm');editingTask=row;
    for(const [field,items,blank] of [['taskType',taskMasters.types,false],['cycleType',taskMasters.cycles,true]]){const select=form.elements[field];select.replaceChildren();if(blank){const option=text('option','選択してください');option.value='';option.disabled=true;select.appendChild(option);}for(const item of items){const option=text('option',item.name);option.value=item.code;select.appendChild(option);}}
    document.querySelector('#taskEditTitle').textContent=row?'タスクの変更':'タスクの新規登録';
    document.querySelector('#calendarUserChoices').classList.toggle('hidden',!!row);document.querySelector('#calendarUserLabel').classList.toggle('hidden',!row);
    const options=document.querySelector('#calendarUser');options.replaceChildren();
    const choices=document.querySelector('#calendarUsers');choices.replaceChildren();
    for(const user of users){
      const option=text('option',`${user.userID} ${user.userName}`);option.value=user.userID;options.appendChild(option);
      const label=document.createElement('label'),input=document.createElement('input');label.className='master-user-choice';input.type='checkbox';input.name='calendarUserIDs';input.value=user.userID;input.checked=user.userID===calendarUser.userID;label.appendChild(input);label.appendChild(text('span',`${user.userID} ${user.userName}`));choices.appendChild(label);
    }
    options.value=row?.userID||calendarUser.userID;options.disabled=calendarUser.userGroup!=='admin';
    for(const name of ['taskName','sortid','taskType','cycleType','comment','fromdate','startTime','todate','endTime','completedDate','visible']){
      const input=form.elements[name];if(name==='visible')input.checked=row?!!row.visible:true;else if(name==='sortid')input.value=row?.sortid??1;else if(name==='taskType')input.value=row?.taskType||'once';else if(name==='fromdate')input.value=row?.fromdate||defaultDate||(dateToday().slice(0,7)===month?dateToday():month+'-01');else input.value=row?.[name]??'';
    }
    const status=document.querySelector('#calendarStatus');status.replaceChildren();
    if(row && !taskMasters.statuses.some(x=>x.code===row.status)){const legacy=text('option',row.status||'未設定');legacy.value=row.status||'';status.appendChild(legacy);}
    for(const item of taskMasters.statuses){const option=text('option',item.name);option.value=item.code;status.appendChild(option);}status.value=row?(row.status||''):'new';
    fillCycleValue(row?.cycleValue||'');showCycleControls();document.querySelector('#taskEditError').textContent='';
    calendarTaskPhoto?.destroy();calendarTaskPhoto=createTaskPhotoPicker(row);document.querySelector('#calendarTaskPhoto').replaceChildren(calendarTaskPhoto.element);
    const detail=document.querySelector('#taskDetailsDialog');if(detail.open)detail.close();document.querySelector('#taskEditDialog').showModal();
  }catch(error){message(error);}
}
async function saveCalendarTask(event){
  event.preventDefault();const form=event.currentTarget,save=document.querySelector('#saveCalendarTask'),errorArea=document.querySelector('#taskEditError');errorArea.textContent='';
  const data={operation:editingTask?'update':'create'};
  for(const name of ['taskName','taskType','comment','fromdate','startTime','todate','endTime','completedDate','status'])data[name]=form.elements[name].value;
  data.sortid=Number(form.elements.sortid.value);data.visible=form.elements.visible.checked?'X':'';
  data.cycleType=data.taskType==='loop'?form.elements.cycleType.value:'';
  data.cycleValue=data.taskType==='loop'?(data.cycleType==='days'?document.querySelector('#calendarCycleDays').value:document.querySelector('#calendarCycleChoice').value):'';
  if(editingTask){data.taskID=editingTask.taskID;data.userID=document.querySelector('#calendarUser').value;}
  else{data.userIDs=Array.from(document.querySelectorAll('#calendarUsers input:checked'),input=>input.value);if(!data.userIDs.length){errorArea.textContent='ユーザーを1人以上選択してください。';return;}}
  save.disabled=true;
  try{await api('/calendar-task',taskPhotoRequest(data,calendarTaskPhoto));document.querySelector('#taskEditDialog').close();calendarTaskPhoto?.destroy();calendarTaskPhoto=null;month=data.fromdate.slice(0,7);await render();message('保存しました。');}catch(error){errorArea.textContent=error.message;}finally{save.disabled=false;}
}
document.querySelector('#previous').addEventListener('click',()=>move(-1));document.querySelector('#next').addEventListener('click',()=>move(1));
document.querySelector('#closeTaskDetails').addEventListener('click',()=>document.querySelector('#taskDetailsDialog').close());
document.querySelector('#saveTaskOffline').addEventListener('click',async()=>{
  const row=detailRows[detailIndex],button=document.querySelector('#saveTaskOffline'),status=document.querySelector('#taskOfflineStatus');if(!row)return;
  button.disabled=true;status.textContent='保存中です…';
  try{const data=Object.fromEntries(['taskID','userID','userName','taskName','sortid','taskType','cycleType','cycleValue','comment','fromdate','startTime','todate','endTime','completedDate','status','calendarDate','historyStatus'].map(name=>[name,row[name]??null]));data.typeName=taskMasters.types.find(x=>x.code===row.taskType)?.name||row.taskType;data.statusName=taskMasters.statuses.find(x=>x.code===row.status)?.name||row.status;data.visibleLabel=row.visible?'表示':'非表示';
    await window.OfflineStore.saveDetail('task',String(row.taskID),data,row.photoPath?[{name:'タスク写真',url:taskPhotoUrl(row)}]:[]);status.textContent=row.photoPath?'このタスクと写真を保存しました。':'このタスクを保存しました。';
  }catch(error){status.textContent='保存できませんでした：'+error.message;}finally{button.disabled=false;}
});
document.querySelector('#closeTaskPhoto').addEventListener('click',()=>document.querySelector('#taskPhotoDialog').close());
document.querySelector('#previousTask').addEventListener('click',()=>{if(detailIndex>0)showTaskDetails(detailRows,detailIndex-1);});
document.querySelector('#nextTask').addEventListener('click',()=>{if(detailIndex+1<detailRows.length)showTaskDetails(detailRows,detailIndex+1);});
document.querySelector('#newTaskFromDetails').addEventListener('click',()=>openTaskEditor(null,detailRows[detailIndex]?.calendarDate));
document.querySelector('#editCalendarTask').addEventListener('click',()=>openTaskEditor(detailRows[detailIndex]));
document.querySelector('#cancelTaskEdit').addEventListener('click',()=>{document.querySelector('#taskEditDialog').close();calendarTaskPhoto?.destroy();calendarTaskPhoto=null;});
document.querySelector('#taskEditForm').addEventListener('submit',saveCalendarTask);
document.querySelector('#taskEditForm').elements.taskType.addEventListener('change',showCycleControls);
document.querySelector('#taskEditForm').elements.cycleType.addEventListener('change',()=>{fillCycleValue();showCycleControls();});
currentUser().then(async user=>{calendarUser=user;if(user){taskMasters=await api('/task-masters');setupCycleFilters();return render();}}).catch(message);
