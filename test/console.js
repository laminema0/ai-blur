// Prints everything the detector page logs, i.e. what Chrome lists under "Errors".
const launch=require('./chrome');(async()=>{const c=await launch({args:process.env.HEADED?['--window-position=-2400,0']:undefined});let n=0;
c.subs.push(m=>{const p=m.params;if(m.method==='Log.entryAdded'){n++;console.log('LOG',p.entry.level,p.entry.text.slice(0,300))}if(m.method==='Runtime.consoleAPICalled'){n++;console.log('CONSOLE',p.type,p.args.map(a=>a.value||a.description).join(' ').slice(0,300))}if(m.method==='Runtime.exceptionThrown'){n++;console.log('EXC',p.exceptionDetails.text)}});
const t=await c.open(`chrome-extension://${c.ext}/offscreen.html`);await t.s('Log.enable');await c.sleep(6000);
console.log('messages:',n);const p=await c.open(`chrome-extension://${c.ext}/popup.html`);await c.sleep(300);
console.log('detector:',JSON.stringify(await p.eval(`chrome.runtime.sendMessage({type:'check',url:'https://upload.wikimedia.org/wikipedia/commons/thumb/3/30/Vulpes_vulpes_ssp_fulvus.jpg/500px-Vulpes_vulpes_ssp_fulvus.jpg'})`)));
await c.close();process.exit()})();
