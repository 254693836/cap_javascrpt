const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname,'..');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jc1sAAAAASUVORK5CYII=','base64');
let tmp, server, serverEnv, base, logs = '';
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
before(async () => {
  tmp=await fs.mkdtemp(path.join(os.tmpdir(),'cap-student-'));
  const db=path.join(tmp,'db.sqlite');
  const env={...process.env,CDS_REQUIRES_DB_CREDENTIALS_URL:db,STUDENT_UPLOAD_DIR:path.join(tmp,'uploads'),PORT:'0'};
  serverEnv=env;
  const deploy=spawn(process.execPath,[path.join(root,'node_modules/@sap/cds-dk/bin/cds.js'),'deploy','--to','sqlite:'+db],{cwd:root,env});
  let out=''; deploy.stdout.on('data',d=>out+=d);deploy.stderr.on('data',d=>out+=d);
  assert.equal(await new Promise((resolve,reject)=>{deploy.on('error',reject);deploy.on('exit',resolve);}),0,out);
  const oldDb=new (require('better-sqlite3'))(db);
  try {
    assert.equal(oldDb.prepare("SELECT userName FROM student_User WHERE userID='A'").get().userName,'Aさん');
    const views=oldDb.prepare("SELECT name, sql FROM sqlite_master WHERE type='view'").all();
    for(const view of views) oldDb.exec('DROP VIEW "'+view.name.replace(/"/g,'""')+'"');
    oldDb.exec('DROP TABLE student_reviewHistory');
    oldDb.exec('DROP TABLE student_reviewHistorySequence');
    oldDb.exec('DROP TABLE student_reviewRule');
    for(const name of ['createDate','lastStudy','studyHistory','categoryID2','userID','reviewRound','reviewStartDate','reviewStandardDate']) oldDb.exec('ALTER TABLE student_problemLst DROP COLUMN '+name);
    oldDb.exec('ALTER TABLE student_course DROP COLUMN defalut');
    oldDb.exec('ALTER TABLE student_category DROP COLUMN defalut');
    oldDb.exec('ALTER TABLE student_status DROP COLUMN defalut');
    oldDb.exec('DROP TABLE student_category2');
    oldDb.exec('DROP TABLE student_User');
    for(const view of views.filter(view => !view.name.startsWith('AdminService_') && view.name !== 'ProblemService_Categories2' && view.name !== 'ProblemService_Users')) {
      const sql=view.sql.replace(/^\s*problemLst_0\.(createDate|lastStudy|studyHistory|categoryID2|userID|reviewRound|reviewStartDate|reviewStandardDate),\s*$/gm,'').replace(/^\s*(course_0|category_0|status_0)\.defalut,\s*$/gm,'');
      oldDb.exec(sql);
    }
    oldDb.prepare('INSERT INTO student_problemLst (problemID,courseID,categoryID,problemPath,reviewCnt,status) VALUES (?,?,?,?,?,?)').run('e1a78463-bae3-4e3e-9d9a-4fc86f970e11','01','01','problems/e1a78463-bae3-4e3e-9d9a-4fc86f970e11.png',0,'01');
  } finally { oldDb.close(); }
  server=spawn(process.execPath,[path.join(root,'node_modules/@sap/cds/bin/serve.js')],{cwd:root,env});
  server.stdout.on('data',d=>logs+=d);server.stderr.on('data',d=>logs+=d);
  for(let i=0;i<200;i++){
    const port=logs.match(/http:\/\/localhost:(\d+)/)?.[1];
    if(port && port!=='0'){
      base='http://127.0.0.1:'+port;
      try { if((await fetch(base+'/odata/v4/student/Courses')).ok) return; }catch(_){}
    }
    if(server.exitCode!==null)break;
    await wait(100);
  }
  throw new Error('CAP起動失敗: '+logs);
});
after(async()=>{if(server && server.exitCode===null){server.kill(); await new Promise(resolve=>server.once('exit',resolve));}if(tmp)await fs.rm(tmp,{recursive:true,force:true});});
async function json(url,options){const r=await fetch(base+url,options); const j=await r.json(); assert.ok(r.ok,JSON.stringify(j)+'\n'+logs); return j;}
function form(courseID='02',categoryID='02',answer=true,buffer=png){
  const f=new FormData();f.append('userID','A');f.append('courseID',courseID);f.append('categoryID',categoryID);f.append('categoryID2','01');f.append('commTxt','速さのテスト');
  f.append('problem',new Blob([buffer],{type:'image/png'}),'test.png');if(answer)f.append('answer',new Blob([png],{type:'image/png'}),'a.png');return f;
}
const o='/odata/v4/student/';
async function act(name,payload){return json(o+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});}
test('マスタ・写真登録・検索・明細・復習加算・更新・回答画像・不正登録拒否',async()=>{
  const courses=await json(o+'Courses');assert.equal(courses.value.length,4);
  const users=await json(o+'Users');assert.equal(users.value.find(x=>x.defalut==='X').userID,'A');assert.equal(users.value.find(x=>x.userID==='B').userName,'Bさん');
  assert.equal((await json(o+'Statuses')).value.find(x=>x.defalut==='X').statusID,'01');
  assert.equal(courses.value.find(x=>x.defalut==='X').courseID,'01');
  const categories2=await json(o+'Categories2');assert.deepEqual(categories2.value.map(x=>x.categoryName),['学校','塾','其の他']);assert.equal(categories2.value.find(x=>x.defalut==='X').categoryID2,'01');
  const categories=await json(o+"Categories?$filter="+encodeURIComponent("courseID eq '02'"));assert.equal(categories.value.length,4);
  const id=(await json('/api/problems',{method:'POST',body:form()})).problemID;
  assert.equal(id,'0202000001');
  assert.deepEqual(await fs.readdir(path.join(tmp,'uploads/problems')),[id+'Q.png']);
  assert.deepEqual(await fs.readdir(path.join(tmp,'uploads/answers')),[id+'A.png']);
  const detail=await json(o+"Problems('"+id+"')");assert.equal(detail.courseName,'算数');assert.equal(detail.categoryName,'速さ');assert.equal(detail.reviewCnt,0);assert.equal(detail.hasAnswer,true);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  assert.equal(detail.createDate,today);assert.equal(detail.lastStudy,null);assert.equal(detail.studyHistory,'-');assert.equal(detail.categoryID2,'01');assert.equal(detail.userID,'A');
  const plusDays=n=>{const d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  assert.equal(detail.reviewRound,1);assert.equal(detail.reviewStartDate,plusDays(1));assert.equal(detail.reviewStandardDate,plusDays(1));
  const found=await json(o+'Problems?$filter='+encodeURIComponent("contains(commTxt,'速さ') and reviewCnt eq 0")+'&$orderby=courseName,problemID');assert.equal(found.value.length,1);
  for(const kind of ['problem','answer']){const r=await fetch(base+'/api/problems/'+id+'/image/'+kind);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await r.arrayBuffer()),png);}
  const adminPhotos=await json("/odata/v4/admin/Problems('"+id+"')?$select=problemID,problemImageUrl,answerImageUrl");
  assert.equal(adminPhotos.problemImageUrl,`/api/problems/${id}/image/problem`);assert.equal(adminPhotos.answerImageUrl,`/api/problems/${id}/image/answer`);
  for(const url of [adminPhotos.problemImageUrl,adminPhotos.answerImageUrl]) assert.equal((await fetch(base+url)).status,200);
  assert.equal((await json(o+"Problems('"+id+"')")).reviewCnt,0);
  assert.equal((await json(o+"Problems('"+id+"')")).reviewCnt,0);
  assert.equal((await act('updateProblem',{problemID:id,courseID:'03',categoryID:'01',commTxt:'更新済み',status:'03'})).success,true);
  const updated=await json(o+"Problems('"+id+"')");assert.equal(updated.courseName,'理科');assert.equal(updated.categoryName,'生物');assert.equal(updated.statusName,'理解済み');assert.equal(updated.reviewCnt,1);assert.equal(updated.lastStudy,today);assert.equal(updated.studyHistory,'-★');
  await act('updateProblemDetails',{problemID:id,userID:'A',courseID:'03',categoryID:'01',categoryID2:'02',commTxt:'説明のみ更新'});
  const detailsOnly=await json(o+"Problems('"+id+"')");
  assert.equal(detailsOnly.commTxt,'説明のみ更新');assert.equal(detailsOnly.categoryID2,'02');assert.equal(detailsOnly.status,updated.status);assert.equal(detailsOnly.reviewCnt,updated.reviewCnt);assert.equal(detailsOnly.lastStudy,updated.lastStudy);assert.equal(detailsOnly.studyHistory,updated.studyHistory);
  assert.equal((await fetch(base+o+'updateProblemDetails',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({problemID:id,courseID:'99',categoryID:'01'})})).status,400);
  assert.equal(updated.categoryID2,'01');
  await act('updateProblem',{problemID:id,userID:'B',courseID:'03',categoryID:'01',categoryID2:'02',commTxt:'更新済み',status:'03'});
  assert.equal((await json(o+"Problems('"+id+"')")).studyHistory,'-★');
  assert.equal((await json(o+"Problems('"+id+"')")).categoryID2,'02');
  assert.equal((await json(o+"Problems('"+id+"')")).userID,'B');
  assert.equal((await json(o+'Problems?$filter='+encodeURIComponent("userID eq 'B'"))).value.length,1);
  assert.equal((await json(o+'Problems?$filter='+encodeURIComponent("categoryID2 eq '02'"))).value.length,1);
  assert.equal((await fetch(base+o+'updateProblem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({problemID:id,courseID:'03',categoryID:'01',categoryID2:'99',status:'03'})})).status,400);
  assert.equal((await json(o+"Problems('"+id+"')")).reviewCnt,2);
  const byDates=await json(o+'Problems?$filter='+encodeURIComponent(`createDate eq ${today} and lastStudy eq ${today} and contains(studyHistory,'★')`));assert.equal(byDates.value.length,1);
  await act('updateProblem',{problemID:id,courseID:'03',categoryID:'01',commTxt:'更新済み',status:'02'});
  assert.equal((await json(o+"Problems('"+id+"')")).studyHistory,'-▲');
  await act('updateProblem',{problemID:id,courseID:'03',categoryID:'01',commTxt:'更新済み',status:'01'});
  assert.equal((await json(o+"Problems('"+id+"')")).studyHistory,'-▲-');
  assert.equal((await json(o+"Problems('"+id+"')")).reviewCnt,4);
  const yesterday='2000-01-01';
  assert.equal((await fetch(base+"/odata/v4/admin/Problems('"+id+"')",{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({lastStudy:yesterday})})).status,200);
  await act('updateProblem',{problemID:id,courseID:'03',categoryID:'01',commTxt:'更新済み',status:'03'});
  const differentDay=await json(o+"Problems('"+id+"')");assert.equal(differentDay.studyHistory,'-▲-★');assert.equal(differentDay.lastStudy,today);assert.equal(differentDay.reviewCnt,5);
  const reviews=(await json('/odata/v4/admin/ReviewHistories?$filter='+encodeURIComponent("problemID eq '"+id+"'")+'&$orderby=detailNo')).value;
  assert.deepEqual(reviews.map(row=>row.detailNo),['001','002','003','004','005']);
  assert.deepEqual(reviews.map(row=>row.status),['03','03','02','01','03']);
  assert.ok(reviews.every(row=>row.reviewDate===today&&/^\d{2}:\d{2}:\d{2}$/.test(row.reviewTime)));
  const noAnswer=(await json('/api/problems',{method:'POST',body:form('01','01',false)})).problemID;
  assert.equal(noAnswer,'0101000001');
  assert.equal((await json(o+"Problems('"+noAnswer+"')")).hasAnswer,false);
  const adminNoAnswer=await json("/odata/v4/admin/Problems('"+noAnswer+"')?$select=problemID,problemImageUrl,answerImageUrl");assert.equal(adminNoAnswer.answerImageUrl,null);assert.equal(adminNoAnswer.problemImageUrl,`/api/problems/${noAnswer}/image/problem`);
  assert.equal((await fetch(base+'/api/problems/'+noAnswer+'/image/answer')).status,404);
  const replaceImage=async (problemID,kind,bytes,name='photo.png')=>{const f=new FormData();f.append('image',new Blob([bytes],{type:'image/png'}),name);return fetch(base+`/api/problems/${problemID}/image/${kind}`,{method:'PUT',body:f});};
  const beforeImage=await json(o+"Problems('"+noAnswer+"')");
  assert.equal((await replaceImage(noAnswer,'answer',png)).status,200);
  assert.deepEqual(Buffer.from(await (await fetch(base+`/api/problems/${noAnswer}/image/answer`)).arrayBuffer()),png);
  assert.equal((await replaceImage(noAnswer,'problem',png)).status,200);
  assert.equal((await replaceImage(noAnswer,'problem',Buffer.from('invalid'))).status,400);
  assert.deepEqual(Buffer.from(await (await fetch(base+`/api/problems/${noAnswer}/image/problem`)).arrayBuffer()),png);
  assert.equal((await replaceImage('0101000099','problem',png)).status,404);
  const afterImage=await json(o+"Problems('"+noAnswer+"')");assert.equal(afterImage.hasAnswer,true);assert.equal(afterImage.reviewCnt,beforeImage.reviewCnt);assert.equal(afterImage.lastStudy,beforeImage.lastStudy);assert.equal(afterImage.studyHistory,beforeImage.studyHistory);
  assert.equal((await fetch(base+'/api/problems',{method:'POST',body:form('01','04')})).status,400);
  assert.equal((await fetch(base+'/api/problems',{method:'POST',body:form('02','02',false,Buffer.from('not an image'))})).status,400);
  assert.equal((await json(o+'Problems')).value.length,3);
  assert.equal((await fs.readdir(path.join(tmp,'uploads/problems'))).length,2);
  assert.equal((await fs.readdir(path.join(tmp,'uploads/answers'))).length,2);
  const next=(await json('/api/problems',{method:'POST',body:form('02','02',false)})).problemID;
  assert.equal(next,'0202000002');
  const concurrent=await Promise.all(Array.from({length:3},()=>json('/api/problems',{method:'POST',body:form('02','02',false)})));
  assert.deepEqual(concurrent.map(x=>x.problemID).sort(),['0202000003','0202000004','0202000005']);
});
test('復習ルールに従い開始日前・理解済み・復習中・完了を処理する',async()=>{
  const id='0202000003',admin='/odata/v4/admin/';
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const plus=n=>{const d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const patch=async body=>fetch(base+admin+`Problems('${id}')`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const update=status=>act('updateProblem',{problemID:id,userID:'A',courseID:'02',categoryID:'02',categoryID2:'01',commTxt:'復習テスト',status});
  const get=()=>json(o+`Problems('${id}')`);
  const rules=(await json(admin+'ReviewRules')).value;assert.equal(rules.length,20);
  for(const courseID of ['01','02','03','04']) assert.deepEqual(rules.filter(rule=>rule.courseID===courseID).sort((a,b)=>a.reviewRound-b.reviewRound).map(rule=>[rule.startDays,rule.standardDays]),[[1,1],[2,3],[4,7],[7,15],[15,30]]);
  const rulePage=await fetch(base+'/$fiori-preview/AdminService/ReviewRules');assert.equal(rulePage.status,200);assert.match(rulePage.headers.get('cache-control'),/no-cache/);assert.match(await rulePage.text(),/admin-master\/master\.js/);
  assert.match((await fetch(base+'/admin-master/master.js')).headers.get('cache-control'),/no-cache/);
  const extra={courseID:'02',reviewRound:6,startDays:16,standardDays:31};
  assert.equal((await fetch(base+admin+'ReviewRules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(extra)})).status,201);
  const extraKey="ReviewRules(courseID='02',reviewRound=6)";
  assert.equal((await fetch(base+admin+extraKey,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({startDays:17})})).status,200);
  assert.equal((await json(admin+extraKey)).startDays,17);
  assert.equal((await fetch(base+admin+extraKey,{method:'DELETE'})).status,204);
  await patch({reviewRound:1,reviewStartDate:plus(1),reviewStandardDate:plus(1)});
  await update('03');let row=await get();assert.equal(row.reviewRound,1);assert.equal(row.reviewStartDate,plus(1));
  await patch({reviewStartDate:today});await update('03');row=await get();assert.equal(row.reviewRound,2);assert.equal(row.reviewStartDate,plus(2));assert.equal(row.reviewStandardDate,plus(3));
  await update('02');row=await get();assert.equal(row.reviewRound,1);assert.equal(row.reviewStartDate,plus(1));assert.equal(row.reviewStandardDate,plus(1));
  await patch({reviewRound:3,reviewStartDate:null,reviewStandardDate:null});await update('02');row=await get();assert.equal(row.reviewRound,1);assert.equal(row.reviewStartDate,plus(1));assert.equal(row.reviewStandardDate,plus(1));
  const ruleKey="ReviewRules(courseID='02',reviewRound=1)";
  assert.equal((await fetch(base+admin+ruleKey,{method:'DELETE'})).status,204);
  assert.equal((await fetch(base+'/api/problems',{method:'POST',body:form()})).status,400);
  await patch({reviewStartDate:plus(1)});const beforeMissing=await get();
  const failed=await fetch(base+o+'updateProblem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({problemID:id,userID:'A',courseID:'02',categoryID:'02',categoryID2:'01',commTxt:'失敗',status:'02'})});assert.equal(failed.status,400);
  const afterMissing=await get();for(const field of ['reviewRound','reviewCnt','lastStudy','studyHistory','status','commTxt'])assert.equal(afterMissing[field],beforeMissing[field],field);
  assert.equal((await fetch(base+admin+'ReviewRules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({courseID:'02',reviewRound:1,startDays:1,standardDays:1})})).status,201);
  await patch({reviewRound:5,reviewStartDate:today});const result=await update('03');row=await get();assert.equal(result.reviewCompleted,true);assert.equal(row.reviewRound,6);assert.equal(row.reviewStartDate,'9999-12-31');assert.equal(row.reviewStandardDate,'9999-12-31');
  assert.equal((await json(o+'Problems?$filter='+encodeURIComponent('reviewStandardDate le '+today))).value.some(item=>item.problemID===id),false);
  await update('02');row=await get();assert.equal(row.reviewRound,1);assert.equal(row.reviewStartDate,plus(1));assert.equal(row.reviewStandardDate,plus(1));
});
test('既存UUIDの問題を参照・更新・画像取得できる',async()=>{
  const id='e1a78463-bae3-4e3e-9d9a-4fc86f970e11';
  await fs.writeFile(path.join(tmp,'uploads','problems',id+'.png'),png);
  assert.equal((await json(o+"Problems('"+id+"')")).problemID,id);
  assert.equal((await json(o+"Problems('"+id+"')")).createDate,null);
  assert.equal((await json(o+"Problems('"+id+"')")).reviewRound,1);assert.equal((await json(o+"Problems('"+id+"')")).reviewStartDate,null);
  assert.equal((await json(o+"Problems('"+id+"')")).categoryID2,null);
  assert.equal((await json(o+"Problems('"+id+"')")).userID,null);
  assert.equal((await json(o+"Problems('"+id+"')")).studyHistory,'-');
  assert.equal((await act('updateProblem',{problemID:id,courseID:'01',categoryID:'01',commTxt:'既存',status:'01'})).success,true);
  assert.equal((await json(o+"Problems('"+id+"')")).reviewCnt,1);
  assert.equal((await fetch(base+'/api/problems/'+id+'/image/problem')).status,200);
});
test('復習履歴の管理画面で登録・編集・削除できる',async()=>{
  const admin='/odata/v4/admin/',id='0202000005';
  const page=await (await fetch(base+'/$fiori-preview/AdminService/ReviewHistories')).text();assert.match(page,/admin-master\/master\.js/);assert.match(page,/復習履歴/);
  const created=await json(admin+'ReviewHistories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({problemID:id,reviewDate:'2026-01-02',reviewTime:'12:34:56',status:'03'})});
  assert.equal(created.detailNo,'001');
  const key=`ReviewHistories(problemID='${id}',detailNo='001')`;
  assert.equal((await fetch(base+admin+key,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'02'})})).status,200);
  assert.equal((await json(admin+key)).status,'02');
  assert.equal((await fetch(base+admin+key,{method:'DELETE'})).status,204);
  const next=await json(admin+'ReviewHistories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({problemID:id,reviewDate:'2026-01-02',reviewTime:'12:34:56',status:'03'})});assert.equal(next.detailNo,'002');
  const deletedId='0202000002';
  await json(admin+'ReviewHistories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({problemID:deletedId,reviewDate:'2026-01-02',reviewTime:'12:34:56',status:'03'})});
});
test('復習履歴の枝番が上限なら問題の更新全体を取り消す',async()=>{
  const id='0202000004',db=new (require('better-sqlite3'))(path.join(tmp,'db.sqlite'));
  try{db.prepare('INSERT INTO student_reviewHistorySequence (problemID,lastNumber) VALUES (?,999)').run(id);}finally{db.close();}
  const before=await json(o+`Problems('${id}')`);
  const response=await fetch(base+o+'updateProblem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({problemID:id,userID:'A',courseID:'02',categoryID:'02',categoryID2:'01',commTxt:'上限テスト',status:'03'})});
  assert.equal(response.status,400);
  const after=await json(o+`Problems('${id}')`);
  for(const field of ['reviewCnt','lastStudy','studyHistory','status','commTxt'])assert.equal(after[field],before[field],field);
});
test('管理サービスで各テーブルを更新・削除し、参照整合性を守る',async()=>{
  const admin='/odata/v4/admin/';
  const metadata=await (await fetch(base+admin+'$metadata')).text();
  const presentation=metadata.match(/<Annotation Term="UI\.PresentationVariant">([\s\S]*?)<\/Annotation>/)?.[1]||'';assert.match(presentation,/PropertyPath="createDate"/);assert.match(presentation,/Property="Descending" Bool="true"/);
  assert.match(metadata,/UI.FieldGroup#Images/);assert.match(metadata,/UI.IsImageURL/);
  assert.match(metadata,/UI\.DataFieldForAction/);assert.match(metadata,/AdminService\.updateDescription/);assert.match(metadata,/AdminService\.resetReview/);
  const fields=metadata.match(/<Annotation Term="UI\.SelectionFields">([\s\S]*?)<\/Annotation>/)?.[1] || '';
  for(const name of ['problemID','userID','courseID','categoryID','categoryID2','commTxt','status','reviewCnt','createDate','lastStudy','studyHistory','problemPath','answerPath']) assert.ok(fields.includes('<PropertyPath>'+name+'</PropertyPath>'),name);
  for(const [field,collection] of [['userID','Users'],['courseID','Courses'],['categoryID','Categories'],['categoryID2','Categories2'],['status','Statuses']]) {
    const target=metadata.match(new RegExp('<Annotations Target="AdminService\\.Problems/'+field+'">([\\s\\S]*?)</Annotations>'))?.[1] || '';
    assert.ok(target.includes('Property="CollectionPath" String="'+collection+'"'),field);
    assert.ok(target.includes('Property="Constant" Bool="false"'),field);
  }
  const categoryHelp=metadata.match(/<Annotations Target="AdminService\.Problems\/categoryID">([\s\S]*?)<\/Annotations>/)?.[1] || '';
  assert.match(categoryHelp,/Common\.ValueListParameterIn/);assert.match(categoryHelp,/PropertyPath="courseID"/);
  const categoryRows=await json(admin+'Categories?$filter='+encodeURIComponent("courseID eq '02' and delFlag eq false"));assert.equal(categoryRows.value.length,4);
  const fuzzy=await json(admin+'Problems?$filter='+encodeURIComponent("commTxt eq 'さのテ' and courseID eq '02'"));
  assert.ok(fuzzy.value.length>0);assert.ok(fuzzy.value.every(row=>row.commTxt.includes('さのテ') && row.courseID==='02'));
  const grouped=await json(admin+'Problems?$filter='+encodeURIComponent("(commTxt eq 'さのテ' or commTxt eq '更新済') and courseID eq '03'"));
  assert.ok(grouped.value.some(row=>row.commTxt.includes('更新済')));assert.ok(grouped.value.every(row=>row.courseID==='03'));
  for(const name of ['Users','Courses','Categories','Statuses','Problems']) assert.equal((await fetch(base+'/$fiori-preview/AdminService/'+name)).status,200);
  for(const name of ['Courses','Categories','Statuses']) {
    const page=await (await fetch(base+'/$fiori-preview/AdminService/'+name)).text();
    assert.match(page,/\/admin-master\/master\.js/);
    assert.match(page,/id="new"/);
  }
  assert.equal((await fetch(base+'/admin-master/master.js')).status,200);
  for(const name of ['Users','Courses','Categories','Statuses','Problems']) assert.ok(Array.isArray((await json(admin+name)).value));
  const edit=async (entity,body)=>fetch(base+admin+entity,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const remove=entity=>fetch(base+admin+entity,{method:'DELETE'});
  const reset=problemID=>fetch(base+admin+`Problems('${problemID}')/AdminService.resetReview`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  for(const selected of ['0202000003','0202000004','0202000005']) assert.equal((await edit(`Problems('${selected}')`,{reviewCnt:5,studyHistory:'-▲★',lastStudy:'2026-01-02'})).status,200);
  const beforeReset=await json(admin+"Problems('0202000003')");
  for(const selected of ['0202000003','0202000004']) assert.equal((await reset(selected)).status,200);
  for(const selected of ['0202000003','0202000004']) {const row=await json(admin+`Problems('${selected}')`);assert.equal(row.reviewCnt,0);assert.equal(row.studyHistory,'-');assert.equal(row.lastStudy,'2026-01-02');}
  const afterReset=await json(admin+"Problems('0202000003')");
  for(const field of ['problemID','userID','courseID','categoryID','categoryID2','commTxt','status','createDate','lastStudy','problemPath','answerPath']) assert.equal(afterReset[field],beforeReset[field],field);
  const unselected=await json(admin+"Problems('0202000005')");assert.equal(unselected.reviewCnt,5);assert.equal(unselected.studyHistory,'-▲★');
  assert.equal((await reset('0202000099')).status,404);
  const id='0202000002';
  const editDetail=body=>fetch(base+admin+`Problems('${id}')/AdminService.editProblem`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.match(metadata,/AdminService\.editProblem/);
  const detailResponse=await editDetail({commTxt:'明細から修正',reviewCnt:8,reviewRound:2,reviewStartDate:'2026-01-02',reviewStandardDate:'2026-01-03'});assert.equal(detailResponse.status,200,await detailResponse.text());
  const editedDetail=await json(admin+`Problems('${id}')`);assert.equal(editedDetail.commTxt,'明細から修正');assert.equal(editedDetail.reviewCnt,8);assert.equal(editedDetail.reviewRound,2);
  assert.equal((await editDetail({reviewCnt:-1})).status,400);
  assert.equal((await editDetail({problemPath:'../outside.png'})).status,400);
  const updateDescription=(problemID,description)=>fetch(base+admin+`Problems('${problemID}')/AdminService.updateDescription`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({description})});
  for(const selected of [id,'0202000003']) assert.equal((await updateDescription(selected,'一覧から変更')).status,200);
  assert.equal((await json(admin+`Problems('${id}')`)).commTxt,'一覧から変更');
  assert.equal((await json(admin+"Problems('0202000003')")).commTxt,'一覧から変更');
  assert.equal((await json(admin+"Problems('0202000004')")).commTxt,'速さのテスト');
  assert.equal((await updateDescription(id,'あ'.repeat(10001))).status,400);
  assert.equal((await updateDescription('0202000099','存在しない')).status,404);
  assert.equal((await edit(`Problems('${id}')`,{createDate:'2026-01-02',lastStudy:'2026-01-02',studyHistory:'-★'})).status,200);
  const problem=await json(admin+`Problems('${id}')`);assert.equal(problem.createDate,'2026-01-02');assert.equal(problem.studyHistory,'-★');
  for(const field of ['createDate','lastStudy']) {
    const search=async date=>(await json(o+'Problems?$filter='+encodeURIComponent(`${field} le ${date}`))).value.map(x=>x.problemID);
    assert.equal((await search('2026-01-01')).includes(id),false);
    assert.equal((await search('2026-01-02')).includes(id),true);
    assert.equal((await search('2026-01-03')).includes(id),true);
    assert.equal((await search('2026-01-03')).includes('e1a78463-bae3-4e3e-9d9a-4fc86f970e11'),false);
    if(field==='lastStudy') assert.equal((await search('9999-12-31')).includes('0101000001'),false);
  }
  assert.equal((await edit(`Problems('${id}')`,{courseID:'99'})).status,400);
  const originalPath=`problems/${id}Q.png`, alternatePath=`problems/${id}.png`;
  await fs.copyFile(path.join(tmp,'uploads',originalPath),path.join(tmp,'uploads',alternatePath));
  assert.equal((await edit(`Problems('${id}')`,{problemPath:alternatePath})).status,200);
  assert.equal((await json(admin+`Problems('${id}')`)).problemPath,alternatePath);
  assert.equal((await edit(`Problems('${id}')`,{problemPath:'../outside.png'})).status,400);
  assert.equal((await edit(`Problems('${id}')`,{problemPath:`problems/${id}.jpg`})).status,400);
  assert.equal((await edit(`Problems('${id}')`,{problemPath:originalPath})).status,200);
  await fs.unlink(path.join(tmp,'uploads',alternatePath));
  const newAnswer=`answers/${id}A.png`;
  await fs.writeFile(path.join(tmp,'uploads',newAnswer),png);
  assert.equal((await edit(`Problems('${id}')`,{answerPath:newAnswer})).status,200);
  assert.equal((await json(admin+`Problems('${id}')`)).answerPath,newAnswer);
  assert.equal((await edit(`Problems('${id}')`,{answerPath:null})).status,200);
  await fs.unlink(path.join(tmp,'uploads',newAnswer));
  assert.equal((await remove("Courses('02')")).status,409);
  assert.equal((await remove("Categories(courseID='02',categoryID='02')")).status,409);
  assert.equal((await edit("Courses('04')",{courseName:'社会科'})).status,200);
  assert.equal((await edit("Courses('04')",{courseName:' '})).status,400);
  assert.equal((await edit("Categories(courseID='04',categoryID='03')",{categoryName:'公民変更'})).status,200);
  assert.equal((await edit("Statuses('02')",{statusName:'学習中'})).status,200);
  assert.equal((await remove("Categories(courseID='04',categoryID='03')")).status,204);
  assert.equal((await remove("Statuses('02')")).status,409);
  assert.equal((await remove(`Problems('${id}')`)).status,204);
  assert.equal((await json(admin+'ReviewHistories?$filter='+encodeURIComponent("problemID eq '"+id+"'"))).value.length,0);
  assert.equal((await fetch(base+admin+`Problems('${id}')`)).status,404);
  await assert.rejects(fs.stat(path.join(tmp,'uploads','problems',id+'Q.png')), {code:'ENOENT'});
});
test('カレンダーで同じ日の同じ問題は復習1件として数える',async()=>{
  const admin='/odata/v4/admin/',id='0202000005';
  const page=await (await fetch(base+'/admin-master/calendar.html')).text();assert.match(page,/calendarDays/);assert.match(page,/先月/);assert.match(page,/次月/);
  const menu=await (await fetch(base+'/$fiori-preview/AdminService/Users')).text();assert.ok(menu.indexOf('カレンダー')<menu.indexOf('ユーザー</a>'));
  const patch=(problemID,date)=>fetch(base+admin+`Problems('${problemID}')`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({reviewStandardDate:date})});
  assert.equal((await patch(id,'2026-12-10')).status,200);assert.equal((await patch('0202000004','2026-11-29')).status,200);assert.equal((await patch('0202000003','2026-11-01')).status,200);
  for(const [problemID,date,time] of [[id,'2026-12-10','10:00:00'],[id,'2026-12-10','11:00:00'],[id,'2026-12-10','12:00:00'],['0202000003','2026-12-10','13:00:00'],[id,'2026-12-11','10:00:00']])assert.equal((await fetch(base+admin+'ReviewHistories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({problemID,reviewDate:date,reviewTime:time,status:'03'})})).status,201);
  const calendar=await json('/admin-master/calendar-data?month=2026-12');
  assert.equal(calendar.planned.find(x=>x.day==='2026-12-10').count,1);assert.equal(calendar.planned.find(x=>x.day==='2026-11-29').count,1);assert.equal(calendar.reviewed.find(x=>x.day==='2026-12-10').count,2);assert.equal(calendar.reviewed.find(x=>x.day==='2026-12-11').count,1);
  assert.equal((await fetch(base+admin+"Problems('0202000003')",{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({userID:'B'})})).status,200);
  const userA=await json('/admin-master/calendar-data?month=2026-12&userID=A'),userB=await json('/admin-master/calendar-data?month=2026-12&userID=B');
  assert.equal(userB.cumulativeBeforeStart,1);assert.equal(userA.cumulativeBeforeStart,0);
  assert.equal(userA.reviewed.find(x=>x.day==='2026-12-10').count,1);assert.equal(userB.reviewed.find(x=>x.day==='2026-12-10').count,1);
  assert.equal(userA.planned.find(x=>x.day==='2026-12-10').count,1);assert.equal(userB.planned.some(x=>x.day==='2026-12-10'),false);
  assert.equal((await fetch(base+'/admin-master/calendar-data?month=2026-12&userID=invalid')).status,400);
  assert.equal((await fetch(base+admin+"Problems('0202000003')",{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({userID:'A'})})).status,200);
  assert.equal((await fetch(base+'/admin-master/calendar-data?month=2026-13')).status,400);
});
test('管理サービスでマスタを追加し、入力と問題の画像必須を守る',async()=>{
  const admin='/odata/v4/admin/';
  const add=(entity,body)=>fetch(base+admin+entity,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await add('Courses',{courseID:'05',courseName:'英語'})).status,201);
  assert.equal((await add('Categories',{courseID:'05',categoryID:'01',categoryName:'文法'})).status,201);
  assert.equal((await add('Statuses',{statusID:'04',statusName:'確認待ち'})).status,201);
  assert.equal((await add('Users',{userID:'C',userName:'Cさん'})).status,201);
  assert.equal((await add('Users',{userID:'CC',userName:'不正'})).status,400);
  assert.equal((await add('Categories2',{categoryID2:'04',categoryName:'自宅',defalut:'X'})).status,201);
  assert.equal((await json(admin+'Categories2')).value.filter(x=>x.defalut==='X')[0].categoryID2,'04');
  const patch=async (entity,body)=>fetch(base+admin+entity,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await patch("Users('C')",{defalut:'X'})).status,200);
  assert.equal((await json(admin+'Users')).value.find(x=>x.defalut==='X').userID,'C');
  assert.equal((await fetch(base+admin+"Users('A')",{method:'DELETE'})).status,409);
  assert.equal((await patch("Courses('05')",{defalut:'X'})).status,200);
  assert.deepEqual((await json(admin+'Courses')).value.filter(x=>x.defalut==='X').map(x=>x.courseID),['05']);
  assert.equal((await patch("Categories(courseID='02',categoryID='02')",{defalut:'X'})).status,200);
  assert.deepEqual((await json(admin+'Categories')).value.filter(x=>x.courseID==='02' && x.defalut==='X').map(x=>x.categoryID),['02']);
  assert.equal((await patch("Statuses('03')",{defalut:'X'})).status,200);
  assert.deepEqual((await json(admin+'Statuses')).value.filter(x=>x.defalut==='X').map(x=>x.statusID),['03']);
  assert.equal((await patch("Statuses('03')",{defalut:'Y'})).status,400);
  assert.equal((await fetch(base+admin+"Categories2('01')",{method:'DELETE'})).status,409);
  assert.equal((await json(admin+"Courses('05')")).courseName,'英語');
  assert.equal((await json(admin+"Categories(courseID='05',categoryID='01')")).categoryName,'文法');
  assert.equal((await json(admin+"Statuses('04')")).statusName,'確認待ち');
  assert.equal((await add('Courses',{courseID:'5',courseName:'誤り'})).status,400);
  assert.equal((await add('Categories',{courseID:'99',categoryID:'01',categoryName:'誤り'})).status,400);
  assert.equal((await add('Courses',{courseID:'06',courseName:' '})).status,400);
  assert.equal((await add('Problems',{problemID:'0501000001',courseID:'05',categoryID:'01'})).status,405);
});

test('問題削除時に対象画像だけを削除し、不正な保存先を拒否する',async()=>{
  const admin='/odata/v4/admin/';
  const id=(await json('/api/problems',{method:'POST',body:form()})).problemID;
  const problemFile=path.join(tmp,'uploads','problems',id+'Q.png');
  const answerFile=path.join(tmp,'uploads','answers',id+'A.png');
  const unrelated=path.join(tmp,'uploads','problems','0202000001Q.png');
  assert.ok((await fs.stat(problemFile)).isFile());assert.ok((await fs.stat(answerFile)).isFile());
  assert.equal((await fetch(base+admin+`Problems('${id}')`,{method:'DELETE'})).status,204);
  await assert.rejects(fs.stat(problemFile),{code:'ENOENT'});await assert.rejects(fs.stat(answerFile),{code:'ENOENT'});
  assert.ok((await fs.stat(unrelated)).isFile());

  const legacy='e1a78463-bae3-4e3e-9d9a-4fc86f970e11';
  const legacyFile=path.join(tmp,'uploads','problems',legacy+'.png');
  assert.equal((await fetch(base+admin+`Problems('${legacy}')`,{method:'DELETE'})).status,204);
  await assert.rejects(fs.stat(legacyFile),{code:'ENOENT'});

  const missing='0101000001';
  await fs.unlink(path.join(tmp,'uploads','problems',missing+'Q.png'));
  assert.equal((await fetch(base+admin+`Problems('${missing}')`,{method:'DELETE'})).status,204);

  const bad='0202000003';
  const db=new (require('better-sqlite3'))(path.join(tmp,'db.sqlite'));
  try{db.prepare('UPDATE student_problemLst SET problemPath=? WHERE problemID=?').run('../outside.png',bad);}finally{db.close();}
  assert.equal((await fetch(base+admin+`Problems('${bad}')`,{method:'DELETE'})).status,404);
  assert.equal((await fetch(base+admin+`Problems('${bad}')`)).status,200);
  assert.ok((await fs.stat(path.join(tmp,'uploads','problems',bad+'Q.png'))).isFile());
});

test('DB削除が失敗した場合は画像を残し、画像削除の失敗は再起動時に再試行する',async()=>{
  const admin='/odata/v4/admin/';
  const id=(await json('/api/problems',{method:'POST',body:form('02','02',false)})).problemID;
  const problemFile=path.join(tmp,'uploads','problems',id+'Q.png');
  let db=new (require('better-sqlite3'))(path.join(tmp,'db.sqlite'));
  try { db.exec("CREATE TRIGGER prevent_test_delete BEFORE DELETE ON student_problemLst BEGIN SELECT RAISE(ABORT, 'test delete failure'); END"); } finally { db.close(); }
  assert.equal((await fetch(base+admin+`Problems('${id}')`,{method:'DELETE'})).status,500);
  assert.ok((await fs.stat(problemFile)).isFile());
  db=new (require('better-sqlite3'))(path.join(tmp,'db.sqlite'));
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM student_imageCleanup WHERE problemID=?').get(id).n,0);
    db.exec('DROP TRIGGER prevent_test_delete');
  } finally { db.close(); }

  // Force a filesystem deletion error in the isolated test directory.
  await fs.unlink(problemFile);await fs.mkdir(problemFile);
  assert.equal((await fetch(base+admin+`Problems('${id}')`,{method:'DELETE'})).status,204);
  db=new (require('better-sqlite3'))(path.join(tmp,'db.sqlite'));
  try { assert.equal(db.prepare('SELECT count(*) AS n FROM student_imageCleanup WHERE problemID=?').get(id).n,1); } finally { db.close(); }
  await fs.rmdir(problemFile);await fs.writeFile(problemFile,png);
  server.kill();await new Promise(resolve=>server.once('exit',resolve));
  logs='';server=spawn(process.execPath,[path.join(root,'node_modules/@sap/cds/bin/serve.js')],{cwd:root,env:serverEnv});
  server.stdout.on('data',d=>logs+=d);server.stderr.on('data',d=>logs+=d);
  for(let i=0;i<200;i++){
    const port=logs.match(/http:\/\/localhost:(\d+)/)?.[1];
    if(port && port!=='0'){
      try { if((await fetch('http://127.0.0.1:'+port+'/odata/v4/student/Courses')).ok){base='http://127.0.0.1:'+port;break;} } catch(_){}
    }
    if(server.exitCode!==null)break;
    await wait(100);
  }
  await assert.rejects(fs.stat(problemFile),{code:'ENOENT'});
  db=new (require('better-sqlite3'))(path.join(tmp,'db.sqlite'));
  try { assert.equal(db.prepare('SELECT count(*) AS n FROM student_imageCleanup WHERE problemID=?').get(id).n,0); } finally { db.close(); }
});
