(() => {
  'use strict';
  const initial=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit'}).formatToParts(new Date());
  const parts=Object.fromEntries(initial.map(x=>[x.type,x.value]));
  let current=new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,1)),requestId=0,selectedUser='',users=[];
  const $=id=>document.getElementById(id);
  async function load(){
    const id=++requestId,year=current.getUTCFullYear(),month=current.getUTCMonth(),key=`${year}-${String(month+1).padStart(2,'0')}`;
    $('month').textContent=`${year}年${month+1}月`;$('calendarMessage').textContent='';$('calendarDays').replaceChildren();
    $('previous').disabled=key==='1900-01';$('next').disabled=key==='9998-12';
    try{
      const response=await fetch('/admin-master/calendar-data?month='+encodeURIComponent(key)+'&userID='+encodeURIComponent(selectedUser),{cache:'no-store'});
      if(!response.ok)throw new Error('カレンダーを読み込めませんでした。');
      const data=await response.json();if(id!==requestId)return;
      const planned=new Map(data.planned.map(x=>[x.day,x.count])),reviewed=new Map(data.reviewed.map(x=>[x.day,x.count]));
      let cumulative=data.cumulativeBeforeStart;
      const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const day=new Date(current);day.setUTCDate(1-day.getUTCDay());
      do {
        const tr=document.createElement('tr');
        for(let i=0;i<7;i++){
          const date=day.toISOString().slice(0,10),td=document.createElement('td');
          cumulative+=planned.get(date)||0;
          if(day.getUTCMonth()!==month)td.className='otherMonth';
          if(date===today){td.className+=(td.className?' ':'')+'today';td.setAttribute('aria-current','date');}
          const number=document.createElement('span');number.className='calendarDate';number.textContent=String(day.getUTCDate());
          const counts=document.createElement('div');counts.className='calendarCounts';
          for(const [label,description,value] of [['予','予定',planned.get(date)||0],['累','累計',cumulative],['済','復習',reviewed.get(date)||0]]){
            const line=document.createElement('span'),number=document.createElement('strong');
            line.setAttribute('aria-label',description+value+'件');line.append(document.createTextNode(label));number.textContent=String(value);line.append(number,document.createTextNode('件'));counts.append(line);
          }
          td.append(number,counts);tr.append(td);day.setUTCDate(day.getUTCDate()+1);
        }
        $('calendarDays').append(tr);
      } while(day.getUTCMonth()===month && day.getUTCFullYear()===year);
    }catch(error){if(id===requestId)$('calendarMessage').textContent=error.message;}
  }
  $('previous').addEventListener('click',()=>{if(!selectedUser)return;current=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()-1,1));load();});
  $('next').addEventListener('click',()=>{if(!selectedUser)return;current=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+1,1));load();});
  async function initialize(){
    try{
      let url='/odata/v4/student/Users?$orderby=userID';
      while(url){
        const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw new Error('ユーザーを読み込めませんでした。');
        const data=await response.json();users.push(...data.value);
        if(data['@odata.nextLink']){const next=new URL(data['@odata.nextLink'],new URL(url,location.origin));if(next.origin!==location.origin)throw new Error('ユーザーを読み込めませんでした。');url=next.href;}else url=null;
      }
      if(!users.length)throw new Error('利用できるユーザーがありません。');
      selectedUser=(users.find(user=>user.defalut==='X')||users[0]).userID;
      for(const user of users){
        const button=document.createElement('button');button.type='button';button.textContent=user.userName;button.setAttribute('aria-pressed',String(user.userID===selectedUser));
        button.addEventListener('click',()=>{selectedUser=user.userID;for(const item of $('calendarUsers').children)item.setAttribute('aria-pressed',String(item===button));load();});
        $('calendarUsers').append(button);
      }
      await load();
    }catch(error){$('calendarMessage').textContent=error.message;}
  }
  initialize();
})();
