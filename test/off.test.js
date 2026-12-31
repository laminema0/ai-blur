// The icon must say OFF when the main switch is off, on new and on already open pages.
const launch=require('./chrome');let bad=0;const ok=(n,v)=>{console.log(v?'PASS':'FAIL',n);if(!v)bad++};
(async()=>{const c=await launch(),p=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(800);const txt=()=>p.eval("chrome.action.getBadgeText({})");
const t=await c.open('data:text/html,<figure><img width=300 height=200 alt="AI-generated image" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="></figure>');await c.sleep(1200);
ok('no text while on',await txt()==='');await p.eval("document.getElementById('enabled').click()");await c.sleep(700);ok('says OFF',await txt()==='OFF');
const all=await p.eval("chrome.tabs.query({}).then(ts=>Promise.all(ts.map(t=>chrome.action.getBadgeText({tabId:t.id})))).then(x=>x.join())");ok('on every open tab ('+all+')',all.split(',').every(x=>x==='OFF'));
ok('popup says so',/Switched off/.test(await p.eval("document.getElementById('status').textContent")));
await p.eval("document.getElementById('enabled').click()");await c.sleep(700);ok('gone when on again',await txt()==='');await c.close();process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(2)});
