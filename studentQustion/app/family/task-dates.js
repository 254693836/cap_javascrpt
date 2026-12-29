'use strict';
function createTaskDatePicker(onChange){
  const area=document.createElement('fieldset');area.className='task-date-picker';const legend=text('legend','開始日');area.appendChild(legend);
  const toolbar=document.createElement('div');toolbar.className='toolbar task-date-toolbar';
  const previous=text('button','先月'),heading=text('strong',''),next=text('button','次月');previous.type=next.type='button';toolbar.append(previous,heading,next);area.appendChild(toolbar);
  const grid=document.createElement('div');grid.className='task-date-grid';area.appendChild(grid);
  const summary=text('p','','task-date-summary');summary.setAttribute('aria-live','polite');area.appendChild(summary);
  const selected=new Set();let month=dateToday().slice(0,7),multiple=false;
  function render(){
    const [year,number]=month.split('-').map(Number),first=new Date(Date.UTC(year,number-1,1));heading.textContent=`${year}年${number}月`;grid.replaceChildren();
    for(const day of ['日','月','火','水','木','金','土'])grid.appendChild(text('span',day,'task-date-weekday'));
    for(let n=0;n<first.getUTCDay();n++)grid.appendChild(document.createElement('span'));
    const count=new Date(Date.UTC(year,number,0)).getUTCDate();
    for(let day=1;day<=count;day++){
      const value=month+'-'+String(day).padStart(2,'0'),button=text('button',String(day));button.type='button';button.setAttribute('aria-label',value);button.setAttribute('aria-pressed',String(selected.has(value)));
      button.addEventListener('click',()=>{if(selected.has(value))selected.delete(value);else{if(!multiple)selected.clear();selected.add(value);}render();onChange();});grid.appendChild(button);
    }
    const values=[...selected].sort();summary.textContent=values.length?`選択日（${values.length}日）：${values.join('、')}`:'開始日を選択してください。';
    previous.disabled=month==='0100-01';next.disabled=month==='9998-12';
  }
  function move(delta){const [year,number]=month.split('-').map(Number),date=new Date(Date.UTC(year,number-1+delta,1));month=date.toISOString().slice(0,7);render();}
  previous.addEventListener('click',()=>move(-1));next.addEventListener('click',()=>move(1));render();
  return {element:area,getDates:()=>[...selected].sort(),setDates(values){selected.clear();for(const value of values)if(value)selected.add(value);render();},setMultiple(value){multiple=!!value;legend.textContent=multiple?'開始日（複数選択可）':'開始日';if(!multiple&&selected.size>1){const first=[...selected].sort()[0];selected.clear();selected.add(first);}render();}};
}
