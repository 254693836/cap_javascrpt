sap.ui.define(["./Base","../model/api","sap/ui/model/json/JSONModel","sap/m/MessageToast","../model/imageEditor","sap/m/MessageBox"], function(Base,api,JSONModel,MessageToast,editImage,MessageBox) {
  "use strict";
  function formatDate(value,prefix){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value || ""))return "";
    const [year,month,day]=value.split("-").map(Number);
    const date=new Date(Date.UTC(year,month-1,day));
    if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return "";
    return prefix+String(month).padStart(2,"0")+"/"+String(day).padStart(2,"0")+["日","月","火","水","木","金","土"][date.getUTCDay()];
  }
  return Base.extend("student.problem.controller.Detail", {
    formatCreateDate:function(value){return formatDate(value,"新規");},
    formatLastStudy:function(value){return formatDate(value,"復習");},
    onInit:function(){
      this.getView().setModel(new JSONModel({item:{},users:[],courses:[],categories:[],categories2:[],choices:[],statuses:[],problemSrc:"",answerSrc:"",hasPrevious:false,hasNext:false,loaded:false}));
      this.router().getRoute("detail").attachPatternMatched(this.load,this);
    },
    load:async function(event){
      const id=event.getParameter("arguments").id, m=this.model();
      m.setProperty("/loaded",false);m.setProperty("/answerSrc","");m.setProperty("/problemSrc","");m.setProperty("/item",{});this.dirty=false;
      try{
        this.busy(true);
        const [item,users,courses,statuses,categories2]=await Promise.all([api.problem(id),api.users(),api.courses(),api.statuses(),api.categories2()]);
        const categories=await api.categories(item.courseID);
        m.setProperty("/item",item);m.setProperty("/users",users);m.setProperty("/courses",courses);m.setProperty("/categories",categories);m.setProperty("/categories2",categories2);m.setProperty("/statuses",statuses.filter(s=>s.statusID!=="01"));
        this.syncChoices();
        const order=this.getOwnerComponent().getModel("session").getProperty("/reviewOrder") || [];
        const index=order.indexOf(id);this.previousId=index>0?order[index-1]:undefined;this.nextId=index>=0?order[index+1]:undefined;
        m.setProperty("/hasPrevious",!!this.previousId);m.setProperty("/hasNext",!!this.nextId);
        m.setProperty("/problemSrc",api.image(id,"problem"));m.setProperty("/answerSrc",item.hasAnswer?api.image(id,"answer"):"");m.setProperty("/loaded",true);
      }catch(e){this.error(e);}finally{this.busy(false);}
    },
    onCourse:async function(event){
      const source=event.getSource(),id=source.getBindingContext().getProperty("courseID"),m=this.model();source.setPressed(true);
      if(m.getProperty("/item/courseID")===id)return;
      this.dirty=true;m.setProperty("/item/courseID",id);m.setProperty("/item/categoryID","");m.setProperty("/categories",[]);
      this.syncChoices();
      try{
        this.busy(true);const categories=await api.categories(id);
        if(m.getProperty("/item/courseID")!==id)return;
        m.setProperty("/categories",categories);m.setProperty("/item/categoryID",categories.find(x=>x.defalut==='X')?.categoryID || "");this.syncChoices();
      }catch(e){this.error(e);}finally{this.busy(false);}
    },
    syncChoices:function(){
      const m=this.model();
      m.setProperty("/choices",[...(m.getProperty("/users")||[]).map(x=>({...x,kind:"user",label:x.userName})),...(m.getProperty("/courses")||[]).map(x=>({...x,kind:"course",label:x.courseName})),...(m.getProperty("/categories")||[]).map(x=>({...x,kind:"category",label:x.categoryName})),...(m.getProperty("/categories2")||[]).map(x=>({...x,kind:"category2",label:x.categoryName}))]);
    },
    onChoice:function(event){
      const kind=event.getSource().getBindingContext().getProperty("kind");
      if(kind==="user")return this.onUser(event);
      if(kind==="course")return this.onCourse(event);
      if(kind==="category")return this.onCategory(event);
      if(kind==="category2")return this.onCategory2(event);
    },
    onUser:function(event){const source=event.getSource();source.setPressed(true);this.model().setProperty("/item/userID",source.getBindingContext().getProperty("userID"));this.dirty=true;},
    onCategory:function(event){const source=event.getSource();source.setPressed(true);this.model().setProperty("/item/categoryID",source.getBindingContext().getProperty("categoryID"));this.dirty=true;},
    onCategory2:function(event){const source=event.getSource();source.setPressed(true);this.model().setProperty("/item/categoryID2",source.getBindingContext().getProperty("categoryID2"));this.dirty=true;},
    onComment:function(event){this.dirty=true;this.model().setProperty("/item/commTxt",event.getParameter("value"));},
    save:async function(status,detailsOnly=false){
      const {problemID,userID,courseID,categoryID,categoryID2,commTxt}=this.model().getProperty("/item");
      if(!courseID||!categoryID||!status){this.error(new Error("科目・分類・ステータスは必須です。"));return false;}
      try{
        const data={problemID,userID:userID||null,courseID,categoryID,categoryID2:categoryID2||null,commTxt:commTxt||""};
        this.busy(true);const result=await api.action(detailsOnly?"updateProblemDetails":"updateProblem",detailsOnly?data:{...data,status});
        this.reviewCompleted=!!result?.reviewCompleted;
        this.dirty=false;return true;
      }catch(e){this.error(e);return false;}finally{this.busy(false);}
    },
    onStatus:async function(event){
      const source=event.getSource(),status=source.getBindingContext().getProperty("statusID"),m=this.model();
      source.setPressed(true);
      if(!await this.save(status)){source.setPressed(status===m.getProperty("/item/status"));return;}
      if(this.reviewCompleted) await new Promise(resolve=>MessageBox.warning("この問題は復習完了です。",{onClose:resolve}));
      if(this.nextId){this.router().navTo("detail",{id:this.nextId});return;}
      try{this.busy(true);m.setProperty("/item",await api.problem(m.getProperty("/item/problemID")));MessageToast.show("更新しました。次の問題はありません。");}catch(e){this.error(e);}finally{this.busy(false);}
    },
    onUpdate:async function(){
      const m=this.model(),item=m.getProperty("/item");
      if(!await this.save(item.status,true))return;
      try{this.busy(true);m.setProperty("/item",await api.problem(item.problemID));MessageToast.show("更新しました。");}catch(e){this.error(e);}finally{this.busy(false);}
    },
    onProblemZoom:function(){this.zoom(this.model().getProperty("/problemSrc"));},
    onAnswerZoom:function(){this.zoom(this.model().getProperty("/answerSrc"));},
    pickImage:function(kind){
      const input=document.createElement("input"),id=this.model().getProperty("/item/problemID");
      input.type="file";input.accept="image/jpeg,image/png";input.style.display="none";document.body.appendChild(input);
      input.addEventListener("cancel",()=>input.remove(),{once:true});
      input.addEventListener("change",async()=>{
        let file=input.files?.[0];input.remove();if(!file)return;
        if(file.size>10*1024*1024)return this.error(new Error("画像は10MBまでです。"));
        if(file.type&&!['image/jpeg','image/png'].includes(file.type)&&!/\.(jpe?g|png)$/i.test(file.name))return this.error(new Error("JPEGまたはPNG形式の画像を選択してください。"));
        try{file=await editImage(file);}catch(e){this.error(e);return;}if(!file||this.model().getProperty("/item/problemID")!==id)return;
        const form=new FormData();form.append("image",file);
        try{this.busy(true);await api.updateImage(id,kind,form);if(this.model().getProperty("/item/problemID")!==id)return;
          const m=this.model();m.setProperty('/'+kind+'Src',api.image(id,kind)+'?v='+Date.now());if(kind==='answer')m.setProperty('/item/hasAnswer',true);MessageToast.show("画像を更新しました。");
        }catch(e){this.error(e);}finally{this.busy(false);}
      },{once:true});input.click();
    },
    onProblemImageUpdate:function(){this.pickImage("problem");},
    onAnswerImageUpdate:function(){this.pickImage("answer");},
    navigate:async function(id){if(!id||(this.dirty&&!await this.confirmDiscard()))return;this.router().navTo("detail",{id});},
    onPrevious:async function(){await this.navigate(this.previousId);},
    onNext:async function(){await this.navigate(this.nextId);},
    onBack:async function(){if(this.dirty&&!await this.confirmDiscard())return;this.toList();}
  });
});
