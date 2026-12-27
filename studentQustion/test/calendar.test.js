const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('カレンダーは7列を表示し、予定と復習の数字を太字にする',async()=>{
  class Element {constructor(tag){this.tag=tag;this.children=[];this.events={};this.textContent='';}append(...items){this.children.push(...items);}replaceChildren(){this.children=[];}addEventListener(name,fn){this.events[name]=fn;}setAttribute(name,value){this[name]=value;}}
  const elements=Object.fromEntries(['month','calendarMessage','calendarDays','previous','next','calendarUsers'].map(id=>[id,new Element(id)]));
  const document={getElementById:id=>elements[id],createElement:tag=>new Element(tag),createTextNode:text=>({textContent:text})};
  const requests=[];const fetch=async url=>{requests.push(url);if(url.includes('/Users?'))return {ok:true,json:async()=>({value:[{userID:'A',userName:'Aさん',defalut:'X'},{userID:'B',userName:'Bさん'}]})};const month=new URL(url,'http://localhost').searchParams.get('month');return {ok:true,json:async()=>({cumulativeBeforeStart:5,planned:[{day:month+'-01',count:12}],reviewed:[{day:month+'-01',count:24}]})};};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','admin','calendar.js'),'utf8'),{document,fetch,Intl,Date,Map,URL,location:{origin:'http://localhost'}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(elements.calendarDays.children.length>=4);
  for(const week of elements.calendarDays.children)assert.equal(week.children.length,7);
  const days=elements.calendarDays.children.flatMap(week=>week.children);
  const today=days.filter(day=>day['aria-current']==='date');assert.equal(today.length,1);assert.match(today[0].className,/today/);
  const first=days.find(day=>day.children[1].children[0].children[1].textContent==='12');
  assert.ok(first);const [planned,cumulative,reviewed]=first.children[1].children;
  assert.equal(planned.children[0].textContent,'予');assert.equal(planned.children[1].tag,'strong');assert.equal(planned.children[1].textContent,'12');
  assert.equal(cumulative.children[0].textContent,'累');assert.equal(cumulative.children[1].tag,'strong');assert.equal(cumulative.children[1].textContent,'17');
  assert.equal(reviewed.children[0].textContent,'済');assert.equal(reviewed.children[1].tag,'strong');assert.equal(reviewed.children[1].textContent,'24');
  assert.equal(elements.calendarUsers.children[0]['aria-pressed'],'true');assert.match(requests.at(-1),/userID=A/);
  elements.calendarUsers.children[1].events.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(elements.calendarUsers.children[1]['aria-pressed'],'true');assert.match(requests.at(-1),/userID=B/);
  elements.next.events.click();await new Promise(resolve=>setImmediate(resolve));assert.match(requests.at(-1),/userID=B/);
});
