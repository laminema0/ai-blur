// Draws the icon: a picture frame, sharp on the left and dissolving into dots on the right.
const zlib=require('zlib'),fs=require('fs'),path=require('path');
const crc=b=>zlib.crc32(b)>>>0;
const chunk=(t,d)=>{const o=Buffer.alloc(12+d.length);o.writeUInt32BE(d.length,0);o.write(t,4,'latin1');d.copy(o,8);o.writeUInt32BE(crc(o.subarray(4,8+d.length)),8+d.length);return o};
const rr=(x,y,r)=>{const qx=Math.max(Math.abs(x-.5)-.5+r,0),qy=Math.max(Math.abs(y-.5)-.5+r,0);return Math.hypot(qx,qy)<=r};
function px(x,y){ if(!rr(x,y,.22))return[0,0,0,0];
  const d=Math.hypot(x-.5,y-.5);
  if(d<.31){ if(x<.5)return[255,255,255,255];
    const a=Math.max(0,1-(x-.5)/.31*.8); return[36+(219*a),88+(167*a),214+(41*a),255]; }
  return[36,88,214,255]; }
for(const n of [16,32,48,128]){const S=6,raw=Buffer.alloc(n*(n*4+1));
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){let c=[0,0,0,0];for(let b=0;b<S;b++)for(let a=0;a<S;a++){const p=px((i+(a+.5)/S)/n,(j+(b+.5)/S)/n);for(let k=0;k<3;k++)c[k]+=p[k]*p[3]/255;c[3]+=p[3];}
  const o=j*(n*4+1)+1+i*4,al=c[3]/255;for(let k=0;k<3;k++)raw[o+k]=al?c[k]/al:0;raw[o+3]=c[3]/(S*S);}
 const h=Buffer.alloc(13);h.writeUInt32BE(n,0);h.writeUInt32BE(n,4);h[8]=8;h[9]=6;
 fs.writeFileSync(path.join(__dirname,'../extension/icons',n+'.png'),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));}
