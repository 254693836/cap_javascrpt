'use strict';
(function(){
  const content=document.getElementById('offlineContent'),error=document.getElementById('offlineError'),urls=[];
  function text(tag,value,cls){const element=document.createElement(tag);element.textContent=value??'';if(cls)element.className=cls;return element;}
  function add(parent,tag,value,cls){const element=text(tag,value,cls);parent.appendChild(element);return element;}
  function showDate(value){const date=new Date(value);return Number.isNaN(date.getTime())?'不明':date.toLocaleString('ja-JP');}
  function removeButton(container,record,label='この保存データを削除'){const button=add(container,'button',label);button.type='button';button.addEventListener('click',async()=>{const message=record.kind==='studentList'?'課題一覧と、一覧に含まれる問題の明細・写真をこの端末から削除しますか？':'この端末に保存したデータを削除しますか？';if(!confirm(message))return;try{await window.OfflineStore.remove(record.key);await render();}catch(e){error.textContent='削除できませんでした：'+e.message;}});}
  function taskLine(item){const values=[item.userName,item.taskName,item.typeName||item.taskType,item.fromdate,item.startTime?.slice(0,5),item.todate?'終了 '+item.todate:'',item.taskType==='loop'?'':item.statusName||item.status];return values.filter(Boolean).join('　');}
  function problemLine(item){return [item.userName,item.problemID,item.courseName,item.categoryName,item.commTxt,item.statusName,item.reviewStandardDate?'復習標準日 '+item.reviewStandardDate:''].filter(Boolean).join('　');}
  function dateInfo(value,today){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')||!/^\d{4}-\d{2}-\d{2}$/.test(today||''))return {label:'—',days:null};
    const date=new Date(value+'T00:00:00Z'),current=new Date(today+'T00:00:00Z'),days=(date-current)/86400000;
    if(!Number.isInteger(days)||Number.isNaN(date.getTime()))return {label:'—',days:null};
    return {label:value.slice(2)+'('+['日','月','火','水','木','金','土'][date.getUTCDay()]+')',days};
  }
  function statusFor(task,history,today){
    if(task.taskType!=='loop')return task.status||'new';
    const row=history.find(item=>item.taskID===task.taskID);if(!row?.changeDate)return 'new';
    const current=new Date(today+'T00:00:00Z'),days=(current-new Date(row.changeDate+'T00:00:00Z'))/86400000;
    if(!Number.isInteger(days)||days<0)return 'new';
    const valid=task.cycleType==='daily'?days===0:task.cycleType==='week'?days<=(current.getUTCDay()+6)%7:task.cycleType==='month'?today.slice(0,7)===row.changeDate.slice(0,7):task.cycleType==='days'?days<=Number(task.cycleValue):false;
    return valid?row.status:'new';
  }
  function fixedVisible(task,history,today){
    if(task.todate&&task.todate<today)return false;if(!task.fromdate)return true;
    const days=dateInfo(task.fromdate,today).days;if(days===null)return false;if(days<0)return statusFor(task,history,today)!=='over';if(days===0)return true;
    const current=new Date(today+'T00:00:00Z'),end=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+2,0));
    const limit=task.cycleType==='daily'?1:task.cycleType==='week'?13-(current.getUTCDay()+6)%7:task.cycleType==='month'?(end-current)/86400000:task.cycleType==='days'&&/^[1-9]\d{0,8}$/.test(task.cycleValue||'')?Number(task.cycleValue):null;
    return limit!==null&&days<=limit;
  }
  function taskCardItem(list,task,home,cycleLabel){
    const info=dateInfo(task.fromdate,home.today),status=statusFor(task,home.fixedHistory,home.today),known=task.taskType!=='loop'||home.hasHistory,item=add(list,'li','',known?(status==='over'?'done':'pending'):'');
    const line=add(item,'div',`${task.userName||''}：${task.taskName||''}　`);if(task.taskType!=='loop'){add(line,'span','残');add(line,'strong',info.days===null?'—':String(info.days),info.days<0?'overdue':'');add(line,'span','日');}
    const date=add(item,'div','','task-date');add(date,'span',(task.taskType==='loop'?(cycleLabel?cycleLabel+'_':'')+'次：':'')+info.label+(task.startTime?' '+task.startTime.slice(0,5):''));
    if(task.taskType==='loop'){add(date,'span','残');add(date,'strong',info.days===null?'—':String(info.days),info.days<0?'overdue':'');add(date,'span','日');}
    const name=home.statuses.find(item=>item.code===status)?.name||(task.taskType==='loop'?({new:'新規',doing:'作業中',over:'完了'}[status]||status):task.statusName||status);
    add(date,'span',(known?name:'履歴未保存')+'（保存時）','status');
  }
  function showHome(parent,data,record,studentList){
    const tasks=Array.isArray(data.tasks)?data.tasks:[],problems=Array.isArray(data.problems)?data.problems:[],saved=data.home||{};
    const home={today:saved.today||String(data.savedAt||record.savedAt).slice(0,10),tiles:saved.tiles||[{tileID:2,tileName:'重要一覧'},{tileID:3,tileName:'個別予約'},{tileID:4,tileName:'問題一覧'},{tileID:5,tileName:'固定タスク'},{tileID:6,tileName:'当日タスク'}],types:saved.types||[],cycles:saved.cycles||[{code:'daily',name:'毎日'},{code:'week',name:'週'},{code:'month',name:'月'},{code:'days',name:'日数'}],statuses:saved.statuses||[],hasHistory:Array.isArray(saved.fixedHistory),fixedHistory:saved.fixedHistory||[],counts:saved.counts||[]};
    const grid=document.createElement('div');grid.className='offline-tiles';parent.appendChild(grid);
    for(const tile of home.tiles){
      if(tile.tileID===1)continue;
      const card=document.createElement('article');card.className='offline-tile';grid.appendChild(card);add(card,'h3',tile.tileName||'タスク');
      if(tile.tileID===4){if(home.counts.length){for(const count of home.counts)add(card,'p',`${count.userName}　予${count.planned}件　累${count.cumulative}件　済${count.done}件`);}else add(card,'p',`保存した課題 ${problems.length}件`);if(studentList)add(card,'p','※保存：'+showDate(studentList.savedAt)+'　'+studentList.data.problems.length+'件','meta');card.className+=' offline-tile-link';card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','保存した問題一覧を見る');const open=()=>go('#problems');card.addEventListener('click',open);card.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}});continue;}
      const type={2:'important',3:'once',5:'loop'}[tile.tileID];
      let rows=type?tasks.filter(task=>task.taskType===type):tile.tileID===6?tasks.filter(task=>['important','once'].includes(task.taskType)?task.fromdate===home.today:task.taskType==='loop'&&(!task.todate||task.todate>=home.today)&&((task.fromdate&&task.fromdate<=home.today)||home.fixedHistory.some(item=>item.taskID===task.taskID&&item.changeDate===home.today))):[];
      if(type==='loop')rows=rows.filter(task=>fixedVisible(task,home.fixedHistory,home.today));
      else if(type){const range=home.types.find(item=>item.code===type),before=range?.beforeDays??(type==='important'?50:5),after=range?.afterDays??(type==='important'?300:10);rows=rows.filter(task=>{const days=dateInfo(task.fromdate,home.today).days;return days!==null&&days>=-before&&days<=after;});}
      rows=rows.slice().sort((a,b)=>(dateInfo(a.fromdate,home.today).days??Infinity)-(dateInfo(b.fromdate,home.today).days??Infinity));
      if(!rows.length){add(card,'p',type||tile.tileID===6?'対象はありません。':'オフラインでは表示できません。','meta');continue;}
      if(type==='loop'){
        for(const cycle of [...home.cycles,{code:'',name:'周期未設定'}]){const group=rows.filter(task=>(task.cycleType||'')===cycle.code);if(!group.length)continue;add(card,'h4',cycle.name);const list=document.createElement('ul');for(const task of group)taskCardItem(list,task,home);card.appendChild(list);}
      }else{const list=document.createElement('ul');for(const task of rows){const cycle=home.cycles.find(item=>item.code===task.cycleType);taskCardItem(list,task,home,cycle?.name||'周期未設定');}card.appendChild(list);}
    }
  }
  function details(parent,data,fields){const list=document.createElement('dl');for(const [key,label] of fields){const value=data[key];if(value===undefined||value===null||value==='')continue;add(list,'dt',label,'meta');add(list,'dd',String(value));}parent.appendChild(list);}
  function image(parent,picture){const url=URL.createObjectURL(picture.blob);urls.push(url);const button=document.createElement('button');button.type='button';button.className='photo-button';button.setAttribute('aria-label',picture.name+'を拡大');const image=document.createElement('img');image.src=url;image.alt=picture.name;image.className='offline-image';button.appendChild(image);button.addEventListener('click',()=>{const large=document.getElementById('photoLarge');large.src=url;large.alt=picture.name;document.getElementById('photoDialog').showModal();});parent.appendChild(button);}
  function go(hash){if(location.hash===hash||!window.addEventListener){location.hash=hash;render();}else location.hash=hash;}
  function showProblems(records){
    const snapshot=records.find(r=>r.kind==='studentList')||records.find(r=>r.kind==='list');
    const rows=snapshot?.data?.problems||[],section=document.createElement('section');content.appendChild(section);add(section,'h2','課題記録（保存済み一覧）');
    const back=add(section,'button','ホームへ');back.addEventListener('click',()=>go(''));
    if(!snapshot)add(section,'p','課題一覧は保存されていません。');
    else{add(section,'p','保存：'+showDate(snapshot.savedAt)+'　'+rows.length+'件','meta');
      for(const row of rows){const button=add(section,'button',problemLine(row)||row.problemID);button.type='button';button.addEventListener('click',()=>go('#problem='+encodeURIComponent(row.problemID)));section.appendChild(document.createElement('br'));}}
    add(section,'p','写真を見るには、オンライン時に課題一覧から保存してください。','meta');
  }
  function showProblem(records,id){
    const snapshot=records.find(r=>r.kind==='studentList')||records.find(r=>r.kind==='list');
    const rows=snapshot?.data?.problems||[],index=rows.findIndex(r=>String(r.problemID)===id),record=records.find(r=>r.kind==='problem'&&String(r.data.problemID)===id),data=record?.data||rows[index];
    const section=document.createElement('section');content.appendChild(section);add(section,'h2','問題明細・復習（保存済み）');
    const back=add(section,'button','課題一覧へ');back.addEventListener('click',()=>go('#problems'));
    const previous=add(section,'button','<<');previous.disabled=index<=0;previous.addEventListener('click',()=>go('#problem='+encodeURIComponent(rows[index-1].problemID)));
    const next=add(section,'button','>>');next.disabled=index<0||index>=rows.length-1;next.addEventListener('click',()=>go('#problem='+encodeURIComponent(rows[index+1].problemID)));
    if(!data){add(section,'p','この問題は保存されていません。');return;}
    add(section,'p',[data.problemID,data.userName,data.courseName,data.categoryName,data.category2Name,data.commTxt].map(value=>value??'').join(' / '),'problem-summary');
    if(!record)add(section,'p','写真は保存されていません。オンライン時に課題一覧から保存してください。','meta');
    else {add(section,'p','明細の保存：'+showDate(record.savedAt),'meta');for(const picture of record.images||[]){add(section,'h3',picture.name);image(section,picture);}}
  }
  async function render(){
    for(const url of urls.splice(0))URL.revokeObjectURL(url);content.replaceChildren();error.textContent='';
    try{
      const records=await window.OfflineStore.list();if(location.hash==='#problems'){showProblems(records);return;}if(location.hash?.startsWith('#problem=')){try{showProblem(records,decodeURIComponent(location.hash.slice(9)));}catch{add(content,'p','問題IDが正しくありません。');}return;}if(!records.length){add(content,'p','保存したデータはありません。自宅で接続中に「off-line保存」を押してください。');return;}
      const detailView=location.hash==='#details';
      if(detailView){const header=document.createElement('section');content.appendChild(header);add(header,'h2','個別に保存した明細');const back=add(header,'button','ホームへ');back.addEventListener('click',()=>go(''));if(!records.some(record=>record.kind==='task'||record.kind==='problem'))add(header,'p','個別に保存した明細はありません。');}
      for(const record of records.sort((a,b)=>String(b.savedAt).localeCompare(String(a.savedAt)))){
        if(detailView?!['task','problem'].includes(record.kind):['task','problem','studentList'].includes(record.kind))continue;
        const section=document.createElement('section');content.appendChild(section);
        if(record.kind==='list'){
          const data=record.data;add(section,'h2','家庭のホーム（保存時点）');add(section,'p',`対象：${data.scope}　保存：${showDate(record.savedAt)}`,'meta');
          if(data.studentMappingMissing)add(section,'p','学生課題ユーザーの対応付けがないため、課題一覧は保存されていません。','meta');
          showHome(section,data,record,records.find(item=>item.kind==='studentList'));
        }else{
          const task=record.kind==='task',data=record.data;add(section,'h2',task?'保存したタスク':'保存した問題');add(section,'p',`保存：${showDate(record.savedAt)}`,'meta');add(section,'p',task?taskLine(data):problemLine(data));
          details(section,data,task?[['taskID','タスクID'],['userID','ユーザーID'],['userName','ユーザー'],['taskName','タスク名'],['sortid','表示順'],['typeName','種類'],['cycleType','周期タイプ'],['cycleValue','周期値'],['comment','コメント'],['fromdate','開始日'],['startTime','開始時間'],['todate','終了日'],['endTime','完了時間'],['completedDate','完了日付'],['statusName','ステータス'],['visibleLabel','表示'],['calendarDate','表示日'],['historyStatus','履歴ステータス']]:[['problemID','問題ID'],['userName','ユーザー'],['courseName','科目'],['categoryName','分類'],['category2Name','分類2'],['commTxt','説明'],['statusName','ステータス'],['reviewCnt','復習回数'],['createDate','登録日付'],['lastStudy','最後復習'],['studyHistory','復習履歴'],['reviewRound','復習回目'],['reviewStartDate','復習開始日'],['reviewStandardDate','復習標準日']]);
          for(const picture of record.images||[]){add(section,'h3',picture.name);image(section,picture);}
        }
        if(detailView)removeButton(section,record);
      }
      if(!detailView){const student=records.find(record=>record.kind==='studentList'),home=records.find(record=>record.kind==='list');if(student||home){const actions=document.createElement('section');content.appendChild(actions);if(student)removeButton(actions,student,'一時問題削除');if(home)removeButton(actions,home,'一時HomePage削除');}}
    }catch(e){error.textContent='保存データを読み込めませんでした：'+e.message;}
  }
  window.addEventListener?.('hashchange',render);
  document.getElementById('closePhoto').addEventListener('click',()=>document.getElementById('photoDialog').close());render();
})();
