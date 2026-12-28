const cds = require('@sap/cds');
const express = require('express');
const path = require('node:path');
cds.on('bootstrap', app => {
  const family=require('./srv/family');
  app.use(async(req,res,next)=>{
    const adminPath=/^\/(?:odata\/v4\/admin|admin-master|\$fiori-preview\/AdminService)(?:\/|$)/i.test(req.path);
    const studentPage=/^\/student\/?(?:index\.html)?$/i.test(req.path);
    const studentPath=studentPage||/^\/(?:odata\/v4\/student|api\/problems)(?:\/|$)/i.test(req.path);
    if(!adminPath&&!studentPath)return next();
    try{
      const session=await family.sessionUser(req);
      if(!session){if(studentPage&&req.method==='GET'&&req.accepts('html'))return res.redirect('/family/');return res.status(401).json({error:{message:'家庭のホームでログインしてください。'}});}
      req.familyUser=session.user;
      if(adminPath&&session.user.userGroup!=='admin')return res.status(403).json({error:{message:'管理者のみ利用できます。'}});
      if(studentPath&&session.user.userGroup!=='admin'){
        const db=await cds.connect.to('db');
        if(!session.user.studentUserID||!(await db.run('SELECT userID FROM student_User WHERE userID=? AND delFlag=0',[session.user.studentUserID])).length)return res.status(403).send('学生課題のユーザーが設定されていません。管理者に対応付けを依頼してください。');
      }
      next();
    }catch(error){next(error);}
  });
  require('./srv/images').attach(app);
  family.attach(app);
  const adminRoot = path.join(__dirname, 'app', 'admin');
  require('./srv/problem-preview').attach(app, path.join(adminRoot, 'StudyNavigation.js'));
  app.get('/admin-master/calendar-data', async (req,res) => {
    const month=String(req.query.month||'');
    if(!/^(?:19\d\d|[2-9]\d{3})-(0[1-9]|1[0-2])$/.test(month) || month > '9998-12') return res.status(400).json({error:'年月を正しく指定してください。'});
    const [year,number]=month.split('-').map(Number);
    const first=new Date(Date.UTC(year,number-1,1));
    const start=new Date(first);start.setUTCDate(start.getUTCDate()-start.getUTCDay());
    const next=new Date(Date.UTC(year,number,1));
    const end=new Date(next);end.setUTCDate(end.getUTCDate()+(7-end.getUTCDay())%7);
    const dates=[start.toISOString().slice(0,10),end.toISOString().slice(0,10)];
    try {
      const db=await cds.connect.to('db');
      const user=req.query.userID;
      if(user!==undefined && (typeof user!=='string' || user.length!==1 || !user.trim()))return res.status(400).json({error:'ユーザーを正しく指定してください。'});
      const filter=user===undefined?'':' AND p.userID = ?',params=user===undefined?dates:[...dates,user];
      const planned=await db.run('SELECT p.reviewStandardDate AS day, COUNT(*) AS count FROM student_problemLst p WHERE p.reviewStandardDate >= ? AND p.reviewStandardDate < ?'+filter+' GROUP BY p.reviewStandardDate',params);
      const baseParams=user===undefined?[dates[0]]:[dates[0],user];
      const cumulative=await db.run('SELECT COUNT(*) AS count FROM student_problemLst p WHERE p.reviewStandardDate < ?'+filter,baseParams);
      const reviewed=await db.run('SELECT h.reviewDate AS day, COUNT(DISTINCT h.problemID) AS count FROM student_reviewHistory h JOIN student_problemLst p ON p.problemID = h.problemID WHERE h.reviewDate >= ? AND h.reviewDate < ?'+filter+' GROUP BY h.reviewDate',params);
      res.set('Cache-Control','no-store').json({month,planned,reviewed,cumulativeBeforeStart:cumulative[0].count});
    } catch(error) {console.error('カレンダー取得エラー:',error);res.status(500).json({error:'カレンダーを読み込めませんでした。'});}
  });
  app.use('/admin-master', express.static(adminRoot, {setHeaders: res => res.set('Cache-Control','no-cache')}));
  app.get(/^\/\$fiori-preview\/AdminService\/(Users|Courses|Categories|Categories2|Statuses|ReviewHistories|ReviewRules)\/?$/, (req, res) => res.set('Cache-Control','no-cache').sendFile(path.join(adminRoot, 'index.html')));
  app.use('/student', express.static(path.join(__dirname,'dist'), { index: 'index.html' }));
});
cds.on('served', async () => {
  const db = await cds.connect.to('db');
  await db.tx(async tx => {
    const columns = await tx.run('PRAGMA table_info(student_problemLst)');
    const existing = new Set(columns.map(column => column.name));
    for (const [name, definition] of [['createDate', 'TEXT'], ['lastStudy', 'TEXT'], ['studyHistory', "TEXT DEFAULT '-'"], ['categoryID2', 'TEXT'], ['userID', 'TEXT'], ['reviewRound','INTEGER'], ['reviewStartDate','TEXT'], ['reviewStandardDate','TEXT']]) {
      if (!existing.has(name)) await tx.run(`ALTER TABLE student_problemLst ADD COLUMN ${name} ${definition}`);
    }
    const modelSql = cds.compile.to.sql(cds.model);
    await require('./srv/family').initialize(tx, modelSql);
    const ruleTable=await tx.run("SELECT name FROM sqlite_master WHERE type='table' AND name='student_reviewRule'");
    if(!ruleTable.length){
      const sql=modelSql.find(s=>s.startsWith('CREATE TABLE student_reviewRule '));
      if(!sql)throw new Error('復習ルールテーブルの定義が見つかりません。');
      await tx.run(sql);
      for(const courseID of ['01','02','03','04']) for(const [index,days] of [1,3,7,15,30].entries())
        await tx.run('INSERT INTO student_reviewRule (courseID,reviewRound,startDays,standardDays) VALUES (?,?,?,?)',[courseID,index+1,[1,2,4,7,15][index],days]);
    }
    if(!existing.has('reviewRound'))await tx.run('UPDATE student_problemLst SET reviewRound=1, reviewStartDate=createDate, reviewStandardDate=createDate');
    const historyTable = await tx.run("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'student_reviewHistory'");
    if (!historyTable.length) {
      const sql = modelSql.find(s => s.startsWith('CREATE TABLE student_reviewHistory '));
      if (!sql) throw new Error('復習履歴テーブルの定義が見つかりません。');
      await tx.run(sql);
    }
    const sequenceTable = await tx.run("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'student_reviewHistorySequence'");
    if (!sequenceTable.length) {
      const sql = modelSql.find(s => s.startsWith('CREATE TABLE student_reviewHistorySequence '));
      if (!sql) throw new Error('復習履歴の連番テーブルの定義が見つかりません。');
      await tx.run(sql);
    }
    const usersTable = await tx.run("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'student_User'");
    if (!usersTable.length) {
      const sql = modelSql.find(s => s.startsWith('CREATE TABLE student_User '));
      if (!sql) throw new Error('Userマスタの定義が見つかりません。');
      await tx.run(sql);
      await tx.run("INSERT INTO student_User (userID,userName,defalut,delFlag) VALUES ('A','Aさん','X',0),('B','Bさん',NULL,0)");
    }
    for (const table of ['student_course','student_category','student_status']) {
      const cols = await tx.run(`PRAGMA table_info(${table})`);
      if (!cols.some(column => column.name === 'defalut')) {
        await tx.run(`ALTER TABLE ${table} ADD COLUMN defalut TEXT`);
        if (table === 'student_course') await tx.run("UPDATE student_course SET defalut = 'X' WHERE courseID = (SELECT MIN(courseID) FROM student_course WHERE delFlag = 0)");
        else if (table === 'student_category') await tx.run("UPDATE student_category SET defalut = 'X' WHERE delFlag = 0 AND categoryID = (SELECT MIN(c2.categoryID) FROM student_category AS c2 WHERE c2.courseID = student_category.courseID AND c2.delFlag = 0)");
        else await tx.run("UPDATE student_status SET defalut = 'X' WHERE statusID = '01' AND delFlag = 0");
      }
    }
    const category2Table = await tx.run("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'student_category2'");
    if (!category2Table.length) {
      const sql = modelSql.find(s => s.startsWith('CREATE TABLE student_category2 '));
      if (!sql) throw new Error('分類2テーブルの定義が見つかりません。');
      await tx.run(sql);
      await tx.run("INSERT INTO student_category2 (categoryID2,categoryName,defalut,delFlag) VALUES ('01','学校','X',0),('02','塾',NULL,0),('03','其の他',NULL,0)");
    }
    const requiredViews = {
      ProblemService_Problems:['createDate','lastStudy','studyHistory','categoryID2','userID','reviewRound','reviewStartDate','reviewStandardDate'], ProblemService_Users:['userID'], ProblemService_Courses:['defalut'],
      ProblemService_Categories:['defalut'], ProblemService_Categories2:['categoryID2'],
      AdminService_Problems:['categoryID2','userID','reviewRound','reviewStartDate','reviewStandardDate'], AdminService_Users:['userID'], AdminService_Courses:['defalut'], AdminService_Categories:['defalut'],
      AdminService_Categories2:['categoryID2'], AdminService_Statuses:['statusID','defalut'], AdminService_ReviewHistories:['problemID','detailNo','reviewDate','reviewTime','status'], AdminService_ReviewRules:['courseID','reviewRound','startDays','standardDays'], ProblemService_Statuses:['defalut']
    };
    for (const [name, expected] of Object.entries(requiredViews)) {
      const cols = await tx.run(`PRAGMA table_info(${name})`);
      if (!expected.every(field => cols.some(column => column.name === field))) {
        const viewSql = modelSql.find(sql => sql.startsWith(`CREATE VIEW ${name} `));
        if (!viewSql) throw new Error(`管理ビュー ${name} の定義が見つかりません。`);
        await tx.run(`DROP VIEW IF EXISTS ${name}`);
        await tx.run(viewSql);
      }
    }
  });
  await require('./srv/image-cleanup').retryPending();
});
module.exports = cds.server;
