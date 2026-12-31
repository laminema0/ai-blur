// What does AI Blur do on a website, and why? node test/site.js URL [more URLs]   env GUESS=tag|blur LEVEL=balanced|strict
const launch=require('./chrome');(async()=>{const c=await launch({args:['--headless=new','--force_high_performance_gpu']}),p=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(800);
await p.eval(`chrome.storage.local.set({guess:'${process.env.GUESS||'tag'}',level:'${process.env.LEVEL||'balanced'}'})`);
for(const url of process.argv.slice(2)){const t=await c.open(url);await c.sleep(3500);await t.eval("(async()=>{for(let y=0;y<Math.min(document.body.scrollHeight,20000);y+=600){scrollTo(0,y);await new Promise(r=>setTimeout(r,250))}})()");await c.sleep(2500);
const l=await t.eval("[...document.querySelectorAll('img,video')].map(e=>({tag:e.tagName,v:e.dataset.aiblur||'unchecked',src:e.currentSrc||e.src||e.querySelector?.('source')?.src||'',alt:(e.alt||'').slice(0,60),w:e.clientWidth,h:e.clientHeight,near:(e.closest('figure,article,a,section')?.innerText||'').replace(/\\s+/g,' ').slice(0,90)}))");
const n={};l.forEach(i=>n[i.v]=(n[i.v]||0)+1);const text=await t.eval("[...document.querySelectorAll('[data-aiblur-text=ai]')].map(e=>e.innerText.slice(0,120))");console.log('\n'+url,JSON.stringify(n),'blurred text:',JSON.stringify(text));
for(const i of l.filter(i=>i.v==='ai'||i.v==='maybe')){const r=i.tag==='IMG'?await p.eval(`chrome.runtime.sendMessage({type:'check',url:${JSON.stringify(i.src)}})`):{};console.log(i.v,i.tag,i.w+'x'+i.h,r.p===undefined?'':Math.round(r.p*100)+'%',r.reason||'',i.src.split('/').pop().slice(0,80),'| alt:',i.alt,'| near:',i.near)}
if(process.env.LINKS)console.log([...new Set(await t.eval("[...document.links].map(a=>a.href.split('#')[0])"))].filter(h=>new URL(h).origin===new URL(url).origin).join('\n'));
if(process.env.SHOT_DIR)await t.shot(process.env.SHOT_DIR+'/site.png');await t.close()}
await c.close();process.exit()})().catch(e=>{console.error(e);process.exit(1)});
