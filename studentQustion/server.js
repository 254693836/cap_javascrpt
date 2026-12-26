const cds = require('@sap/cds');
const express = require('express');
const path = require('node:path');
cds.on('bootstrap', app => {
  require('./srv/images').attach(app);
  const adminRoot = path.join(__dirname, 'app', 'admin');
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
