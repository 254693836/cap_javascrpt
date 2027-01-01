const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const https=require('node:https');
const {spawn,spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');

test('指定した証明書でHTTPSを起動しPWAを配信する',async t=>{
  const gitOpenSSL='C:\\Program Files\\Git\\usr\\bin\\openssl.exe';
  const openssl=process.env.PWA_TEST_OPENSSL||(process.platform==='win32'&&require('node:fs').existsSync(gitOpenSSL)?gitOpenSSL:'openssl');
  if(spawnSync(openssl,['version'],{stdio:'ignore'}).status!==0){t.skip('OpenSSLがないためHTTPS結合テストをスキップ');return;}
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'family-https-')),cert=path.join(tmp,'cert.pem'),key=path.join(tmp,'key.pem'),db=path.join(tmp,'db.sqlite');
  let child;
  try{
    const generated=spawnSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],{stdio:'ignore'});assert.equal(generated.status,0,'テスト証明書の作成に失敗');
    const env={...process.env,CDS_REQUIRES_DB_CREDENTIALS_URL:db,STUDENT_UPLOAD_DIR:path.join(tmp,'uploads'),PORT:'0',HTTPS_CERT_FILE:cert,HTTPS_KEY_FILE:key};
    const deploy=spawnSync(process.execPath,[path.join(root,'node_modules/@sap/cds-dk/bin/cds.js'),'deploy','--to','sqlite:'+db],{cwd:root,env,encoding:'utf8'});assert.equal(deploy.status,0,deploy.stderr);
    child=spawn(process.execPath,[path.join(root,'node_modules/@sap/cds/bin/serve.js')],{cwd:root,env});let logs='';child.stdout.on('data',data=>logs+=data);child.stderr.on('data',data=>logs+=data);
    let port;
    for(let i=0;i<200;i++){port=logs.match(/http:\/\/localhost:(\d+)/)?.[1];if(port&&port!=='0')break;if(child.exitCode!==null)break;await new Promise(resolve=>setTimeout(resolve,100));}
    assert.ok(port&&port!=='0','HTTPSサーバーの起動に失敗: '+logs);
    const response=await new Promise((resolve,reject)=>{https.get({hostname:'localhost',port,path:'/family/',ca:require('node:fs').readFileSync(cert),rejectUnauthorized:true},res=>{let body='';res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,body}));}).on('error',reject);});
    assert.equal(response.status,200);assert.match(response.body,/family\.webmanifest/);
  }finally{if(child&&child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve));}await fs.rm(tmp,{recursive:true,force:true});}
});
