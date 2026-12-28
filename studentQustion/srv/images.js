const path = require('node:path');
const fs = require('node:fs/promises');
const cds = require('@sap/cds');
const multer = require('multer');
const { randomUUID } = require('node:crypto');
const { SELECT, INSERT, UPDATE } = cds.ql;
const { fail, problemId, todayJapan, validate } = require('./validation');
const { schedule } = require('./review-schedule');
const ROOT = path.resolve(process.env.STUDENT_UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));
const MAX = 10 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 2, fields: 5, fieldSize: 50000, parts: 7 } });
function imageType(buffer, filename = '') {
  if (buffer.length >= 5 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255 && buffer.indexOf(Buffer.from([255, 217]), 3) !== -1) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buffer.length >= 20 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && buffer.subarray(-8,-4).toString() === 'IEND') return { ext: 'png', mime: 'image/png' };
  const extension = /\.([a-zA-Z0-9]{1,10})$/.exec(filename)?.[0] || '不明';
  fail(`001選択された写真の拡張子: ${extension}。JPEGまたはPNG形式の画像を選択してください。`);
}
function fileLocation(relative, kind, id) {
  const suffix = kind === 'problems' ? 'Q' : kind === 'answers' ? 'A' : null;
  const allowed = suffix && ['', suffix].flatMap(s => ['jpg', 'png'].map(ext => `${kind}/${id}${s}.${ext}`));
  if (!problemId(id) || !allowed || !allowed.includes(relative)) fail('画像の保存先が不正です。', 404);
  return path.join(ROOT, relative);
}
function attach(app) {
  app.post('/api/problems', upload.fields([{ name: 'problem', maxCount: 1 }, { name: 'answer', maxCount: 1 }]), async (req,res,next) => {
    const files = [];
    let committed = false;
    try {
      const { courseID, categoryID, categoryID2, commTxt = '' } = req.body;
      const user=req.familyUser;let userID=req.body.userID;
      if(user?.userGroup!=='admin'){if(userID&&userID!==user?.studentUserID)fail('他のユーザーには登録できません。',403);userID=user?.studentUserID;}
      const p = req.files?.problem?.[0], a = req.files?.answer?.[0];
      if (!p) fail('問題画像を選択してください。');
      const pType = imageType(p.buffer, p.originalname), aType = a && imageType(a.buffer, a.originalname);
      let problemID;
      await cds.tx(async tx => {
        await validate(tx, { userID, courseID, categoryID, categoryID2, commTxt });
        const today=todayJapan(), next=await schedule(tx,courseID,1,today,true);
        if (!/^\d{2}$/.test(courseID) || !/^\d{2}$/.test(categoryID)) fail('採番には2桁の科目IDと分類IDが必要です。');
        await tx.run('CREATE TABLE IF NOT EXISTS student_problemSequence (courseID TEXT NOT NULL, categoryID TEXT NOT NULL, lastNumber INTEGER NOT NULL, PRIMARY KEY (courseID, categoryID))');
        await tx.run('INSERT INTO student_problemSequence (courseID, categoryID, lastNumber) VALUES (?, ?, 1) ON CONFLICT (courseID, categoryID) DO UPDATE SET lastNumber = lastNumber + 1', [courseID, categoryID]);
        const rows = await tx.run('SELECT lastNumber FROM student_problemSequence WHERE courseID = ? AND categoryID = ?', [courseID, categoryID]);
        const number = rows[0].lastNumber;
        if (number > 99999) fail('この科目・分類の問題IDが上限に達しました。');
        problemID = courseID + categoryID + '0' + String(number).padStart(5, '0');
        const problemPath = 'problems/'+problemID+'Q.'+pType.ext;
        const answerPath = a ? 'answers/'+problemID+'A.'+aType.ext : null;
        for (const [file, rel, kind] of [[p,problemPath,'problems'],[a,answerPath,'answers']]) {
          if (!file) continue;
          const dest = fileLocation(rel,kind,problemID);
          await fs.mkdir(path.dirname(dest), { recursive: true });
          // Write a new file only; include it in cleanup if write fails partway through.
          const handle = await fs.open(dest, 'wx');
          files.push(dest);
          try { await handle.writeFile(file.buffer); } finally { await handle.close(); }
        }
        await tx.run(INSERT.into(cds.entities('student').problemLst).entries({ problemID,userID:userID || null,courseID,categoryID,categoryID2:categoryID2 || null,commTxt,problemPath,answerPath,reviewCnt:0,status:'01',createDate:today,studyHistory:'-',reviewRound:next.reviewRound,reviewStartDate:next.reviewStartDate,reviewStandardDate:next.reviewStandardDate }));
      });
      committed = true;
      res.status(201).json({ problemID });
    } catch (error) {
      if (!committed) await Promise.allSettled(files.map(f => fs.unlink(f)));
      next(error);
    }
  });
  app.put('/api/problems/:id/image/:kind', upload.single('image'), async (req,res,next) => {
    let temp, dest, backup, replaced = false, committed = false;
    try {
      const { id, kind } = req.params;
      if (!problemId(id) || !['problem','answer'].includes(kind)) fail('画像が見つかりません。',404);
      if (!req.file) fail('画像を選択してください。');
      const { ext } = imageType(req.file.buffer, req.file.originalname);
      const folder = kind === 'problem' ? 'problems' : 'answers';
      const field = kind === 'problem' ? 'problemPath' : 'answerPath';
      const relative = `${folder}/${id}${kind === 'problem' ? 'Q' : 'A'}.${ext}`;
      dest = fileLocation(relative, folder, id);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      temp = path.join(path.dirname(dest), `.${id}-${randomUUID()}.tmp`);
      await fs.writeFile(temp, req.file.buffer, { flag: 'wx' });
      await cds.tx(async tx => {
        const row = await tx.run(SELECT.one.from(cds.entities('student').problemLst).where({ problemID:id }));
        if (!row) fail('問題が見つかりません。',404);
        if(req.familyUser?.userGroup!=='admin'&&row.userID!==req.familyUser?.studentUserID)fail('問題が見つかりません。',404);
        try { backup = await fs.readFile(dest); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        await fs.rename(temp, dest); temp = null; replaced = true;
        await tx.run(UPDATE(cds.entities('student').problemLst).set({ [field]: relative }).where({ problemID:id }));
      });
      committed = true;
      res.json({ problemID:id, kind });
    } catch(error) {
      if (replaced && !committed) {
        try {
          if (backup) { const restore = dest + '.' + randomUUID() + '.tmp'; await fs.writeFile(restore, backup, { flag:'wx' }); await fs.rename(restore,dest); }
          else await fs.unlink(dest).catch(e => { if (e.code !== 'ENOENT') throw e; });
        } catch (restoreError) { console.error('画像の復元に失敗しました:', restoreError); }
      }
      next(error);
    } finally { if (temp) await fs.unlink(temp).catch(() => {}); }
  });
  app.get('/api/problems/:id/image/:kind', async (req,res,next) => {
    try {
      const { id,kind } = req.params;
      if (!problemId(id) || !['problem','answer'].includes(kind)) fail('画像が見つかりません。',404);
      const row = await cds.run(SELECT.one.from(cds.entities('student').problemLst).where({ problemID:id }));
      if(row&&req.familyUser?.userGroup!=='admin'&&row.userID!==req.familyUser?.studentUserID)fail('問題が見つかりません。',404);
      const rel = row && row[kind === 'problem' ? 'problemPath' : 'answerPath'];
      if (!rel) fail('画像が登録されていません。',404);
      const dest = fileLocation(rel,kind === 'problem' ? 'problems' : 'answers',id);
      res.set('Cache-Control','no-store').set('X-Content-Type-Options','nosniff');
      res.sendFile(dest, error => { if (error) next(error); });
    } catch(error) { next(error); }
  });
  app.use('/api', (error,req,res,next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof multer.MulterError ? 400 : error.statusCode || error.status || 500;
    const message = error instanceof multer.MulterError ? '画像は各10MBまでです。入力内容を確認してください。' : status >= 500 ? 'サーバー処理に失敗しました。' : error.message;
    if (status >= 500) console.error(error);
    res.status(status).json({ error: { message } });
  });
}
module.exports = { attach, imageType, fileLocation };
