'use strict';
const cds = require('@sap/cds');
const express = require('express');
const path = require('node:path');
const fs = require('node:fs/promises');
const multer = require('multer');
const {randomBytes, randomUUID, scryptSync, timingSafeEqual} = require('node:crypto');
const {imageType} = require('./images');
const {todayJapan} = require('./validation');

const sessions = new Map();
const lifetime = 12 * 60 * 60 * 1000;
const fields = {
  tiles: ['tileID','userID','sortid','tileName','visible'],
  tasks: ['taskID','userID','taskName','photoPath','sortid','taskType','cycleType','cycleValue','comment','fromdate','startTime','todate','endTime','completedDate','status','visible'],
  links: ['linkID','userID','linkName','sortid','displayLevel','linkType','linkTarget','visible','taskID']
};
const tables = {tiles:'family_Tiles',tasks:'family_Tasks',links:'family_Links'};
const photoRoot=path.resolve(process.env.STUDENT_UPLOAD_DIR||path.join(__dirname,'..','uploads'));
const photoUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:1,fields:1,fieldSize:65536}}).single('photo');
function taskPayload(req){if(!req.is('multipart/form-data'))return req.body;try{const data=JSON.parse(req.body.payload);if(!data||Array.isArray(data)||typeof data!=='object')throw new Error();return data;}catch{problem('入力内容が不正です。');}}
function taskPhotoFile(relative,id){if(typeof relative!=='string'||!new RegExp('^task/'+id+'(?:-[0-9a-f-]{36})?\\.(jpg|png)$').test(relative))problem('写真が見つかりません。',404);return path.join(photoRoot,relative);}
function checkTaskDeletable(row){if(row?.visible&&row.fromdate&&row.fromdate<todayJapan())problem('開始日が過去で表示中のタスクは削除できません。表示をオフにしてください。');}
async function writeTaskPhoto(tx,file,id,created,retired,backups){
  if(!file)return;
  const [old]=await tx.run('SELECT photoPath FROM family_Tasks WHERE taskID=?',[id]);
  const {ext}=imageType(file.buffer,file.originalname),relative=`task/${id}.${ext}`,target=taskPhotoFile(relative,id),oldTarget=old?.photoPath?taskPhotoFile(old.photoPath,id):null;
  await fs.mkdir(path.dirname(target),{recursive:true});
  if(oldTarget===target){const backup=target+'.backup-'+randomUUID();try{await fs.rename(target,backup);backups.push({target,backup});}catch(error){if(error.code!=='ENOENT')throw error;}}
  const handle=await fs.open(target,'wx');created.push(target);try{await handle.writeFile(file.buffer);}finally{await handle.close();}
  await tx.run('UPDATE family_Tasks SET photoPath=? WHERE taskID=?',[relative,id]);
  if(oldTarget&&oldTarget!==target)retired.push(oldTarget);
}
async function rollbackPhotos(created,backups){await discardPhotos(created);for(const {target,backup} of backups.reverse())await fs.rename(backup,target);}
async function discardPhotos(files){await Promise.all(files.map(file=>fs.unlink(file).catch(error=>{if(error.code!=='ENOENT')console.error('タスク写真削除エラー:',error.message);})));}
function passwordHash(password) { const salt=randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password,salt,32).toString('hex')}`; }
function verify(password, stored) {
  if (!stored || typeof password !== 'string' || password.length > 256) return false;
  const [salt, hash] = stored.split(':');
  if (!/^[0-9a-f]{32}$/.test(salt||'') || !/^[0-9a-f]{64}$/.test(hash||'')) return false;
  return timingSafeEqual(scryptSync(password,salt,32),Buffer.from(hash,'hex'));
}
function problem(message,status=400) { throw Object.assign(new Error(message),{status}); }
const run = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const scalar = value => value === undefined || value === '' ? null : value;
function passwordOk(password) { return typeof password === 'string' && password.length >= 8 && password.length <= 256; }
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value||'')) return false;
  const date=new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10)===value;
}
function validTime(value) { return value==null || value==='' || (typeof value==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)); }
function fixedOccurrence(task,day){
  if(!validDate(task.fromdate)||!validDate(day)||day<task.fromdate)return false;
  const current=new Date(day+'T00:00:00Z'),start=new Date(task.fromdate+'T00:00:00Z'),diff=(current-start)/86400000;
  if(task.cycleType==='daily')return true;
  if(task.cycleType==='week')return ['日','月','火','水','木','金','土'][current.getUTCDay()]===task.cycleValue;
  if(task.cycleType==='month'){
    if(!/^(?:[1-9]|[12]\d|3[01])$/.test(task.cycleValue||''))return false;
    const last=new Date(Date.UTC(current.getUTCFullYear(),current.getUTCMonth()+1,0)).getUTCDate();
    return current.getUTCDate()===Math.min(Number(task.cycleValue),last);
  }
  if(task.cycleType==='days')return /^[1-9]\d{0,8}$/.test(task.cycleValue||'')&&diff%Number(task.cycleValue)===0;
  return day===task.fromdate;
}
function fixedStatus(task,history,today){
  if(!history?.changeDate)return 'new';
  const now=new Date(today+'T00:00:00Z'),date=new Date(history.changeDate+'T00:00:00Z'),days=(now-date)/86400000;
  if(!Number.isInteger(days)||days<0)return 'new';
  const valid=task.cycleType==='daily'?days===0:task.cycleType==='week'?days<=(now.getUTCDay()+6)%7:task.cycleType==='month'?today.slice(0,7)===history.changeDate.slice(0,7):task.cycleType==='days'?days<=Number(task.cycleValue):false;
  return valid?history.status:'new';
}
function nextFixedDate(task,today){
  const now=new Date(today+'T00:00:00Z');let next,warning=null;
  if(task.cycleType==='daily'){
    next=new Date(now);next.setUTCDate(next.getUTCDate()+1);
  }else if(task.cycleType==='week'){
    const day=['日','月','火','水','木','金','土'].indexOf(task.cycleValue);if(day<0)problem('週の周期値に曜日を設定してください。');
    next=new Date(now);const mondayOffset=(now.getUTCDay()+6)%7;next.setUTCDate(next.getUTCDate()-mondayOffset+7+(day+6)%7);
  }else if(task.cycleType==='month'){
    if(!/^(?:[1-9]|[12]\d|3[01])$/.test(task.cycleValue||''))problem('月の周期値に1〜31を設定してください。');
    const year=now.getUTCFullYear(),month=now.getUTCMonth()+1,day=Number(task.cycleValue);next=new Date(Date.UTC(year,month,day));
    if(next.getUTCDate()!==day){next=new Date(Date.UTC(year,month+1,0));warning='翌月に指定日がないため、次の開始日を月末に設定しました。';}
  }else if(task.cycleType==='days'){
    if(!/^[1-9]\d{0,8}$/.test(task.cycleValue||''))problem('日数の周期値に1以上の整数を設定してください。');
    next=new Date(now);next.setUTCDate(next.getUTCDate()+Number(task.cycleValue));
  }else problem('固定タスクの周期タイプを設定してください。');
  if(Number.isNaN(next.getTime())||next.getUTCFullYear()>9999)problem('次の開始日を計算できません。');
  return {date:next.toISOString().slice(0,10),warning};
}

async function initialize(tx, sql) {
  for(const [name,rows] of [
    ['TaskTypes',[['important','重要',1,50,300],['once','一時',2,5,10],['loop','固定',3,0,30]]],
    ['TaskStatuses',[['new','new',1],['doing','doing',2],['over','over',3]]],
    ['TaskCycles',[['week','週',1],['daily','毎日',2],['month','月',3],['days','日数',4]]]
  ]){
    const table='family_'+name;
    if(!(await tx.run('SELECT name FROM sqlite_master WHERE type=? AND name=?',['table',table])).length){
      const create=sql.find(s=>s.startsWith(`CREATE TABLE ${table} `));if(!create)throw new Error(`家庭用テーブル ${table} が見つかりません。`);
      await tx.run(create);
    }
    const [count]=await tx.run(`SELECT COUNT(*) AS count FROM ${table}`);
    if(!count.count)for(const row of rows)await tx.run(`INSERT INTO ${table} (${name==='TaskTypes'?'code,name,sortid,beforeDays,afterDays':'code,name,sortid'}) VALUES (${row.map(()=>'?').join(',')})`,row);
  }
  for (const name of ['Users','Tiles','Tasks','TaskSequence','FixedTaskHistory','Links']) {
    const table = 'family_'+name;
    if (!(await tx.run('SELECT name FROM sqlite_master WHERE type = ? AND name = ?', ['table',table])).length) {
      const create = sql.find(s=>s.startsWith(`CREATE TABLE ${table} `));
      if (!create) throw new Error(`家庭用テーブル ${table} が見つかりません。`);
      await tx.run(create);
    }
  }
  await tx.run('CREATE TABLE IF NOT EXISTS family_AppMigrations (name TEXT PRIMARY KEY)');
  if(!(await tx.run('SELECT name FROM family_AppMigrations WHERE name=?',['fixedTaskRangeV1'])).length){
    await tx.run("UPDATE family_TaskTypes SET afterDays=30 WHERE code='loop' AND beforeDays=0 AND afterDays=0");
    await tx.run('INSERT INTO family_AppMigrations (name) VALUES (?)',['fixedTaskRangeV1']);
  }
  if(!(await tx.run('SELECT name FROM family_AppMigrations WHERE name=?',['todayTaskTileV1'])).length){
    await tx.run("UPDATE family_Tiles SET tileName='当日タスク' WHERE tileID=6 AND tileName='テスト1'");
    await tx.run('INSERT INTO family_AppMigrations (name) VALUES (?)',['todayTaskTileV1']);
  }
  if(!(await tx.run('SELECT name FROM family_AppMigrations WHERE name=?',['taskStatusCodesV1'])).length){
    for(const [code,sortid] of [['new',1],['doing',2],['over',3]])await tx.run('INSERT INTO family_TaskStatuses (code,name,sortid) VALUES (?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name,sortid=excluded.sortid',[code,code,sortid]);
    for(const [oldCode,newCode] of [['新規','new'],['完了','over'],['作業中','doing'],['20%','doing'],['40%','doing'],['60%','doing'],['80%','doing']]){
      await tx.run('UPDATE family_Tasks SET status=? WHERE status=?',[newCode,oldCode]);
      await tx.run('UPDATE family_FixedTaskHistory SET status=? WHERE status=?',[newCode,oldCode]);
      await tx.run('DELETE FROM family_TaskStatuses WHERE code=?',[oldCode]);
    }
    await tx.run('INSERT INTO family_AppMigrations (name) VALUES (?)',['taskStatusCodesV1']);
  }
  const taskColumns = new Set((await tx.run('PRAGMA table_info(family_Tasks)')).map(column=>column.name));
  for (const name of ['startTime','endTime','completedDate','cycleType','cycleValue','photoPath']) if(!taskColumns.has(name)) await tx.run(`ALTER TABLE family_Tasks ADD COLUMN ${name} TEXT`);
  if(!(await tx.run('SELECT name FROM family_AppMigrations WHERE name=?',['dailyCycleValueV1'])).length){
    await tx.run("UPDATE family_Tasks SET cycleValue='1' WHERE taskType='loop' AND cycleType='daily' AND COALESCE(cycleValue,'')=''");
    await tx.run('INSERT INTO family_AppMigrations (name) VALUES (?)',['dailyCycleValueV1']);
  }
  await tx.run('INSERT INTO family_TaskSequence (sequenceID,lastNumber) VALUES (1,(SELECT COALESCE(MAX(taskID),0) FROM family_Tasks)) ON CONFLICT(sequenceID) DO NOTHING');
  if ((await tx.run('SELECT COUNT(*) AS count FROM family_Users'))[0].count) return;
  for (const [id,name,type,group] of [['1','Aさん','1','admin'],['2','Bさん','1','admin'],['3','Cさん','student','1'],['4','Dさん','student','1']])
    await tx.run('INSERT INTO family_Users (userID,userName,userType,userGroup,delFlag) VALUES (?,?,?,?,?)',[id,name,type,group,0]);
  for (const user of ['1','2','3','4']) {
    for (const [i,name] of ['天気','重要一覧','予約','問題一覧','固定タスク','当日タスク','テスト1'].entries())
      await tx.run('INSERT INTO family_Tiles (tileID,userID,sortid,tileName,visible) VALUES (?,?,?,?,?)',[i+1,user,i+1,name,i===6?null:'X']);
    for (const [id,name,level,type,target] of [[1,'学生課題','top','web','/student/'],[2,'学生マスタ','top','web','/admin-master/calendar.html']])
      await tx.run('INSERT INTO family_Links (linkID,userID,linkName,sortid,displayLevel,linkType,linkTarget,visible) VALUES (?,?,?,?,?,?,?,?)',[id,user,name,id,level,type,target,'X']);
  }
  for(const [id,name,type] of [[1,'運転免許証','important'],[2,'運転免許証2','important'],[3,'運転免許証3','once'],[4,'運転免許証4','loop']])
    await tx.run('INSERT INTO family_Tasks (taskID,userID,taskName,sortid,taskType,cycleType,cycleValue,comment,fromdate,visible) VALUES (?,?,?,?,?,?,?,?,?,?)',[id,'1',name,id,type,type==='loop'?'daily':null,type==='loop'?'1':null,'定期にやります',todayJapan(),'X']);
}

async function nextTaskID(tx) {
  await tx.run('UPDATE family_TaskSequence SET lastNumber=MAX(lastNumber,(SELECT COALESCE(MAX(taskID),0) FROM family_Tasks))+1 WHERE sequenceID=1');
  const [row]=await tx.run('SELECT lastNumber FROM family_TaskSequence WHERE sequenceID=1');
  if(!row || !Number.isSafeInteger(row.lastNumber) || row.lastNumber>2147483647)problem('タスクIDの採番上限に達しました。');
  return row.lastNumber;
}

function attach(app) {
  const router=express.Router();
  router.use(express.json({limit:'32kb'}));
  router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
  // Same-origin mutations only; browser sessions are never sent in URLs.
  router.use((req,res,next)=>{
    if (!['GET','HEAD'].includes(req.method) && req.get('Origin')) {
      try { if (new URL(req.get('Origin')).host !== req.get('Host')) return res.status(403).json({error:'不正な送信元です。'}); }
      catch { return res.status(403).json({error:'不正な送信元です。'}); }
    }
    next();
  });
  router.get('/setup-status',run(async(req,res)=>{
    const db=await cds.connect.to('db');
    const rows=await db.run("SELECT COUNT(*) AS count FROM family_Users WHERE userGroup='admin' AND passwordHash IS NOT NULL AND delFlag=0");
    res.json({setupRequired:!rows[0].count});
  }));
  router.post('/setup',run(async(req,res)=>{
    if (!passwordOk(req.body.password)) problem('パスワードは8文字以上256文字以内で設定してください。');
    const db=await cds.connect.to('db');
    await db.tx(async tx=>{
      const existing=await tx.run("SELECT userID FROM family_Users WHERE userGroup='admin' AND passwordHash IS NOT NULL AND delFlag=0");
      if (existing.length) problem('初期設定は完了しています。',409);
      await tx.run("UPDATE family_Users SET passwordHash=? WHERE userID='1' AND passwordHash IS NULL",[passwordHash(req.body.password)]);
    });
    res.status(201).json({ok:true});
  }));
  router.post('/login',run(async(req,res)=>{
    const db=await cds.connect.to('db'), rows=await db.run('SELECT userID,userName,userGroup,passwordHash FROM family_Users WHERE userID=? AND delFlag=0',[String(req.body.userID||'')]);
    if (!rows.length || !verify(req.body.password,rows[0].passwordHash)) problem('ユーザーIDまたはパスワードが違います。',401);
    const token=randomBytes(32).toString('hex');sessions.set(token,{userID:rows[0].userID,expires:Date.now()+lifetime});
    res.cookie('family_session',token,{httpOnly:true,sameSite:'strict',secure:req.secure,maxAge:lifetime,path:'/family'});
    res.json({userID:rows[0].userID,userName:rows[0].userName,userGroup:rows[0].userGroup});
  }));
  router.use(run(async(req,res,next)=>{
    const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('family_session='))?.slice(15);
    const session=sessions.get(token);
    if (!session || session.expires<Date.now()) {if(token)sessions.delete(token);return res.status(401).json({error:'ログインしてください。'});}
    const db=await cds.connect.to('db'), users=await db.run('SELECT userID,userName,userType,userGroup,studentUserID FROM family_Users WHERE userID=? AND delFlag=0',[session.userID]);
    if (!users.length) {sessions.delete(token);return res.status(401).json({error:'ログインしてください。'});}
    req.familyUser=users[0];req.familyToken=token;next();
  }));
  router.post('/logout',(req,res)=>{sessions.delete(req.familyToken);res.clearCookie('family_session',{path:'/family'});res.json({ok:true});});
  router.get('/me',(req,res)=>res.json(req.familyUser));
  router.get('/users',run(async(req,res)=>{const db=await cds.connect.to('db');res.json(await db.run('SELECT userID,userName,userType,userGroup,studentUserID,delFlag FROM family_Users ORDER BY userID'));}));
  router.get('/student-users',run(async(req,res)=>{const db=await cds.connect.to('db');res.json(await db.run('SELECT userID,userName FROM student_User WHERE delFlag=0 ORDER BY userID'));}));
  router.get('/offline-snapshot',run(async(req,res)=>{
    const db=await cds.connect.to('db'),admin=req.familyUser.userGroup==='admin';
    if(req.query.userID!==undefined&&typeof req.query.userID!=='string')problem('ユーザーが不正です。');
    const selected=req.query.userID||'';
    if(!admin&&selected&&selected!==req.familyUser.userID)problem('他のユーザーは選択できません。',403);
    const familyID=admin?selected:req.familyUser.userID;
    const [chosen]=familyID?await db.run('SELECT userID,userName,studentUserID FROM family_Users WHERE userID=? AND delFlag=0',[familyID]):[];
    if(familyID&&!chosen)problem('ユーザーが見つかりません。',404);
    const today=todayJapan();
    const tasks=await db.run("SELECT t.taskID,t.taskName,t.taskType,t.fromdate,t.startTime,t.todate,t.status,t.cycleType,t.cycleValue,u.userName,ty.name AS typeName,st.name AS statusName FROM family_Tasks t JOIN family_Users u ON u.userID=t.userID LEFT JOIN family_TaskTypes ty ON ty.code=t.taskType LEFT JOIN family_TaskStatuses st ON st.code=t.status WHERE COALESCE(t.visible,'')<>'' AND (?='' OR t.userID=?) AND (t.taskType<>'loop' OR t.todate IS NULL OR t.todate='' OR t.todate>=?) ORDER BY t.fromdate,t.taskID",[familyID,familyID,today]);
    const studentID=familyID?(chosen.studentUserID||''):null;
    const problems=studentID===''?[]:await db.run("SELECT p.problemID,p.commTxt,p.reviewCnt,p.reviewStandardDate,u.userName,c.courseName,k.categoryName,s.statusName FROM student_problemLst p LEFT JOIN student_User u ON u.userID=p.userID LEFT JOIN student_course c ON c.courseID=p.courseID LEFT JOIN student_category k ON k.courseID=p.courseID AND k.categoryID=p.categoryID LEFT JOIN student_status s ON s.statusID=p.status WHERE (? IS NULL OR p.userID=?) ORDER BY p.reviewStandardDate DESC,p.problemID",[studentID,studentID]);
    res.set('Cache-Control','no-store').json({savedAt:new Date().toISOString(),owner:req.familyUser.userName,scope:chosen?.userName||'すべて',studentMappingMissing:studentID==='',tasks,problems});
  }));
  router.get('/tasks/:id/photo',run(async(req,res,next)=>{
    const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)problem('写真が見つかりません。',404);
    const db=await cds.connect.to('db'),[task]=await db.run('SELECT userID,photoPath FROM family_Tasks WHERE taskID=?',[id]);
    if(!task||!task.photoPath||(req.familyUser.userGroup!=='admin'&&task.userID!==req.familyUser.userID))problem('写真が見つかりません。',404);
    const target=taskPhotoFile(task.photoPath,id);res.set('Cache-Control','no-store').set('X-Content-Type-Options','nosniff');
    res.sendFile(target,error=>{if(error&&!res.headersSent)next(Object.assign(new Error('写真が見つかりません。'),{status:404}));});
  }));
  router.get('/task-masters',run(async(req,res)=>{const db=await cds.connect.to('db');const [types,statuses,cycles]=await Promise.all(['TaskTypes','TaskStatuses','TaskCycles'].map(name=>db.run(`SELECT * FROM family_${name} ORDER BY sortid,code`)));res.json({types,statuses,cycles});}));
  router.post('/tasks/:id/fixed-status',run(async(req,res)=>{
    const taskID=Number(req.params.id),status=req.body?.status;if(!Number.isSafeInteger(taskID)||taskID<1)problem('タスクIDが不正です。');
    const db=await cds.connect.to('db'),changeDate=todayJapan();let warning=null;
    await db.tx(async tx=>{
      const [task]=await tx.run('SELECT userID,taskType,taskName,cycleType,cycleValue,fromdate FROM family_Tasks WHERE taskID=?',[taskID]);
      if(!task)problem('タスクが見つかりません。',404);
      if(req.familyUser.userGroup!=='admin'&&task.userID!==req.familyUser.userID)problem('自分以外のタスクは変更できません。',403);
      if(task.taskType!=='loop')problem('固定タスクを選択してください。');
      if(typeof status!=='string'||!(await tx.run('SELECT code FROM family_TaskStatuses WHERE code=?',[status])).length)problem('ステータスを選択してください。');
      const [latest]=await tx.run('SELECT changeDate,status FROM family_FixedTaskHistory WHERE taskID=? AND changeDate<=? ORDER BY changeDate DESC LIMIT 1',[taskID,changeDate]);
      if(fixedStatus(task,latest,changeDate)==='over')problem('この周期のタスクは完了済みです。',409);
      if(status==='over'){
        const next=nextFixedDate(task,changeDate);warning=next.warning;
        await tx.run('UPDATE family_Tasks SET fromdate=? WHERE taskID=?',[next.date,taskID]);
        await tx.run('UPDATE family_Links SET linkName=?,linkTarget=? WHERE taskID=?',[task.taskName,'/family/calendar.html?date='+next.date,taskID]);
      }
      await tx.run('INSERT INTO family_FixedTaskHistory (taskID,changeDate,status) VALUES (?,?,?) ON CONFLICT(taskID,changeDate) DO UPDATE SET status=excluded.status',[taskID,changeDate,status]);
    });res.json({taskID,changeDate,status,warning});
  }));
  router.post('/tasks/:id/complete',run(async(req,res)=>{
    const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)problem('タスクIDが不正です。');
    const db=await cds.connect.to('db');let completedDate;
    await db.tx(async tx=>{
      const [task]=await tx.run('SELECT userID,taskType,status,completedDate FROM family_Tasks WHERE taskID=?',[id]);
      if(!task)problem('タスクが見つかりません。',404);
      if(req.familyUser.userGroup!=='admin' && task.userID!==req.familyUser.userID)problem('自分以外のタスクは完了できません。',403);
      if(task.taskType!=='once')problem('一時タスクのみ完了できます。');
      completedDate=task.status==='over'?task.completedDate:todayJapan();
      if(task.status!=='over')await tx.run("UPDATE family_Tasks SET status='over',completedDate=? WHERE taskID=?",[completedDate,id]);
    });res.json({taskID:id,status:'over',completedDate});
  }));
  router.post('/tasks/:id/status',run(async(req,res)=>{
    const id=Number(req.params.id),status=req.body?.status;
    if(!Number.isSafeInteger(id)||id<1)problem('タスクIDが不正です。');
    const db=await cds.connect.to('db');let completedDate;
    await db.tx(async tx=>{
      if(typeof status!=='string'||!(await tx.run('SELECT code FROM family_TaskStatuses WHERE code=?',[status])).length)problem('ステータスを選択してください。');
      const [task]=await tx.run('SELECT userID,taskType,status,completedDate FROM family_Tasks WHERE taskID=?',[id]);
      if(!task)problem('タスクが見つかりません。',404);
      if(req.familyUser.userGroup!=='admin' && task.userID!==req.familyUser.userID)problem('自分以外のタスクは変更できません。',403);
      if(!['once','important'].includes(task.taskType))problem('一時または重要タスクのみ変更できます。');
      completedDate=status==='over'?(task.status==='over'&&task.completedDate?task.completedDate:todayJapan()):null;
      await tx.run('UPDATE family_Tasks SET status=?,completedDate=? WHERE taskID=?',[status,completedDate,id]);
    });res.json({taskID:id,status,completedDate});
  }));
  router.get('/home',run(async(req,res)=>{
    const db=await cds.connect.to('db'), id=req.familyUser.userID, admin=req.familyUser.userGroup==='admin';
    if(req.query.userID!==undefined&&typeof req.query.userID!=='string')problem('ユーザーが不正です。');
    const selected=req.query.userID||'';
    if(!admin&&selected&&selected!==id)problem('他のユーザーは選択できません。',403);
    if(selected&&!(await db.run('SELECT userID FROM family_Users WHERE userID=? AND delFlag=0',[selected])).length)problem('ユーザーが見つかりません。',404);
    const taskUser=admin?selected:id;
    const tiles=await db.run("SELECT * FROM family_Tiles WHERE userID=? AND COALESCE(visible,'')<>'' ORDER BY sortid,tileID",[id]);
    const links=await db.run("SELECT * FROM family_Links WHERE userID=? AND COALESCE(visible,'')<>'' ORDER BY sortid,linkID",[id]);
    const tasks=await db.run("SELECT t.*,u.userName FROM family_Tasks t JOIN family_Users u ON u.userID=t.userID WHERE COALESCE(t.visible,'')<>'' AND (?='' OR t.userID=?) ORDER BY t.sortid,t.taskID",[taskUser,taskUser]);
    const today=todayJapan(), studentUsers=await db.run("SELECT userID,userName FROM student_User WHERE delFlag=0 AND (?='' OR userID IN (SELECT studentUserID FROM family_Users WHERE userID=? AND delFlag=0)) ORDER BY userID",[admin?selected:'',admin?selected:'']);
    const counts=[];
    for(const u of studentUsers) {
      const [p]=await db.run('SELECT SUM(CASE WHEN reviewStandardDate=? THEN 1 ELSE 0 END) AS planned,SUM(CASE WHEN reviewStandardDate<=? THEN 1 ELSE 0 END) AS cumulative FROM student_problemLst WHERE userID=?',[today,today,u.userID]);
      const [d]=await db.run('SELECT COUNT(DISTINCT h.problemID) AS done FROM student_reviewHistory h JOIN student_problemLst p ON p.problemID=h.problemID WHERE h.reviewDate=? AND p.userID=?',[today,u.userID]);
      counts.push({...u,planned:p.planned||0,cumulative:p.cumulative||0,done:d.done||0});
    }
    const [types,statuses,cycles]=await Promise.all(['TaskTypes','TaskStatuses','TaskCycles'].map(name=>db.run(`SELECT * FROM family_${name} ORDER BY sortid,code`)));
    const fixedHistory=await db.run("SELECT h.taskID,h.changeDate,h.status FROM family_FixedTaskHistory h JOIN family_Tasks t ON t.taskID=h.taskID WHERE (?='' OR t.userID=?) AND h.changeDate<=? AND h.changeDate=(SELECT MAX(h2.changeDate) FROM family_FixedTaskHistory h2 WHERE h2.taskID=h.taskID AND h2.changeDate<=?)",[taskUser,taskUser,today,today]);
    const users=admin?await db.run('SELECT userID,userName FROM family_Users WHERE delFlag=0 ORDER BY userID'):[];
    res.json({tiles,links,tasks,counts,today,types,statuses,cycles,fixedHistory,users});
  }));
  router.get('/calendar',run(async(req,res)=>{
    const month=String(req.query.month||'');if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))problem('年月が不正です。');
    const db=await cds.connect.to('db'), admin=req.familyUser.userGroup==='admin';
    res.json(await db.run("SELECT t.*,u.userName FROM family_Tasks t JOIN family_Users u ON u.userID=t.userID WHERE substr(t.fromdate,1,7)=? AND COALESCE(t.visible,'')<>'' AND (?=1 OR t.userID=?) ORDER BY t.fromdate,t.sortid,t.taskID",[month,admin?1:0,req.familyUser.userID]));
  }));
  router.get('/calendar-entries',run(async(req,res)=>{
    const month=String(req.query.month||'');if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month.startsWith('0000'))problem('年月が不正です。');
    const start=month+'-01',first=new Date(start+'T00:00:00Z'),next=new Date(first);next.setUTCMonth(next.getUTCMonth()+1);
    if(Number.isNaN(next.getTime())||next.getUTCFullYear()>9999)problem('年月が不正です。');
    const end=next.toISOString().slice(0,10),db=await cds.connect.to('db'),admin=req.familyUser.userGroup==='admin',id=req.familyUser.userID;
    const tasks=await db.run("SELECT t.*,u.userName FROM family_Tasks t JOIN family_Users u ON u.userID=t.userID WHERE COALESCE(t.visible,'')<>'' AND (?=1 OR t.userID=?) AND ((t.taskType<>'loop' AND t.fromdate>=? AND t.fromdate<?) OR (t.taskType='loop' AND (t.fromdate<? OR EXISTS (SELECT 1 FROM family_FixedTaskHistory h WHERE h.taskID=t.taskID AND h.changeDate>=? AND h.changeDate<?)))) ORDER BY t.sortid,t.taskID",[admin?1:0,id,start,end,end,start,end]);
    const history=await db.run("SELECT h.taskID,h.changeDate,h.status FROM family_FixedTaskHistory h JOIN family_Tasks t ON t.taskID=h.taskID WHERE t.taskType='loop' AND COALESCE(t.visible,'')<>'' AND (?=1 OR t.userID=?) AND h.changeDate>=? AND h.changeDate<?",[admin?1:0,id,start,end]);
    const entries=[];
    for(const task of tasks){
      if(task.taskType!=='loop'){entries.push({...task,calendarDate:task.fromdate,historyStatus:null});continue;}
      const taskHistory=new Map(history.filter(h=>h.taskID===task.taskID).map(h=>[h.changeDate,h.status]));
      for(let date=new Date(first);date<next;date.setUTCDate(date.getUTCDate()+1)){
        const day=date.toISOString().slice(0,10),hasHistory=taskHistory.has(day);
        if(task.todate&&day>task.todate)continue;
        if(hasHistory||fixedOccurrence(task,day))entries.push({...task,calendarDate:day,historyStatus:hasHistory?taskHistory.get(day):null});
      }
    }
    res.json(entries);
  }));
  router.get('/task-names',run(async(req,res)=>{
    const q=String(req.query.q||'').slice(0,200),db=await cds.connect.to('db'),admin=req.familyUser.userGroup==='admin';
    res.json(await db.run('SELECT DISTINCT taskName FROM family_Tasks WHERE instr(taskName,?)>0 AND (?=1 OR userID=?) ORDER BY taskName LIMIT 30',[q,admin?1:0,req.familyUser.userID]));
  }));
  router.post('/temporary-task',photoUpload,run(async(req,res)=>{
    const {userID,taskName,fromdate,todate,startTime,endTime}=taskPayload(req), admin=req.familyUser.userGroup==='admin';
    if (!admin && userID!==req.familyUser.userID) problem('他のユーザーには登録できません。',403);
    if(typeof taskName!=='string'||!taskName.trim()||taskName.length>200||!validDate(fromdate) || (todate && !validDate(todate)) || (todate && todate<fromdate))problem('内容と日付を正しく入力してください。');
    if(!validTime(startTime)||!validTime(endTime))problem('時間を正しく入力してください。');
    const db=await cds.connect.to('db'),created=[],retired=[],backups=[];let taskID;
    try{await db.tx(async tx=>{
      if (!(await tx.run('SELECT userID FROM family_Users WHERE userID=? AND delFlag=0',[userID])).length) problem('ユーザーが見つかりません。');
      taskID=await nextTaskID(tx);
      await tx.run('INSERT INTO family_Tasks (taskID,userID,taskName,sortid,taskType,fromdate,startTime,todate,endTime,status,visible) VALUES (?,?,?,?,?,?,?,?,?,?,?)',[taskID,userID,taskName.trim(),taskID,'once',fromdate,scalar(startTime),todate||null,scalar(endTime),'new','X']);
      await writeTaskPhoto(tx,req.file,taskID,created,retired,backups);
    });}catch(error){await rollbackPhotos(created,backups);throw error;}await discardPhotos([...retired,...backups.map(item=>item.backup)]);res.status(201).json({taskID});
  }));
  router.post('/calendar-task',photoUpload,run((req,res)=>saveMaster(req,res,'tasks',true)));
  router.use((req,res,next)=>{if(req.familyUser.userGroup!=='admin')return res.status(403).json({error:'管理者のみ利用できます。'});next();});
  router.post('/fixed-history',run(async(req,res)=>{
    const taskID=Number(req.body.taskID),{changeDate,status,operation}=req.body;
    if(!Number.isSafeInteger(taskID)||taskID<1||!validDate(changeDate)||typeof status!=='string'||!['create','update'].includes(operation))problem('履歴の項目を正しく入力してください。');
    const db=await cds.connect.to('db');await db.tx(async tx=>{
      if(!(await tx.run("SELECT taskID FROM family_Tasks WHERE taskID=? AND taskType='loop'",[taskID])).length)problem('固定タスクが見つかりません。');
      if(!(await tx.run('SELECT code FROM family_TaskStatuses WHERE code=?',[status])).length)problem('ステータスを選択してください。');
      const exists=(await tx.run('SELECT taskID FROM family_FixedTaskHistory WHERE taskID=? AND changeDate=?',[taskID,changeDate])).length;
      if(operation==='create'&&exists)problem('同じ日の履歴が既に存在します。',409);
      if(operation==='update'&&!exists)problem('履歴が見つかりません。',404);
      await tx.run('INSERT INTO family_FixedTaskHistory (taskID,changeDate,status) VALUES (?,?,?) ON CONFLICT(taskID,changeDate) DO UPDATE SET status=excluded.status',[taskID,changeDate,status]);
    });res.json({ok:true});
  }));
  router.delete('/fixed-history',run(async(req,res)=>{
    const taskID=Number(req.query.taskID),changeDate=String(req.query.changeDate||'');if(!Number.isSafeInteger(taskID)||taskID<1||!validDate(changeDate))problem('履歴のキーが不正です。');
    const db=await cds.connect.to('db');await db.run('DELETE FROM family_FixedTaskHistory WHERE taskID=? AND changeDate=?',[taskID,changeDate]);res.json({ok:true});
  }));
  router.post('/task-master/:kind',run(async(req,res)=>{
    const kind=req.params.kind,config={types:{table:'family_TaskTypes',allowed:['important','once','loop']},statuses:{table:'family_TaskStatuses'},cycles:{table:'family_TaskCycles',allowed:['week','daily','month','days']}}[kind];
    if(!config)problem('対象が不正です。',404);
    const {code,name,sortid,beforeDays,afterDays,operation}=req.body;
    if(typeof code!=='string'||!code.trim()||code.length>(kind==='cycles'?10:20)||typeof name!=='string'||!name.trim()||name.length>100||!Number.isInteger(sortid)||sortid<0)problem('コード、名称、表示順を正しく入力してください。');
    if(config.allowed&&!config.allowed.includes(code))problem('この種類のコードは追加できません。');
    if(kind==='types'&&![beforeDays,afterDays].every(n=>Number.isInteger(n)&&n>=0&&n<=3650))problem('表示期間は0〜3650日で入力してください。');
    const db=await cds.connect.to('db'),old=(await db.run(`SELECT code FROM ${config.table} WHERE code=?`,[code]))[0];
    if(operation==='create'&&old)problem('同じコードが既に存在します。',409);
    if(operation==='update'&&!old)problem('対象が見つかりません。',404);
    if(!['create','update'].includes(operation))problem('操作が不正です。');
    if(kind==='types')await db.run(`INSERT INTO ${config.table} (code,name,sortid,beforeDays,afterDays) VALUES (?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name,sortid=excluded.sortid,beforeDays=excluded.beforeDays,afterDays=excluded.afterDays`,[code,name.trim(),sortid,beforeDays,afterDays]);
    else await db.run(`INSERT INTO ${config.table} (code,name,sortid) VALUES (?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name,sortid=excluded.sortid`,[code,name.trim(),sortid]);
    res.json({ok:true});
  }));
  router.delete('/task-master/statuses',run(async(req,res)=>{
    const code=String(req.query.code||'');if(!code||['new','doing','over'].includes(code))problem('標準のステータスは削除できません。');
    const db=await cds.connect.to('db');await db.tx(async tx=>{
      if((await tx.run('SELECT taskID FROM family_Tasks WHERE status=? LIMIT 1',[code])).length||(await tx.run('SELECT taskID FROM family_FixedTaskHistory WHERE status=? LIMIT 1',[code])).length)problem('使用中のステータスは削除できません。',409);
      if(!(await tx.run('SELECT code FROM family_TaskStatuses WHERE code=?',[code])).length)problem('対象が見つかりません。',404);
      await tx.run('DELETE FROM family_TaskStatuses WHERE code=?',[code]);
    });res.json({ok:true});
  }));
  router.post('/master-bulk/:kind/:action',run(async(req,res)=>{
    const {kind,action}=req.params;
    if(!['tiles','links'].includes(kind)||!['delete','copy'].includes(action))problem('対象が不正です。',404);
    if(kind==='tiles'&&action==='delete')problem('タイルは削除できません。',403);
    const {sourceID,targetID,expectedCount}=req.body;
    if(typeof sourceID!=='string'||!sourceID.trim()||sourceID.length>10)problem('対象ユーザーを選択してください。');
    if(action==='copy' && (typeof targetID!=='string'||!targetID.trim()||targetID.length>10))problem('コピー先のユーザーを選択してください。');
    if(action==='copy' && sourceID===targetID)problem('コピー元とコピー先は別のユーザーを選択してください。');
    if(expectedCount!==undefined && (!Number.isSafeInteger(expectedCount)||expectedCount<0))problem('対象件数が不正です。');
    const table=tables[kind],id=kind==='tiles'?'tileID':'linkID',db=await cds.connect.to('db');let count=0,detachedLinks=0,overwritten=0;
    await db.tx(async tx=>{
      if(!(await tx.run('SELECT userID FROM family_Users WHERE userID=?',[sourceID])).length)problem('対象ユーザーが見つかりません。',404);
      const [total]=await tx.run(`SELECT COUNT(*) AS count FROM ${table} WHERE userID=?`,[sourceID]);count=total.count;
      if(expectedCount!==undefined && count!==expectedCount)problem('対象件数が変わりました。もう一度確認してください。',409);
      if(action==='delete'){
        await tx.run(`DELETE FROM ${table} WHERE userID=?`,[sourceID]);
        return;
      }
      if(!(await tx.run('SELECT userID FROM family_Users WHERE userID=? AND delFlag=0',[targetID])).length)problem('有効なコピー先ユーザーを選択してください。');
      const [matches]=await tx.run(`SELECT COUNT(*) AS count FROM ${table} s JOIN ${table} d ON d.${id}=s.${id} WHERE s.userID=? AND d.userID=?`,[sourceID,targetID]);overwritten=matches.count;
      if(kind==='tiles')await tx.run('INSERT INTO family_Tiles (tileID,userID,sortid,tileName,visible) SELECT tileID,?,sortid,tileName,visible FROM family_Tiles WHERE userID=? ON CONFLICT(tileID,userID) DO UPDATE SET sortid=excluded.sortid,tileName=excluded.tileName,visible=excluded.visible',[targetID,sourceID]);
      else {
        const [linked]=await tx.run('SELECT COUNT(*) AS count FROM family_Links WHERE userID=? AND taskID IS NOT NULL',[sourceID]);detachedLinks=linked.count;
        await tx.run('INSERT INTO family_Links (linkID,userID,linkName,sortid,displayLevel,linkType,linkTarget,visible,taskID) SELECT linkID,?,linkName,sortid,displayLevel,linkType,linkTarget,visible,NULL FROM family_Links WHERE userID=? ON CONFLICT(linkID,userID) DO UPDATE SET linkName=excluded.linkName,sortid=excluded.sortid,displayLevel=excluded.displayLevel,linkType=excluded.linkType,linkTarget=excluded.linkTarget,visible=excluded.visible,taskID=NULL',[targetID,sourceID]);
      }
    });
    res.json({count,overwritten,detachedLinks});
  }));
  router.get('/master-list/:kind',run(async(req,res)=>{
    const kind=req.params.kind;
    const config={
      users:{table:'family_Users',columns:['userID','userName','userType','userGroup','studentUserID','delFlag'],search:['userID','userName','userType','userGroup','studentUserID'],sort:['userID','userName','userType','userGroup'],defaultSort:'userID'},
      tiles:{table:tables.tiles,columns:fields.tiles,search:['tileID','userID','tileName'],sort:['tileID','userID','sortid','tileName'],defaultSort:'userID'},
      tasks:{table:tables.tasks,columns:fields.tasks,search:['taskID','userID','taskName','taskType','comment','status'],sort:['taskID','userID','sortid','taskName','taskType','fromdate','todate','completedDate','status'],defaultSort:'taskID'},
      types:{table:'family_TaskTypes',columns:['code','name','sortid','beforeDays','afterDays'],search:['code','name'],sort:['code','name','sortid'],defaultSort:'code'},
      statuses:{table:'family_TaskStatuses',columns:['code','name','sortid'],search:['code','name'],sort:['code','name','sortid'],defaultSort:'code'},
      cycles:{table:'family_TaskCycles',columns:['code','name','sortid'],search:['code','name'],sort:['code','name','sortid'],defaultSort:'code'},
      fixedHistory:{table:'family_FixedTaskHistory',columns:['taskID','changeDate','status'],search:['taskID','changeDate','status'],sort:['taskID','changeDate','status'],defaultSort:'taskID'},
      links:{table:tables.links,columns:fields.links,search:['linkID','userID','linkName','displayLevel','linkType','linkTarget'],sort:['linkID','userID','sortid','linkName','displayLevel','linkType'],defaultSort:'userID'}
    }[kind];
    if(!config)problem('対象が不正です。',404);
    const q=String(req.query.q||'').trim().slice(0,200),userID=String(req.query.userID||'').slice(0,10);
    const limit=Number(req.query.limit??25),offset=Number(req.query.offset??0);
    if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(offset)||offset<0||offset>1000000)problem('表示件数が不正です。');
    const sort=String(req.query.sort||config.defaultSort);if(!config.sort.includes(sort))problem('並び順が不正です。');
    const dir=String(req.query.dir||'asc').toLowerCase();if(!['asc','desc'].includes(dir))problem('並び順が不正です。');
    const conditions=[],values=[];
    if(q){conditions.push('('+config.search.map(column=>`instr(lower(COALESCE(CAST(${column} AS TEXT),'')),lower(?))>0`).join(' OR ')+')');values.push(...config.search.map(()=>q));}
    if(userID){conditions.push('userID=?');values.push(userID);}
    if(kind==='tasks'){
      const input=name=>typeof req.query[name]==='string'?req.query[name].trim():'';
      const taskName=input('taskName');if(taskName){conditions.push("instr(lower(COALESCE(taskName,'')),lower(?))>0");values.push(taskName.slice(0,200));}
      const sortid=input('sortid');if(sortid){if(!/^\d+$/.test(sortid)||!Number.isSafeInteger(Number(sortid)))problem('表示順が不正です。');conditions.push('sortid=?');values.push(Number(sortid));}
      for(const name of ['taskType','cycleType','cycleValue','status']){const value=input(name);if(value){conditions.push(`${name}=?`);values.push(value);}}
      for(const name of ['fromdate','todate','completedDate']){const value=input(name);if(value){if(!validDate(value))problem('日付が不正です。');conditions.push(`${name}=?`);values.push(value);}}
      for(const name of ['startTime','endTime']){const value=input(name);if(value){if(!validTime(value))problem('時間が不正です。');conditions.push(`substr(${name},1,5)=?`);values.push(value.slice(0,5));}}
      const visible=input('visible');if(visible){if(!['0','1'].includes(visible))problem('表示条件が不正です。');conditions.push(visible==='1'?"COALESCE(visible,'')<>''":"COALESCE(visible,'')=''");}
    }
    const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
    const db=await cds.connect.to('db');
    const [total]=await db.run(`SELECT COUNT(*) AS count FROM ${config.table}${where}`,values);
    const tie=kind==='tiles'||kind==='links'?', userID ASC':kind==='fixedHistory'?', changeDate ASC':'';
    const keySort=kind==='tiles'?'tileID':kind==='links'?'linkID':config.defaultSort;
    const rows=await db.run(`SELECT ${config.columns.join(',')} FROM ${config.table}${where} ORDER BY ${sort} ${dir.toUpperCase()}, ${keySort} ASC${tie} LIMIT ? OFFSET ?`,[...values,limit,offset]);
    res.json({rows,total:total.count,limit,offset});
  }));
  router.get('/master/:kind',run(async(req,res)=>{
    const kind=req.params.kind,table=tables[kind];if(!table)problem('対象が不正です。',404);
    const db=await cds.connect.to('db');res.json(await db.run(`SELECT * FROM ${table} ORDER BY ${fields[kind][0]}`));
  }));
  async function saveMaster(req,res,kind=req.params.kind,calendarMode=false){
    const table=tables[kind];if(!table)problem('対象が不正です。',404);
    const input=taskPayload(req),data={...input},keys=kind==='tasks'?['taskID']:['tileID'===fields[kind][0]?'tileID':'linkID','userID'];
    if(kind!=='tasks'&&req.file)problem('このデータに写真は登録できません。');
    const autoTask=kind==='tasks' && (data.operation==='create' || (data.operation!=='update' && data.taskID==null));
    if(data.userIDs!==undefined && (!autoTask || !Array.isArray(data.userIDs)))problem('ユーザーの指定が不正です。');
    if(data.fromdates!==undefined && (kind!=='tasks'||!autoTask||calendarMode||!Array.isArray(data.fromdates)))problem('開始日の指定が不正です。');
    const targetUsers=autoTask && data.userIDs!==undefined?[...new Set(data.userIDs)]:[data.userID];
    const targetDates=kind==='tasks'&&data.fromdates!==undefined?[...new Set(data.fromdates)]:[data.fromdate];
    if ((!autoTask && (!Number.isSafeInteger(Number(data[keys[0]])) || Number(data[keys[0]])<1)) || !targetUsers.length || targetUsers.length>100 || targetUsers.some(id=>typeof id!=='string'||!id.trim()||id.length>10)) problem('IDとユーザーを入力してください。');
    if (kind==='tiles' && (!data.tileName || !Number.isInteger(Number(data.sortid))))problem('タイル名と順番を入力してください。');
    if (kind==='tasks' && (!data.taskName || !['important','once','loop'].includes(data.taskType)))problem('タスク名と種類を入力してください。');
    if(kind==='tasks'&&data.taskType!=='once'&&targetDates.length>1)problem('開始日を複数選択できるのは種類が一時のタスクのみです。');
    if (kind==='tasks' && (!targetDates.length||targetDates.length>100||targetDates.some(date=>typeof date!=='string'||!validDate(date))||targetUsers.length*targetDates.length>100))problem('開始日を正しく入力してください。一度に登録できるタスクは100件までです。');
    if (kind==='tasks' && ((data.todate && !validDate(data.todate)) || (data.todate && targetDates.some(date=>data.todate<date))))problem('終了日はすべての開始日以降にしてください。');
    if (kind==='tasks' && data.completedDate && !validDate(data.completedDate))problem('完了日付を正しく入力してください。');
    if (kind==='tasks' && ['startTime','endTime'].some(field=>!validTime(data[field])))problem('時間を正しく入力してください。');
    if (kind==='links' && (!data.linkName || !['top','bottom'].includes(data.displayLevel) || !['web','openweb'].includes(data.linkType) || !data.linkTarget))problem('リンク内容を正しく入力してください。');
    if (kind==='links' && data.linkType==='web' && !/^(?:\/(?!\/)|https?:\/\/)/i.test(data.linkTarget))problem('Webリンクは / または http(s) で始めてください。');
    if (kind==='links' && data.linkType==='openweb'){
      try{const url=new URL(data.linkTarget);if(!['http:','https:'].includes(url.protocol)||!url.hostname)throw new Error();}catch{problem('openwebにはhttp(s)のURLを入力してください。');}
    }
    const db=await cds.connect.to('db'), all=fields[kind],taskIDs=[],createdPhotos=[],retiredPhotos=[],photoBackups=[];
    try{await db.tx(async tx=>{
      if(calendarMode && req.familyUser.userGroup!=='admin'){
        if(targetUsers.some(userID=>userID!==req.familyUser.userID))problem('自分以外のタスクは変更できません。',403);
        if(!autoTask){const [existing]=await tx.run('SELECT userID FROM family_Tasks WHERE taskID=?',[data.taskID]);if(!existing)problem('対象のデータが見つかりません。',404);if(existing.userID!==req.familyUser.userID)problem('自分以外のタスクは変更できません。',403);}
      }
      for(const userID of targetUsers)if(!(await tx.run('SELECT userID FROM family_Users WHERE userID=? AND delFlag=0',[userID])).length)problem('有効なユーザーを選択してください。');
      for(const userID of targetUsers)for(const fromdate of targetDates){
      data.userID=userID;if(kind==='tasks')data.fromdate=fromdate;
      if(autoTask){data.taskID=await nextTaskID(tx);taskIDs.push(data.taskID);}
      if(data.operation){
        if(!['create','update'].includes(data.operation))problem('操作が不正です。');
        const existing=await tx.run(`SELECT ${keys[0]} FROM ${table} WHERE ${keys.map(key=>`${key}=?`).join(' AND ')}`,keys.map(key=>data[key]));
        if(data.operation==='create'&&existing.length)problem('同じIDのデータが既に存在します。',409);
        if(data.operation==='update'&&!existing.length)problem('対象のデータが見つかりません。',404);
      }
      if(kind==='tasks'){
        const linked=await tx.run('SELECT userID FROM family_Links WHERE taskID=?',[data.taskID]);
        if(linked.some(link=>link.userID!==data.userID))problem('ホームにリンクされたタスクのユーザーは変更できません。');
        const [previous]=await tx.run('SELECT startTime,endTime,completedDate,status,cycleType,cycleValue,photoPath FROM family_Tasks WHERE taskID=?',[data.taskID]);
        if(!autoTask&&!previous)problem('対象のデータが見つかりません。',404);
        data.photoPath=previous?.photoPath??null;
        for(const field of ['startTime','endTime','completedDate','status','cycleType','cycleValue'])if(!Object.hasOwn(data,field))data[field]=previous?.[field]??(field==='status'&&!previous?'new':null);
        if(data.status!=null && data.status!=='' && (typeof data.status!=='string' || (!(await tx.run('SELECT code FROM family_TaskStatuses WHERE code=?',[data.status])).length && data.status!==previous?.status)))problem('ステータスを選択してください。');
        data.cycleType=scalar(data.cycleType);data.cycleValue=scalar(data.cycleValue);
        if(data.taskType!=='loop'){
          if((Object.hasOwn(input,'cycleType') && data.cycleType)||(Object.hasOwn(input,'cycleValue') && data.cycleValue))problem('周期は種類が固定のタスクに設定してください。');
          data.cycleType=null;data.cycleValue=null;
        } else {
          if(!['week','daily','month','days'].includes(data.cycleType))problem('周期タイプを選択してください。');
          if(data.cycleType==='daily'&&data.cycleValue===null)data.cycleValue='1';
          const value=data.cycleValue;
          if(data.cycleType==='daily'&&value!=='1')problem('毎日の周期値は1です。');
          if(data.cycleType==='week' && !['月','火','水','木','金','土','日'].includes(value))problem('周期値は曜日を選択してください。');
          if(data.cycleType==='month' && !/^(?:[1-9]|[12]\d|3[01])$/.test(value||''))problem('周期値は1〜31を選択してください。');
          if(data.cycleType==='days' && (value===null || !/^[1-9]\d{0,8}$/.test(value)))problem('周期値は1以上の整数を入力してください。');
        }
      }
      const values=all.map(f=>scalar(data[f]));
      await tx.run(`INSERT INTO ${table} (${all.join(',')}) VALUES (${all.map(()=>'?').join(',')}) ON CONFLICT (${keys.join(',')}) DO UPDATE SET ${all.filter(f=>!keys.includes(f)).map(f=>`${f}=excluded.${f}`).join(',')}`,values);
      if(kind==='tasks')await writeTaskPhoto(tx,req.file,data.taskID,createdPhotos,retiredPhotos,photoBackups);
      if(kind==='tasks' && data.fromdate)await tx.run('UPDATE family_Links SET linkName=?,linkTarget=? WHERE taskID=?',[data.taskName,'/family/calendar.html?date='+data.fromdate,data.taskID]);
      }
    });}catch(error){await rollbackPhotos(createdPhotos,photoBackups);throw error;}await discardPhotos([...retiredPhotos,...photoBackups.map(item=>item.backup)]);
    res.json(taskIDs.length?{ok:true,taskID:taskIDs[0],taskIDs}:{ok:true});
  }
  router.post('/master/:kind',photoUpload,run((req,res)=>saveMaster(req,res)));
  router.post('/master-tasks/delete',run(async(req,res)=>{
    const ids=req.body?.taskIDs;
    if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>!Number.isSafeInteger(id)||id<1)||new Set(ids).size!==ids.length)problem('削除するタスクを正しく選択してください。');
    const db=await cds.connect.to('db'),photos=[];
    await db.tx(async tx=>{
      for(const id of ids){
        const [row]=await tx.run('SELECT photoPath,fromdate,visible FROM family_Tasks WHERE taskID=?',[id]);
        if(!row)problem('選択したタスクが見つかりません。一覧を更新して選び直してください。',409);
        checkTaskDeletable(row);
        if(row.photoPath){try{photos.push(taskPhotoFile(row.photoPath,id));}catch(error){console.error('タスク写真パス不正:',error.message);}}
        await tx.run('DELETE FROM family_Links WHERE taskID=?',[id]);
        await tx.run('DELETE FROM family_FixedTaskHistory WHERE taskID=?',[id]);
        await tx.run('DELETE FROM family_Tasks WHERE taskID=?',[id]);
      }
    });
    await discardPhotos(photos);res.json({ok:true,count:ids.length});
  }));
  router.delete('/master/:kind',run(async(req,res)=>{
    const kind=req.params.kind,table=tables[kind];if(!table)problem('対象が不正です。',404);
    if(kind==='tiles')problem('タイルは削除できません。',403);
    const id=Number(req.query.id), userID=String(req.query.userID||'');if(!Number.isSafeInteger(id)||id<1)problem('IDが不正です。');
    const db=await cds.connect.to('db'), key=fields[kind][0];let oldPhoto;
    await db.tx(async tx=>{
      if(kind==='tasks'){const [row]=await tx.run('SELECT photoPath,fromdate,visible FROM family_Tasks WHERE taskID=?',[id]);checkTaskDeletable(row);if(row?.photoPath){try{oldPhoto=taskPhotoFile(row.photoPath,id);}catch(error){console.error('タスク写真パス不正:',error.message);}}await tx.run('DELETE FROM family_Links WHERE taskID=?',[id]);await tx.run('DELETE FROM family_FixedTaskHistory WHERE taskID=?',[id]);}
      await tx.run(`DELETE FROM ${table} WHERE ${key}=?${kind==='tasks'?'':' AND userID=?'}`,kind==='tasks'?[id]:[id,userID]);
    });if(oldPhoto)await discardPhotos([oldPhoto]);res.json({ok:true});
  }));
  router.post('/master-user',run(async(req,res)=>{
    const d=req.body;if(!/^[A-Za-z0-9]{1,10}$/.test(d.userID||'')||typeof d.userName!=='string'||!d.userName.trim()||!d.userType||!d.userGroup)problem('ユーザー項目を入力してください。');
    if(d.password && !passwordOk(d.password))problem('パスワードは8文字以上256文字以内で設定してください。');
    const db=await cds.connect.to('db');
    if(d.studentUserID && !(await db.run('SELECT userID FROM student_User WHERE userID=? AND delFlag=0',[d.studentUserID])).length)problem('学生ユーザーが見つかりません。');
    const old=(await db.run('SELECT * FROM family_Users WHERE userID=?',[d.userID]))[0];
    if(d.operation && !['create','update'].includes(d.operation))problem('操作が不正です。');
    if(d.operation==='create'&&old)problem('同じユーザーIDが既に存在します。',409);
    if(d.operation==='update'&&!old)problem('対象のユーザーが見つかりません。',404);
    if(!old && !d.password)problem('新規ユーザーにはパスワードが必要です。');
    if(d.userID===req.familyUser.userID && (d.delFlag || d.userGroup!=='admin'))problem('ログイン中の管理者は削除・権限変更できません。');
    await db.run('INSERT INTO family_Users (userID,userName,userType,userGroup,studentUserID,delFlag,passwordHash) VALUES (?,?,?,?,?,?,?) ON CONFLICT(userID) DO UPDATE SET userName=excluded.userName,userType=excluded.userType,userGroup=excluded.userGroup,studentUserID=excluded.studentUserID,delFlag=excluded.delFlag,passwordHash=excluded.passwordHash',[d.userID,d.userName.trim(),d.userType,d.userGroup,d.studentUserID||null,d.delFlag?1:0,d.password?passwordHash(d.password):old.passwordHash]);
    if(d.password || d.delFlag)for(const [token,session] of sessions)if(session.userID===d.userID)sessions.delete(token);
    res.json({ok:true});
  }));
  router.use((error,req,res,next)=>{console.error('家庭用API:',error.message);const status=error instanceof multer.MulterError?400:error.statusCode||error.status||500;res.status(status).json({error:error instanceof multer.MulterError?'写真は10MB以下の画像を1枚選択してください。':status<500?error.message:'処理に失敗しました。'});});
  app.use('/family/api',router);
  app.use('/family',express.static(path.join(__dirname,'..','app','family'),{setHeaders:res=>res.set('Cache-Control','no-cache')}));
}
module.exports={attach,initialize};
