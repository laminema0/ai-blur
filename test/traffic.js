// Records every request the extension makes on real sites and compares it with what the pages themselves loaded.
const launch=require('./chrome');(async()=>{const c=await launch();const ext=[],pageUrls=new Set(),extS=new Set(),err=[];
c.subs.push(async m=>{if(m.method==='Target.attachedToTarget'){const s=m.params.sessionId;if(m.params.targetInfo.url.startsWith('chrome-extension://'+c.ext)||m.params.targetInfo.type==='service_worker')extS.add(s);c.send('Network.enable',{},s).catch(()=>{});c.send('Log.enable',{},s).catch(()=>{});c.send('Runtime.runIfWaitingForDebugger',{},s).catch(()=>{})}
 if(m.method==='Network.requestWillBeSent'){const r=m.params.request;extS.has(m.sessionId)?ext.push(r):pageUrls.add(r.url)}
 if(m.method==='Log.entryAdded'&&extS.has(m.sessionId))err.push(m.params.entry.text.slice(0,140))});
const warm=await c.open('chrome-extension://'+c.ext+'/popup.html');await warm.eval("chrome.runtime.sendMessage({type:'warm'})").catch(()=>{});await c.sleep(1500);
const {targetInfos}=await c.send('Target.getTargets',{filter:[{}]});const mine=targetInfos.filter(t=>t.url.startsWith('chrome-extension://'+c.ext)&&t.type!=='page'&&t.type!=='tab');console.log('watching:',mine.map(t=>t.type+' '+t.url.split('/').pop()).join(', '));
for(const t of mine){const {sessionId}=await c.send('Target.attachToTarget',{targetId:t.targetId,flatten:true});extS.add(sessionId);await c.send('Network.enable',{},sessionId);await c.send('Log.enable',{},sessionId).catch(()=>{})}
const q=`(()=>{const m=[...document.querySelectorAll('img,video')].filter(e=>{const r=e.getBoundingClientRect();return r.width>=100&&r.height>=100&&r.top<innerHeight&&r.bottom>0});const o={};for(const e of m){const a=e.getAttribute('data-aiblur')||'pending';o[a]=(o[a]||0)+1}return JSON.stringify(o)})()`;
await Promise.all(['https://commons.wikimedia.org/wiki/Category:Women_by_DALL-E','https://www.youtube.com/watch?v=jNQXAC9IVRw','https://www.bbc.com/news','https://www.instagram.com/natgeo/'].map(async u=>{const t=await c.open();await t.s('Network.enable');await t.s('Page.navigate',{url:u});await c.sleep(16000);console.log(u.slice(8,40),await t.eval(q))}));
const web=ext.filter(r=>/^https?:/.test(r.url));const imgs=[...pageUrls];
console.log('extension web requests:',web.length,'| to addresses the page did not load itself:',web.filter(r=>!pageUrls.has(r.url)).map(r=>r.url.slice(0,90)));
console.log('servers:',[...new Set(web.map(r=>new URL(r.url).host))].join(', '));
console.log('non-GET:',web.filter(r=>r.method!=='GET').length,'with body:',web.filter(r=>r.hasPostData).length,'with cookie/referer:',web.filter(r=>r.headers.Cookie||r.headers.Referer).length);
console.log('blocked/err log:',[...new Set(err)].slice(0,6));await c.close();process.exit()})();
