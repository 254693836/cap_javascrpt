(() => {
  'use strict';
  const configs = {
    Users: { title:'ユーザー', keys:['userID'], fields:[['userID','ユーザーID'],['userName','ユーザー名'],['defalut','デフォルト'],['delFlag','削除フラグ']] },
    Courses: { title:'科目', keys:['courseID'], fields:[['courseID','科目ID'],['courseName','科目名'],['defalut','デフォルト'],['delFlag','削除フラグ']] },
    Categories: { title:'分類', keys:['courseID','categoryID'], fields:[['courseID','科目ID'],['categoryID','分類ID'],['categoryName','分類名'],['defalut','デフォルト'],['delFlag','削除フラグ']] },
    Categories2: { title:'分類2', keys:['categoryID2'], fields:[['categoryID2','分類2ID'],['categoryName','分類2名'],['defalut','デフォルト'],['delFlag','削除フラグ']] },
    Statuses: { title:'ステータス', keys:['statusID'], fields:[['statusID','ステータスID'],['statusName','ステータス名'],['defalut','デフォルト'],['delFlag','削除フラグ']] },
    ReviewHistories: { title:'復習履歴', keys:['problemID','detailNo'], fields:[['problemID','問題ID'],['detailNo','明細枝番'],['reviewDate','復習日付'],['reviewTime','復習時間'],['status','ステータスID']] },
    ReviewRules: { title:'復習ルール', keys:['courseID','reviewRound'], numericKeys:['reviewRound'], fields:[['courseID','科目ID'],['reviewRound','復習回目'],['startDays','復習着手日数'],['standardDays','復習標準日数']] }
  };
  const entity = location.pathname.replace(/\/$/,'').split('/').pop();
  const config = configs[entity];
  if (!config) return;
  const $ = id => document.getElementById(id);
  const base = '/odata/v4/admin/' + entity;
  let editing = null;
  const message = (text, error = false) => { $('message').textContent = text; $('message').className = error ? 'error' : ''; };
  const literal = value => "'" + String(value).replace(/'/g,"''") + "'";
  const keyPath = row => config.keys.length === 1 ? '(' + encodeURIComponent(literal(row[config.keys[0]])) + ')' : '(' + config.keys.map(key => key + '=' + encodeURIComponent(config.numericKeys?.includes(key)?String(row[key]):literal(row[key]))).join(',') + ')';
  async function request(url, options) {
    const response = await fetch(url, { cache:'no-store', ...options });
    if (!response.ok) {
      let detail; try { detail = await response.json(); } catch (_) {}
      throw new Error(detail?.error?.message || '通信エラー (' + response.status + ')');
    }
    return response.status === 204 ? null : response.json();
  }
  function editor(row = null) {
    editing = row;
    $('editor').hidden = false;
    $('editor-title').textContent = config.title + (row ? 'の更新' : 'の新規登録');
    $('save').textContent = row ? '更新' : '登録';
    $('fields').replaceChildren();
    for (const [key,label] of config.fields) {
      const wrapper=document.createElement('label'); wrapper.textContent=label;
      const input=document.createElement(key === 'delFlag' || key === 'defalut' ? 'select' : 'input');
      input.name=key;
      if (key === 'delFlag') {
        for (const [value,text] of [['false','有効'],['true','削除済み']]) { const option=document.createElement('option');option.value=value;option.textContent=text;input.append(option); }
        input.value=String(row?.delFlag ?? false);
      } else if (key === 'defalut') {
        for (const [value,text] of [['','いいえ'],['X','はい']]) { const option=document.createElement('option');option.value=value;option.textContent=text;input.append(option); }
        input.value=row?.defalut || '';
      } else if (entity==='ReviewRules') {
        input.value=row?.[key] ?? '';input.required=true;
        if(key==='courseID'){input.maxLength=2;input.pattern='[0-9]{2}';}
        else {input.type='number';input.min=key==='reviewRound'?'1':'0';input.max='2147483647';input.step='1';}
        if(config.keys.includes(key))input.disabled=!!row;
      } else if (entity==='ReviewHistories') {
        input.value=row?.[key] ?? '';
        if(key==='detailNo'){input.disabled=true;input.placeholder='自動採番';}
        else if(key==='problemID'){input.required=true;input.maxLength=36;input.disabled=!!row;}
        else if(key==='reviewDate'){input.type='date';input.required=true;}
        else if(key==='reviewTime'){input.type='time';input.step='1';input.required=true;}
        else if(key==='status'){input.required=true;input.maxLength=10;}
      } else {
        input.required=true; input.value=row?.[key] ?? ''; input.maxLength=config.keys.includes(key)?(entity==='Users'?1:2):(['categoryName','userName'].includes(key)?100:50);
        if (config.keys.includes(key)) { if(entity!=='Users'){input.pattern='[0-9]{2}'; input.inputMode='numeric'; input.title='2桁の数字を入力してください';}else{input.title='1文字を入力してください';} input.disabled=!!row; }
      }
      wrapper.append(input); $('fields').append(wrapper);
    }
    $('fields').querySelector('input:not(:disabled)')?.focus();
  }
  async function load() {
    let data=await request(base+'?$orderby='+config.keys.join(','));
    let rows=data.value;
    while(data['@odata.nextLink']) {
      const next=new URL(data['@odata.nextLink'],new URL(base,location.origin));
      if(next.origin!==location.origin) throw new Error('不正なページURLです。');
      data=await request(next.href); rows=rows.concat(data.value);
    }
    $('rows').replaceChildren(); $('empty').hidden=rows.length>0;
    for(const row of rows) {
      const tr=document.createElement('tr');
      for(const [key] of config.fields) { const td=document.createElement('td');td.textContent=key==='delFlag'?(row[key]?'削除済み':'有効'):(row[key] ?? '');tr.append(td); }
      const actions=document.createElement('td');
      const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='編集';edit.addEventListener('click',()=>{message('');editor(row);});
      const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent='削除';remove.addEventListener('click',async()=>{
        if(!confirm(config.title+'「'+config.keys.map(key=>row[key]).join(' / ')+'」を削除しますか？'))return;
        try{remove.disabled=true;await request(base+keyPath(row),{method:'DELETE'});$('editor').hidden=true;await load();message('削除しました。');}catch(error){message(error.message,true);}finally{remove.disabled=false;}
      });
      actions.append(edit,remove);tr.append(actions);$('rows').append(tr);
    }
  }
  $('heading').textContent=config.title+'一覧'; document.title=config.title+'管理';
  for(const [,label] of config.fields) { const th=document.createElement('th');th.textContent=label;$('columns').append(th); }
  const actionsHeading=document.createElement('th');actionsHeading.textContent='操作';$('columns').append(actionsHeading);
  $('new').addEventListener('click',()=>{message('');editor();});
  $('cancel').addEventListener('click',()=>{$('editor').hidden=true;message('');});
  $('form').addEventListener('submit',async event=>{
    event.preventDefault();
    const body={};
    for(const [key] of config.fields) { const input=event.currentTarget.elements[key]; if(input.disabled)continue; body[key]=key==='delFlag' ? input.value==='true' : entity==='ReviewRules'&&key!=='courseID'?Number(input.value):input.value.trim(); }
    try {
      $('save').disabled=true;
      await request(base+(editing?keyPath(editing):''),{method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      $('editor').hidden=true; await load(); message(editing?'更新しました。':'登録しました。');
    } catch(error) { message(error.message,true); } finally { $('save').disabled=false; }
  });
  load().catch(error=>message(error.message,true));
})();
