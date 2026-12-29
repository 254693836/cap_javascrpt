'use strict';
async function api(path, options={}) {
  const multipart=typeof FormData!=='undefined'&&options.body instanceof FormData;
  const response=await fetch('/family/api'+path,{...options,headers:{...(multipart?{}:{'Content-Type':'application/json'}),...options.headers}});
  const body=await response.json();
  if(!response.ok) {const error=new Error(body.error||'処理に失敗しました。');error.status=response.status;throw error;}
  return body;
}
function text(tag,value,cls) {const node=document.createElement(tag);node.textContent=value??'';if(cls)node.className=cls;return node;}
function message(error) {document.querySelector('#message').textContent=error?.message||error||'';}
async function currentUser() { try{return await api('/me');}catch(error){if(error.status===401){location.assign('/family/');return null;}throw error;} }
function dateToday() {return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
let taskPhotoVersion=0;
function taskPhotoUrl(row){return '/family/api/tasks/'+encodeURIComponent(row.taskID)+'/photo?v='+encodeURIComponent(row.photoPath||'')+'&view='+Date.now()+'-'+(++taskPhotoVersion);}
function taskPhotoRequest(data,picker){
  const file=picker?.getFile();if(!file)return {method:'POST',body:JSON.stringify(data)};
  const form=new FormData();form.append('payload',JSON.stringify(data));form.append('photo',file,file.name||'photo.jpg');return {method:'POST',body:form};
}
function createTaskPhotoPicker(row){
  const area=document.createElement('div');area.className='task-photo-picker';let file=null,objectUrl=null;
  area.appendChild(text('span','写真（任意）'));
  const controls=document.createElement('div');controls.className='toolbar';area.appendChild(controls);
  const preview=document.createElement('img');preview.className='task-photo-preview';preview.alt='タスク写真';preview.hidden=!row?.photoPath;
  if(row?.photoPath&&row.taskID)preview.src=taskPhotoUrl(row);
  const error=text('p','','message');error.setAttribute('role','alert');
  for(const [label,camera] of [['写真撮影',true],['画像を選択',false]]){
    const button=text('button',label);button.type='button';const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png';input.hidden=true;if(camera)input.setAttribute('capture','environment');
    button.addEventListener('click',()=>input.click());input.addEventListener('change',()=>{const selected=input.files?.[0];input.value='';if(!selected)return;
      if(selected.size>10*1024*1024){error.textContent='写真は10MB以下にしてください。';return;}
      if(selected.type&&!['image/jpeg','image/png'].includes(selected.type)&&!/\.(jpe?g|png)$/i.test(selected.name)){error.textContent='JPEGまたはPNG形式の画像を選択してください。';return;}
      error.textContent='';file=selected;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(file);preview.src=objectUrl;preview.hidden=false;
    });controls.appendChild(button);controls.appendChild(input);
  }
  area.appendChild(error);area.appendChild(preview);
  return {element:area,getFile:()=>file,destroy:()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;}};
}
