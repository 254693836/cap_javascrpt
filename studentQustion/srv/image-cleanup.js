const cds = require('@sap/cds');
const fs = require('node:fs/promises');
const { fileLocation } = require('./images');

const CREATE_QUEUE = 'CREATE TABLE IF NOT EXISTS student_imageCleanup (problemID TEXT PRIMARY KEY, problemPath TEXT NOT NULL, answerPath TEXT)';

async function enqueue(tx, row) {
  fileLocation(row.problemPath, 'problems', row.problemID);
  if (row.answerPath) fileLocation(row.answerPath, 'answers', row.problemID);
  await tx.run(CREATE_QUEUE);
  await tx.run('INSERT INTO student_imageCleanup (problemID, problemPath, answerPath) VALUES (?, ?, ?)', [row.problemID, row.problemPath, row.answerPath || null]);
}

async function retryPending(problemID) {
  try {
    await cds.tx(async tx => {
      await tx.run(CREATE_QUEUE);
      const rows = problemID
        ? await tx.run('SELECT problemID, problemPath, answerPath FROM student_imageCleanup WHERE problemID = ?', [problemID])
        : await tx.run('SELECT problemID, problemPath, answerPath FROM student_imageCleanup');
      for (const row of rows) {
        try {
          // A recreated problem may use the same paths; never delete its images.
          const existing = await tx.run('SELECT problemID FROM student_problemLst WHERE problemID = ?', [row.problemID]);
          if (!existing.length) {
            const files = [fileLocation(row.problemPath, 'problems', row.problemID)];
            if (row.answerPath) files.push(fileLocation(row.answerPath, 'answers', row.problemID));
            for (const file of files) {
              try { await fs.unlink(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
            }
          }
          await tx.run('DELETE FROM student_imageCleanup WHERE problemID = ?', [row.problemID]);
        } catch (error) {
          console.error('画像削除を再試行します:', row.problemID, error.message);
        }
      }
    });
  } catch (error) {
    console.error('画像削除の保留処理に失敗しました:', error.message);
  }
}

module.exports = { enqueue, retryPending };
