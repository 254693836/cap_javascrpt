sap.ui.define(["./Base","../model/api","sap/ui/model/json/JSONModel","sap/m/MessageToast"], function(Base,api,JSONModel,MessageToast) {
  "use strict";
  const blank=(initial=true)=>({userID:"",courseID:"",categoryID:"",categoryID2:"",commTxt:"",status:"",operator:initial?"le":"eq",reviewCnt:"",createDateFrom:"",createDateTo:"",lastStudyFrom:"",lastStudyTo:"",recommended:initial,sort:"reviewStandardDate",descending:true});
  function validDate(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    const [y,m,d]=value.split('-').map(Number),date=new Date(Date.UTC(y,m-1,d));
    return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d;
  }
  return Base.extend("student.problem.controller.List", {
    formatElapsedDays:function(value){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(value||""))return "—";
      const parts=value.split("-").map(Number),then=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]));
      if(then.getUTCFullYear()!==parts[0]||then.getUTCMonth()!==parts[1]-1||then.getUTCDate()!==parts[2])return "—";
      const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const [y,m,d]=today.split('-').map(Number);
      return Math.round((Date.UTC(y,m-1,d)-then.getTime())/86400000)+"日";
    },
    onInit:function(){
      this.getView().setModel(new JSONModel({users:[],courses:[],categories:[],categories2:[],statuses:[],rows:[],filter:blank()}));
      this.defaultUserApplied=false;
      this.router().getRoute("list").attachPatternMatched(this.load,this);
    },
    load:async function(){
      const m=this.model();
      try{this.busy(true); const [users,courses,statuses,categories2]=await Promise.all([api.users(),api.courses(),api.statuses(),api.categories2()]); m.setSizeLimit(100000);
        m.setProperty("/users",users);
        if(!this.defaultUserApplied){m.setProperty("/filter/userID",users.find(x=>x.defalut==='X')?.userID||"");this.defaultUserApplied=true;}
        m.setProperty("/categories2",[{categoryID2:"",categoryName:"すべて"},...categories2]);
        m.setProperty("/courses",[{courseID:"",courseName:"すべて"},...courses]); m.setProperty("/statuses",[{statusID:"",statusName:"すべて"},...statuses]);
        await this.loadCategories(); await this.search();
      }catch(e){this.error(e);}finally{this.busy(false);}
    },
    loadCategories:async function(){
      const m=this.model(), id=m.getProperty("/filter/courseID");
      // Without a subject, category IDs may overlap; prompt to select a subject.
      const list=id?await api.categories(id):[];
      m.setProperty("/categories",[{categoryID:"",categoryName:id?"すべて":"科目を選択"},...list]);
    },
    onCourse:async function(){
      this.model().setProperty("/filter/categoryID","");
      try{this.busy(true);await this.loadCategories();}catch(e){this.error(e);}finally{this.busy(false);}
    },
    onUser:async function(event){
      const source=event.getSource();source.setPressed(true);
      this.model().setProperty("/filter/userID",source.getBindingContext().getProperty("userID"));
      await this.onSearch();
    },
    search:async function(){
      const m=this.model(), f=m.getProperty("/filter"), filters=[];
      for(const field of ["userID","courseID","categoryID","categoryID2","status"]) if(f[field]) filters.push(field+" eq "+api.quote(f[field]));
      if(f.commTxt.trim()) filters.push("contains(commTxt,"+api.quote(f.commTxt.trim())+")");
      if(f.recommended){const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());filters.push('reviewStandardDate le '+today);}
      for(const [field,label] of [["createDate","登録日付"],["lastStudy","最後復習"]]) {
        const from=f[field+"From"],to=f[field+"To"];
        if((from&&!validDate(from))||(to&&!validDate(to)))throw new Error(label+"を正しく入力してください。");
        if(from&&to&&from>to)throw new Error(label+"の開始日は終了日以前にしてください。");
        if(from)filters.push(field+" ge "+from);
        if(to)filters.push(field+" le "+to);
      }
      if(String(f.reviewCnt)!==""){
        const n=Number(f.reviewCnt); if(!Number.isSafeInteger(n)||n<0||n>2147483647) throw new Error("復習回数は0以上の整数で入力してください。");
        filters.push("reviewCnt "+f.operator+" "+n);
      }
      const rows=await api.collection("Problems",{"$orderby":f.sort+(f.descending?" desc":" asc")+",problemID",...(filters.length?{"$filter":filters.join(" and ")}:{})});
      m.setProperty("/rows",rows);
    },
    onSearch:async function(){try{this.busy(true);await this.search();}catch(e){this.error(e);}finally{this.busy(false);}},
    onClear:async function(){this.model().setProperty("/filter",blank(false)); await this.onCourse(); await this.onSearch();},
    onSaveOffline:async function(){
      try{this.busy(true);const m=this.model(),users=m.getProperty('/users')||[],categories2=m.getProperty('/categories2')||[];
        const rows=(m.getProperty('/rows')||[]).map(row=>({...row,userName:users.find(x=>x.userID===row.userID)?.userName||row.userID,category2Name:categories2.find(x=>x.categoryID2===row.categoryID2)?.categoryName||row.categoryID2}));
        const user=await api.request('/family/api/me');let selected='';
        try{const saved=JSON.parse(sessionStorage.getItem('familyHomeSelection')||'null');if(saved?.owner===user.userID&&user.userGroup==='admin')selected=saved.userID||'';}catch(_){}
        const homeData=await api.request('/family/api/home'+(selected?'?userID='+encodeURIComponent(selected):'')),home=window.OfflineHomeSnapshot.create(homeData,user,selected);
        const details=[];
        for(const row of rows){
          const id=row.problemID;
          try{const item=await api.problem(id),images=[{name:'問題写真',url:api.image(id,'problem')}];if(item.hasAnswer)images.push({name:'回答写真',url:api.image(id,'answer')});details.push({data:{...row,...item,userName:row.userName,category2Name:row.category2Name},images});}
          catch(error){throw new Error('問題 '+id+'：'+error.message);}
        }
        await window.OfflineStore.saveStudentList(rows,details,home);MessageToast.show('ホームと課題 '+rows.length+'件の明細・写真を保存しました。');
      }catch(e){this.error(e);}finally{this.busy(false);}
    },
    onRegister:function(){this.router().navTo("register");},
    onHome:function(){window.location.assign("/family/");},
    onOpen:function(event){
      const id=event.getSource().getBindingContext().getProperty("problemID");
      this.getOwnerComponent().getModel("session").setProperty("/reviewOrder",this.model().getProperty("/rows").map(x=>x.problemID));
      this.router().navTo("detail",{id});
    }
  });
});
