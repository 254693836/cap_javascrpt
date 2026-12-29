'use strict';
const defs={
  fixedHistory:{title:'固定タスク履歴',id:'taskID',name:'taskID',columns:[['taskID','タスクID'],['changeDate','変更日'],['status','ステータス']],sort:[['taskID','タスクID'],['changeDate','変更日'],['status','ステータス']],fields:[['taskID','タスクID','number'],['changeDate','変更日','date'],['status','ステータス','taskStatus']]},
  types:{title:'タスク-種類',id:'code',name:'name',columns:[['code','コード'],['name','名称'],['sortid','表示順'],['beforeDays','前の日数'],['afterDays','後の日数']],sort:[['code','コード'],['name','名称'],['sortid','表示順']],fields:[['code','コード','text'],['name','名称','text'],['sortid','表示順','number'],['beforeDays','前の日数','number'],['afterDays','後の日数','number']]},
  statuses:{title:'タスク-ステータス',id:'code',name:'name',columns:[['code','コード'],['name','名称'],['sortid','表示順']],sort:[['code','コード'],['name','名称'],['sortid','表示順']],fields:[['code','コード','text'],['name','名称','text'],['sortid','表示順','number']]},
  cycles:{title:'タスク-周期',id:'code',name:'name',columns:[['code','コード'],['name','名称'],['sortid','表示順']],sort:[['code','コード'],['name','名称'],['sortid','表示順']],fields:[['code','コード','text'],['name','名称','text'],['sortid','表示順','number']]},
  users:{title:'ユーザー',id:'userID',name:'userName',columns:[['userID','ユーザーID'],['userName','ユーザー名'],['userType','種別'],['userGroup','グループ'],['studentUserID','学生課題ユーザー'],['delFlag','削除']],sort:[['userID','ユーザーID'],['userName','ユーザー名'],['userType','種別'],['userGroup','グループ']],fields:[['userID','ユーザーID','text'],['userName','ユーザー名','text'],['password','パスワード（変更時のみ）','password'],['userType','ユーザー種別','text'],['userGroup','ユーザーグループ','text'],['studentUserID','学生課題ユーザー','student'],['delFlag','削除フラグ','check']]},
  tiles:{title:'タイル',id:'tileID',name:'tileName',columns:[['tileID','タイルID'],['userID','ユーザー'],['sortid','表示順'],['tileName','タイル名'],['visible','表示']],sort:[['tileID','タイルID'],['userID','ユーザー'],['sortid','表示順'],['tileName','タイル名']],fields:[['tileID','タイルID','number'],['userID','ユーザー','user'],['sortid','表示順','number'],['tileName','タイル名','text'],['visible','表示','check']]},
  tasks:{title:'タスク',id:'taskID',name:'taskName',columns:[['taskID','タスクID'],['userID','ユーザー'],['taskName','タスク名'],['sortid','表示順'],['taskType','種類'],['cycleType','周期タイプ'],['cycleValue','周期値'],['fromdate','開始日'],['startTime','開始時間'],['todate','終了日'],['endTime','完了時間'],['completedDate','完了日付'],['status','ステータス'],['visible','表示']],sort:[['taskID','タスクID'],['userID','ユーザー'],['sortid','表示順'],['taskName','タスク名'],['taskType','種類'],['fromdate','開始日'],['todate','終了日'],['completedDate','完了日付'],['status','ステータス']],fields:[['taskID','タスクID','number'],['userID','ユーザー','user'],['taskName','タスク名','text'],['sortid','表示順','number'],['taskType','種類','taskType'],['cycleType','周期タイプ','cycleType'],['cycleValue','周期値','cycleValue'],['comment','コメント','text'],['fromdate','開始日','date'],['startTime','開始時間','time'],['todate','終了日','date'],['endTime','完了時間','time'],['completedDate','完了日付','date'],['status','ステータス','taskStatus'],['visible','表示','check']]},
  links:{title:'リンク',id:'linkID',name:'linkName',columns:[['linkID','リンクID'],['userID','ユーザー'],['sortid','表示順'],['linkName','リンク名'],['displayLevel','表示位置'],['linkType','種類'],['linkTarget','リンク先'],['visible','表示']],sort:[['linkID','リンクID'],['userID','ユーザー'],['sortid','表示順'],['linkName','リンク名'],['displayLevel','表示位置'],['linkType','種類']],fields:[['linkID','リンクID','number'],['userID','ユーザー','user'],['linkName','リンク名','text'],['sortid','表示順','number'],['displayLevel','表示位置','level'],['linkType','種類','linkType'],['linkTarget','リンク先','text'],['visible','表示','check']]}
};
defs.tasks.columns.push(['photoPath','写真']);defs.tasks.fields.push(['photoPath','写真','photo']);
const pageSize=25,$=id=>document.getElementById(id);
let kind='tasks',users=[],students=[],taskMasters={types:[],statuses:[],cycles:[]},selected=null,offset=0,total=0,dirty=false,loadSequence=0,bulkAction=null,taskPhotoPicker=null,taskDatePicker=null;
let query={q:'',userID:'',sort:'userID',dir:'asc'};
const selectedTaskIDs=new Set();

