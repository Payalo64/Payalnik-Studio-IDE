/**
 * Browser side of the web panel, embedded into the firmware page. Plain ES5-style JavaScript (old
 * phone browsers), no external files. The page is served over plain HTTP on a local address, where
 * crypto.subtle is unavailable, so SHA-256 is implemented here. Must not contain the C++ raw-string
 * terminator «)STUDIO_PAGE"» (checked when the firmware is generated).
 */
export const SHA256_JS=String.raw`
var SHA_K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
function sha256(m){var l=m.length,n=((l+9+63)>>6)<<6,b=new Uint8Array(n),w=new Array(64),h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],i,j;
 b.set(m);b[l]=0x80;var bits=l*8;for(i=0;i<4;i++)b[n-1-i]=(bits>>>(8*i))&255;b[n-5]=Math.floor(l/536870912)&255;
 function r(x,k){return (x>>>k)|(x<<(32-k));}
 for(j=0;j<n;j+=64){for(i=0;i<16;i++)w[i]=(b[j+4*i]<<24)|(b[j+4*i+1]<<16)|(b[j+4*i+2]<<8)|b[j+4*i+3];
  for(i=16;i<64;i++)w[i]=(w[i-16]+(r(w[i-15],7)^r(w[i-15],18)^(w[i-15]>>>3))+w[i-7]+(r(w[i-2],17)^r(w[i-2],19)^(w[i-2]>>>10)))|0;
  var a=h[0],c=h[1],d=h[2],e=h[3],f=h[4],g=h[5],k=h[6],o=h[7];
  for(i=0;i<64;i++){var t1=(o+(r(f,6)^r(f,11)^r(f,25))+((f&g)^(~f&k))+SHA_K[i]+w[i])|0,t2=((r(a,2)^r(a,13)^r(a,22))+((a&c)^(a&d)^(c&d)))|0;o=k;k=g;g=f;f=(e+t1)|0;e=d;d=c;c=a;a=(t1+t2)|0;}
  h[0]=(h[0]+a)|0;h[1]=(h[1]+c)|0;h[2]=(h[2]+d)|0;h[3]=(h[3]+e)|0;h[4]=(h[4]+f)|0;h[5]=(h[5]+g)|0;h[6]=(h[6]+k)|0;h[7]=(h[7]+o)|0;}
 var out=new Uint8Array(32);for(i=0;i<8;i++){out[4*i]=h[i]>>>24;out[4*i+1]=(h[i]>>>16)&255;out[4*i+2]=(h[i]>>>8)&255;out[4*i+3]=h[i]&255;}return out;}
function utf8(s){return new TextEncoder().encode(s);}
function toHex(b){var s='',i;for(i=0;i<b.length;i++)s+=(b[i]<16?'0':'')+b[i].toString(16);return s;}
function hmacHex(key,msg){var k=utf8(key),m=utf8(msg),p=new Uint8Array(64),q=new Uint8Array(64),i;if(k.length>64)k=sha256(k);
 for(i=0;i<64;i++){var x=i<k.length?k[i]:0;p[i]=x^0x36;q[i]=x^0x5c;}
 var a=new Uint8Array(64+m.length);a.set(p);a.set(m,64);var inner=sha256(a),b=new Uint8Array(96);b.set(q);b.set(inner,64);return toHex(sha256(b));}
`;

