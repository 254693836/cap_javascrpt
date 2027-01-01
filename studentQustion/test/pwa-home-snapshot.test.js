const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

test('家庭ホームに表示されるタスクと件数だけを保存する',()=>{
  const window={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/pwa/home-snapshot.js'),'utf8'),{window,Date,Set,Number});
  const data={today:'2027-01-01',users:[{userID:'2',userName:'母'}],tiles:[{tileID:1,tileName:'天気'},{tileID:3,tileName:'予約'},{tileID:4,tileName:'問題一覧'}],types:[{code:'once',beforeDays:5,afterDays:10}],statuses:[],cycles:[],fixedHistory:[],counts:[{userName:'子',planned:2}],tasks:[
    {taskID:1,userName:'母',taskName:'表示',taskType:'once',fromdate:'2027-01-03',photoPath:'secret.jpg'},
    {taskID:2,userName:'母',taskName:'期間外',taskType:'once',fromdate:'2027-02-01'},
    {taskID:3,userName:'母',taskName:'非表示タイル',taskType:'important',fromdate:'2027-01-03'}
  ]};
  const snapshot=window.OfflineHomeSnapshot.create(data,{userID:'1',userGroup:'admin'},'2');
  assert.equal(snapshot.scope,'母');assert.deepEqual(Array.from(snapshot.tasks,row=>row.taskID),[1]);assert.equal(snapshot.tasks[0].photoPath,undefined);assert.equal(snapshot.problems.length,0);assert.deepEqual(Array.from(snapshot.home.tiles,row=>row.tileID),[3,4]);assert.equal(snapshot.home.counts[0].planned,2);
});
