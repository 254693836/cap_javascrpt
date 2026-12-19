sap.ui.define(["sap/ui/core/mvc/Controller","sap/m/MessageBox","sap/m/Dialog","sap/m/Image","sap/m/Button"], function(Controller, MessageBox, Dialog, Image, Button) {
  "use strict";
  return Controller.extend("student.problem.controller.Base", {
    router: function() { return this.getOwnerComponent().getRouter(); },
    model: function() { return this.getView().getModel(); },
    error: function(error) { MessageBox.error(error?.message || "処理に失敗しました。"); },
    busy: function(value) { this.getView().setBusy(value); },
    confirmDiscard: function() { return new Promise(resolve => MessageBox.confirm("未保存の変更を破棄しますか？", { actions:[MessageBox.Action.YES,MessageBox.Action.NO], onClose: a => resolve(a === MessageBox.Action.YES) })); },
    zoom: function(src) {
      if (!src) return;
      const dialog = new Dialog({title:"画像拡大", stretch: true, content:[new Image({src, densityAware:false, width:"100%", decorative:false, alt:"拡大画像"})], endButton:new Button({text:"閉じる",press:()=>dialog.close()}), afterClose:()=>dialog.destroy()});
      this.getView().addDependent(dialog); dialog.open();
    },
    toList: function() { this.router().navTo("list"); }
  });
});
