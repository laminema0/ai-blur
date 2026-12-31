// No graphics card, plus an image that the extension cannot fetch a second time.
const http=require('http'),fs=require('fs'),path=require('path'),launch=require('./chrome');const png=fs.readFileSync(path.join(__dirname,'../extension/icons/128.png'));
let n=0;const srv=http.createServer((q,r)=>{if(q.url==='/'){r.setHeader('content-type','text/html');return r.end(`<img id=x width=300 src="http://localhost:${srv.address().port}/once.png">`)}if(n++)return;r.setHeader('content-type','image/png');r.setHeader('cache-control','no-store');r.end(png)}).listen(0,async()=>{
 const c=await launch({args:['--headless=new','--disable-gpu','--disable-features=WebGPU']});const t=await c.open(`http://127.0.0.1:${srv.address().port}/`);
 const p=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(500);
 const early=await t.eval(`x.getAttribute('data-aiblur')`),t0=Date.now();
 const url=await p.eval(`(()=>{const c=document.createElement('canvas');c.width=c.height=500;const g=c.getContext('2d');for(let i=0;i<900;i++){g.fillStyle='hsl('+i*7%360+' 50% 50%)';g.fillRect(i*37%500,i*91%500,30,30)}return c.toDataURL('image/jpeg')})()`);
 const one=await p.eval(`chrome.runtime.sendMessage({type:'check',url:${JSON.stringify(url)}})`),t1=Date.now();
 for(let i=0;i<3;i++)await p.eval(`chrome.runtime.sendMessage({type:'check',frame:true,url:${JSON.stringify(url)}})`);
 console.log('no-GPU result',JSON.stringify(one),'first',t1-t0,'ms, then',Math.round((Date.now()-t1)/3),'ms each');
 await c.sleep(Math.max(0,12000-(await t.eval('performance.now()'))));console.log('unreachable image: early',early,'-> after 12s',await t.eval(`x.getAttribute('data-aiblur')`));
 await c.close();process.exit()});
