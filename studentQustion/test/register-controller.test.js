const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('科目変更時は対応する分類とデフォルトだけを選択する', async () => {
  const pending = {};
  const api = { categories: id => new Promise(resolve => { pending[id] = resolve; }) };
  let controller;
  const Base = { extend: (_name, methods) => { controller = methods; } };
  const sap = { ui: { define: (_deps, factory) => factory(Base, api, function(){}, {}) } };
  const file = path.join(__dirname,'..','app','problem-management','webapp','controller','Register.controller.js');
  vm.runInNewContext(fs.readFileSync(file,'utf8'), { sap });
  const data = { courseID:'01', categoryID:'01', categories:[], categoryID2:'01' };
  controller.model = () => ({ getProperty: key => data[key.slice(1)], setProperty: (key,value) => { data[key.slice(1)] = value; } });
  controller.busy = () => {};
  controller.error = error => { throw error; };
  const event = (key,value) => ({ getSource: () => ({ setPressed: () => {}, getBindingContext: () => ({ getProperty: name => name === key ? value : undefined }) }) });
  const first = controller.onCourse(event('courseID','02'));
  const second = controller.onCourse(event('courseID','03'));
  pending['03']([{categoryID:'04',defalut:'X'},{categoryID:'05'}]);
  await second;
  pending['02']([{categoryID:'02',defalut:'X'}]);
  await first;
  assert.equal(data.courseID,'03');assert.equal(data.categoryID,'04');assert.equal(data.categories[0].categoryID,'04');
  controller.onCategory(event('categoryID','05'));assert.equal(data.categoryID,'05');
  controller.onCategory2(event('categoryID2','02'));assert.equal(data.categoryID2,'02');
  controller.onCategory2(event('categoryID2',''));assert.equal(data.categoryID2,'');
});
test('新規画面でユーザーのデフォルトを設定する', async () => {
  let controller;
  const api={users:async()=>[{userID:'A',defalut:'X'},{userID:'B'}],courses:async()=>[{courseID:'01',defalut:'X'}],categories2:async()=>[{categoryID2:'01',defalut:'X'}],categories:async()=>[{categoryID:'01',defalut:'X'}]};
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},api,function(){},{})}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','Register.controller.js'),'utf8'),{sap});
  const values={};controller.model=()=>({setProperty:(key,value)=>{values[key]=value;},getProperty:key=>values[key]});controller.busy=()=>{};controller.error=e=>{throw e;};
  await controller.load();assert.equal(values['/userID'],'A');assert.equal(values['/courseID'],'01');assert.equal(values['/categoryID'],'01');assert.equal(values['/categoryID2'],'01');
});

test('登録成功後は選択と説明を保持し、画像だけをクリアする', async () => {
  let controller, form, fail=false, reported;
  const api={register:async value=>{form=value;if(fail)throw new Error('登録失敗');}};
  const sap={ui:{define:(_deps,factory)=>factory({extend:(_name,methods)=>{controller=methods;}},api,function(){},{show:()=>{}})}};
  class FakeFormData { constructor(){this.values={};} append(key,value){this.values[key]=value;} }
  const revoked=[];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','app','problem-management','webapp','controller','Register.controller.js'),'utf8'),{sap,FormData:FakeFormData,URL:{revokeObjectURL:value=>revoked.push(value)}});
  const data={userID:'B',courseID:'02',categoryID:'02',categoryID2:'03',categories:[{categoryID:'02'}],commTxt:'コメント',problemPreview:'blob:problem',answerPreview:'blob:answer'};
  controller.model=()=>({getData:()=>data,getProperty:key=>data[key.slice(1)],setProperty:(key,value)=>{data[key.slice(1)]=value;}});
  controller.files={problem:{name:'p.jpg'},answer:{name:'a.jpg'}};controller.busy=()=>{};controller.error=e=>{reported=e;};
  await controller.onSave();
  assert.equal(form.values.userID,'B');assert.equal(form.values.courseID,'02');assert.equal(form.values.categoryID,'02');assert.equal(form.values.categoryID2,'03');
  assert.equal(data.userID,'B');assert.equal(data.courseID,'02');assert.equal(data.categoryID,'02');assert.equal(data.categoryID2,'03');assert.equal(data.categories.length,1);
  assert.equal(data.commTxt,'コメント');assert.equal(data.problemPreview,'');assert.equal(data.answerPreview,'');assert.equal(Object.keys(controller.files).length,0);assert.equal(revoked.length,2);
  assert.equal(controller.initialComment,'コメント');
  assert.equal(controller.initialSelection.join(','),'B,02,02,03');
  data.commTxt='保持';controller.files={problem:{name:'p.jpg'}};fail=true;await controller.onSave();
  assert.equal(reported.message,'登録失敗');assert.equal(data.commTxt,'保持');assert.equal(controller.files.problem.name,'p.jpg');
});
