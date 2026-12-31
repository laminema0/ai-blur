// Minimal Chrome driver over a pipe, so the tests need no extra packages.
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
module.exports=async(opts={})=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aiblur-'));
  const p=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--remote-debugging-pipe','--enable-unsafe-extension-debugging','--no-first-run','--no-default-browser-check','--window-size=1280,900',`--user-data-dir=${dir}`,...(opts.args||['--headless=new']),'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
  let id=0,buf=Buffer.alloc(0);const wait=new Map(),subs=[];
  p.stdio[4].on('data',d=>{buf=Buffer.concat([buf,d]);let i;while((i=buf.indexOf(0))>=0){const m=JSON.parse(buf.subarray(0,i));buf=buf.subarray(i+1);if(m.id){const w=wait.get(m.id);wait.delete(m.id);m.error?w[1](new Error(JSON.stringify(m.error))):w[0](m.result)}else subs.forEach(f=>f(m))}});
  const send=(method,params={},sessionId)=>new Promise((a,b)=>{wait.set(++id,[a,b]);p.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')});
  const ext=(await send('Extensions.loadUnpacked',{path:path.resolve(__dirname,'../extension')})).id;
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function open(url){
    const {targetId}=await send('Target.createTarget',{url:'about:blank',newWindow:true});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const s=(m,q)=>send(m,q,sessionId);await s('Page.enable');await s('Runtime.enable');
    if(url)await s('Page.navigate',{url});
    return{s,sid:sessionId,eval:async e=>{const r=await s('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value},
      shot:async f=>fs.writeFileSync(f,Buffer.from((await s('Page.captureScreenshot',{format:'png'})).data,'base64')),close:()=>send('Target.closeTarget',{targetId})};}
  return{ext,open,send,sleep,subs,close:async()=>{await send('Browser.close').catch(()=>{});await sleep(800);try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})}catch{}}};
};
