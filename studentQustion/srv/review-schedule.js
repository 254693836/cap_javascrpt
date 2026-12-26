const cds = require('@sap/cds');
const { SELECT } = cds.ql;
const { fail } = require('./validation');
function addDays(date, days) {
  const result = new Date(date + 'T00:00:00Z');
  result.setUTCDate(result.getUTCDate() + days);
  if (Number.isNaN(result.getTime()) || result.getUTCFullYear()>9999) fail('復習予定日が有効な範囲を超えています。');
  return result.toISOString().slice(0,10);
}
async function schedule(tx, courseID, round, today, required) {
  const rule = await tx.run(SELECT.one.from(cds.entities('student').reviewRule).where({courseID,reviewRound:round}));
  if (!rule) {
    if (required) fail(`科目${courseID}の復習ルール（${round}回目）がありません。`);
    return {reviewRound:round,reviewStartDate:'9999-12-31',reviewStandardDate:'9999-12-31',completed:true};
  }
  return {reviewRound:round,reviewStartDate:addDays(today,rule.startDays),reviewStandardDate:addDays(today,rule.standardDays),completed:false};
}
module.exports = {schedule};
