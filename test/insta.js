// Opens public Instagram pages (logged out) and lists what the extension decided for every picture, with the raw score.
const launch=require('./chrome');const users=(process.argv[2]||'midjourney,natgeo').split(',');
(async()=>{const c=await launch(),out=process.env.SHOT_DIR;const pop=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(5000);
for(const u of users){const t=await c.open('https://www.instagram.com/'+u+'/');await c.sleep(7000);
 const list=JSON.parse(await t.eval(`JSON.stringify([...document.images].map(i=>{const r=i.getBoundingClientRect();return{u:i.currentSrc||i.src,m:i.getAttribute('data-aiblur'),n:i.naturalWidth+'x'+i.naturalHeight,w:Math.round(r.width),alt:i.alt.slice(0,50)}}))`)).filter(x=>x.w>=100);
 console.log('\n=='+u,'pictures',list.length,'blurred',list.filter(x=>x.m==='ai').length,await t.eval('location.pathname+" | "+document.title.slice(0,60)'));
 const r=await pop.eval(`Promise.all(${JSON.stringify(list.slice(0,14).map(x=>x.u))}.map(url=>chrome.runtime.sendMessage({type:'check',url})))`);
 list.slice(0,14).forEach((x,i)=>console.log(' ',x.m,x.n.padEnd(10),'shown',x.w,JSON.stringify(r[i]).slice(0,110),'|',x.alt));
 if(out)await t.shot(out+'/insta_'+u+'.png');await t.close()}
await c.close();process.exit()})().catch(e=>{console.error(e);process.exit(1)});
