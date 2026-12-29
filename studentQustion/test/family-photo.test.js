const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('タスク写真の撮影・選択、プレビューと送信形式',()=>{
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.attributes={};this.textContent='';}
    appendChild(child){this.children.push(child);return child;}
    setAttribute(name,value){this.attributes[name]=value;}
    addEventListener(name,callback){this.events[name]=callback;}
    click(){this.clicked=true;}
  }
  class FormData{constructor(){this.items=[];}append(...args){this.items.push(args);}}
  const revoked=[],document={createElement:tag=>new Element(tag)},URL={createObjectURL:()=> 'blob:photo',revokeObjectURL:value=>revoked.push(value)};
  const source=fs.readFileSync(path.join(__dirname,'../app/family/common.js'),'utf8');
  const {picker,request}=vm.runInNewContext(source+'\n({picker:createTaskPhotoPicker,request:taskPhotoRequest})',{document,URL,FormData,JSON,encodeURIComponent});
  const ui=picker({taskID:12,photoPath:'task/example.png'}),controls=ui.element.children[1],camera=controls.children[1],fileInput=controls.children[3],preview=ui.element.children[3];
  assert.equal(camera.attributes.capture,'environment');assert.equal(fileInput.attributes.capture,undefined);assert.match(preview.src,/^\/family\/api\/tasks\/12\/photo\?v=task%2Fexample.png&view=\d+-\d+$/);
  assert.notEqual(picker({taskID:12,photoPath:'task/new.png'}).element.children[3].src,preview.src);
  controls.children[0].events.click();assert.equal(camera.clicked,true);
  const file={name:'test.png',type:'image/png',size:100};fileInput.files=[file];fileInput.events.change();assert.equal(ui.getFile(),file);assert.equal(preview.src,'blob:photo');
  const result=request({taskName:'写真'},ui);assert.equal(result.method,'POST');assert.equal(result.body.items[0][0],'payload');assert.equal(JSON.parse(result.body.items[0][1]).taskName,'写真');assert.equal(result.body.items[1][1],file);
  fileInput.files=[{name:'large.png',type:'image/png',size:11*1024*1024}];fileInput.events.change();assert.equal(ui.getFile(),file);assert.match(ui.element.children[2].textContent,/10MB/);
  ui.destroy();assert.deepEqual(revoked,['blob:photo']);
});
