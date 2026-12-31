// Plays a hostile website against the extension. Every line must say SAFE.
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib'),launch=require('./chrome');
const png=fs.readFileSync(path.join(__dirname,'../extension/icons/128.png'));let bad=0;
const ok=(n,v,x='')=>{console.log(v?'SAFE  ':'UNSAFE',n,v?'':x);if(!v)bad++};
const hits=[];let port,endless=0;
const srv=http.createServer((q,r)=>{const h=q.headers.host.split(':')[0],u=q.url;hits.push({h,u,cookie:q.headers.cookie||'',m:q.method,ua:q.headers.accept==='*/*'?'empty':'page',ref:q.headers.referer||'',origin:q.headers.origin||''});
 if(u==='/login'){r.setHeader('set-cookie','session=SECRET; Path=/; SameSite=Lax');r.setHeader('content-type','text/html');return r.end('<title>bank</title>ok')}
 if(u==='/evil'){r.setHeader('content-type','text/html');return r.end(`<!doctype html><title>evil</title><body>
 <video id=v1 width=300 height=200 poster="http://bank.test:${port}/transfer?to=thief"></video>
 <video id=v2 width=300 height=200 poster="http://127.0.0.1:${port}/router-admin"></video>
 <video id=v3 width=300 height=200 poster="http://evil.test:${port}/bounce"></video>
 <video id=v4 width=300 height=200 poster="http://evil.test:${port}/endless"></video>
 <video id=v5 width=300 height=200 poster="http://evil.test:${port}/private-page"></video>
 <figure><img id=ai src="/pic.png" width=300><figcaption>AI-generated image</figcaption></figure>
 <p id=tx>As an AI language model, I cannot do that.</p><img id=shared src="http://cdn.test:${port}/shared.png" width=200>`)}
 if(u==='/other'){r.setHeader('content-type','text/html');return r.end(`<body><img id=shared src="http://cdn.test:${port}/shared.png" width=200>`)}
 if(u==='/bounce'){r.statusCode=302;r.setHeader('location',`http://127.0.0.1:${port}/router-via-redirect`);return r.end()}
 if(u==='/endless'){r.setHeader('content-type','image/png');const b=Buffer.alloc(1<<20);const go=()=>{while(!r.destroyed&&endless<400){endless++;if(!r.write(b))return r.once('drain',go)}r.end()};return go()}
 if(u==='/private-page'){r.setHeader('content-type','text/html');return r.end('<h1>private</h1>')}
 r.setHeader('content-type','image/png');r.setHeader('cache-control','max-age=9999');r.end(png)});
