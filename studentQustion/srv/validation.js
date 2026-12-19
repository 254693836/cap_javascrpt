const cds = require('@sap/cds');
const { SELECT } = cds.ql;
function fail(message, status = 400) { throw Object.assign(new Error(message), { status, statusCode: status }); }
function uuid(id) { return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id); }
function problemId(id) { return uuid(id) || (typeof id === 'string' && /^\d{4}0\d{5}$/.test(id)); }
function todayJapan() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
async function validate(tx, { userID, courseID, categoryID, categoryID2, commTxt, status = '01' }) {
  const { User, course, category, category2, status: statuses } = cds.entities('student');
  if (![courseID, categoryID, status].every(v => typeof v === 'string' && v.length > 0 && v.length <= 10)) fail('科目・分類・ステータスを選択してください。');
  if (commTxt != null && (typeof commTxt !== 'string' || commTxt.length > 10000)) fail('説明は10000文字以内で入力してください。');
  if (userID && (typeof userID !== 'string' || userID.length !== 1 || !await tx.run(SELECT.one.from(User).where({ userID, delFlag: false })))) fail('有効なユーザーを選択してください。');
  if (!await tx.run(SELECT.one.from(course).where({ courseID, delFlag: false }))) fail('有効な科目を選択してください。');
  if (!await tx.run(SELECT.one.from(category).where({ courseID, categoryID, delFlag: false }))) fail('科目に対応する有効な分類を選択してください。');
  if (categoryID2 && (typeof categoryID2 !== 'string' || categoryID2.length > 10 || !await tx.run(SELECT.one.from(category2).where({ categoryID2, delFlag: false })))) fail('有効な分類2を選択してください。');
  if (!await tx.run(SELECT.one.from(statuses).where({ statusID: status, delFlag: false }))) fail('有効なステータスを選択してください。');
}
module.exports = { fail, problemId, todayJapan, validate };
