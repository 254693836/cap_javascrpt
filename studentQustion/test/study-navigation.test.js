const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('一覧で選択した問題の復習画面に遷移する', async () => {
  let actions, target, error;
  const sap = {ui: {define: (_deps, factory) => {actions = factory({error: value => {error = value;}});}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/admin/StudyNavigation.js'), 'utf8'), {sap, window: {location: {assign: value => {target = value;}}}, encodeURIComponent});
  const row = {requestProperty: async () => '0201000007'};
  await actions.openStudy(null, [row]);
  assert.equal(target, '/student/#/problem/0201000007');
  target = null;
  await actions.openStudy(null, [row, row]);
  assert.equal(error, '問題を1件選択してください。');
  assert.equal(target, null);
  await actions.openStudy(null, [{requestProperty: async () => null}]);
  assert.equal(error, '問題IDを取得できませんでした。');
});

test('ボタンを明細ではなく一覧のツールバーに設定する', () => {
  const {addStudyAction} = require('../srv/problem-preview');
  const manifest = {'sap.ui5': {routing: {targets: {
    ProblemsListTarget: {options: {settings: {}}},
    ProblemsDetailsTarget: {options: {settings: {}}}
  }}}};
  addStudyAction(manifest);
  const targets = manifest['sap.ui5'].routing.targets;
  const action = targets.ProblemsListTarget.options.settings.controlConfiguration['@com.sap.vocabularies.UI.v1.LineItem'].actions.openStudy;
  assert.equal(action.requiresSelection, true);
  assert.equal(action.press, 'preview.ext.StudyNavigation.openStudy');
  const detail = targets.ProblemsDetailsTarget.options.settings;
  assert.equal(detail.content?.header?.actions?.openStudy, undefined);
  const images = detail.controlConfiguration['@com.sap.vocabularies.UI.v1.FieldGroup#Images'].fields;
  for (const name of ['problemImageUrl', 'answerImageUrl']) {
    assert.equal(images['DataField::' + name].formatOptions.imageFitType, 'Contain');
    assert.equal(images['DataField::' + name].formatOptions.enableEnlargeImage, true);
  }
});