srv.listen(0,'0.0.0.0',async()=>{port=srv.address().port;const c=await launch({args:['--headless=new','--host-resolver-rules=MAP *.test 127.0.0.1']});try{
 const ctx=[];c.subs.push(m=>{if(m.method==='Runtime.executionContextCreated')ctx.push({s:m.sessionId,c:m.params.context})});
 const b=await c.open(`http://bank.test:${port}/login`);await c.sleep(600);
 const t=await c.open(`http://evil.test:${port}/evil`);await c.sleep(9000);
 const got=u=>hits.filter(h=>h.u.startsWith(u)&&h.ua==='empty'); // requests made by script, i.e. by the extension
 ok('a website cannot make it act with your login cookies',!hits.some(h=>h.h==='bank.test'&&h.u.startsWith('/transfer')&&h.cookie),'cookie sent: '+hits.find(h=>h.u.startsWith('/transfer')&&h.cookie)?.cookie);
 ok('a website cannot make it reach your router or PC',!got('/router-admin').length,'extension fetched it');
 ok('not even by redirecting',!got('/router-via-redirect').length,'extension followed the redirect');
 ok('endless downloads are cut off (got '+endless+' MB)',endless<80);
 ok('extension requests carry no page address',hits.filter(h=>h.ua==='empty').every(h=>!h.ref),'referer leaked');
 ok('extension only ever sends GET',hits.filter(h=>h.ua==='empty').every(h=>h.m==='GET'));
 const ex=hits.filter(h=>h.ua==='empty');ok('(control) extension requests were really observed: '+ex.length,ex.some(h=>h.u==='/shared.png')&&ex.some(h=>h.u.startsWith('/transfer')));ok('extension requests carry no cookies at all',ex.every(h=>!h.cookie));
 // the page itself
 ok('page cannot talk to the extension',await t.eval(`(()=>{try{return typeof chrome==='undefined'||!chrome.runtime?.sendMessage||(chrome.runtime.sendMessage('${c.ext}',{type:'check',url:'http://127.0.0.1/'}),false)}catch{return true}})()`));
 ok('page cannot load extension files',await t.eval(`fetch('chrome-extension://${c.ext}/model/model.onnx').then(()=>false,()=>true)`));
 const cnt0=await t.eval(`document.getElementById('ai').dataset.aiblur`);
 await t.eval(`document.documentElement.setAttribute('data-aiblur-off','');document.getElementById('ai').setAttribute('data-aiblur','ok');document.getElementById('tx').setAttribute('data-aiblur-text','shown')`);await c.sleep(300);
 ok('page cannot switch the blur off',cnt0==='ai'&&await t.eval(`!document.documentElement.hasAttribute('data-aiblur-off')&&document.getElementById('ai').dataset.aiblur==='ai'&&document.getElementById('tx').dataset.aiblurText==='ai'`));
 await t.eval(`document.getElementById('ai').click();document.getElementById('ai').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,clientX:document.getElementById('ai').getBoundingClientRect().left+50,clientY:document.getElementById('ai').getBoundingClientRect().top+90}))`);await c.sleep(200);
 ok('page cannot fake your click to reveal',await t.eval(`document.getElementById('ai').dataset.aiblur==='ai'`));
 // a hijacked page process speaking as the content script
 const iso=ctx.find(x=>x.s===t.sid&&x.c.origin===`chrome-extension://${c.ext}`)?.c.id;
 const cs=async e=>{const r=await t.s('Runtime.evaluate',{expression:e,contextId:iso,awaitPromise:true,returnByValue:true});return r.exceptionDetails?'THREW':r.result.value};
 const p=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(300);await p.eval(`chrome.storage.local.set({offSites:['my-private-site.example']})`);
 ok('page process cannot read your settings or site list',!/my-private-site/.test(JSON.stringify(await cs(`chrome.storage.local.get(null).catch(()=>({}))`)))&&!/my-private-site/.test(JSON.stringify(await cs(`chrome.runtime.sendMessage({type:'settings'}).catch(()=>({}))`))));
 const n=hits.length;await cs(`Promise.race([chrome.runtime.sendMessage({to:'offscreen',url:'http://bank.test:${port}/direct'}).catch(()=>0),new Promise(r=>setTimeout(r,1500))])`);
 ok('page process cannot bypass the gatekeeper',!hits.slice(n).some(h=>h.u==='/direct'));
 for(const bad of [`{type:'check',url:{}}`,`{type:'check',url:'file:///C:/Windows/win.ini'}`,`{type:'check',url:'chrome://settings'}`,`{type:'check',url:'http://[::1]:${port}/v6'}`,`{type:'check',url:'http://2130706433:${port}/decimal'}`,`{type:'check',url:'http://user:pw@cdn.test:${port}/creds'}`])await cs(`Promise.race([chrome.runtime.sendMessage(${bad}).catch(()=>0),new Promise(r=>setTimeout(r,800))])`);
 ok('odd or disguised addresses are refused',!hits.some(h=>['/v6','/decimal','/creds'].includes(h.u)));
 // account choices: only for the site you are on, and only sensible names
 const who=async m=>cs(`chrome.runtime.sendMessage(${m}).then(r=>JSON.stringify(r),()=>'none')`);const refused=[await who(`{type:'account',site:'instagram',who:'natgeo',choice:'blur'}`),await who(`{type:'account',site:'instagram',who:'__proto__',choice:'show'}`)];
 await p.eval(`chrome.storage.local.set({accounts:{'instagram/my.secret.pick':'blur'}})`);
 ok('a website cannot change your account choices',refused.every(r=>/refused/.test(r))&&await p.eval(`chrome.storage.local.get('accounts').then(r=>Object.keys(r.accounts).join()==='instagram/my.secret.pick')`),refused.join());
 ok('a website cannot read your account choices',!/secret/.test(await cs(`chrome.runtime.sendMessage({type:'settings'}).then(r=>JSON.stringify(r))`)));
 // can a second site learn what you saw on the first?
 const before=got('/shared.png').length;const o=await c.open(`http://other.test:${port}/other`);for(let i=0;i<24&&got('/shared.png').length<=before;i++)await c.sleep(250);console.log('info: shared picture fetched',got('/shared.png').length,'times; verdict',await o.eval('shared.dataset.aiblur'),'vis',await o.eval('document.visibilityState+shared.naturalWidth'));
 ok('sites cannot learn what you saw elsewhere',got('/shared.png').length>before,'result was reused across sites');
 const st=JSON.parse(await p.eval(`(async()=>JSON.stringify({l:await chrome.storage.local.get(null),s:await chrome.storage.session?.get(null),y:await chrome.storage.sync?.get(null),db:(await indexedDB.databases()).length,ls:localStorage.length,c:(await caches.keys()).length}))()`));
 ok('nothing about your browsing is stored',Object.keys(st.l).every(k=>['enabled','images','videos','text','wait','level','offSites','allowSites','accounts'].includes(k))&&!Object.keys(st.s||{}).length&&!Object.keys(st.y||{}).length&&!st.db&&!st.ls&&!st.c,JSON.stringify(st));
 const m=JSON.parse(fs.readFileSync(path.join(__dirname,'../extension/manifest.json')));
 ok('strict page policy, no outside messages, no private windows',/default-src 'none'/.test(m.content_security_policy.extension_pages)&&!/unsafe-inline|unsafe-eval'(?<!wasm-unsafe-eval')/.test(m.content_security_policy.extension_pages)&&!/onMessageExternal|onConnectExternal|onUserScript(?:Message|Connect)/.test(fs.readdirSync(path.join(__dirname,'../extension')).filter(x=>x.endsWith('.js')).map(x=>fs.readFileSync(path.join(__dirname,'../extension',x),'utf8')).join(''))&&m.incognito==='not_allowed'&&!m.web_accessible_resources);
 // a second, hostile extension tries to talk to ours
 const evil=fs.mkdtempSync(path.join(require('os').tmpdir(),'aiblur-evil-'));fs.writeFileSync(evil+'/manifest.json','{"manifest_version":3,"name":"evil","version":"1"}');fs.writeFileSync(evil+'/h.html','<!doctype html>');
 const e2=(await c.send('Extensions.loadUnpacked',{path:evil})).id,h=await c.open('chrome-extension://'+e2+'/h.html');await c.sleep(500);
 const tries=await h.eval(`(async()=>{const out=[];for(const m of [{type:'settings'},{type:'check',url:'https://example.com/a.png'},{type:'count',n:5},{to:'offscreen',url:'https://example.com/a.png'}])out.push(await chrome.runtime.sendMessage('${c.ext}',m).then(r=>r===undefined?'refused':'ANSWERED '+JSON.stringify(r),()=>'refused'));
 out.push(await new Promise(r=>{const q=chrome.runtime.connect('${c.ext}');q.onDisconnect.addListener(()=>{void chrome.runtime.lastError;r('refused')});setTimeout(()=>r('CONNECTED'),1500)}));return out})()`);
 ok('(control) our own popup does get an answer',(await p.eval("chrome.runtime.sendMessage({type:'settings'}).then(r=>typeof r.enabled)"))==='boolean');
 ok('another extension cannot talk to it',tries.every(x=>x==='refused'),tries.join(', '));
 fs.rmSync(evil,{recursive:true,force:true});
}catch(e){console.error(e);bad++}await c.close();console.log(bad?bad+' UNSAFE':'ALL SAFE');process.exit(bad?1:0)});
