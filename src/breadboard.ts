import {boards,type BoardId} from './boards';
import {boardLook,type BoardViewModel,type HeaderPin} from './boardView';
import {drawArt} from './moduleArt';
import {tr} from './i18n';

/**
 * «Макетка»: the project on a full-size solderless breadboard (63 columns, rows a–j, two power rails
 * on each side), as you would build it on the bench. Narrow boards (Nano, Pico, C3 SuperMini, the
 * ATtiny85 DIP) straddle the centre channel with USB to the left; wider ones stand beside it and are
 * wired with jumpers. Each module is plugged into row a (or row j when the top half is full) with its
 * pins in the printed order; a jumper runs from a free hole of the same 5-hole strip to the board pin
 * or to a rail. The top rail pair carries the board's logic supply (3V3), the bottom pair 5 V; both
 * minus rails are bridged. Modules with their own supply (servos, strips) get an external 5 V source.
 */
const P=14,ROWS='abcdefghij',COLS=63;
/** Row positions in pitches from row a: a–e are 0–4, the 0.3″ channel, f–j are 7–11. */
const rowPos=(r:number)=>r<5?r:r+2;
/** Pin-row spacing (in pitches) of the boards that fit across the channel. */
const STRADDLE:Partial<Record<BoardId,number>>={nanoatmega328:6,nanoatmega328new:6,nanoatmega168:6,lgt8f328p:6,rpipico:7,rpipico2w:7,'esp32-c3-supermini':7,attiny85:3};
type Hole={col:number;row:number};
type Pt={x:number;y:number};
export type BreadboardPlan={straddle:boolean;top?:number;bottom?:number;placed:{module:number;half:'top'|'bottom';col:number}[];unplaced:number[]};
const moduleWidth=(pins:number)=>Math.max(64,pins*P+16);
const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));

/** Rows the two board headers go into: as balanced as possible, leaving free holes on both sides. */
export function straddleRows(spacing:number):{top:number;bottom:number}|null{
 let best:{top:number;bottom:number;free:number}|null=null;
 for(let t=0;t<5;t++){const posB=rowPos(t)+spacing;const b=posB>=7&&posB<=11?posB-2:-1;if(b<5)continue;
  const free=Math.min(t,9-b);if(!best||free>best.free)best={top:t,bottom:b,free};}
 return best&&{top:best.top,bottom:best.bottom};
}
/** Where the board and each module go; modules that do not fit are listed, not drawn. */
export function breadboardPlan(vm:BoardViewModel,board:BoardId):BreadboardPlan{
 const pins=(l:HeaderPin[])=>l.filter(h=>!h.heading).length,L=vm.layout,sp=STRADDLE[board];
 const rows=sp&&pins(L.left)===pins(L.right)?straddleRows(sp):null;
 const start=rows?2+pins(L.left)+1:2;
 let top=start,bottom=start;const placed:BreadboardPlan['placed']=[],unplaced:number[]=[];
 vm.modules.forEach((m,i)=>{
  // A module takes as many columns as its body is wide, so neighbours do not overlap.
  const n=m.lines.length,span=Math.max(n,Math.ceil(moduleWidth(n)/P)),pad=Math.floor((span-n)/2);
  if(top+span-1<=COLS){placed.push({module:i,half:'top',col:top+pad});top+=span+1;}
  else if(bottom+span-1<=COLS){placed.push({module:i,half:'bottom',col:bottom+pad});bottom+=span+1;}
  else unplaced.push(i);});
 return {straddle:!!rows,...(rows?{top:rows.top,bottom:rows.bottom}:{}),placed,unplaced};
}

