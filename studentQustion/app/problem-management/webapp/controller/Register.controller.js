sap.ui.define(["./Base","../model/api","sap/ui/model/json/JSONModel","sap/m/MessageToast","../model/imageEditor"], function(Base, api, JSONModel, MessageToast, editImage) {
  "use strict";
  return Base.extend("student.problem.controller.Register", {
    onInit: function() {
      this.getView().setModel(new JSONModel({ users:[],courses:[],categories:[],categories2:[],userID:"",courseID:"",categoryID:"",categoryID2:"",commTxt:"",problemPreview:"",answerPreview:""}));
      this.files = {};
      this.router().getRoute("register").attachPatternMatched(this.load,this);
    },
    load: async function() {
      try {
        this.busy(true); const m=this.model(), [users,courses,categories2]=await Promise.all([api.users(),api.courses(),api.categories2()]);
        m.setProperty("/users",users);m.setProperty("/userID",users.find(x=>x.defalut==='X')?.userID || (users.length===1?users[0].userID:""));
        m.setProperty("/courses",courses); m.setProperty("/categories2",categories2);
        const courseID=courses.find(x=>x.defalut==='X')?.courseID || "";
        m.setProperty("/courseID",courseID);m.setProperty("/categoryID2",categories2.find(x=>x.defalut==='X')?.categoryID2 || "");
        await this.loadDefaultCategories(courseID);
        this.initialSelection = [m.getProperty("/userID"),m.getProperty("/courseID"),m.getProperty("/categoryID"),m.getProperty("/categoryID2")];
        this.initialComment = m.getProperty("/commTxt") || "";
      } catch(e) { this.error(e); } finally { this.busy(false); }
    },
    loadDefaultCategories: async function(id) {
      const m=this.model();m.setProperty("/categoryID","");m.setProperty("/categories",[]);
      const categories=id?await api.categories(id):[];
      if(m.getProperty("/courseID")!==id)return;
      m.setProperty("/categories",categories);m.setProperty("/categoryID",categories.find(x=>x.defalut==='X')?.categoryID || "");
    },
    onCourse: async function(event) {
      const source=event.getSource(), id = source.getBindingContext().getProperty("courseID");
      source.setPressed(true);
      const m = this.model();
      if(m.getProperty("/courseID")===id)return;
      m.setProperty("/courseID",id); m.setProperty("/categoryID",""); m.setProperty("/categories",[]);
      try { this.busy(true); await this.loadDefaultCategories(id); } catch(e) { this.error(e); } finally { this.busy(false); }
    },
    onCategory: function(event) {
      const source=event.getSource();source.setPressed(true);
      this.model().setProperty("/categoryID",source.getBindingContext().getProperty("categoryID"));
    },
    onUser: function(event) {
      const source=event.getSource();source.setPressed(true);
      this.model().setProperty("/userID",source.getBindingContext().getProperty("userID"));
    },
    onCategory2: function(event) {
      const source=event.getSource();source.setPressed(true);
      this.model().setProperty("/categoryID2",source.getBindingContext().getProperty("categoryID2"));
    },
    pick: function(kind, camera) {
      const input = document.createElement("input");
      input.type = "file"; input.accept = "image/jpeg,image/png";
      if (camera) input.setAttribute("capture","environment");
      input.style.display = "none"; document.body.appendChild(input);
      const remove = () => input.remove();
      input.addEventListener("cancel",remove,{once:true});
      input.addEventListener("change", async () => {
        let file = input.files?.[0]; remove(); if (!file) return;
        if (file.size > 10 * 1024 * 1024) return this.error(new Error("画像は10MBまでです。"));
        if (file.type && !["image/jpeg","image/png"].includes(file.type) && !/\.(jpe?g|png)$/i.test(file.name)) {
          const extension = /\.([a-zA-Z0-9]{1,10})$/.exec(file.name)?.[0] || "不明";
          return this.error(new Error("選択された写真の拡張子: " + extension + "。JPEGまたはPNG形式の画像を選択してください。"));
        }
        try { file=await editImage(file); } catch(error) { return this.error(error); }
        if (!file) return;
        const old = this.model().getProperty("/"+kind+"Preview");
        if (old) URL.revokeObjectURL(old);
        this.files[kind] = file;
        this.model().setProperty("/"+kind+"Preview", URL.createObjectURL(file));
      },{once:true});
      input.click();
    },
    onProblemCamera: function(){ this.pick("problem",true); },
    onProblemFile: function(){ this.pick("problem",false); },
    onAnswerCamera: function(){ this.pick("answer",true); },
    onAnswerFile: function(){ this.pick("answer",false); },
    onProblemZoom:function(){ this.zoom(this.model().getProperty("/problemPreview")); },
    onAnswerZoom:function(){ this.zoom(this.model().getProperty("/answerPreview")); },
    clear: function(preserveSelection=false){
      const m=this.model();
      ["problem","answer"].forEach(k => {const url=m.getProperty("/"+k+"Preview"); if(url) URL.revokeObjectURL(url); m.setProperty("/"+k+"Preview","");});
      this.files={};
      if(!preserveSelection){m.setProperty("/commTxt","");m.setProperty("/userID","");m.setProperty("/courseID","");m.setProperty("/categoryID","");m.setProperty("/categoryID2","");m.setProperty("/categories",[]);}
    },
    onSave: async function() {
      const {userID,courseID,categoryID,categoryID2,commTxt}=this.model().getData();
      if (!courseID || !categoryID || !this.files.problem) return this.error(new Error("科目・分類・問題画像は必須です。"));
      const form=new FormData(); form.append("courseID",courseID); form.append("categoryID",categoryID); form.append("commTxt",commTxt);
      if(userID) form.append("userID",userID);
      if(categoryID2) form.append("categoryID2",categoryID2);
      form.append("problem",this.files.problem); if(this.files.answer) form.append("answer",this.files.answer);
      try {this.busy(true); await api.register(form); this.clear(true); this.initialSelection=[userID,courseID,categoryID,categoryID2]; this.initialComment=commTxt||""; MessageToast.show("登録しました。");} catch(e){this.error(e);} finally{this.busy(false);}
    },
    onBack: async function(){
      const m=this.model(), selection=[m.getProperty("/userID"),m.getProperty("/courseID"),m.getProperty("/categoryID"),m.getProperty("/categoryID2")];
      if(((m.getProperty("/commTxt")||"")!==(this.initialComment||"")||this.files.problem||this.files.answer||selection.some((value,index)=>value!==this.initialSelection?.[index])) && !await this.confirmDiscard()) return;
      this.clear(); this.toList();
    },
    onExit:function(){this.clear();}
  });
});
