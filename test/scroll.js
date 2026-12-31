// How much blur does someone see while scrolling a feed? Scrolls a local feed and records, frame by frame,
// every picture that is on screen but not yet decided. Usage: node scroll.js [px per second]
const http=require('http'),zlib=require('zlib'),launch=require('./chrome');const SPEED=+process.argv[2]||900,N=30;
const ch=(t,d)=>{const o=Buffer.alloc(12+d.length);o.writeUInt32BE(d.length,0);o.write(t,4,'latin1');d.copy(o,8);o.writeUInt32BE(zlib.crc32(o.subarray(4,8+d.length))>>>0,8+d.length);return o};
function png(n){const w=640,h=420,raw=Buffer.alloc(h*(1+w*3));for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++)raw[y*(1+w*3)+1+x*3+k]=128+90*Math.sin((x*(k+1)+y*n)/(20+n))+((x*7+y*13*n)%23);
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),ch('IHDR',ih),ch('IDAT',zlib.deflateSync(raw,{level:1})),ch('IEND',Buffer.alloc(0))])}
const pics=Array.from({length:N},(_,i)=>png(i+1));
const page=kind=>`<!doctype html><meta charset=utf-8><style>body{margin:0}article{height:700px;padding:20px;box-sizing:border-box}img{width:640px;height:420px;display:block}
.nested{height:100vh;overflow-y:auto}</style><main id=box class="${kind==='page'?'':'nested'}"></main><script>
const S=${kind==='page'?'document.scrollingElement':'box'};let n=0;const more=()=>{for(let i=0;i<5&&n<${N};i++,n++){const a=document.createElement('article');a.innerHTML='<p>Post '+n+'</p>'+(${kind==='late'}?'<img data-delayed-url="/p'+n+'.png?${kind}">':'<img loading=lazy src="/p'+n+'.png?${kind}">');box.append(a);if(${kind==='late'})io.observe(a.lastChild)}};
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting&&!e.target.src)e.target.src=e.target.dataset.delayedUrl}),{root:${kind==='page'?'null':'box'},rootMargin:'300px'});more();
window.run=()=>new Promise(done=>{const seen=new Map();let last=performance.now();const f=t=>{const dt=t-last;last=t;S.scrollTop+=${SPEED}*dt/1000;if(S.scrollHeight-S.scrollTop<innerHeight+2500)more();
 for(const i of document.images){const r=i.getBoundingClientRect();if(r.bottom<40||r.top>innerHeight-40)continue;const o=seen.get(i)||{ms:0};seen.set(i,o);if(!i.hasAttribute('data-aiblur'))o.ms+=dt}
 if(n>=${N}&&S.scrollTop+innerHeight>=S.scrollHeight-5)done([...seen.values()].slice(2).map(o=>Math.round(o.ms)));else requestAnimationFrame(f)};requestAnimationFrame(f)})</script>`;
const srv=http.createServer((q,r)=>{const m=q.url.match(/^\/p(\d+)/);if(m)return setTimeout(()=>{r.setHeader('content-type','image/png');r.end(pics[m[1]])},150);r.setHeader('content-type','text/html');r.end(page(q.url.slice(1)))});
srv.listen(0,'127.0.0.1',async()=>{const c=await launch();let bad=0;
 const w=await c.open(`http://127.0.0.1:${srv.address().port}/page`);for(let i=0;i<80&&!await w.eval("!!document.querySelector('img[data-aiblur]')");i++)await c.sleep(250);await w.close(); // model is ready
 for(const [k,name] of [['page','whole page scrolls'],['nested','panel scrolls (LinkedIn style)'],['late','site adds pictures late']]){const t=await c.open(`http://127.0.0.1:${srv.address().port}/${k}`);await c.sleep(2500);const a=await t.eval('run()');const b=a.filter(x=>x>50);if(b.length>a.length*.1)bad++;
  console.log(name.padEnd(32),`${b.length} of ${a.length} pictures seen blurred, average ${Math.round(a.reduce((x,y)=>x+y,0)/a.length)} ms, longest ${Math.max(...a)} ms`);await t.close()}
 await c.close();process.exit(bad?1:0)});
