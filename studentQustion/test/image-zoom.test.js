const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

test('問題・回答写真のクリックで画像を開き倍率を変更する',()=>{
  let click,dialogClick;
  const image={style:{}};
  const dialog={setAttribute(){},querySelector(){return image;},addEventListener(_type,fn){dialogClick=fn;},showModal(){this.open=true;},close(){this.open=false;}};
  const document={body:{appendChild(){}},createElement(){return dialog;},addEventListener(_type,fn){click=fn;}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/admin/image-zoom.js'),'utf8'),{document,location:{hash:"#preview-app&/Problems('0201000007')"},decodeURIComponent,encodeURIComponent});
  const select=kind=>({target:{closest:()=>({closest:()=>({id:kind+'ImageUrl'})})},preventDefault(){},stopPropagation(){}});
  click(select('problem'));assert.equal(image.src,'/api/problems/0201000007/image/problem');assert.equal(dialog.open,true);
  dialogClick({target:{dataset:{zoom:'in'}}});assert.equal(image.style.width,'125%');
  dialogClick({target:{dataset:{zoom:'close'}}});assert.equal(dialog.open,false);
  click(select('answer'));assert.equal(image.src,'/api/problems/0201000007/image/answer');assert.equal(image.style.width,'100%');
});
