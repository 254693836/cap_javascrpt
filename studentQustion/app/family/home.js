'use strict';
let me, setupRequired=false, lookupTimer,homeStatuses=[],homeUser='',homeLoadSequence=0,homeTaskPhoto=null,offlineCheckSequence=0;
const $=id=>document.getElementById(id);
function updateHomeTitle(){
  if(!me)return;
  const today=dateToday(),weekday=['日','月','火','水','木','金','土'][new Date(today+'T00:00:00Z').getUTCDay()];
  $('homeTitle').textContent=`${me.userName}${today.slice(2)}(${weekday})`;document.title=$('homeTitle').textContent;
}
function taskDateInfo(date,today){
  if(!date || !/^\d{4}-\d{2}-\d{2}$/.test(date))return {date:'—',remaining:'残—日',days:null};
  const start=new Date(date+'T00:00:00Z'),now=new Date(today+'T00:00:00Z');
  if(Number.isNaN(start.getTime())||Number.isNaN(now.getTime())||start.toISOString().slice(0,10)!==date)return {date:'—',remaining:'残—日',days:null};
  const day=['日','月','火','水','木','金','土'][start.getUTCDay()],remaining=Math.round((start-now)/86400000);
  return {date:`${date.slice(2)}(${day})`,remaining:`残${remaining}日`,days:remaining};
}
function sortTasksByRemaining(rows,today){
  return rows.slice().sort((a,b)=>{const x=taskDateInfo(a.fromdate,today).days,y=taskDateInfo(b.fromdate,today).days;return x===y?0:x===null?1:y===null?-1:x-y;});
}
function remainingElement(info){
  const span=text('span','','home-task-remaining');span.appendChild(text('span','残'));span.appendChild(text('strong',info.days===null?'—':String(info.days),info.days<0?'home-task-overdue':''));span.appendChild(text('span','日'));return span;
}
function reservationRange(type,types){
  const master=types.find(row=>row.code===type);
  return {before:master?.beforeDays??(type==='important'?50:type==='loop'?0:5),after:master?.afterDays??(type==='important'?300:type==='loop'?30:10),master};
}
function reservationInRange(date,today,range){
  if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const difference=(Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;
  return Number.isInteger(difference)&&difference>=-range.before&&difference<=range.after;
}
function reservationHeading(title,range,type){
  const heading=text('h2',title+' ','reservation-heading');
  for(const [key,label] of [['before','前の日数'],['after','後の日数']]){
    if(key==='after')heading.appendChild(text('span',' ～ '));
    const input=document.createElement('input');input.type='number';input.min='0';input.max='3650';input.step='1';input.value=String(range[key]);input.setAttribute('aria-label',label);
    input.disabled=me.userGroup!=='admin'||!range.master;
    input.addEventListener('change',async()=>{const value=Number(input.value);if(input.value.trim()===''||!Number.isInteger(value)||value<0||value>3650){input.value=String(range[key]);return;}try{await api('/task-master/types',{method:'POST',body:JSON.stringify({...range.master,operation:'update',[key==='before'?'beforeDays':'afterDays']:value})});await showHome();}catch(error){input.value=String(range[key]);message(error);}});
    heading.appendChild(input);
  }
  return heading;
}
function fixedTaskStatus(task,history,today){
  if(!history?.changeDate)return 'new';
  const now=new Date(today+'T00:00:00Z'),date=new Date(history.changeDate+'T00:00:00Z');
  const days=(now-date)/86400000;if(!Number.isInteger(days)||days<0)return 'new';
  const valid=task.cycleType==='daily'?days===0:task.cycleType==='week'?days<=(now.getUTCDay()+6)%7:task.cycleType==='month'?today.slice(0,7)===history.changeDate.slice(0,7):task.cycleType==='days'?days<=Number(task.cycleValue):false;
  return valid?history.status:'new';
}
function fixedTaskVisible(task,history,today){
  if(task.todate&&task.todate<today)return false;
  if(!task.fromdate)return true;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(task.fromdate))return false;
  const days=(Date.parse(task.fromdate+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;
  if(!Number.isInteger(days))return false;
  if(days<0)return fixedTaskStatus(task,history,today)!=='over';
  if(days===0)return true;
  const todayDate=new Date(today+'T00:00:00Z');
  const endOfNextMonth=new Date(Date.UTC(todayDate.getUTCFullYear(),todayDate.getUTCMonth()+2,0));
  const limit=task.cycleType==='daily'?1:task.cycleType==='week'?13-(todayDate.getUTCDay()+6)%7:task.cycleType==='month'?(endOfNextMonth-todayDate)/86400000:task.cycleType==='days'&&/^[1-9]\d{0,8}$/.test(task.cycleValue||'')?Number(task.cycleValue):null;
  return limit!==null&&days<=limit;
}
function makeFixedTaskItem(task,history,today,cycleLabel=''){
  const status=fixedTaskStatus(task,history,today),item=document.createElement('li'),line=text('div','','home-task-line');
  item.classList.add(status==='over'?'home-task-done':'home-task-pending');
  line.appendChild(text('span',task.userName+'：'+task.taskName));
  const select=text('select','','home-task-status');select.setAttribute('aria-label',task.userName+'：'+task.taskName+'のステータス');
  if(!homeStatuses.some(x=>x.code===status)){const option=text('option',status);option.value=status;select.appendChild(option);}
  for(const value of homeStatuses){const option=text('option',value.name);option.value=value.code;select.appendChild(option);}select.value=status;select.disabled=status==='over';
  select.addEventListener('change',async()=>{select.disabled=true;try{const result=await api('/tasks/'+encodeURIComponent(task.taskID)+'/fixed-status',{method:'POST',body:JSON.stringify({status:select.value})});await showHome();if(result.warning)message(result.warning);}catch(error){select.value=status;message(error);}finally{select.disabled=false;}});
  line.appendChild(select);item.appendChild(line);
  const info=taskDateInfo(task.fromdate,today),dateLine=text('div','','home-task-date');dateLine.appendChild(text('span',(cycleLabel?cycleLabel+'_':'')+'次：'+info.date+(task.startTime?' '+task.startTime.slice(0,5):'')));dateLine.appendChild(remainingElement(info));item.appendChild(dateLine);return item;
}
function renderFixedTasks(card,rows,cycles,history,today){
  if(!rows.length){card.appendChild(text('p','対象はありません。','muted'));return;}
  for(const cycle of [...cycles,{code:'',name:'周期未設定'}]){
    const group=sortTasksByRemaining(rows.filter(task=>(task.cycleType||'')===cycle.code),today);if(!group.length)continue;
    card.appendChild(text('h3',cycle.name,'fixed-task-group'));const list=document.createElement('ul');
    for(const task of group)list.appendChild(makeFixedTaskItem(task,history.find(row=>row.taskID===task.taskID),today));card.appendChild(list);
  }
}
function todayTasks(tasks,history,today){
  const seen=new Set(),rows=[];
  for(const task of tasks){
    if(seen.has(task.taskID))continue;
    const include=['important','once'].includes(task.taskType)?task.fromdate===today:task.taskType==='loop'&&(!task.todate||task.todate>=today)&&((task.fromdate&&task.fromdate<=today)||history.some(entry=>entry.taskID===task.taskID&&entry.changeDate===today));
    if(include){seen.add(task.taskID);rows.push(task);}
  }
  return rows;
}
function renderTodayTasks(card,tasks,history,today,cycles){
  const rows=sortTasksByRemaining(todayTasks(tasks,history,today),today);if(!rows.length){card.appendChild(text('p','対象はありません。','muted'));return;}
  const list=document.createElement('ul');
  for(const task of rows)list.appendChild(task.taskType==='loop'?makeFixedTaskItem(task,history.find(item=>item.taskID===task.taskID),today,cycles.find(cycle=>cycle.code===task.cycleType)?.name||'周期未設定'):makeTaskItem(task,task.taskType,today));
  card.appendChild(list);
}
function makeTaskItem(task,type,today){
  const item=document.createElement('li');
  if(!['important','once'].includes(type)){item.textContent=`${task.userName}：${task.taskName} ${task.fromdate||''}${task.todate?' ～ '+task.todate:''}`;return item;}
  const info=taskDateInfo(task.fromdate,today),line=text('div','','home-task-line');
  line.appendChild(text('span',task.userName+'：'+task.taskName));line.appendChild(remainingElement(info));
  const dateLine=text('div','','home-task-date');
  dateLine.appendChild(text('span',info.date+(task.startTime?' '+task.startTime.slice(0,5):'')));
  if(['once','important'].includes(type)){
    item.classList.add(task.status==='over'?'home-task-done':'home-task-pending');
    const select=text('select','','home-task-status'),statuses=homeStatuses;
    select.setAttribute('aria-label',task.userName+'：'+task.taskName+'のステータス');
    const current=task.status||'';
    if(!statuses.some(status=>status.code===current)){const option=text('option',current||'未設定');option.value=current;select.appendChild(option);}
    for(const status of statuses){const option=text('option',status.name);option.value=status.code;select.appendChild(option);}
    select.value=current;
    select.addEventListener('change',async()=>{
      select.disabled=true;
      try{await api('/tasks/'+encodeURIComponent(task.taskID)+'/status',{method:'POST',body:JSON.stringify({status:select.value})});await showHome();}
      catch(error){select.value=current;message(error);}
      finally{select.disabled=false;}
    });
    dateLine.appendChild(select);
  }
  item.appendChild(line);item.appendChild(dateLine);return item;
}
async function start() {
  try {
    setupRequired=(await api('/setup-status')).setupRequired;
    if(setupRequired) { $('loginTitle').textContent='管理者の初期登録';$('loginSubmit').textContent='登録';$('setupHint').classList.remove('hidden');$('userIdLabel').classList.add('hidden');$('userID').required=false;return; }
    try {me=await api('/me');await showHome();} catch(error) {if(error.status!==401)throw error;}
  } catch(error){message(error);}
}
$('loginForm').addEventListener('submit',async event=>{
  event.preventDefault();message('');
  try {
    if(setupRequired) {await api('/setup',{method:'POST',body:JSON.stringify({password:$('password').value})});setupRequired=false;$('loginTitle').textContent='ログイン';$('loginSubmit').textContent='ログイン';$('setupHint').classList.add('hidden');$('userIdLabel').classList.remove('hidden');$('userID').required=true;$('userID').value='1';$('password').value='';message('登録しました。ユーザーID 1 でログインしてください。');return;}
    me=await api('/login',{method:'POST',body:JSON.stringify({userID:$('userID').value,password:$('password').value})});$('password').value='';await showHome();
  }catch(error){message(error);}
});
async function showHome(){
  const sequence=++homeLoadSequence,data=await api('/home'+(homeUser?'?userID='+encodeURIComponent(homeUser):''));if(sequence!==homeLoadSequence)return;
  homeStatuses=data.statuses||[];$('login').classList.add('hidden');$('home').classList.remove('hidden');$('navigation').classList.remove('hidden');updateHomeTitle();
  await refreshOfflineAvailability();
  if(sequence!==homeLoadSequence)return;
  $('homeUserFilterLabel').classList.toggle('hidden',me.userGroup!=='admin');
  if(me.userGroup==='admin'){const all=text('option','すべて');all.value='';$('homeUserFilter').replaceChildren(all,...(data.users||[]).map(user=>{const option=text('option',user.userName);option.value=user.userID;return option;}));$('homeUserFilter').value=homeUser;}
  for(const level of ['top','bottom']) {const area=$(level+'Links');area.replaceChildren();for(const link of data.links.filter(x=>x.displayLevel===level&&['web','openweb'].includes(x.linkType)))area.appendChild(makeLink(link));}
  const container=$('tiles');container.replaceChildren();
  for(const tile of data.tiles){
    const card=text(tile.tileID===4?'a':'section','','card tile');
    if(tile.tileID===4){card.href='/student/';card.classList.add('tile-link');}
    const type={2:'important',3:'once',5:'loop'}[tile.tileID],range=['important','once'].includes(type)?reservationRange(type,data.types||[]):null;
    card.appendChild(range?reservationHeading(tile.tileName,range,type):text('h2',tile.tileName));container.appendChild(card);
    if(tile.tileID===1){weather(card);continue;}
    if(tile.tileID===6){renderTodayTasks(card,data.tasks,data.fixedHistory||[],data.today||dateToday(),data.cycles||[]);continue;}
    if(type){const today=data.today||dateToday(),history=data.fixedHistory||[],rows=sortTasksByRemaining(data.tasks.filter(t=>t.taskType===type&&(type==='loop'?fixedTaskVisible(t,history.find(h=>h.taskID===t.taskID),today):!range||reservationInRange(t.fromdate,today,range))),today);if(type==='loop')renderFixedTasks(card,rows,data.cycles||[],history,today);else if(!rows.length)card.appendChild(text('p','対象はありません。','muted'));else{const list=document.createElement('ul');for(const t of rows)list.appendChild(makeTaskItem(t,type,today));card.appendChild(list);}continue;}
    if(tile.tileID===4){if(!data.counts.length)card.appendChild(text('p','学生ユーザーがいません。','muted'));for(const c of data.counts)card.appendChild(text('p',`${c.userName}　予${c.planned}件　累${c.cumulative}件　済${c.done}件`));continue;}
    card.appendChild(text('p','処理待ち','muted'));
  }
}
function makeLink(link){
  const a=text('a',link.linkName,'link');a.href=link.linkTarget;if(link.linkType==='openweb'){a.target='_blank';a.rel='noopener noreferrer';}return a;
}
async function weather(card){
  const stored=JSON.parse(localStorage.getItem('familyWeather')||'null')||{name:'東京',latitude:35.6762,longitude:139.6503};
  const output=text('p',stored.name+'の天気を取得中…');card.appendChild(output);
  const form=document.createElement('form'),input=document.createElement('input'),button=text('button','地域を変更');input.placeholder='地域名（例：Tokyo）';input.setAttribute('aria-label','天気の地域名');form.append(input,button);card.appendChild(form);
  async function load(place){try{const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code&timezone=Asia%2FTokyo`);if(!r.ok)throw new Error();const x=await r.json();output.textContent=`${place.name}　${weatherName(x.current.weather_code)}　${x.current.temperature_2m}℃`;}catch{output.textContent=place.name+'の天気を取得できません。';}}
  form.addEventListener('submit',async event=>{event.preventDefault();if(!input.value.trim())return;try{const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ja&name='+encodeURIComponent(input.value.trim()));const data=await r.json(),p=data.results?.[0];if(!p)throw new Error();const place={name:p.name,latitude:p.latitude,longitude:p.longitude};localStorage.setItem('familyWeather',JSON.stringify(place));await load(place);}catch{output.textContent='地域が見つかりませんでした。';}});
  await load(stored);
}
function weatherName(code){if(code===0)return '晴れ';if(code<=3)return '曇り';if(code<=48)return '霧';if(code<=67||code>=80&&code<=82)return '雨';if(code<=77||code<=86)return '雪';return '雷雨';}
$('logout').addEventListener('click',async()=>{await api('/logout',{method:'POST'});location.reload();});
async function refreshOfflineAvailability(){
  const sequence=++offlineCheckSequence;
  try{const exists=await window.OfflineStore.hasHome();if(sequence===offlineCheckSequence)$('viewOffline').disabled=!exists;}
  catch{if(sequence===offlineCheckSequence)$('viewOffline').disabled=true;}
}
$('viewOffline').addEventListener('click',()=>{if(!$('viewOffline').disabled)location.assign('/pwa/offline.html');});
window.addEventListener?.('pageshow',refreshOfflineAvailability);
function offlineHomeSnapshot(data){
  const today=data.today||dateToday(),tiles=(data.tiles||[]).filter(tile=>tile.tileID!==1),tileIDs=new Set(tiles.map(tile=>tile.tileID));
  const tasks=data.tasks||[],history=data.fixedHistory||[],cycles=data.cycles||[],visible=new Set();
  for(const [id,type] of [[2,'important'],[3,'once'],[5,'loop']]){
    if(!tileIDs.has(id))continue;
    const range=type==='loop'?null:reservationRange(type,data.types||[]);
    for(const task of tasks){
      if(task.taskType!==type)continue;
      const included=type==='loop'?fixedTaskVisible(task,history.find(row=>row.taskID===task.taskID),today)&&(!task.cycleType||cycles.some(cycle=>cycle.code===task.cycleType)):reservationInRange(task.fromdate,today,range);
      if(included)visible.add(task.taskID);
    }
  }
  if(tileIDs.has(6))for(const task of todayTasks(tasks,history,today))visible.add(task.taskID);
  const rows=tasks.filter(task=>visible.has(task.taskID)).map(({taskID,userName,taskName,taskType,fromdate,startTime,todate,status,cycleType,cycleValue})=>({taskID,userName,taskName,taskType,fromdate,startTime,todate,status,cycleType,cycleValue}));
  const scope=homeUser?(data.users||[]).find(user=>user.userID===homeUser)?.userName||homeUser:me.userGroup==='admin'?'すべて':me.userName;
  return {scope,tasks:rows,problems:[],home:{today,tiles:tiles.map(({tileID,tileName})=>({tileID,tileName})),types:(data.types||[]).map(({code,beforeDays,afterDays})=>({code,beforeDays,afterDays})),cycles:cycles.map(({code,name})=>({code,name})),statuses:(data.statuses||[]).map(({code,name})=>({code,name})),fixedHistory:history.filter(row=>visible.has(row.taskID)).map(({taskID,changeDate,status})=>({taskID,changeDate,status})),counts:tileIDs.has(4)?data.counts||[]:[]}};
}
$('saveOffline').addEventListener('click',async()=>{
  const button=$('saveOffline'),status=$('offlineSaveStatus');button.disabled=true;status.textContent='保存中です…';
  try{
    const filter=homeUser?'?userID='+encodeURIComponent(homeUser):'';
    const homeData=await api('/home'+filter),snapshot=offlineHomeSnapshot(homeData);
    await window.OfflineStore.saveList(snapshot);
    offlineCheckSequence++;$('viewOffline').disabled=false;
    status.textContent=`ホームを保存しました：${snapshot.scope}、タスク${snapshot.tasks.length}件。`;
  }catch(error){status.textContent='保存できませんでした：'+error.message;}finally{button.disabled=false;}
});
$('homeUserFilter').addEventListener('change',async()=>{const previous=homeUser;homeUser=$('homeUserFilter').value;try{await showHome();}catch(error){homeUser=previous;$('homeUserFilter').value=previous;message(error);}});
$('addTask').addEventListener('click',async()=>{try{const users=(await api('/users')).filter(u=>!u.delFlag&&(me.userGroup==='admin'||u.userID===me.userID));$('taskUser').replaceChildren(...users.map(u=>{const option=text('option',u.userName);option.value=u.userID;return option;}));$('taskUser').value=me.userID;$('fromdate').value=dateToday();$('todate').value='';$('startTime').value='';$('endTime').value='';$('taskName').value='';$('taskError').textContent='';homeTaskPhoto?.destroy();homeTaskPhoto=createTaskPhotoPicker();$('homeTaskPhoto').replaceChildren(homeTaskPhoto.element);$('taskDialog').showModal();}catch(error){message(error);}});
$('cancelTask').addEventListener('click',()=>{$('taskDialog').close();homeTaskPhoto?.destroy();homeTaskPhoto=null;});
$('taskName').addEventListener('input',()=>{clearTimeout(lookupTimer);lookupTimer=setTimeout(async()=>{try{const rows=await api('/task-names?q='+encodeURIComponent($('taskName').value));$('taskNames').replaceChildren(...rows.map(r=>{const x=document.createElement('option');x.value=r.taskName;return x;}));}catch(error){$('taskError').textContent=error.message;}},200);});
$('taskForm').addEventListener('submit',async event=>{event.preventDefault();try{const data={userID:$('taskUser').value,taskName:$('taskName').value,fromdate:$('fromdate').value,startTime:$('startTime').value,todate:$('todate').value,endTime:$('endTime').value};await api('/temporary-task',taskPhotoRequest(data,homeTaskPhoto));$('taskDialog').close();homeTaskPhoto?.destroy();homeTaskPhoto=null;await showHome();}catch(error){$('taskError').textContent=error.message;}});
start();
setInterval(updateHomeTitle,60000);