function option(value,label){const result=text('option',label);result.value=value;return result;}
function mayLeave(){return !dirty || confirm('変更内容を破棄して一覧に戻りますか？');}
function showList(){dirty=false;selected=null;taskPhotoPicker?.destroy();taskPhotoPicker=null;taskDatePicker=null;$('detailPage').classList.add('hidden');$('listPage').classList.remove('hidden');$('tabs').classList.remove('hidden');}
function showDetail(row){
  selected=row;dirty=false;const def=defs[kind];$('listPage').classList.add('hidden');$('tabs').classList.add('hidden');$('detailPage').classList.remove('hidden');
  $('formTitle').textContent=def.title+(row?'の明細':'の新規登録');$('remove').classList.toggle('hidden',!row||['tiles','types','cycles'].includes(kind)||(kind==='statuses'&&['new','doing','over'].includes(row.code)));$('fields').replaceChildren();
  for(const [name,label,type] of def.fields){
    if(type==='photo'){taskPhotoPicker?.destroy();taskPhotoPicker=createTaskPhotoPicker(row);$('fields').appendChild(taskPhotoPicker.element);continue;}
    if(kind==='tasks'&&name==='fromdate'&&!row){
      const group=document.createElement('div'),single=document.createElement('label'),input=document.createElement('input');single.appendChild(text('span','開始日'));input.type='date';input.name='fromdate';single.appendChild(input);group.appendChild(single);
      taskDatePicker=createTaskDatePicker(()=>{dirty=true;});group.appendChild(taskDatePicker.element);taskDatePicker.singleLabel=single;taskDatePicker.singleInput=input;$('fields').appendChild(group);continue;
    }
    if(kind==='tasks' && name==='taskID' && !row)continue;
    if(kind==='tasks' && name==='userID' && !row){
      const group=document.createElement('fieldset');group.className='master-user-group';group.appendChild(text('legend','ユーザー（複数選択可）'));
      for(const user of users.filter(u=>!u.delFlag)){
        const label=document.createElement('label'),checkbox=document.createElement('input');label.className='master-user-choice';checkbox.type='checkbox';checkbox.name='userIDs';checkbox.value=user.userID;label.append(checkbox,text('span',`${user.userID} ${user.userName}`));group.appendChild(label);
      }
      $('fields').appendChild(group);continue;
    }
    const wrapper=document.createElement('label');wrapper.dataset.field=name;if(kind==='types'&&row?.code==='loop'&&['beforeDays','afterDays'].includes(name))wrapper.classList.add('hidden');wrapper.appendChild(text('span',label));let input;
    if(['user','student','taskType','level','linkType','taskStatus','cycleType','cycleValue'].includes(type)){
      input=document.createElement('select');
      const choices=type==='user'?users.filter(u=>!u.delFlag||u.userID===row?.userID).map(u=>[u.userID,`${u.userID} ${u.userName}`]):type==='student'?[['','未設定'],...students.map(u=>[u.userID,u.userName])]:type==='taskType'?taskMasters.types.map(x=>[x.code,x.name]):type==='level'?[['top','上'],['bottom','下']]:type==='linkType'?[...(row?.linkType==='file'?[['','旧ファイルリンク：種類を選択']]:[]),['web','web'],['openweb','openweb']]:type==='cycleType'?[['','選択してください'],...taskMasters.cycles.map(x=>[x.code,x.name])]:type==='cycleValue'?[['','選択してください']]:[...(!row?[]:!row.status?[['','未設定']]:!taskMasters.statuses.some(x=>x.code===row.status)?[[row.status,row.status]]:[]),...taskMasters.statuses.map(x=>[x.code,x.name])];
      for(const [value,title] of choices){const choice=option(value,title);if(type==='cycleType'&&!value)choice.disabled=true;input.appendChild(choice);}
    } else {input=document.createElement('input');input.type=type==='check'?'checkbox':type;if(type==='number')input.min=['sortid','beforeDays','afterDays'].includes(name)?'0':'1';}
    input.name=name;
    if(type==='check')input.checked=name==='visible'?!row||!!row[name]:!!row?.[name];else if(kind==='tasks'&&name==='taskType'&&!row)input.value='once';else if(type==='cycleType'&&!row?.[name])input.value='';else if(type==='linkType'&&row?.linkType==='file')input.value='';else if(row?.[name]!=null)input.value=row[name];else if(name==='sortid')input.value='1';
    if(row && (name===def.id || (kind==='fixedHistory'&&name==='changeDate') || (name==='userID' && ['tiles','links'].includes(kind))))input.disabled=true;
    if(name==='password'){input.autocomplete='new-password';if(!row)input.required=true;}
    if([def.id,'userName','userType','userGroup','tileName','taskName','linkName','linkTarget','sortid'].includes(name)||(kind==='links'&&name==='linkType')||(kind==='tasks'&&name==='fromdate')||(kind==='fixedHistory'&&['changeDate','status'].includes(name)))input.required=true;
    wrapper.appendChild(input);$('fields').appendChild(wrapper);
  }
  if(kind==='tasks'){
    const form=$('form'),cycleType=form.elements.cycleType;
    const renderValue=value=>{
      const wrapper=$('fields').querySelector('[data-field="cycleValue"]'),old=form.elements.cycleValue;
      let input;
      if(cycleType.value==='days') {input=document.createElement('input');input.type='number';input.min='1';input.max='999999999';input.step='1';input.placeholder='日数';input.value=value||'';}
      else if(cycleType.value==='daily'){input=document.createElement('input');input.type='text';input.value='1';input.readOnly=true;}
      else {input=document.createElement('select');const placeholder=option('','選択してください');placeholder.disabled=true;input.appendChild(placeholder);const choices=cycleType.value==='week'?['月','火','水','木','金','土','日']:cycleType.value==='month'?Array.from({length:31},(_,i)=>String(i+1)):[];for(const choice of choices)input.appendChild(option(choice,choice));input.value=value||'';}
      input.name='cycleValue';wrapper.replaceChild(input,old);
      input.required=form.elements.taskType.value==='loop';
    };
    const showCycle=()=>{const fixed=form.elements.taskType.value==='loop';for(const name of ['cycleType','cycleValue']){$('fields').querySelector(`[data-field="${name}"]`).classList.toggle('hidden',!fixed);form.elements[name].required=fixed;}};
    const showTaskDates=()=>{if(row)return;const multiple=form.elements.taskType.value==='once',picker=taskDatePicker,input=picker.singleInput;if(multiple){if(input.value)picker.setDates([input.value]);}else{const dates=picker.getDates();if(dates.length)input.value=dates[0];}picker.element.hidden=!multiple;picker.singleLabel.hidden=multiple;input.disabled=multiple;input.required=!multiple;};
    renderValue(row?.cycleValue);showCycle();if(!row)taskDatePicker.setMultiple(true);showTaskDates();
    cycleType.addEventListener('change',()=>renderValue(''));
    form.elements.taskType.addEventListener('change',()=>{showCycle();showTaskDates();});
  }
  $('back').focus();
}
function setupFilters(){
  selectedTaskIDs.clear();$('deleteSelectedTasks').disabled=true;$('deleteSelectedTasks').classList.toggle('hidden',kind!=='tasks');
  for(const button of $('tabs').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.kind===kind));
  $('bulkDelete').classList.toggle('hidden',kind!=='links');$('bulkCopy').classList.toggle('hidden',!['tiles','links'].includes(kind));
  $('sort').replaceChildren(...defs[kind].sort.map(([value,label])=>option(value,label)));
  $('userFilterLabel').classList.toggle('hidden',['users','types','statuses','cycles','fixedHistory'].includes(kind));
  $('taskFilters').classList.toggle('hidden',kind!=='tasks');
  for(const input of $('taskFilters').querySelectorAll('input,select'))input.value='';
  for(const [name,items] of [['taskType',taskMasters.types],['cycleType',taskMasters.cycles],['status',taskMasters.statuses]])$('taskFilters').querySelector(`[name="${name}"]`).replaceChildren(option('','すべて'),...items.map(item=>option(item.code,item.name)));
  $('new').classList.toggle('hidden',['types','cycles'].includes(kind));
  $('userFilter').replaceChildren(option('','すべて'),...users.map(u=>option(u.userID,`${u.userID} ${u.userName}`)));
  $('search').value='';$('userFilter').value='';$('direction').value='asc';offset=0;
  const defaultSort=['tiles','links'].includes(kind)?'userID':defs[kind].id;
  $('sort').value=defaultSort;query={q:'',userID:'',sort:defaultSort,dir:'asc'};
}
async function loadLookups(){[users,students,taskMasters]=await Promise.all([api('/users'),api('/student-users'),api('/task-masters')]);}
async function loadList(){
  const sequence=++loadSequence,requestedKind=kind;
  const params=new URLSearchParams({...query,limit:String(pageSize),offset:String(offset)});
  const result=await api('/master-list/'+requestedKind+'?'+params);
  if(sequence!==loadSequence||requestedKind!==kind)return;
  if(offset>0&&offset>=result.total){offset=Math.max(0,Math.ceil(result.total/pageSize)-1)*pageSize;return loadList();}
  total=result.total;$('listTitle').textContent=defs[kind].title+'一覧';$('count').textContent=`${total}件`;
  selectedTaskIDs.clear();$('deleteSelectedTasks').disabled=true;
  const head=document.createElement('tr');let selectAll;
  if(kind==='tasks'){const cell=document.createElement('th');selectAll=document.createElement('input');selectAll.type='checkbox';selectAll.setAttribute('aria-label','このページのタスクをすべて選択');selectAll.disabled=!result.rows.length;cell.appendChild(selectAll);head.appendChild(cell);}
  for(const [,label] of defs[kind].columns)head.appendChild(text('th',label));head.appendChild(text('th','操作'));$('tableHead').replaceChildren(head);
  $('records').replaceChildren();
  const checks=[];
  for(const row of result.rows){
    const tr=document.createElement('tr');
    if(kind==='tasks'){const cell=document.createElement('td'),check=document.createElement('input');check.type='checkbox';check.setAttribute('aria-label',`${row.taskName}（ID ${row.taskID}）を選択`);check.addEventListener('change',()=>{if(check.checked)selectedTaskIDs.add(row.taskID);else selectedTaskIDs.delete(row.taskID);$('deleteSelectedTasks').disabled=!selectedTaskIDs.size;selectAll.checked=checks.every(item=>item.check.checked);selectAll.indeterminate=selectedTaskIDs.size>0&&!selectAll.checked;});checks.push({check,id:row.taskID});cell.appendChild(check);tr.appendChild(cell);}
    for(const [name] of defs[kind].columns){let value=row[name];if(name==='delFlag'||name==='visible')value=value?'✓':'—';else if(name==='cycleType')value={week:'週',daily:'毎日',month:'月',days:'日数'}[value]||value;else if(name==='userID'&&kind!=='users'){const user=users.find(u=>u.userID===value);if(user)value=`${value} ${user.userName}`;}tr.appendChild(text('td',value??'—'));}
    const cell=document.createElement('td'),button=text('button','明細');button.type='button';button.setAttribute('aria-label',`${row[defs[kind].name]} の明細`);button.addEventListener('click',()=>{message('');showDetail(row);});cell.appendChild(button);tr.appendChild(cell);$('records').appendChild(tr);
  }
  if(selectAll)selectAll.addEventListener('change',()=>{selectedTaskIDs.clear();for(const item of checks){item.check.checked=selectAll.checked;if(selectAll.checked)selectedTaskIDs.add(item.id);}$('deleteSelectedTasks').disabled=!selectedTaskIDs.size;selectAll.indeterminate=false;});
  $('empty').classList.toggle('hidden',total!==0);
  $('pageInfo').textContent=total?`${offset+1}〜${Math.min(offset+pageSize,total)} / ${total}件`:'0件';
  $('previous').disabled=offset===0;$('next').disabled=offset+pageSize>=total;
}
$('tabs').addEventListener('click',event=>{const next=event.target.dataset.kind;if(!next||next===kind)return;kind=next;message('');setupFilters();loadList().catch(message);});
$('filters').addEventListener('submit',event=>{event.preventDefault();query={q:$('search').value.trim(),userID:kind==='users'?'':$('userFilter').value,sort:$('sort').value,dir:$('direction').value};if(kind==='tasks')for(const input of $('taskFilters').querySelectorAll('input,select'))if(input.value!=='')query[input.name]=input.value.trim();offset=0;message('');loadList().catch(message);});
$('clear').addEventListener('click',()=>{setupFilters();message('');loadList().catch(message);});
$('previous').addEventListener('click',()=>{offset=Math.max(0,offset-pageSize);loadList().catch(message);});
$('next').addEventListener('click',()=>{if(offset+pageSize<total){offset+=pageSize;loadList().catch(message);}});
$('new').addEventListener('click',()=>{message('');showDetail(null);});
$('deleteSelectedTasks').addEventListener('click',async()=>{
  const taskIDs=[...selectedTaskIDs];if(!taskIDs.length||!confirm(`選択した${taskIDs.length}件のタスクを削除しますか？\n関連する固定タスク履歴・リンク・写真も削除されます。`))return;
  $('deleteSelectedTasks').disabled=true;
  try{const result=await api('/master-tasks/delete',{method:'POST',body:JSON.stringify({taskIDs})});await loadList();message(`${result.count}件を削除しました。`);}catch(error){$('deleteSelectedTasks').disabled=!selectedTaskIDs.size;message(error);}
});
function openBulk(action){
  bulkAction=action;const copy=action==='copy';
  $('bulkTitle').textContent=defs[kind].title+(copy?'のユーザー単位コピー':'のユーザー単位削除');
  $('bulkSourceText').textContent=copy?'コピー元':'削除するユーザー';
  $('bulkTargetLabel').classList.toggle('hidden',!copy);$('bulkTarget').required=copy;
  $('bulkSource').replaceChildren(option('','選択してください'),...users.map(u=>option(u.userID,`${u.userID} ${u.userName}${u.delFlag?'（削除済）':''}`)));
  $('bulkTarget').replaceChildren(option('','選択してください'),...users.filter(u=>!u.delFlag).map(u=>option(u.userID,`${u.userID} ${u.userName}`)));
  $('bulkSource').value=query.userID||'';$('bulkTarget').value='';$('bulkError').textContent='';
  $('bulkHint').textContent='検索条件や表示フラグに関係なく、指定ユーザーのすべてのデータが対象です。'+(copy?' コピー先に同じIDがある場合は上書きします。':'')+(copy&&kind==='links'?' コピーしたリンクはタスクとの関連が外れます。':'');
  $('bulkDialog').showModal();
}
$('bulkDelete').addEventListener('click',()=>openBulk('delete'));
$('bulkCopy').addEventListener('click',()=>openBulk('copy'));
$('bulkCancel').addEventListener('click',()=>$('bulkDialog').close());
$('bulkForm').addEventListener('submit',async event=>{
  event.preventDefault();const sourceID=$('bulkSource').value,targetID=$('bulkTarget').value;
  if(bulkAction==='copy' && sourceID===targetID){$('bulkError').textContent='コピー元とコピー先は別のユーザーを選択してください。';return;}
  $('bulkSubmit').disabled=true;$('bulkError').textContent='';
  try{
    const params=new URLSearchParams({userID:sourceID,limit:'1'}),preview=await api('/master-list/'+kind+'?'+params);
    if(!preview.total){$('bulkError').textContent='対象のデータはありません。';return;}
    const sourceName=$('bulkSource').selectedOptions[0].textContent,targetName=$('bulkTarget').selectedOptions[0]?.textContent;
    const detail=bulkAction==='copy'?`${sourceName} の${defs[kind].title}${preview.total}件を ${targetName} にコピーしますか？\n同じIDのデータは上書きします。`:`${sourceName} の${defs[kind].title}${preview.total}件をすべて削除しますか？`;
    if(!confirm(detail))return;
    const result=await api('/master-bulk/'+kind+'/'+bulkAction,{method:'POST',body:JSON.stringify({sourceID,expectedCount:preview.total,...(bulkAction==='copy'?{targetID}:{})})});
    $('bulkDialog').close();await loadList();message(bulkAction==='copy'?`${result.count}件をコピーしました（うち${result.overwritten}件を上書き）。`:`${result.count}件を削除しました。`);
  }catch(error){$('bulkError').textContent=error.message;}finally{$('bulkSubmit').disabled=false;}
});
$('back').addEventListener('click',()=>{if(mayLeave()){message('');showList();}});
$('form').addEventListener('input',()=>{dirty=true;});$('form').addEventListener('change',()=>{dirty=true;});
$('form').addEventListener('submit',async event=>{
  event.preventDefault();try{
    const data={operation:selected?'update':'create'};
    for(const [name,,type] of defs[kind].fields){if(type==='photo'||(kind==='tasks'&&!selected&&name==='userID'))continue;const input=$('form').elements[name];if(!input)continue;data[name]=type==='check'?(name==='visible'?(input.checked?'X':''):input.checked):type==='number'?Number(input.value):input.value;}
    if(kind==='tasks'&&!selected){data.userIDs=Array.from($('form').querySelectorAll('input[name="userIDs"]:checked'),input=>input.value);if(!data.userIDs.length)throw new Error('ユーザーを1人以上選択してください。');const dates=data.taskType==='once'?taskDatePicker.getDates():[taskDatePicker.singleInput.value].filter(Boolean);if(!dates.length)throw new Error('開始日を1日以上選択してください。');if(data.userIDs.length*dates.length>100)throw new Error('一度に登録できるタスクは100件までです。');data.fromdate=dates[0];if(data.taskType==='once')data.fromdates=dates;}
    if(kind==='tasks'&&data.taskType!=='loop'){data.cycleType='';data.cycleValue='';}
    if(kind==='links'&&selected?.taskID)data.taskID=selected.taskID;
    if(kind==='users'&&selected)data.userID=selected.userID;
    await api(kind==='users'?'/master-user':kind==='fixedHistory'?'/fixed-history':['types','statuses','cycles'].includes(kind)?'/task-master/'+kind:'/master/'+kind,kind==='tasks'?taskPhotoRequest(data,taskPhotoPicker):{method:'POST',body:JSON.stringify(data)});
    showList();await loadLookups();setupUserFilter();await loadList();message('保存しました。');
  }catch(error){if(error.status===401){location.assign('/family/');return;}message(error);}
});
function setupUserFilter(){const value=query.userID;$('userFilter').replaceChildren(option('','すべて'),...users.map(u=>option(u.userID,`${u.userID} ${u.userName}`)));$('userFilter').value=value;}
$('remove').addEventListener('click',async()=>{
  if(!selected||!confirm('この項目を削除しますか？'))return;
  try{
    if(kind==='users')await api('/master-user',{method:'POST',body:JSON.stringify({...selected,delFlag:true,operation:'update'})});
    else if(kind==='fixedHistory')await api('/fixed-history?taskID='+encodeURIComponent(selected.taskID)+'&changeDate='+encodeURIComponent(selected.changeDate),{method:'DELETE'});
    else if(kind==='statuses')await api('/task-master/statuses?code='+encodeURIComponent(selected.code),{method:'DELETE'});
    else await api('/master/'+kind+'?id='+encodeURIComponent(selected[defs[kind].id])+'&userID='+encodeURIComponent(selected.userID),{method:'DELETE'});
    showList();await loadLookups();setupUserFilter();await loadList();message('削除しました。');
  }catch(error){message(error);}
});
currentUser().then(async user=>{if(!user)return;if(user.userGroup!=='admin'){message('管理者のみ利用できます。');$('listPage').classList.add('hidden');$('tabs').classList.add('hidden');return;}await loadLookups();setupFilters();await loadList();showDetail(null);}).catch(message);
