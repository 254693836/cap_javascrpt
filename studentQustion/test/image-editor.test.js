const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('ペンの線を回転・切り抜き後の画像に含める', async () => {
  let editor, overlay, outputStrokes=0;
  const context=()=>({save(){},restore(){},translate(){},rotate(){},scale(){},drawImage(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},arc(){},fill(){},stroke(){if(this.isOutput)outputStrokes++;}});
  const makeCanvas=()=>{const listeners={},ctx=context();return {width:0,height:0,listeners,getContext:()=>ctx,getBoundingClientRect(){return {left:0,top:0,width:this.width,height:this.height};},setPointerCapture(){},addEventListener:(name,fn)=>{listeners[name]=fn;},toBlob:callback=>{ctx.isOutput=true;callback({});},_ctx:ctx};};
  const controls={},canvas=makeCanvas();
  overlay={querySelector:selector=>selector==='canvas'?canvas:selector==='input[type="color"]'?{value:'#ff0000'}:(controls[selector] ||= {setAttribute(){}}),remove(){}};
  const document={body:{appendChild(){}},createElement:tag=>tag==='div'?overlay:makeCanvas()};
  class Image {constructor(){this.naturalWidth=400;this.naturalHeight=300;}set src(_value){queueMicrotask(()=>this.onload());}}
  class File {constructor(_parts,name,options){this.name=name;this.type=options.type;}}
  const sap={ui:{define:(_deps,factory)=>{editor=factory();}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','model','imageEditor.js'),'utf8'),{sap,document,Image,File,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},Math});
  const result=editor({});await new Promise(resolve=>setImmediate(resolve));
  controls['[data-action="pen"]'].onclick();
  canvas.listeners.pointerdown({clientX:20,clientY:30,pointerId:1,preventDefault(){}});
  canvas.listeners.pointermove({clientX:80,clientY:90});canvas.listeners.pointerup({clientX:90,clientY:100});
  controls['[data-action="rotate"]'].onclick();controls['[data-action="crop"]'].onclick();
  canvas.listeners.pointerdown({clientX:10,clientY:10,pointerId:1,preventDefault(){}});canvas.listeners.pointerup({clientX:100,clientY:120});
  // The saved canvas must render the retained stroke, not only the preview.
  let savedContext;const oldCreate=document.createElement;document.createElement=tag=>{const element=oldCreate(tag);if(tag==='canvas'){savedContext=element._ctx;const stroke=savedContext.stroke;savedContext.stroke=function(){outputStrokes++;stroke.call(this);};}return element;};
  controls['[data-action="apply"]'].onclick();const file=await result;
  assert.equal(file.type,'image/jpeg');assert.ok(outputStrokes>0);
});
