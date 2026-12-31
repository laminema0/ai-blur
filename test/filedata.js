// Do files still carry AI marks? Checks the original file and the smaller web version of the same picture on Commons.
const launch=require('./chrome');const api='https://commons.wikimedia.org/w/api.php?format=json&action=query&generator=categorymembers&gcmtype=file&gcmlimit=40&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=640&gcmtitle=Category:';
(async()=>{const c=await launch({args:['--headless=new','--force_high_performance_gpu']}),pg=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(1500);
for(const cat of process.argv.slice(2)){const j=await(await fetch(api+encodeURIComponent(cat),{headers:{'user-agent':'image-test/1.0'}})).json().catch(()=>({}));
const l=Object.values(j.query?.pages||{}).map(p=>p.imageinfo?.[0]).filter(i=>i&&/jpeg|png|webp/.test(i.mime)&&i.width>300&&i.size<6e6).slice(0,10);if(!l.length){console.log(cat,'none');continue}
const ask=k=>pg.eval(`Promise.all(${JSON.stringify(l.map(i=>i[k]))}.map(url=>chrome.runtime.sendMessage({type:'check',url})))`);const[o,t]=await Promise.all([ask('url'),ask('thumburl')]);
console.log(cat.padEnd(42),'n',l.length,'| marks in original',o.filter(x=>x.reason).length,'| in web version',t.filter(x=>x.reason).length,'| picture judged AI',t.filter(x=>x.p>=.75&&!x.reason).length,'| errors',o.filter(x=>x.error).length+t.filter(x=>x.error).length)}
await c.close();process.exit()})()
