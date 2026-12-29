const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('開始日を複数月から選択・解除できる',()=>{
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.attributes={};}
    appendChild(child){this.children.push(child);return child;}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    setAttribute(name,value){this.attributes[name]=value;}
    addEventListener(name,handler){this.events[name]=handler;}
  }
  const document={createElement:tag=>new Element(tag)};
  const text=(tag,value,cls)=>Object.assign(new Element(tag),{textContent:value,className:cls});
  const picker=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/family/task-dates.js'),'utf8')+'\ncreateTaskDatePicker',{document,text,dateToday:()=> '2026-12-29',Date,Set,String});
  let changes=0;const ui=picker(()=>changes++),toolbar=ui.element.children[1],grid=ui.element.children[2];
  ui.setMultiple(true);
  const day=value=>grid.children.find(child=>child.attributes['aria-label']===value);
  day('2026-12-01').events.click();day('2026-12-15').events.click();assert.equal(day('2026-12-15').attributes['aria-pressed'],'true');
  toolbar.children[2].events.click();day('2027-01-03').events.click();toolbar.children[0].events.click();day('2026-12-01').events.click();
  assert.deepEqual(Array.from(ui.getDates()),['2026-12-15','2027-01-03']);assert.equal(changes,4);assert.match(ui.element.children[3].textContent,/2日/);
  ui.setMultiple(false);assert.deepEqual(Array.from(ui.getDates()),['2026-12-15']);day('2026-12-20').events.click();assert.deepEqual(Array.from(ui.getDates()),['2026-12-20']);
  ui.setMultiple(true);ui.setDates(['2026-12-20']);day('2026-12-21').events.click();assert.deepEqual(Array.from(ui.getDates()),['2026-12-20','2026-12-21']);
});
