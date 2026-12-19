const cds = require('@sap/cds');
const { SELECT, UPDATE } = cds.ql;
const { fail, problemId, todayJapan, validate } = require('./validation');
module.exports = cds.service.impl(function () {
  const { problemLst } = cds.entities('student');
  this.on('updateProblemDetails', async req => {
    const { problemID, userID, courseID, categoryID, categoryID2, commTxt } = req.data;
    if (!problemId(problemID)) fail('問題IDが不正です。');
    const tx = cds.tx(req);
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
    await validate(tx, { userID, courseID, categoryID, categoryID2, commTxt, status });
    const symbol = { '01': '-', '02': '▲', '03': '★' }[status];
    if (!symbol) fail('復習履歴に対応するステータスを選択してください。');
    const today = todayJapan();
    const history = { func: 'coalesce', args: [{ ref: ['studyHistory'] }, { val: '-' }] };
    const sameDay = ['02', '03'].includes(status);
    const prefix = sameDay ? { xpr: ['case', 'when', { ref: ['lastStudy'] }, '=', { val: today }, 'then', { func: 'substr', args: [history, { val: 1 }, { xpr: [{ func: 'length', args: [history] }, '-', { val: 1 }] }] }, 'else', history, 'end'] } : history;
    const changes = { courseID, categoryID, commTxt: commTxt || '', status, reviewCnt: { xpr: [{ ref: ['reviewCnt'] }, '+', { val: 1 }] }, lastStudy: today, studyHistory: { xpr: [prefix, '||', { val: symbol }] } };
    if (categoryID2 !== undefined) changes.categoryID2 = categoryID2 || null;
    if (userID !== undefined) changes.userID = userID || null;
    const count = await tx.run(UPDATE(problemLst).set(changes).where({ problemID }));
    if (!count) fail('問題が見つかりません。', 404);
    return true;
  });
});
