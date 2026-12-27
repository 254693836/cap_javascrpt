'use strict';

function addStudyAction(manifest) {
  const resources = (manifest['sap.ui5'].resources ||= {});
  const css = (resources.css ||= []);
  if (!css.some(item => item.uri === 'ext/problem-images.css')) css.push({uri: 'ext/problem-images.css'});
  const settings = manifest['sap.ui5'].routing.targets.ProblemsListTarget.options.settings;
  const configuration = (settings.controlConfiguration ||= {});
  const table = (configuration['@com.sap.vocabularies.UI.v1.LineItem'] ||= {});
  const actions = (table.actions ||= {});
  actions.openStudy = {text: '問題明細・復習', press: 'preview.ext.StudyNavigation.openStudy', requiresSelection: true};
  const details = manifest['sap.ui5'].routing.targets.ProblemsDetailsTarget.options.settings;
  const detailConfiguration = (details.controlConfiguration ||= {});
  const imageGroup = (detailConfiguration['@com.sap.vocabularies.UI.v1.FieldGroup#Images'] ||= {});
  const imageFields = (imageGroup.fields ||= {});
  for (const name of ['problemImageUrl', 'answerImageUrl']) {
    const field = (imageFields['DataField::' + name] ||= {});
    field.formatOptions = {...field.formatOptions, imageFitType: 'Contain', enableEnlargeImage: true};
  }
  return manifest;
}

function attach(app, path) {
  app.get(/^\/\$fiori-preview\/AdminService\/Problems\/app\/ext\/StudyNavigation\.js$/, (req, res) => res.sendFile(path));
  app.get(/^\/\$fiori-preview\/AdminService\/Problems\/app\/ext\/problem-images\.css$/, (req, res) => res.sendFile(require('node:path').join(require('node:path').dirname(path), 'problem-images.css')));
  app.get(/^\/\$fiori-preview\/AdminService\/Problems\/app\/ext\/image-zoom\.js$/, (req, res) => res.sendFile(require('node:path').join(require('node:path').dirname(path), 'image-zoom.js')));
  app.use((req, res, next) => {
    const preview = /^\/\$fiori-preview\/AdminService\/Problems\/?$/.test(req.path);
    const manifest = /^\/\$fiori-preview\/AdminService\/Problems\/app\/manifest\.json$/.test(req.path);
    const preload = /^\/\$fiori-preview\/AdminService\/Problems\/app\/Component-preload\.js$/.test(req.path);
    if (!preview && !manifest && !preload) return next();
    const send = res.send;
    res.send = function (body) {
      if (preview && typeof body === 'string' && /<\/body>/i.test(body)) body = body.replace(/<\/body>/i, '<script src="/$fiori-preview/AdminService/Problems/app/ext/image-zoom.js" defer></script></body>');
      if (manifest && body && typeof body === 'object') body = addStudyAction(body);
      if (preload && typeof body === 'string') body = body.replace(/("preview\/manifest\.json":)'([^']*)'/, (_match, prefix, json) => prefix + JSON.stringify(JSON.stringify(addStudyAction(JSON.parse(json)))));
      return send.call(this, body);
    };
    next();
  });
}
module.exports = {attach, addStudyAction};