export function breadboardSvg(vm:BoardViewModel,board:BoardId):{svg:string;notes:string[]}{
 const plan=breadboardPlan(vm,board),L=vm.layout,look=boardLook(board),notes:string[]=[];
 const body=(i:number)=>moduleWidth(vm.modules[i].lines.length),bodyH=58,GAP=30;
 const topMods=plan.placed.filter(p=>p.half==='top'),botMods=plan.placed.filter(p=>p.half==='bottom');
 // Off-board boards stand to the left, drawn upright like in the board view.
 const left=L.left.length,right=L.right.length,offRows=Math.max(left,right),offW=150,offH=70+offRows*16;
 const bbX=plan.straddle?20:20+offW+70,bbY=20+(topMods.length?bodyH+GAP+16:10);
 const bbW=COLS*P+40,bbH=52+11*P+52,width=bbX+bbW+(vm.modules.some(m=>m.lines.some(l=>l.note===tr('окреме 5 В')))?110:20);
 const height=Math.max(bbY+bbH+(botMods.length?bodyH+GAP+20:20),plan.straddle?0:bbY+20+offH)+40;
 const hole=(h:Hole):Pt=>({x:bbX+20+(h.col-1)*P+P/2,y:bbY+52+rowPos(h.row)*P});
 const railY={tp:bbY+14,tm:bbY+28,bm:bbY+52+11*P+24,bp:bbY+52+11*P+38};
 const rail=(r:keyof typeof railY,col:number):Pt=>({x:bbX+20+(col-1)*P+P/2,y:railY[r]});
 const parts:string[]=[],wires:string[]=[];
 // ── Breadboard ──
 parts.push('<rect x="'+bbX+'" y="'+bbY+'" width="'+bbW+'" height="'+bbH+'" rx="8" fill="#f1f3f5" stroke="#ced4da"/>',
  '<rect x="'+bbX+'" y="'+(bbY+52+4*P+P/2)+'" width="'+bbW+'" height="'+(2*P)+'" fill="#e9ecef"/>');
 for(const [k,col] of [['tp','#e03131'],['tm','#1971c2'],['bm','#1971c2'],['bp','#e03131']] as const){
  const y=railY[k];parts.push('<line x1="'+(bbX+14)+'" y1="'+(y+(k.endsWith('p')?(k==='tp'?-7:7):(k==='tm'?7:-7)))+'" x2="'+(bbX+bbW-14)+'" y2="'+(y+(k.endsWith('p')?(k==='tp'?-7:7):(k==='tm'?7:-7)))+'" stroke="'+col+'" stroke-width="1.5"/>',
   '<text x="'+(bbX+8)+'" y="'+(y+3)+'" font-size="9" fill="'+col+'">'+(k.endsWith('p')?'+':'−')+'</text>');
  for(let c=1;c<=COLS;c++)if(c%6!==0)parts.push('<rect x="'+(rail(k,c).x-2)+'" y="'+(y-2)+'" width="4" height="4" fill="#495057"/>');
 }
 for(let r=0;r<10;r++){
  const y=hole({col:1,row:r}).y;parts.push('<text x="'+(bbX+8)+'" y="'+(y+3)+'" font-size="8" fill="#868e96">'+ROWS[r]+'</text>');
  for(let c=1;c<=COLS;c++){const p=hole({col:c,row:r});parts.push('<rect x="'+(p.x-2)+'" y="'+(p.y-2)+'" width="4" height="4" fill="#495057"/>');}
 }
 for(let c=1;c<=COLS;c+=c===1?4:5)parts.push('<text x="'+hole({col:c,row:0}).x+'" y="'+(bbY+44)+'" font-size="7" fill="#868e96" text-anchor="middle">'+c+'</text>');
 // Holes in use; a jumper end takes the next free hole of the pin's strip.
 const used=new Set<string>(),key=(h:Hole)=>h.col+':'+h.row;
 const strip=(h:Hole)=>h.row<5?[0,1,2,3,4]:[5,6,7,8,9];
 function freeHole(h:Hole,order:number[]):Hole{const r=order.find(x=>strip(h).includes(x)&&!used.has(key({col:h.col,row:x})));const f={col:h.col,row:r??h.row};used.add(key(f));return f;}
 // ── Board ──
 const boardPt=new Map<string,Pt>(),bkey=(side:'left'|'right',row:number)=>side+row;
 const boardHole=new Map<string,Hole>();
 if(plan.straddle){
  const t=plan.top!,b=plan.bottom!,n=L.left.length;
  const x0=hole({col:2,row:t}).x-P/2-10,x1=hole({col:1+n,row:t}).x+P/2+10,y0=hole({col:2,row:t}).y-10,y1=hole({col:2,row:b}).y+10;
  parts.push('<rect x="'+x0+'" y="'+y0+'" width="'+(x1-x0)+'" height="'+(y1-y0)+'" rx="4" fill="'+look.pcb+'" stroke="#0b0d10" opacity=".95"/>');
  if(look.usb!=='none')parts.push('<rect x="'+(x0-12)+'" y="'+((y0+y1)/2-9)+'" width="16" height="18" rx="2" fill="#ced4da" stroke="#868e96"/>');
  const cx=(x0+x1)/2,cy=(y0+y1)/2;
  parts.push(look.mcu==='dip'?'':'<rect x="'+(cx-16)+'" y="'+(cy-16)+'" width="32" height="32" rx="2" fill="#16181c"/>',
   '<text x="'+cx+'" y="'+(cy+(look.mcu==='dip'?3:28))+'" font-size="9" font-weight="700" fill="#e9ecef" text-anchor="middle">'+esc(L.title)+'</text>');
  // Right header → row t (left to right = top to bottom of the upright board), left header → row b.
  ([['right',t],['left',b]] as const).forEach(([side,row])=>L[side].forEach((h,i)=>{
   const pos={col:2+i,row};used.add(key(pos));boardHole.set(bkey(side,i),pos);const p=hole(pos);
   // Holes between the two headers are under the board.
   for(let r=Math.min(t,b)+1;r<Math.max(t,b);r++)used.add(key({col:2+i,row:r}));
   parts.push('<rect x="'+(p.x-3.5)+'" y="'+(p.y-3.5)+'" width="7" height="7" fill="#f2c94c"/>',
    // Labels alternate between two lines so neighbours at 2.54 mm do not run into each other.
    '<text x="'+p.x+'" y="'+(row===t?p.y+12+(i%2)*8:p.y-6-(i%2)*8)+'" font-size="6.5" fill="#f8f9fa" text-anchor="middle">'+esc(h.label.length>5?h.label.slice(0,5):h.label)+'</text>');
  }));
 }else{
  const ox=20,oy=bbY+20;
  parts.push('<rect x="'+ox+'" y="'+oy+'" width="'+offW+'" height="'+offH+'" rx="8" fill="'+look.pcb+'" stroke="#0b0d10"/>',
   '<text x="'+(ox+offW/2)+'" y="'+(oy+18)+'" font-size="10" font-weight="700" fill="#e9ecef" text-anchor="middle">'+esc(L.title.length>24?L.title.slice(0,23)+'…':L.title)+'</text>');
  (['left','right'] as const).forEach(side=>L[side].forEach((h,i)=>{
   const p={x:side==='left'?ox+14:ox+offW-14,y:oy+44+i*16};
   if(h.heading){parts.push('<text x="'+(side==='left'?p.x-6:p.x+6)+'" y="'+(p.y+3)+'" font-size="8" font-weight="700" fill="#ffd43b" text-anchor="'+(side==='left'?'start':'end')+'">'+esc(h.label)+'</text>');return;}
   boardPt.set(bkey(side,i),p);
   parts.push('<rect x="'+(p.x-4)+'" y="'+(p.y-4)+'" width="8" height="8" fill="'+(h.gpio===undefined&&!h.power?'#868e96':'#f2c94c')+'"/>',
    '<text x="'+(side==='left'?p.x+9:p.x-9)+'" y="'+(p.y+3)+'" font-size="8" fill="#dee2e6" text-anchor="'+(side==='left'?'start':'end')+'">'+esc(h.label)+'</text>');
  }));
  notes.push(tr('Плата ширша, ніж дозволяє макетка (під нею не лишилося б вільних отворів), тому стоїть поруч і з’єднана перемичками.'));
 }
 // A board pin as a wire end: a free hole of its strip (outside the board) or the pin itself.
 const fromBoard=(side:'left'|'right',row:number):Pt=>{
  const h=boardHole.get(bkey(side,row));
  if(h)return hole(freeHole(h,h.row===plan.top?[plan.top!-1,plan.top!-2,plan.top!-3,plan.top!-4]:[plan.bottom!+1,plan.bottom!+2,plan.bottom!+3,plan.bottom!+4]));
  return boardPt.get(bkey(side,row))!;
 };
 // ── Modules ──
 const modHole=new Map<string,Hole>();
 for(const pl of plan.placed){
  const m=vm.modules[pl.module],row=pl.half==='top'?0:9,w=body(pl.module);
  const first=hole({col:pl.col,row}),last=hole({col:pl.col+m.lines.length-1,row});
  const bx=(first.x+last.x)/2-w/2,by=pl.half==='top'?bbY-bodyH-GAP:bbY+bbH+GAP;
  parts.push('<g class="bb-module"><rect x="'+bx+'" y="'+by+'" width="'+w+'" height="'+bodyH+'" rx="4" fill="#1d2025" stroke="#495057"/>',
   m.art?'<g>'+drawArt(m.art,bx+4,by+4,w-8,bodyH-20)+'</g>':'',
   '<text x="'+(bx+w/2)+'" y="'+(by+bodyH-5)+'" font-size="8" fill="#e9ecef" text-anchor="middle">'+esc(m.title.length>22?m.title.slice(0,21)+'…':m.title)+'</text></g>');
  m.lines.forEach((l,li)=>{
   const h={col:pl.col+li,row};used.add(key(h));modHole.set(pl.module+':'+li,h);const p=hole(h);
   const edge=pl.half==='top'?by+bodyH:by;
   parts.push('<line x1="'+p.x+'" y1="'+edge+'" x2="'+p.x+'" y2="'+p.y+'" stroke="#adb5bd" stroke-width="1.5"/>',
    '<rect x="'+(p.x-3)+'" y="'+(p.y-3)+'" width="6" height="6" fill="#f2c94c"/>',
    '<text x="'+(p.x+2)+'" y="'+(pl.half==='top'?by+bodyH+4:by-4)+'" font-size="7" fill="'+(l.kind==='free'?'#868e96':'#e9ecef')+'" text-anchor="'+(pl.half==='top'?'end':'start')+'" transform="rotate(-90 '+(p.x+2)+' '+(pl.half==='top'?by+bodyH+4:by-4)+')">'+esc(l.label)+'</text>');
  });
 }
 if(look.usb==='none')notes.push(tr('У плати немає USB: подайте живлення на рейки від окремого джерела і з’єднайте VCC і GND плати з рейками.'));
 if(plan.unplaced.length)notes.push(tr('На одну макетку не вмістилися: {0}. Поставте другу макетку або перегляньте їх у «Виді плати».',plan.unplaced.map(i=>vm.modules[i].title).join(', ')));
 const toModule=(mi:number,line:number):Pt|null=>{const h=modHole.get(mi+':'+line);if(!h)return null;return hole(freeHole(h,h.row===0?[1,2,3,4]:[8,7,6,5]));};
 // ── Jumpers ──
 const jumper=(a:Pt,b:Pt,color:string,info:string,i:number)=>{
  const d=Math.hypot(b.x-a.x,b.y-a.y),lift=Math.min(70,14+d*0.18),dir=(a.y+b.y)/2<bbY+52+5.5*P?-1:1;
  wires.push('<g data-wire="'+i+'"><title>'+esc(info)+'</title><path d="M '+a.x+' '+a.y+' C '+a.x+' '+(a.y+dir*lift)+' '+b.x+' '+(b.y+dir*lift)+' '+b.x+' '+b.y+'" fill="none" stroke="#12171e" stroke-width="5" stroke-linecap="round" opacity=".55"/>'
   +'<path d="M '+a.x+' '+a.y+' C '+a.x+' '+(a.y+dir*lift)+' '+b.x+' '+(b.y+dir*lift)+' '+b.x+' '+b.y+'" fill="none" stroke="'+color+'" stroke-width="3" stroke-linecap="round"/>'
   +'<circle cx="'+a.x+'" cy="'+a.y+'" r="2.5" fill="#adb5bd"/><circle cx="'+b.x+'" cy="'+b.y+'" r="2.5" fill="#adb5bd"/></g>');
 };
 const pinOf=(side:'left'|'right',row:number)=>L[side][row];
 // The top rail carries the board's own logic voltage, the bottom rail the other one.
 const five=boards[board].voltage===5,railFor=(h:HeaderPin)=>(h.power==='3V3')!==five||(h.power==='VCC')?'top' as const:'bottom' as const;
 const fed={top:false,bottom:false,gnd:false,bridge:false,ext:false};
 const colNear=(p:Pt)=>Math.min(COLS,Math.max(1,Math.round((p.x-bbX-20-P/2)/P)+1));
 const halfOf=(mi:number)=>plan.placed.find(x=>x.module===mi)?.half;
 vm.wires.forEach((w,i)=>{
  const half=halfOf(w.module);if(!half)return;
  const target=toModule(w.module,w.line);if(!target)return;
  if(w.kind==='power'){
   const r=railFor(pinOf(w.from.side,w.from.row)),rk=r==='top'?'tp':'bp';
   if(!fed[r]){const a=fromBoard(w.from.side,w.from.row);jumper(a,rail(rk,colNear(a)),'#e03131',tr('Живлення: {0} → рейка «+» {1}',pinOf(w.from.side,w.from.row).label,r==='top'?tr('вгорі'):tr('внизу')),-1);fed[r]=true;}
   jumper(target,rail(rk,colNear(target)),'#e03131',w.info,i);
  }else if(w.kind==='ground'){
   if(!fed.gnd){const a=fromBoard(w.from.side,w.from.row);jumper(a,rail('tm',colNear(a)),'#212529',tr('Земля: GND плати → рейка «−»'),-1);fed.gnd=true;}
   if(half==='bottom'&&!fed.bridge){jumper(rail('tm',COLS-1),rail('bm',COLS-1),'#212529',tr('Перемичка між рейками «−»'),-1);fed.bridge=true;}
   jumper(target,rail(half==='top'?'tm':'bm',colNear(target)),'#212529',w.info,i);
  }else jumper(fromBoard(w.from.side,w.from.row),target,w.color,w.info,i);
 });
 // Supply lines without a board wire: modules with their own 5 V (servos, strips).
 plan.placed.forEach(pl=>vm.modules[pl.module].lines.forEach((l,li)=>{
  if(l.kind!=='power'||l.note!==tr('окреме 5 В'))return;
  const ex={x:bbX+bbW+50,y:bbY+40};
  if(!fed.ext){parts.push('<rect x="'+(ex.x-28)+'" y="'+(ex.y-22)+'" width="56" height="44" rx="4" fill="#343a40" stroke="#868e96"/>','<text x="'+ex.x+'" y="'+(ex.y-8)+'" font-size="9" fill="#ffd43b" text-anchor="middle">'+esc(tr('БЖ 5 В'))+'</text>');
   jumper({x:ex.x-10,y:ex.y+12},rail('tm',COLS),'#212529',tr('Земля окремого БЖ → рейка «−» (спільна з платою)'),-1);fed.ext=true;}
  const t=toModule(pl.module,li);if(t)jumper({x:ex.x+10,y:ex.y+12},t,'#e03131',tr('Окреме живлення 5 В → {0} {1}',vm.modules[pl.module].title,l.label),-1);
 }));
 const [hi,lo]=five?['5V','3V3']:['3V3','5V'];
 if(fed.top||fed.bottom)notes.push(tr('Рейки: верхня «+» — {0}, нижня «+» — {1}; обидві «−» — GND.',fed.top?hi:'—',fed.bottom?lo:'—'));
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" font-family="system-ui,sans-serif">'
  +'<rect width="100%" height="100%" fill="#12171e"/>'+parts.join('')+wires.join('')+'</svg>';
 return {svg,notes};
}
