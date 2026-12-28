const cds = require('@sap/cds');
const { SELECT, UPDATE } = cds.ql;
const { fail, problemId, validate } = require('./validation');
const { addReview, japanDateTime } = require('./review-history');
const { schedule } = require('./review-schedule');
module.exports = cds.service.impl(function () {
  const { problemLst } = cds.entities('student');
  const owner=req=>req.http?.req?.familyUser;
  this.before('READ',this.entities.Problems,req=>{const user=owner(req);if(!user)return req.reject(401,'ログインしてください。');if(user.userGroup!=='admin')req.query.where({userID:user.studentUserID});});
  this.before('READ',this.entities.Users,req=>{const user=owner(req);if(!user)return req.reject(401,'ログインしてください。');if(user.userGroup!=='admin')req.query.where({userID:user.studentUserID});});
  async function assertAccess(req,tx,problemID,userID){
    const user=owner(req);if(!user)fail('ログインしてください。',401);
    if(user.userGroup==='admin')return;
    if(userID!==undefined&&userID!==user.studentUserID)fail('他のユーザーには変更できません。',403);
    const row=await tx.run(SELECT.one.from(problemLst).columns('userID').where({problemID}));
    if(!row||row.userID!==user.studentUserID)fail('問題が見つかりません。',404);
  }
  this.on('updateProblemDetails', async req => {
    const { problemID, userID, courseID, categoryID, categoryID2, commTxt } = req.data;
    if (!problemId(problemID)) fail('問題IDが不正です。');
    const tx = cds.tx(req);
    await assertAccess(req,tx,problemID,userID);
    const row = await tx.run(SELECT.one.from(problemLst).columns('status').where({ problemID }));
    if (!row) fail('問題が見つかりません。', 404);
    await validate(tx, { userID, courseID, categoryID, categoryID2, commTxt, status: row.status });
    const changes = { courseID, categoryID, commTxt: commTxt || '' };
    if (categoryID2 !== undefined) changes.categoryID2 = categoryID2 || null;
    if (userID !== undefined) changes.userID = userID || null;
    await tx.run(UPDATE(problemLst).set(changes).where({ problemID }));
    return true;
  });
  this.on('updateProblem', async req => {
    const { problemID, userID, courseID, categoryID, categoryID2, commTxt, status } = req.data;
    if (!problemId(problemID)) fail('問題IDが不正です。');
    const tx = cds.tx(req);
    await assertAccess(req,tx,problemID,userID);
    await validate(tx, { userID, courseID, categoryID, categoryID2, commTxt, status });
    const symbol = { '01': '-', '02': '▲', '03': '★' }[status];
    if (!symbol) fail('復習履歴に対応するステータスを選択してください。');
    const timestamp = japanDateTime();
    const today = timestamp.reviewDate;
    const history = { func: 'coalesce', args: [{ ref: ['studyHistory'] }, { val: '-' }] };
    const sameDay = ['02', '03'].includes(status);
    const prefix = sameDay ? { xpr: ['case', 'when', { ref: ['lastStudy'] }, '=', { val: today }, 'then', { func: 'substr', args: [history, { val: 1 }, { xpr: [{ func: 'length', args: [history] }, '-', { val: 1 }] }] }, 'else', history, 'end'] } : history;
    const changes = { courseID, categoryID, commTxt: commTxt || '', status, reviewCnt: { xpr: [{ ref: ['reviewCnt'] }, '+', { val: 1 }] }, lastStudy: today, studyHistory: { xpr: [prefix, '||', { val: symbol }] } };
    if (categoryID2 !== undefined) changes.categoryID2 = categoryID2 || null;
    if (userID !== undefined) changes.userID = userID || null;
    const count = await tx.run(UPDATE(problemLst).set(changes).where({ problemID }));
    if (!count) fail('問題が見つかりません。', 404);
    const row=await tx.run(SELECT.one.from(problemLst).columns('reviewRound','reviewStartDate').where({problemID}));
    let completed=false;
    if (status !== '03' || (row.reviewStartDate && today >= row.reviewStartDate)) {
      const next=await schedule(tx,courseID,status==='03' ? (row.reviewRound||1)+1 : 1,today,status!=='03');
      completed=next.completed;
      await tx.run(UPDATE(problemLst).set({reviewRound:next.reviewRound,reviewStartDate:next.reviewStartDate,reviewStandardDate:next.reviewStandardDate}).where({problemID}));
    }
    await addReview(tx, problemID, status, timestamp);
    return {success:true,reviewCompleted:completed};
  });
});
