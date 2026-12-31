// Public Instagram profiles, logged out: what was blurred, the raw picture score, the bio and the captions. Usage: insta2.js a,b,c out.json
const launch=require('./chrome'),fs=require('fs');const users=process.argv[2].split(','),file=process.argv[3];
(async()=>{const c=await launch({args:['--headless=new','--force_high_performance_gpu']}),out=[],t0=Date.now();const pop=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(3000);
const show=d=>{fs.writeFileSync(file,JSON.stringify(out));console.log(d.user.padEnd(20),'pics',d.pics.length,'blurred',d.pics.filter(x=>x.m==='ai').length,'tagged',d.pics.filter(x=>x.m==='maybe').length,'| by picture',d.pics.filter(x=>x.r?.p>=.75).length,'|',d.pics.map(x=>x.r?.p===undefined?'e':Math.round(x.r.p*100)).join(' '),'|',(d.head||d.path).replace(/\s+/g,' ').slice(0,240))};
let n=0;const work=async()=>{while(n<users.length&&Date.now()-t0<48000){const u=users[n++];try{const t=await c.open('https://www.instagram.com/'+u+'/');await c.sleep(9000);
 const d=JSON.parse(await t.eval(`JSON.stringify({path:location.pathname,head:(document.querySelector('header')?.innerText||'').slice(0,500),pics:[...document.querySelectorAll('main img')].map(i=>{const r=i.getBoundingClientRect();return{u:i.currentSrc||i.src,m:i.getAttribute('data-aiblur'),nw:i.naturalWidth,nh:i.naturalHeight,w:r.width,alt:i.alt}}).filter(x=>x.w>=200)})`));
 const r=await pop.eval(`Promise.all(${JSON.stringify(d.pics.map(x=>x.u))}.map(url=>chrome.runtime.sendMessage({type:'check',url})))`);
 d.pics.forEach((x,i)=>{x.r=r[i];x.u=undefined});d.user=u;out.push(d);show(d);if(process.env.SHOT_DIR){await t.s('Page.bringToFront');await t.shot(process.env.SHOT_DIR+'/i2_'+u+'.png')}await t.close()}catch(e){out.push({user:u,err:e.message,pics:[]})}}};
await Promise.all([work(),work(),work()]);if(n<users.length)console.log('NOT DONE',users.slice(n).join(','));
await c.close();process.exit()})().catch(e=>{console.error(e);process.exit(1)});
