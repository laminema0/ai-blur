const launch=require('./chrome');
const api='https://commons.wikimedia.org/w/api.php?format=json&action=query&generator=categorymembers&gcmtype=file&gcmlimit=60&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=640&gcmtitle=Category:';
const sets=process.env.SETS?JSON.parse(process.env.SETS):{ai:['Images_generated_by_Midjourney','Images_generated_by_Nano_Banana','Images_generated_by_GPT_Image_2','Images_generated_by_GPT_Image_1.5','Images_generated_by_ChatGPT','Images_generated_by_Image_Creator_by_Microsoft_Bing','Women_by_DALL-E','Portraits_by_Stable_Diffusion'],
 real:['Quality_images_of_people','Featured_pictures_of_animals','Quality_images_of_buildings','Quality_images_of_food','Selfies','Impressionist_paintings','Digital_art','Screenshots_of_Wikipedia','Quality_images_of_landscapes','Book_covers']};
(async()=>{const c=await launch();const pg=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(800);
 const all={};
 for(const k in sets)for(const cat of sets[k]){const j=await(await fetch(api+encodeURIComponent(cat),{headers:{'user-agent':'image-test/1.0'}})).json();
  const urls=Object.values(j.query?.pages||{}).map(p=>p.imageinfo?.[0]).filter(i=>i&&/jpeg|png|webp/.test(i.mime)&&i.width>300).map(i=>i.thumburl).slice(0,+process.env.N||30);
  if(!urls.length){console.log(k,cat,'none');continue}
  const t=Date.now(),r=await pg.eval(`Promise.all(${JSON.stringify(urls)}.map(url=>chrome.runtime.sendMessage({type:'check',url})))`);
  const ok=r.filter(x=>!x.error);(all[k]??=[]).push(...ok);
  const f=th=>ok.filter(x=>x.p>=th).length;
  console.log(k,cat,'n',ok.length,'err',r.length-ok.length,r.find(x=>x.error)?.error||'','meta',ok.filter(x=>x.reason).length,'| ≥.5',f(.5),'≥.75',f(.75),'≥.92',f(.92),(Date.now()-t)+'ms',ok.find(x=>x.backend)?.backend);}
 for(const k in all)console.log('TOTAL',k,all[k].length,[.5,.65,.75,.85,.92,.97].map(t=>t+':'+(100*all[k].filter(x=>x.p>=t).length/all[k].length).toFixed(1)+'%').join(' '));
 await c.close();process.exit()})().catch(e=>{console.error(e);process.exit(1)});
