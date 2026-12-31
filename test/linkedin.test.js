// A made-up page served under LinkedIn's address inside the test browser. The real site is never contacted.
const launch=require('./chrome');let bad=0;const ok=(n,v)=>{console.log(v?'PASS':'FAIL',n);if(!v)bad++};
(async()=>{const c=await launch({args:['--headless=new','--host-resolver-rules=MAP *.linkedin.com ~NOTFOUND, MAP linkedin.com ~NOTFOUND']});
const html=Buffer.from(`<!doctype html><meta charset=utf-8><article><span>AI-generated</span><img id=i width=300 height=200></article><script>const k=document.createElement('canvas');k.width=k.height=300;const g=k.getContext('2d');for(let j=0;j<300;j++){g.fillStyle='hsl('+j*11%360+' 60% 50%)';g.fillRect(j*37%300,j*11%300,40,30)}i.src=k.toDataURL();window.early=[];const f=()=>{early.push(getComputedStyle(i).filter);if(early.length<60)requestAnimationFrame(f)};f()</script>`).toString('base64');
const page=async()=>{const t=await c.open();c.subs.push(m=>{if(m.sessionId===t.sid&&m.method==='Fetch.requestPaused')t.s('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:200,responseHeaders:[{name:'content-type',value:'text/html'}],body:html})});await t.s('Fetch.enable',{patterns:[{urlPattern:'*linkedin.com*'}]});await t.s('Page.navigate',{url:'https://www.linkedin.com/feed/'});await c.sleep(3500);return t};
const t=await page();ok('test page is shown under the LinkedIn address',await t.eval("location.hostname==='www.linkedin.com'&&early.length>=60"));
ok('nothing is ever blurred, not even briefly',await t.eval("early.every(x=>x==='none')"));
ok('no marks and no added elements',await t.eval("!i.hasAttribute('data-aiblur')&&!document.querySelector('aiblur-badges')"));
const p=await c.open();await p.s('Page.addScriptToEvaluateOnNewDocument',{source:"chrome.tabs.query=async()=>[{id:1,url:'https://www.linkedin.com/feed/'}]"});await p.s('Page.navigate',{url:`chrome-extension://${c.ext}/popup.html`});await c.sleep(1500);
const q=e=>p.eval(e);console.log('info: popup',await q("JSON.stringify([document.getElementById('site').checked,siteWarn.hidden,siteWarn.offsetHeight,document.getElementById('status').textContent])"));ok('popup shows it off, with the warning',await q("!site.checked&&!siteWarn.hidden&&siteWarn.offsetHeight>20&&document.getElementById('status').textContent==='Off on this site'"));
if(process.env.SHOT_DIR){await p.s('Emulation.setDeviceMetricsOverride',{width:320,height:560,deviceScaleFactor:2,mobile:false});await p.shot(process.env.SHOT_DIR+'/popup_li.png')}
await q("document.getElementById('site').click()");await c.sleep(1500);ok('turning it on works at once',await t.eval("i.dataset.aiblur==='ai'"));
const t2=await page();ok('and stays on for new pages',await t2.eval("i.dataset.aiblur==='ai'"));
await q("document.getElementById('site').click()");await c.sleep(1000);ok('turning it off again works',await t2.eval("getComputedStyle(i).filter==='none'"));
await c.close();process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(2)});
