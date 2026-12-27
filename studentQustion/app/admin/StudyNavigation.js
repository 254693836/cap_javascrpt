sap.ui.define(['sap/m/MessageBox'], function (MessageBox) {
  'use strict';
  return {
    openStudy: async function (context, selectedContexts) {
      const selected = Array.isArray(selectedContexts) ? selectedContexts : (Array.isArray(context) ? context : []);
      if (selected.length !== 1) {
        MessageBox.error('問題を1件選択してください。');
        return;
      }
      try {
        const id = await selected[0].requestProperty('problemID');
        if (!id) throw new Error('問題IDがありません');
        window.location.assign('/student/#/problem/' + encodeURIComponent(id));
      } catch (error) {
        MessageBox.error('問題IDを取得できませんでした。');
      }
    }
  };
});
