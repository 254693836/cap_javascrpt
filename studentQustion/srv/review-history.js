const cds = require('@sap/cds');
const { SELECT, INSERT } = cds.ql;
const { fail, problemId } = require('./validation');

async function nextDetailNo(tx, problemID) {
  await tx.run('INSERT INTO student_reviewHistorySequence (problemID,lastNumber) VALUES (?, (SELECT COALESCE(MAX(CAST(detailNo AS INTEGER)), 0) + 1 FROM student_reviewHistory WHERE problemID = ?)) ON CONFLICT(problemID) DO UPDATE SET lastNumber = MAX(lastNumber, (SELECT COALESCE(MAX(CAST(detailNo AS INTEGER)), 0) FROM student_reviewHistory WHERE problemID = ?)) + 1', [problemID,problemID,problemID]);
  const row = await tx.run(SELECT.one.from(cds.entities('student').reviewHistorySequence).where({ problemID }));
  const next = row.lastNumber;
  if (next > 999) fail('復習履歴の明細枝番が上限（999）に達しました。');
  return String(next).padStart(3, '0');
}
function japanDateTime() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone:'Asia/Tokyo', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { reviewDate:`${values.year}-${values.month}-${values.day}`, reviewTime:`${values.hour}:${values.minute}:${values.second}` };
}
async function addReview(tx, problemID, status, timestamp = japanDateTime()) {
  if (!problemId(problemID)) fail('問題IDが不正です。');
  const detailNo = await nextDetailNo(tx, problemID);
  await tx.run(INSERT.into(cds.entities('student').reviewHistory).entries({ problemID, detailNo, ...timestamp, status }));
  return detailNo;
}
module.exports = { nextDetailNo, japanDateTime, addReview };
