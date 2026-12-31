// Made-up Instagram pages served inside the test browser: profile bio, then moving on to other profiles and a feed without a reload.
const launch=require('./chrome');let bad=0;const ok=(n,v)=>{console.log(v?'PASS':'FAIL',n);if(!v)bad++};
(async()=>{const c=await launch({args:['--headless=new','--host-resolver-rules=MAP *.instagram.com ~NOTFOUND, MAP instagram.com ~NOTFOUND']});
const html=Buffer.from(`<!doctype html><meta charset=utf-8><body><script>let n=0;window.pic=()=>{const k=document.createElement('canvas');k.width=k.height=300;const g=k.getContext('2d');n++;for(let j=0;j<300;j++){g.fillStyle='hsl('+(j*11+n*50)%360+' 60% 50%)';g.fillRect(j*37%300,j*11%300,40,30)}return '<img width=300 height=300 src="'+k.toDataURL()+'">'};
window.profile=(h,bio,extra='')=>{history.pushState({},'','/'+h+'/');document.body.innerHTML='<main><header><h2>'+h+'</h2><div role=button>'+bio+'</div>'+extra+'</header>'+pic()+'</main>'};
window.feed=hs=>{history.pushState({},'','/');document.body.innerHTML='<main>'+hs.map(h=>'<article><a href="/'+h+'/">'+h+'</a>'+pic()+'</article>').join('')+'</main>'};
window.marks=()=>[...document.images].map(i=>i.dataset.aiblur).join();profile('aria.one','Influencer IA')</script>`).toString('base64');
const t=await c.open();c.subs.push(m=>{if(m.sessionId===t.sid&&m.method==='Fetch.requestPaused')t.s('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:200,responseHeaders:[{name:'content-type',value:'text/html'}],body:html})});await t.s('Fetch.enable',{patterns:[{urlPattern:'*instagram.com*'}]});
await t.s('Page.navigate',{url:'https://www.instagram.com/aria.one/'});await c.sleep(4000);// Wait until every picture has a verdict that stays the same for a second; a busy computer needs longer.
const go=async e=>{await t.eval(e);await c.sleep(2000);const early=await t.eval('marks()');let m=early,same=0;for(let k=0;k<40&&same<4;k++){await c.sleep(250);const n=await t.eval('marks()');same=n===m&&n.split(',').every(Boolean)?same+1:0;m=n}if(m!==early)console.log('info: after 2 s "'+early+'", settled "'+m+'"');return m};
ok('AI profile is blurred',await t.eval("marks()")==='ai');
ok('next profile, a photographer, is not',await go("profile('real.two','Photographer in Mainz')")==='ok');
ok('someone against AI is not',await go("profile('real.three','Painter. No AI art')")==='ok');
ok('a follower with an AI name does not count',await go("profile('real.four','Baker','<a href=\"/x/\">AI artist</a>')")==='ok');
ok('old bio still on screen while the address changes does not count',await go("profile('stale.five','AI artist');document.querySelector('h2').textContent='someone.else'")==='ok');
ok('feed: only the known AI account is blurred',await go("feed(['aria.one','real.two'])")==='ai,ok');
const store=async()=>JSON.parse(await pop.eval("chrome.storage.local.get(null).then(JSON.stringify)"));const deep=s=>'<div>'.repeat(12)+s+'</div>'.repeat(12);await t.eval(`window.deep=${deep}`);
ok('Instagram\'s "AI content" label blurs that post only',await go("feed(['a.one','b.two']);document.querySelector('article').insertAdjacentHTML('afterbegin','<span>AI content</span>')")==='ai,ok');
ok('also in Reels, where there is no post box',await go("history.pushState({},'','/reels/abc/');document.body.innerHTML='<main>'+['AI content','Original audio'].map(l=>'<section>'+deep('<span>'+l+'</span>')+deep(pic())+'</section>').join('')+'</main>'")==='ai,ok');
const film="const k=document.createElement('canvas');k.width=k.height=300;k.getContext('2d').fillRect(0,0,99,99);setInterval(()=>k.getContext('2d').fillRect(Math.random()*300,0,9,9),100);document.querySelector('video').srcObject=k.captureStream(10)";
await go("feed(['c.three']);document.querySelector('article').innerHTML='<a href=/c.three/>c.three</a><div style=position:relative;width:300px;height:300px><video muted autoplay width=300 height=300></video><div style=position:absolute;inset:0>'+pic().replace('<img ','<img alt=\"AI-generated image\" ')+'</div></div>';"+film);await c.sleep(2500);
ok('video and the cover on top of it get the same answer',await t.eval("document.querySelector('video').dataset.aiblur+','+marks()")==='ai,ai');
const pop=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(300);
ok('no account names are saved by looking around',!/aria|real|stale/.test(JSON.stringify(await store())));
await t.s('Page.bringToFront');await go("feed(['real.two','fit_aitana'])");ok('feed: known virtual account blurred without opening its profile',await t.eval('marks()')==='ok,ai');
const mouse=async(type,x,y,o={})=>t.s('Input.dispatchMouseEvent',{type,x,y,...o});const click=async(x,y)=>{for(const k of['mousePressed','mouseReleased'])await mouse(k,x,y,{button:'left',clickCount:1})};
const at=n=>t.eval(`(()=>{const r=document.images[${n}].getBoundingClientRect();return[r.left,r.top]})()`);
const pick=async(n,down,dx=22)=>{const[x,y]=await at(n);await mouse('mouseMoved',x+150,y+150);await c.sleep(300);if(process.env.SHOT_DIR&&down===50)await t.shot(process.env.SHOT_DIR+'/hover.png');await click(x+dx,y+20);await c.sleep(300);if(process.env.SHOT_DIR&&down===50)await t.shot(process.env.SHOT_DIR+'/menu.png');await click(x+60,y+down+25);await c.sleep(900)};
await pick(0,50);ok('"Always blur" works from the feed (got '+await t.eval('marks()')+')',await t.eval('marks()')==='ai,ai'&&(await store()).accounts?.['instagram/real.two']==='blur');
ok('and stays for the next page',await go("feed(['real.two','real.six'])")==='ai,ok');
await pop.eval("chrome.runtime.sendMessage({type:'account',site:'instagram',who:'fit_aitana',choice:'show'})");ok('"Never blur" wins over the built-in list',await go("feed(['fit_aitana'])")==='ok');
await pop.eval("chrome.runtime.sendMessage({type:'account',site:'instagram',who:'real.two',choice:'auto'})");ok('undo works',await go("feed(['real.two'])")==='ok'&&!('instagram/real.two' in (await store()).accounts));
const p2=await c.open();await p2.s('Page.addScriptToEvaluateOnNewDocument',{source:"chrome.tabs.query=async()=>[{id:1,url:'https://www.instagram.com/aria.one/'}]"});await p2.s('Page.navigate',{url:`chrome-extension://${c.ext}/popup.html`});await c.sleep(1200);
await p2.eval("document.querySelector('[name=who][value=blur]').click()");await c.sleep(500);ok('popup sets the account and lists it',(await store()).accounts['instagram/aria.one']==='blur'&&await p2.eval("document.getElementById('list').children.length===2"));
if(process.env.SHOT_DIR){await p2.eval("document.querySelector('details').open=true");await p2.s('Emulation.setDeviceMetricsOverride',{width:320,height:860,deviceScaleFactor:1.5,mobile:false});await p2.shot(process.env.SHOT_DIR+'/popup2.png')}
await p2.eval("document.querySelector('#list button').click()");await c.sleep(400);ok('popup removes one',Object.keys((await store()).accounts).length===1);
await c.close();process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(2)});
