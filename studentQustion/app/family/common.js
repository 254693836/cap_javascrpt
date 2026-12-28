'use strict';
async function api(path, options={}) {
  const response=await fetch('/family/api'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});
  const body=await response.json();
  if(!response.ok) {const error=new Error(body.error||'処理に失敗しました。');error.status=response.status;throw error;}
  return body;
}
function text(tag,value,cls) {const node=document.createElement(tag);node.textContent=value??'';if(cls)node.className=cls;return node;}
function message(error) {document.querySelector('#message').textContent=error?.message||error||'';}
async function currentUser() { try{return await api('/me');}catch(error){if(error.status===401){location.assign('/family/');return null;}throw error;} }
function dateToday() {return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
