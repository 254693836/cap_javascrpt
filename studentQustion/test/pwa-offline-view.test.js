const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('保存した一覧と写真付き明細を表示・拡大・削除できる',async()=>{
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.textContent='';}
    appendChild(child){this.children.push(child);return child;}
    replaceChildren(...items){this.children=items;}
    addEventListener(name,fn){this.events[name]=fn;}
    setAttribute(name,value){this[name]=value;}
    showModal(){this.open=true;}close(){this.open=false;}
  }
  const ids=['offlineContent','offlineError','photoDialog','photoLarge','closePhoto'],elements=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
  const document={getElementById:id=>elements[id],createElement:tag=>new Element(tag)};
  let records=[{key:'list',kind:'list',savedAt:'2027-01-01T00:00:00Z',data:{scope:'A',tasks:[{taskName:'予定'}],problems:[]}},{key:'problem:1',kind:'problem',savedAt:'2027-01-02T00:00:00Z',data:{problemID:'1',commTxt:'問題の説明'},images:[{name:'問題写真',blob:{}}]}];
  const store={list:async()=>records.slice(),remove:async key=>{records=records.filter(row=>row.key!==key);}},url={createObjectURL:()=> 'blob:test',revokeObjectURL(){}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/pwa/offline-view.js'),'utf8'),{window:{OfflineStore:store},document,URL:url,Date,String,confirm:()=>true,location:{hash:'#details',reload(){}}});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(elements.offlineContent.children.length,2);
  const nodes=node=>[node,...node.children.flatMap(nodes)],all=nodes(elements.offlineContent);
  assert.ok(all.some(node=>node.textContent.includes('問題の説明')));assert.ok(!all.some(node=>node.textContent.includes('予定')));
  const photo=all.find(node=>node.className==='photo-button');assert.ok(photo);photo.events.click();assert.equal(elements.photoDialog.open,true);assert.equal(elements.photoLarge.src,'blob:test');
  elements.closePhoto.events.click();assert.equal(elements.photoDialog.open,false);
  const section=elements.offlineContent.children.find(node=>node.children.some(child=>child.textContent==='保存した問題'));const remove=section.children.find(node=>node.tag==='button'&&node.textContent.includes('削除'));
  await remove.events.click();assert.equal(records.length,1);assert.equal(elements.offlineContent.children.length,1);
});

test('一覧をホームのタイルに分け、保存時の件数と期限を表示する',async()=>{
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.textContent='';}
    appendChild(child){this.children.push(child);return child;}replaceChildren(...items){this.children=items;}
    addEventListener(name,fn){this.events[name]=fn;}setAttribute(name,value){this[name]=value;}showModal(){}close(){}
  }
  const ids=['offlineContent','offlineError','photoDialog','photoLarge','closePhoto'],elements=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
  const document={getElementById:id=>elements[id],createElement:tag=>new Element(tag)};
  const data={scope:'すべて',tasks:[{taskID:1,userName:'父',taskName:'予約A',taskType:'once',fromdate:'2026-12-27',status:'new'},{taskID:2,userName:'子',taskName:'宿題',taskType:'loop',cycleType:'daily',fromdate:'2026-12-28'}],problems:[{problemID:'P1',commTxt:'算数'}],home:{today:'2026-12-28',tiles:[{tileID:3,tileName:'個別予約'},{tileID:4,tileName:'問題一覧'},{tileID:5,tileName:'固定タスク'},{tileID:6,tileName:'当日タスク'}],types:[{code:'once',beforeDays:5,afterDays:10}],cycles:[{code:'daily',name:'毎日'}],statuses:[{code:'new',name:'新規'}],fixedHistory:[],counts:[{userName:'子',planned:2,cumulative:3,done:1}]}};
  data.home.tiles.unshift({tileID:1,tileName:'天気'});
  const window={OfflineStore:{list:async()=>[{key:'list',kind:'list',savedAt:'2026-12-28T00:00:00Z',data},{key:'studentList',kind:'studentList',savedAt:'2026-12-29T00:00:00Z',data:{problems:[{problemID:'P1',commTxt:'算数'},{problemID:'P2',commTxt:'国語'}]}},{key:'task:1',kind:'task',savedAt:'2026-12-29T00:00:00Z',data:{taskID:1}}]}},location={hash:'',reload(){}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/pwa/offline-view.js'),'utf8'),{window,document,URL:{revokeObjectURL(){}},Date,String,confirm:()=>true,location});
  await new Promise(resolve=>setImmediate(resolve));
  const nodes=node=>[node,...node.children.flatMap(nodes)],all=nodes(elements.offlineContent),tiles=all.filter(node=>node.className?.split(' ').includes('offline-tile'));
  assert.equal(tiles.length,4);assert.ok(all.some(node=>node.textContent.includes('予約A')));assert.ok(all.some(node=>node.textContent.includes('宿題')));assert.ok(all.some(node=>node.textContent.includes('予2件　累3件　済1件')));assert.ok(!all.some(node=>node.textContent.startsWith('課題一覧（')));assert.ok(!all.some(node=>node.textContent.startsWith('すべてのタスク（')));
  assert.ok(!all.some(node=>node.textContent==='天気'));
  assert.ok(!all.some(node=>node.textContent==='個別に保存した明細を見る'));
  assert.ok(!all.some(node=>node.textContent==='課題一覧を見る'));
  const actions=elements.offlineContent.children.at(-1);
  assert.deepEqual(actions.children.map(node=>node.textContent),['一時問題削除','一時HomePage削除']);
  const problemTile=tiles.find(tile=>tile.children.some(child=>child.textContent==='問題一覧'));
  assert.ok(problemTile.children.some(child=>child.textContent.startsWith('※保存：')&&child.textContent.endsWith('　2件')));
  assert.ok(!all.some(node=>node.tag==='h2'&&node.textContent==='課題記録（保存済み一覧）'));
  assert.equal(problemTile.role,'button');problemTile.events.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(location.hash,'#problems');
  let current=nodes(elements.offlineContent);assert.ok(current.some(node=>node.textContent==='課題記録（保存済み一覧）'));
  current.find(node=>node.tag==='button'&&node.textContent.includes('算数')).events.click();await new Promise(resolve=>setImmediate(resolve));
  current=nodes(elements.offlineContent);assert.equal(location.hash,'#problem=P1');assert.ok(current.some(node=>node.textContent==='問題明細・復習（保存済み）'));assert.ok(current.some(node=>node.textContent.includes('写真は保存されていません')));
  current.find(node=>node.tag==='button'&&node.textContent==='>>').events.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(location.hash,'#problem=P2');
  current=nodes(elements.offlineContent);assert.ok(current.some(node=>node.className==='problem-summary'&&node.textContent==='P2 /  /  /  /  / 国語'));
  current.find(node=>node.tag==='button'&&node.textContent==='<<').events.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(location.hash,'#problem=P1');
});
