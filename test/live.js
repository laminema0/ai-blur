const launch=require('./chrome');
(async()=>{const c=await launch();const urls=process.argv.slice(2);
 await Promise.all(urls.map(async(u,i)=>{try{const errs=[];const t=await c.open();c.subs.push(m=>{if(m.method==='Runtime.exceptionThrown'&&/chrome-extension/.test(JSON.stringify(m.params)))errs.push(m.params.exceptionDetails.exception?.description)});
  await t.s('Page.navigate',{url:u});
  const q=`(()=>{const m=[...document.querySelectorAll('img,video')].filter(e=>{const r=e.getBoundingClientRect();return r.width>=100&&r.height>=100&&r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0&&(e.tagName=='VIDEO'?e.readyState>1:e.complete&&e.naturalWidth)});const n={total:m.length,pending:0,ok:0,ai:0,video:''};for(const e of m){const a=e.getAttribute('data-aiblur');a?n[a]++:n.pending++;if(e.tagName=='VIDEO')n.video+=a+' '}n.text=document.querySelectorAll('[data-aiblur-text]').length;return JSON.stringify(n)})()`;
  const out=[];for(const w of [4000,5000,5000]){await c.sleep(w);out.push(await t.eval(q))}
  await t.s('Page.bringToFront');await t.shot(process.env.SHOT_DIR+'/live'+(process.env.TAG||'')+i+'.png');
  console.log(u,'\n  4s ',out[0],'\n  9s ',out[1],'\n  14s',out[2],errs.length?errs:'no extension errors')}catch(e){console.log(u,'ERR',e.message)}}));
 await c.close();process.exit()})();
