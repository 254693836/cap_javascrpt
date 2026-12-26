const cds = require('@sap/cds');
const fs = require('node:fs/promises');
const { SELECT, UPDATE, DELETE } = cds.ql;
const { validate, problemId } = require('./validation');
const { fileLocation } = require('./images');
const imageCleanup = require('./image-cleanup');
const { nextDetailNo } = require('./review-history');

// Fiori の文字列入力が等号で送られた場合も、説明は部分一致で検索する。
function containsDescription(tokens) {
  if (!Array.isArray(tokens)) return;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token?.xpr) containsDescription(token.xpr);
    if (token?.args) token.args.forEach(arg => { if (arg?.xpr) containsDescription(arg.xpr); });
    const next = tokens[i + 2];
    if (tokens[i + 1] !== '=' || !next) continue;
    const isDescription = operand => operand?.ref?.length === 1 && operand.ref[0] === 'commTxt';
    const property = isDescription(token) ? token : isDescription(next) ? next : null;
    const value = property === token ? next : token;
    if (property && typeof value.val === 'string') tokens.splice(i, 3, { func: 'contains', args: [property, value] });
  }
}

module.exports = cds.service.impl(function () {
  const { User, course, category, category2, status, problemLst, reviewHistory, reviewRule } = cds.entities('student');
  const { Users, Courses, Categories, Categories2, Statuses, Problems, ReviewHistories, ReviewRules } = this.entities;

  this.before(['CREATE','UPDATE'], ReviewRules, async req => {
    const data=req.data, tx=cds.tx(req);
    if(req.event==='CREATE' && (!/^\d{2}$/.test(data.courseID||'') || !await tx.run(SELECT.one.from(course).where({courseID:data.courseID,delFlag:false})))) return req.reject(400,'有効な科目を選択してください。');
    for(const field of ['reviewRound','startDays','standardDays']) if(field in data && (!Number.isInteger(data[field]) || data[field]<(field==='reviewRound'?1:0))) return req.reject(400,'復習回目は1以上、日数は0以上の整数で入力してください。');
    if(req.event==='CREATE' && ['reviewRound','startDays','standardDays'].some(field=>data[field]==null)) return req.reject(400,'復習回目と日数を入力してください。');
  });

  this.before('CREATE', ReviewHistories, async req => {
    const { problemID } = req.data;
    if (!problemId(problemID)) return req.reject(400, '問題IDが不正です。');
    const tx=cds.tx(req);
    if (!await tx.run(SELECT.one.from(problemLst).where({problemID}))) return req.reject(404, '問題が見つかりません。');
    req.data.detailNo=await nextDetailNo(tx,problemID);
  });
  this.before(['CREATE','UPDATE'], ReviewHistories, async req => {
    const tx=cds.tx(req);
    if ('status' in req.data && !await tx.run(SELECT.one.from(status).where({statusID:req.data.status,delFlag:false}))) return req.reject(400,'有効なステータスを選択してください。');
    if (req.event==='CREATE' && (!req.data.reviewDate || !req.data.reviewTime || !req.data.status)) return req.reject(400,'復習日付・復習時間・ステータスを入力してください。');
  });

  this.before('READ', Problems, req => containsDescription(req.query.SELECT?.where));

  this.after('READ', Problems, async (result, req) => {
    const rows = (Array.isArray(result) ? result : [result]).filter(row => row?.problemID);
    if (!rows.length) return;
    const needsPaths = rows.filter(row => row.answerPath === undefined).map(row => row.problemID);
    const paths = needsPaths.length ? await cds.tx(req).run(SELECT.from(problemLst).columns('problemID', 'answerPath').where({ problemID: { in: needsPaths } })) : [];
    const answers = new Map(paths.map(row => [row.problemID, row.answerPath]));
    for (const row of rows) {
      const root = '/api/problems/' + encodeURIComponent(row.problemID) + '/image/';
      row.problemImageUrl = root + 'problem';
      row.answerImageUrl = (row.answerPath === undefined ? answers.get(row.problemID) : row.answerPath) ? root + 'answer' : null;
    }
  });

  this.before('CREATE', Problems, req => req.reject(405, '問題は通常の登録画面から画像付きで登録してください。'));

  this.on('editProblem', Problems, async req => {
    const id=req.params[0]?.problemID;
    if(!problemId(id))return req.reject(400,'問題IDが不正です。');
    const fields=['userID','courseID','categoryID','categoryID2','commTxt','status','reviewCnt','createDate','lastStudy','studyHistory','reviewRound','reviewStartDate','reviewStandardDate','problemPath','answerPath'];
    const changes=Object.fromEntries(fields.filter(field=>Object.hasOwn(req.data,field)).map(field=>[field,req.data[field]]));
    if(!Object.keys(changes).length)return req.reject(400,'更新する項目がありません。');
    await this.run(UPDATE(Problems).set({...changes,problemID:id}).where({problemID:id}));
    return cds.tx(req).run(SELECT.one.from(Problems).where({problemID:id}));
  });

  this.on('resetReview', Problems, async req => {
    const id = req.params[0]?.problemID;
    if (!problemId(id)) return req.reject(400, '問題IDが不正です。');
    const tx = cds.tx(req);
    const changed = await tx.run(UPDATE(problemLst).set({ reviewCnt: 0, studyHistory: '-' }).where({ problemID: id }));
    if (!changed) return req.reject(404, '問題が見つかりません。');
    return tx.run(SELECT.one.from(Problems).where({ problemID: id }));
  });

  this.on('updateDescription', Problems, async req => {
    const id = req.params[0]?.problemID;
    const description = req.data.description;
    if (!problemId(id)) return req.reject(400, '問題IDが不正です。');
    if (description != null && (typeof description !== 'string' || description.length > 10000))
      return req.reject(400, '説明は10000文字以内で入力してください。');
    const tx = cds.tx(req);
    const changed = await tx.run(UPDATE(problemLst).set({ commTxt: description ?? null }).where({ problemID: id }));
    if (!changed) return req.reject(404, '問題が見つかりません。');
    return tx.run(SELECT.one.from(Problems).where({ problemID: id }));
  });

  this.before('CREATE', [Users, Courses, Categories, Categories2, Statuses], async req => {
    const isUser = req.target.name.endsWith('.Users');
    const nameField = isUser ? 'userName' : req.target.name.endsWith('.Courses') ? 'courseName' : (req.target.name.endsWith('.Categories') || req.target.name.endsWith('.Categories2')) ? 'categoryName' : 'statusName';
    if (typeof req.data[nameField] !== 'string' || !req.data[nameField].trim()) return req.reject(400, '名称を入力してください。');
    req.data[nameField] = req.data[nameField].trim();
    const ids = req.target.name.endsWith('.Categories2') ? ['categoryID2'] : nameField === 'courseName' ? ['courseID'] : nameField === 'categoryName' ? ['courseID', 'categoryID'] : ['statusID'];
    if (isUser ? typeof req.data.userID !== 'string' || req.data.userID.length !== 1 || !req.data.userID.trim() : !ids.every(id => /^\d{2}$/.test(req.data[id] || ''))) return req.reject(400, isUser ? 'ユーザーIDは1文字で入力してください。' : 'IDは2桁の数字で入力してください。');
    if (req.target.name.endsWith('.Categories') && !await cds.tx(req).run(SELECT.one.from(course).where({ courseID: req.data.courseID, delFlag: false })))
      return req.reject(400, '有効な科目を選択してください。');
    if (req.data.delFlag == null) req.data.delFlag = false;
  });

  this.before('UPDATE', [Users, Courses, Categories, Categories2, Statuses], req => {
    const field = req.target.name.endsWith('.Users') ? 'userName' : req.target.name.endsWith('.Courses') ? 'courseName' : (req.target.name.endsWith('.Categories') || req.target.name.endsWith('.Categories2')) ? 'categoryName' : 'statusName';
    if (field in req.data) {
      if (typeof req.data[field] !== 'string' || !req.data[field].trim()) return req.reject(400, '名称を入力してください。');
      req.data[field] = req.data[field].trim();
    }
  });

  this.before(['CREATE','UPDATE'], [Users, Courses, Categories, Categories2, Statuses], async req => {
    if (!('defalut' in req.data)) return;
    if (![null, '', 'X'].includes(req.data.defalut)) return req.reject(400, 'デフォルトは X または空欄にしてください。');
    if (req.data.defalut !== 'X') { req.data.defalut = null; return; }
    const isCategory = req.target.name.endsWith('.Categories');
    const target = req.target.name.endsWith('.Users') ? User : isCategory ? category : req.target.name.endsWith('.Categories2') ? category2 : req.target.name.endsWith('.Statuses') ? status : course;
    const keys = { ...(req.params?.[0] || {}), ...req.data };
    if (req.data.delFlag === true) return req.reject(400, '無効な項目をデフォルトにできません。');
    const query = UPDATE(target).set({ defalut: null });
    if (isCategory) query.where({ courseID: keys.courseID });
    await cds.tx(req).run(query);
  });

  this.before('UPDATE', Problems, async req => {
    const id = req.params[0]?.problemID || req.data.problemID;
    if (!problemId(id)) return req.reject(400, '問題IDが不正です。');
    if (req.data.problemID && req.data.problemID !== id) return req.reject(400, '問題IDは変更できません。');
    for (const [field, kind] of [['problemPath','problems'],['answerPath','answers']]) {
      if (!(field in req.data)) continue;
      if (field === 'answerPath' && (req.data[field] === '' || req.data[field] == null)) { req.data[field] = null; continue; }
      let location;
      try { location = fileLocation(req.data[field], kind, id); }
      catch (_) { return req.reject(400, '画像パスは対象問題の保存先を指定してください。'); }
      try { if (!(await fs.stat(location)).isFile()) throw new Error('not a file'); }
      catch (_) { return req.reject(400, '指定された画像ファイルが見つかりません。'); }
    }
    const row = await cds.tx(req).run(SELECT.one.from(problemLst).where({ problemID: id }));
    if (!row) return req.reject(404, '問題が見つかりません。');
    const next = { ...row, ...req.data };
    await validate(cds.tx(req), next);
    if (!Number.isInteger(next.reviewCnt) || next.reviewCnt < 0) return req.reject(400, '復習回数は0以上の整数で入力してください。');
    if (next.reviewRound != null && (!Number.isInteger(next.reviewRound) || next.reviewRound < 1)) return req.reject(400,'復習回目は1以上の整数で入力してください。');
    if (next.studyHistory != null && !/^[-▲★]*$/.test(next.studyHistory)) return req.reject(400, '復習履歴には -、▲、★ のみ入力してください。');
  });

  this.before('DELETE', Problems, async req => {
    const id = req.data.problemID || req.params[0]?.problemID;
    if (!problemId(id)) return req.reject(400, '問題IDが不正です。');
    const tx = cds.tx(req);
    const row = await tx.run(SELECT.one.from(problemLst).columns('problemID', 'problemPath', 'answerPath').where({ problemID: id }));
    if (!row) return req.reject(404, '問題が見つかりません。');
    await tx.run(DELETE.from(reviewHistory).where({ problemID:id }));
    await imageCleanup.enqueue(tx, row);
    req.on('succeeded', () => imageCleanup.retryPending(id));
  });

  this.before('DELETE', Courses, async req => {
    const courseID = req.data.courseID || req.params[0]?.courseID;
    if (await cds.tx(req).run(SELECT.one.from(category).where({ courseID })) || await cds.tx(req).run(SELECT.one.from(problemLst).where({ courseID })) || await cds.tx(req).run(SELECT.one.from(reviewRule).where({ courseID })))
      return req.reject(409, '分類・問題または復習ルールで使用中の科目は削除できません。');
  });
  this.before('DELETE', Categories, async req => {
    const { courseID, categoryID } = { ...req.params[0], ...req.data };
    if (await cds.tx(req).run(SELECT.one.from(problemLst).where({ courseID, categoryID })))
      return req.reject(409, '問題で使用中の分類は削除できません。');
  });
  this.before('DELETE', Statuses, async req => {
    const statusID = req.data.statusID || req.params[0]?.statusID;
    if (await cds.tx(req).run(SELECT.one.from(problemLst).where({ status: statusID })) || await cds.tx(req).run(SELECT.one.from(reviewHistory).where({ status: statusID })))
      return req.reject(409, '問題で使用中のステータスは削除できません。');
  });
  this.before('DELETE', Categories2, async req => {
    const categoryID2 = req.data.categoryID2 || req.params[0]?.categoryID2;
    if (await cds.tx(req).run(SELECT.one.from(problemLst).where({ categoryID2 }))) return req.reject(409, '問題で使用中の分類2は削除できません。');
  });
  this.before('DELETE', Users, async req => {
    const userID = req.data.userID || req.params[0]?.userID;
    if (await cds.tx(req).run(SELECT.one.from(problemLst).where({ userID }))) return req.reject(409, '問題で使用中のユーザーは削除できません。');
  });
});