export const WEB_PAGE_SCRIPT=String.raw`
(function(){
var L=(navigator.language||'uk').slice(0,2)==='uk'?0:1;
var TXT=[['Вхід','Log in'],['Пароль','Password'],['Невірний пароль','Wrong password'],['Забагато спроб — зачекайте 30 с','Too many attempts — wait 30 s'],['Вийти','Log out'],['Лише перегляд','View only'],['Немає зв’язку з платою','No connection to the board'],['хв','min'],['Керування','Control'],['Уставка','Setpoint']];
function tx(i){return TXT[i][L];}
var app=document.getElementById('app'),token=sessionStorage.getItem('pt'),role=sessionStorage.getItem('pr'),hist={},view={},timer=0,status;
function el(tag,cls,text,parent){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;if(parent)parent.appendChild(e);return e;}
function form(o){var s=[],k;for(k in o)s.push(encodeURIComponent(k)+'='+encodeURIComponent(o[k]));return s.join('&');}
function post(url,body,auth){var h={'Content-Type':'application/x-www-form-urlencoded'};if(auth)h['X-Token']=token;return fetch(url,{method:'POST',headers:h,body:form(body)});}
function logout(){token=role=null;sessionStorage.removeItem('pt');sessionStorage.removeItem('pr');clearInterval(timer);showLogin('');}
function showLogin(err){
 app.textContent='';el('h1','',CONFIG.title,app);var c=el('div','card','',app),f=el('form','',null,c);
 el('label','',tx(1),f);var p=el('input','',null,f);p.type='password';p.autocomplete='current-password';p.required=true;
 var b=el('button','',tx(0),el('p','',null,f));var e=el('p','err',err,f);
 f.onsubmit=function(ev){ev.preventDefault();b.disabled=true;
  fetch('/api/nonce').then(function(r){return r.json();}).then(function(n){return post('/api/login',{nonce:n.nonce,mac:hmacHex(p.value,n.nonce)});})
  .then(function(r){if(r.status===429)throw tx(3);if(!r.ok)throw tx(2);return r.json();})
  .then(function(d){token=d.token;role=d.role;sessionStorage.setItem('pt',token);sessionStorage.setItem('pr',role);showPanel();})
  .catch(function(m){e.textContent=typeof m==='string'?m:tx(6);b.disabled=false;p.value='';});};
 p.focus();
}
function set(name,v){post('/api/set',{name:name,value:v},true).then(function(r){if(r.status===401)logout();});}
function fmt(v,w){if(v==null)return '—';if(typeof v==='boolean')return v?'ON':'OFF';var s=Math.abs(v)>=1000?v.toFixed(0):String(Math.round(v*100)/100);return s+(w.unit?' '+w.unit:'');}
function showPanel(){
 app.textContent='';var head=el('div','row','',app);el('h1','',CONFIG.title,head);var out=el('button','off',tx(4),head);out.onclick=logout;
 status=el('p','muted',role==='control'?tx(8):tx(5),app);
 CONFIG.widgets.forEach(function(w,i){
  var c=el('div','card','',app),row=el('div','row','',c);el('span','',w.label,row);var ctl=role==='control';
  if(w.kind==='value'){view[i]=el('span','val','—',row);}
  else if(w.kind==='switch'){var s=el('button','off','OFF',row);s.disabled=!ctl;s.onclick=function(){set(w.variable,s.dataset.on==='1'?0:1);};view[i]=s;}
  else if(w.kind==='button'){var bt=el('button','','●',row);bt.disabled=!ctl;bt.onpointerdown=function(){set(w.variable,1);};bt.onpointerup=bt.onpointerleave=function(){set(w.variable,0);};view[i]=el('span','val','—',row);}
  else if(w.kind==='slider'){var v=el('span','val','—',row),r=el('input','',null,c);r.type='range';r.min=w.min;r.max=w.max;r.step=w.step||'any';r.disabled=!ctl;r.onchange=function(){set(w.variable,r.value);};view[i]={v:v,r:r};}
  else if(w.kind==='chart'){var cur=el('span','val','—',row),sel=el('select','',null,row);[1,5,15,30].forEach(function(m){var o=el('option','',m+' '+tx(7),sel);o.value=m;});var cv=el('canvas','',null,c);view[i]={v:cur,sel:sel,cv:cv};sel.onchange=function(){draw(w,view[i]);};}
 });
 clearInterval(timer);timer=setInterval(poll,500);poll();
}
function poll(){
 fetch('/api/state',{headers:{'X-Token':token}}).then(function(r){if(r.status===401){logout();return null;}if(!r.ok)throw 0;return r.json();})
 .then(function(d){if(!d)return;status.className='muted';status.textContent=role==='control'?tx(8):tx(5);var now=Date.now(),k;
  for(k in d.v){var h=hist[k]||(hist[k]=[]);h.push([now,d.v[k]]);while(h.length>3600||(h.length&&now-h[0][0]>1800000))h.shift();}
  CONFIG.widgets.forEach(function(w,i){var x=d.v[w.variable],u=view[i];
   if(w.kind==='value'||w.kind==='button')u.textContent=fmt(x,w);
   else if(w.kind==='switch'){u.dataset.on=x?'1':'0';u.textContent=x?'ON':'OFF';u.className=x?'':'off';}
   else if(w.kind==='slider'){u.v.textContent=fmt(x,w);if(document.activeElement!==u.r)u.r.value=x;}
   else if(w.kind==='chart'){u.v.textContent=fmt(x,w);draw(w,u);}});})
 .catch(function(){status.className='err';status.textContent=tx(6);});
}
function draw(w,u){
 var cv=u.cv,dpr=window.devicePixelRatio||1,W=cv.clientWidth*dpr,H=cv.clientHeight*dpr,g=cv.getContext('2d'),span=u.sel.value*60000,now=Date.now();
 cv.width=W;cv.height=H;g.clearRect(0,0,W,H);
 var pts=(hist[w.variable]||[]).filter(function(p){return now-p[0]<=span&&typeof p[1]==='number';}),sp=w.setpoint?(hist[w.setpoint]||[]).filter(function(p){return now-p[0]<=span;}):[];
 if(!pts.length)return;var all=pts.concat(sp).map(function(p){return p[1];}),lo=Math.min.apply(null,all),hi=Math.max.apply(null,all);if(hi===lo){hi+=1;lo-=1;}
 function X(t){return (t-(now-span))/span*W;}function Y(v){return H-6*dpr-(v-lo)/(hi-lo)*(H-12*dpr);}
 g.font=(11*dpr)+'px sans-serif';g.fillStyle='#66768a';g.fillText(String(Math.round(hi*100)/100),4,12*dpr);g.fillText(String(Math.round(lo*100)/100),4,H-2);
 function line(ps,color,dash){g.beginPath();g.strokeStyle=color;g.lineWidth=2*dpr;g.setLineDash(dash);ps.forEach(function(p,j){var x=X(p[0]),y=Y(p[1]);if(j)g.lineTo(x,y);else g.moveTo(x,y);});g.stroke();}
 if(sp.length)line(sp,'#c0392b',[6*dpr,4*dpr]);line(pts,'#1f8f87',[]);
}
if(token)showPanel();else showLogin('');
})();
`;
