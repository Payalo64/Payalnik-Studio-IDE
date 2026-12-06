import type {Kind,Project} from './core';
import {boards,isLcdwiki,validateBoard,type BoardId} from './boards';
import {pinName,wiringModel,WIRE_COLORS,type WireKind} from './wiring';
import {electricalIssues} from './electrical';
import {localize} from './messages';
import {tr} from './i18n';

/**
 * «Вид плати»: the board seen from above with its real header order, the modules beside it, a wire
 * from every used pin to its module pin plus each module's supply and ground, and a «!» on pins and
 * modules that need attention (electrical check, boot/USB pins). Drawn as SVG like the wiring
 * diagram; every wire carries a description the panel shows when it is clicked.
 */
export type HeaderPin={label:string;gpio?:number;power?:'3V3'|'5V'|'GND'|'VIN'|'VBUS'|'VCC'};
export type BoardLayout={title:string;chip:string;width:number;left:HeaderPin[];right:HeaderPin[];usb:'top'|'bottom';note?:string};

const g=(gpio:number,label=String(gpio)):HeaderPin=>({label,gpio});
const pw=(power:NonNullable<HeaderPin['power']>,label:string=power):HeaderPin=>({label,power});
const nc=(label:string):HeaderPin=>({label});
const nano:Omit<BoardLayout,'title'>={chip:'ATmega328P',width:180,usb:'top',
 left:[g(13,'D13'),pw('3V3'),nc('REF'),g(14,'A0'),g(15,'A1'),g(16,'A2'),g(17,'A3'),g(18,'A4'),g(19,'A5'),g(20,'A6'),g(21,'A7'),pw('5V'),nc('RST'),pw('GND'),pw('VIN')],
 right:[g(12,'D12'),g(11,'D11'),g(10,'D10'),g(9,'D9'),g(8,'D8'),g(7,'D7'),g(6,'D6'),g(5,'D5'),g(4,'D4'),g(3,'D3'),g(2,'D2'),pw('GND'),nc('RST'),g(0,'RX0'),g(1,'TX1')]};
const pico:Omit<BoardLayout,'title'>={chip:'RP2040',width:210,usb:'top',
 left:[g(0,'GP0'),g(1,'GP1'),pw('GND'),g(2,'GP2'),g(3,'GP3'),g(4,'GP4'),g(5,'GP5'),pw('GND'),g(6,'GP6'),g(7,'GP7'),g(8,'GP8'),g(9,'GP9'),pw('GND'),g(10,'GP10'),g(11,'GP11'),g(12,'GP12'),g(13,'GP13'),pw('GND'),g(14,'GP14'),g(15,'GP15')],
 right:[pw('VBUS'),nc('VSYS'),pw('GND'),nc('3V3_EN'),pw('3V3','3V3 OUT'),nc('ADC_VREF'),g(28,'GP28'),pw('GND','AGND'),g(27,'GP27'),g(26,'GP26'),nc('RUN'),g(22,'GP22'),pw('GND'),g(21,'GP21'),g(20,'GP20'),g(19,'GP19'),g(18,'GP18'),pw('GND'),g(17,'GP17'),g(16,'GP16')]};

/** Header order as printed on the board (top view); boards without a known layout get a generic one. */
export function boardLayout(id:BoardId):BoardLayout{
 const name=boards[id].name;
 switch(id){
  case 'esp32dev':return {title:'ESP32 DevKit (30 pin)',chip:'ESP-WROOM-32',width:240,usb:'bottom',
   left:[nc('EN'),g(36,'VP'),g(39,'VN'),g(34,'D34'),g(35,'D35'),g(32,'D32'),g(33,'D33'),g(25,'D25'),g(26,'D26'),g(27,'D27'),g(14,'D14'),g(12,'D12'),g(13,'D13'),pw('GND'),pw('VIN')],
   right:[g(23,'D23'),g(22,'D22'),g(1,'TX0'),g(3,'RX0'),g(21,'D21'),g(19,'D19'),g(18,'D18'),g(5,'D5'),g(17,'TX2'),g(16,'RX2'),g(4,'D4'),g(2,'D2'),g(15,'D15'),pw('GND'),pw('3V3')]};
  case 'uno':return {title:'Arduino Uno R3',chip:'ATmega328P',width:260,usb:'top',note:tr('Плату показано повернутою: живлення й аналогові входи ліворуч, цифрові піни праворуч.'),
   left:[nc('IOREF'),nc('RESET'),pw('3V3'),pw('5V'),pw('GND'),pw('GND'),pw('VIN'),g(14,'A0'),g(15,'A1'),g(16,'A2'),g(17,'A3'),g(18,'A4'),g(19,'A5')],
   right:[nc('SCL'),nc('SDA'),nc('AREF'),pw('GND'),g(13,'D13'),g(12,'D12'),g(11,'D11'),g(10,'D10'),g(9,'D9'),g(8,'D8'),g(7,'D7'),g(6,'D6'),g(5,'D5'),g(4,'D4'),g(3,'D3'),g(2,'D2'),g(1,'TX1'),g(0,'RX0')]};
  case 'nanoatmega328':case 'nanoatmega328new':case 'nanoatmega168':return {title:'Arduino Nano',...nano,chip:id==='nanoatmega168'?'ATmega168':'ATmega328P'};
  case 'lgt8f328p':return {title:'LGT8F328P Nano',...nano,chip:'LGT8F328P'};
  case 'rpipico':case 'rpipico2w':return {title:id==='rpipico'?'Raspberry Pi Pico':'Raspberry Pi Pico 2 W',...pico,chip:id==='rpipico'?'RP2040':'RP2350'};
  case 'nodemcuv2':return {title:'NodeMCU v2',chip:'ESP-12E',width:220,usb:'bottom',
   left:[g(17,'A0'),nc('RSV'),nc('RSV'),nc('SD3'),nc('SD2'),nc('SD1'),nc('CMD'),nc('SD0'),nc('CLK'),pw('GND'),pw('3V3'),nc('EN'),nc('RST'),pw('GND'),pw('VIN')],
   right:[g(16,'D0'),g(5,'D1'),g(4,'D2'),g(0,'D3'),g(2,'D4'),pw('3V3'),pw('GND'),g(14,'D5'),g(12,'D6'),g(13,'D7'),g(15,'D8'),g(3,'RX'),g(1,'TX'),pw('GND'),pw('3V3')]};
  case 'd1_mini':return {title:'Wemos D1 mini',chip:'ESP-12F',width:190,usb:'bottom',
   left:[nc('RST'),g(17,'A0'),g(16,'D0'),g(14,'D5'),g(12,'D6'),g(13,'D7'),g(15,'D8'),pw('3V3')],
   right:[g(1,'TX'),g(3,'RX'),g(5,'D1'),g(4,'D2'),g(0,'D3'),g(2,'D4'),pw('GND','G'),pw('5V')]};
  case 'esp32-c3-supermini':return {title:'ESP32-C3 SuperMini',chip:'ESP32-C3',width:180,usb:'top',
   left:[pw('5V'),pw('GND','G'),pw('3V3','3.3'),g(4),g(3),g(2),g(1),g(0)],
   right:[g(5),g(6),g(7),g(8),g(9),g(10),g(20,'20 RX'),g(21,'21 TX')]};
  case 'attiny85':return {title:'ATtiny85 (DIP-8)',chip:'ATtiny85',width:180,usb:'top',note:tr('Мікросхема зверху: ключ (виїмка) вгорі, пін 1 — ліворуч угорі.'),
   left:[nc('PB5 RST'),g(3,'PB3'),g(4,'PB4'),pw('GND')],right:[pw('VCC'),g(2,'PB2'),g(1,'PB1'),g(0,'PB0')]};
  case 'esp01_1m':return {title:'ESP-01 / ESP-01S',chip:'ESP8266',width:190,usb:'top',note:tr('Модуль антеною вгору, піни знизу; ESP-01 не має USB — живлення 3,3 В від окремого стабілізатора.'),
   left:[pw('GND'),g(2,'GPIO2'),g(0,'GPIO0'),g(3,'RX')],right:[g(1,'TX'),nc('EN'),nc('RST'),pw('3V3')]};
 }
 // Generic: used and free GPIOs split over two headers, with supply pins at the ends.
 const b=boards[id],v5=b.voltage===5;
 const half=Math.ceil(b.gpio.length/2),label=(p:number)=>pinName(id,p).replace(/ \(GPIO\d+\)$/,'');
 return {title:name,chip:isLcdwiki(id)?'ESP32-32E':id.startsWith('esp32')?'ESP32':'MCU',width:230,usb:'bottom',note:tr('Порядок пінів умовний: звіряйте з написами на платі.'),
  left:[pw(v5?'5V':'3V3'),...b.gpio.slice(0,half).map(p=>g(p,label(p))),pw('GND')],
  right:[pw('5V','5V / VIN'),...b.gpio.slice(half).map(p=>g(p,label(p))),pw('GND')]};
}

export type BoardWire={from:{side:'left'|'right';row:number};module:number;line:number;color:string;kind:WireKind|'power'|'ground';info:string};
export type BoardModule={title:string;id?:string;side:'left'|'right';lines:{label:string;kind:WireKind|'power'|'ground';note?:string}[];power:string;badge?:string};
export type BoardBadge={side:'left'|'right';row:number;message:string;level:'error'|'warning'};
export type BoardViewModel={layout:BoardLayout;modules:BoardModule[];wires:BoardWire[];badges:BoardBadge[];notes:string[]};

/** Modules fed from 5 V whatever the board's logic voltage; servos and strips from their own 5 V. */
const FIVE_V:Kind[]=['hcsr04','uln2003','max7219','dfplayer'] as Kind[];
const OWN_5V:Kind[]=['servo','ws2812'] as Kind[];

export function boardViewModel(p:Project,board:BoardId,label:(k:Kind)=>string):BoardViewModel{
 const layout=boardLayout(board),m=wiringModel(p,board,label),v=boards[board].voltage;
 const where=new Map<number,{side:'left'|'right';row:number}>();
 layout.left.forEach((h,row)=>{if(h.gpio!==undefined)where.set(h.gpio,{side:'left',row});});
 layout.right.forEach((h,row)=>{if(h.gpio!==undefined&&!where.has(h.gpio))where.set(h.gpio,{side:'right',row});});
 const powerPin=(want:'logic'|'5v'|'gnd',side:'left'|'right')=>{
  const ok=(h:HeaderPin)=>want==='gnd'?h.power==='GND':want==='5v'?h.power==='5V'||h.power==='VIN'||h.power==='VBUS'||v===5&&h.power==='VCC':v===5?h.power==='5V'||h.power==='VCC':h.power==='3V3';
  const find=(s:'left'|'right')=>{const list=s==='left'?layout.left:layout.right,row=list.findIndex(ok);return row<0?null:{side:s,row};};
  return find(side)??find(side==='left'?'right':'left');
 };
 const kindOf=(id?:string)=>id?p.blocks.find(b=>b.id===id)?.kind:undefined;
 const modules:BoardModule[]=[],wires:BoardWire[]=[];
 const pinInfo=(pin:number)=>pinName(board,pin);
 // LCDWiki boards carry an RGB LED on IO22 / IO16 / IO17: an output there needs no module and no wire.
 const onboard:Record<number,string>=isLcdwiki(board)?{22:tr('червоний'),16:tr('зелений'),17:tr('синій')}:{};
 const notes:string[]=[];
 for(const c of m.cards){
  if(c.lines.length===1&&c.lines[0].kind==='out'&&onboard[c.lines[0].pin]){
   notes.push(tr('{0}: GPIO {1} — вбудований RGB-світлодіод плати ({2}, світиться при LOW), дроти не потрібні.',c.title,c.lines[0].pin,onboard[c.lines[0].pin]));
   continue;
  }
  const pins=c.lines.map(l=>where.get(l.pin)).filter(Boolean) as {side:'left'|'right'}[];
  const side=pins.filter(x=>x.side==='left').length>pins.length/2?'left':'right';
  const kind=kindOf(c.id),own=kind&&OWN_5V.includes(kind),five=kind&&FIVE_V.includes(kind)||v===5;
  const mi=modules.length,lines:BoardModule['lines']=c.lines.map(l=>({label:l.label,kind:l.kind}));
  c.lines.forEach((l,li)=>{
   const at=where.get(l.pin);if(!at)return;
   const dir=l.kind==='out'?tr('плата → модуль'):l.kind==='bus'?tr('шина в обидва боки'):tr('модуль → плата');
   wires.push({from:at,module:mi,line:li,color:WIRE_COLORS[l.kind],kind:l.kind,info:tr('{0} → {1} {2} · {3}',pinInfo(l.pin),c.title,l.label,dir)});
  });
  const vcc=own?null:powerPin(five?'5v':'logic',side),gnd=powerPin('gnd',side);
  lines.push({label:'VCC',kind:'power',note:own?tr('окреме 5 В'):undefined},{label:'GND',kind:'ground'});
  if(vcc){const h=(vcc.side==='left'?layout.left:layout.right)[vcc.row];wires.push({from:vcc,module:mi,line:lines.length-2,color:'#e03131',kind:'power',info:tr('Живлення: {0} → {1} VCC',h.label,c.title)});}
  if(gnd)wires.push({from:gnd,module:mi,line:lines.length-1,color:'#adb5bd',kind:'ground',info:tr('Земля: GND → {0} GND',c.title)});
  modules.push({title:c.title,id:c.id,side,lines,power:c.power});
 }
 // Badges: electrical issues on their pins (or the module), boot/USB pins from the board check.
 const badges:BoardBadge[]=[];
 const mark=(pin:number,message:string,level:'error'|'warning')=>{const at=where.get(pin);if(!at)return false;const old=badges.find(b=>b.side===at.side&&b.row===at.row);if(old){old.message+='\n'+message;if(level==='error')old.level='error';}else badges.push({...at,message,level});return true;};
 let electrical:ReturnType<typeof electricalIssues>=[];
 try{electrical=electricalIssues(p,board);}catch{/* a broken project shows its errors in «Перевірити» */}
 for(const e of electrical){
  const placed=e.pins.map(pin=>mark(pin,e.message,e.level)).some(Boolean);
  if(!placed)notes.push(e.message);
  const mod=e.blockId?modules.findIndex(x=>x.id===e.blockId):-1;
  if(mod>=0)modules[mod].badge=(modules[mod].badge?modules[mod].badge+'\n':'')+e.message;
 }
 let warnings:string[]=[];
 try{warnings=validateBoard(p,board);}catch{/* idem */}
 for(const w of warnings){const pin=/^GPIO (\d+):/.exec(w);if(pin&&!onboard[Number(pin[1])])mark(Number(pin[1]),localize(w),'warning');}
 return {layout,modules,wires,badges,notes};
}

const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
const PITCH=26,MOD_W=190,MOD_LINE=20,GAP=40,CH=9;

/** The board view as SVG (dark, like a bench mat); `selected` highlights one wire. */
/** Where everything sits in the board view, shared by the SVG and the 3D bench. */
export function boardGeometry(vm:BoardViewModel){
 const L=vm.layout,rows=Math.max(L.left.length,L.right.length);
 const leftMods=vm.modules.map((m,i)=>({m,i})).filter(x=>x.m.side==='left'),rightMods=vm.modules.map((m,i)=>({m,i})).filter(x=>x.m.side==='right');
 // Channels: every wire gets its own vertical lane between the header and the modules.
 const laneCount={left:vm.wires.filter(w=>vm.modules[w.module].side==='left').length,right:vm.wires.filter(w=>vm.modules[w.module].side==='right').length};
 const leftW=leftMods.length?MOD_W+GAP+laneCount.left*CH+30:40,rightW=rightMods.length?MOD_W+GAP+laneCount.right*CH+30:40;
 // Labels sit beside the pads inside the board; the chip takes what is left between them.
 const inset=(list:HeaderPin[])=>28+Math.max(0,...list.map(h=>h.label.length))*6.6;
 const inL=inset(L.left),inR=inset(L.right);
 const top=L.note?122:104,boardX=leftW+30,boardH=rows*PITCH+120,boardW=Math.max(L.width,Math.ceil(inL+inR+64));
 const pinY=(row:number)=>top+70+row*PITCH,pinX=(side:'left'|'right')=>side==='left'?boardX+14:boardX+boardW-14;
 const modH=(m:BoardModule)=>40+m.lines.length*MOD_LINE;
 const place=(list:{m:BoardModule;i:number}[])=>{let y=top;const pos=new Map<number,number>();for(const x of list){pos.set(x.i,y);y+=modH(x.m)+18;}return {pos,end:y};};
 const lp=place(leftMods),rp=place(rightMods);
 const width=Math.max(boardX+boardW+30+rightW,640),height=Math.max(top+boardH+40,lp.end,rp.end)+50;
 const modX=(side:'left'|'right')=>side==='left'?20:boardX+boardW+30+rightW-MOD_W-20;
 const modPinY=(mi:number,line:number)=>((vm.modules[mi].side==='left'?lp.pos:rp.pos).get(mi)??top)+40+line*MOD_LINE-5;
 const usbY=L.usb==='top'?top-6:top+boardH-14;
 const chipY=top+(L.usb==='top'?40:20),chipH=Math.min(150,boardH/3);
 const modY=(mi:number)=>(vm.modules[mi].side==='left'?lp.pos:rp.pos).get(mi)??top;
 return {L,rows,top,boardX,boardW,boardH,inL,inR,width,height,lp,rp,pinX,pinY,modX,modY,modH,modPinY,usbY,chipY,chipH};
}
/** Boxes for the 3D bench: board, chip, USB socket, header pins and module bodies, in SVG pixels. */
export function benchBoxes(vm:BoardViewModel){
 const G=boardGeometry(vm);
 const pins=[...G.L.left.map((_,row)=>({x:G.pinX('left'),y:G.pinY(row)})),...G.L.right.map((_,row)=>({x:G.pinX('right'),y:G.pinY(row)}))];
 return {width:G.width,height:G.height,
  board:{x:G.boardX,y:G.top,w:G.boardW,h:G.boardH},
  chip:{x:G.boardX+G.inL,y:G.chipY,w:G.boardW-G.inL-G.inR,h:G.chipH,label:G.L.chip},
  usb:{x:G.boardX+G.boardW/2-26,y:G.usbY,w:52,h:20},
  pins,
  modules:vm.modules.map((m,i)=>({x:G.modX(m.side),y:G.modY(i),w:MOD_W,h:G.modH(m),title:m.title}))};
}

/** `mat:false` leaves the background out (the 3D bench lays the drawing over its own mat). */
export function boardViewSvg(vm:BoardViewModel,selected=-1,mat=true):string{
 const {L,top,boardX,boardW,boardH,inL,inR,width,height,lp,rp,pinX,pinY,modX,modH,modPinY,usbY,chipY,chipH}=boardGeometry(vm);
 const parts:string[]=[];
 // Mat with dots
 parts.push('<defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.1" fill="#2b3440"/></pattern></defs>',
  mat?'<rect width="100%" height="100%" fill="#12171e"/><rect width="100%" height="100%" fill="url(#dots)"/>':'');
 // Board
 parts.push('<g><rect x="'+boardX+'" y="'+top+'" width="'+boardW+'" height="'+boardH+'" rx="12" fill="#1c3f78" stroke="#0c2347" stroke-width="2"/>',
  '<rect x="'+(boardX+boardW/2-26)+'" y="'+usbY+'" width="52" height="20" rx="3" fill="#ced4da" stroke="#868e96"/>',
  // The chip sits between the two label columns, which stay readable.
  '<rect x="'+(boardX+inL)+'" y="'+chipY+'" width="'+(boardW-inL-inR)+'" height="'+chipH+'" rx="4" fill="#dee2e6" stroke="#adb5bd"/>',
  '<text x="'+(boardX+inL+(boardW-inL-inR)/2)+'" y="'+(chipY+chipH/2+4)+'" text-anchor="middle" font-size="'+(boardW-inL-inR<90?10:12)+'" font-weight="700" fill="#495057">'+esc(L.chip)+'</text>',
  '<text x="'+(boardX+boardW/2)+'" y="'+(top+boardH-(L.usb==='top'?16:30))+'" text-anchor="middle" font-size="11" fill="#e9ecef">'+esc(L.title)+'</text>');
 const header=(list:HeaderPin[],side:'left'|'right')=>list.forEach((h,row)=>{
  const x=pinX(side),y=pinY(row),fill=h.power==='GND'?'#212529':h.power?'#c92a2a':h.gpio!==undefined?'#e9ecef':'#495057';
  parts.push('<rect x="'+(x-7)+'" y="'+(y-7)+'" width="14" height="14" rx="2" fill="#f2c94c"/><circle cx="'+x+'" cy="'+y+'" r="4" fill="'+fill+'"/>',
   '<text x="'+(side==='left'?x+12:x-12)+'" y="'+(y+4)+'" font-size="10" font-family="monospace" fill="#f8f9fa" text-anchor="'+(side==='left'?'start':'end')+'">'+esc(h.label)+'</text>');
 });
 header(L.left,'left');header(L.right,'right');
 parts.push('</g>');
 // Wires (drawn under the modules, over the board edge)
 const lane={left:0,right:0};
 const drawn=vm.wires.map((w,wi)=>{
  const side=vm.modules[w.module].side,x0=pinX(w.from.side),y0=pinY(w.from.row);
  const mx=side==='left'?modX('left')+MOD_W:modX('right'),my=modPinY(w.module,w.line);
  const n=lane[side]++,cx=side==='left'?boardX-20-n*CH:boardX+boardW+20+n*CH;
  // A pin on the far header first goes round the board's top or bottom edge.
  // A pin on the far header first steps out of its own edge, then goes round the board's top or bottom.
  const far=w.from.side!==side,edgeY=y0<top+boardH/2?top-14-n*3:top+boardH+14+n*3;
  const xOut=w.from.side==='left'?boardX-8-n*3:boardX+boardW+8+n*3;
  const path=far?'M '+x0+' '+y0+' H '+xOut+' V '+edgeY+' H '+cx+' V '+my+' H '+mx:'M '+x0+' '+y0+' H '+cx+' V '+my+' H '+mx;
  const sel=wi===selected,dim=selected>=0&&!sel;
  return '<g class="bv-wire" data-wire="'+wi+'"><title>'+esc(w.info)+'</title><path d="'+path+'" fill="none" stroke="transparent" stroke-width="12"/>'
   +'<path d="'+path+'" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="'+(sel?7:5)+'" stroke-linejoin="round"/>'
   +'<path d="'+path+'" fill="none" stroke="'+w.color+'" stroke-width="'+(sel?4:2.5)+'" stroke-linejoin="round" opacity="'+(dim?.25:1)+'"/></g>';
 });
 parts.push(...drawn);
 // Modules
 vm.modules.forEach((m,mi)=>{
  const x=modX(m.side),y=(m.side==='left'?lp.pos:rp.pos).get(mi)!,h=modH(m),pinSide=m.side==='left'?x+MOD_W:x;
  parts.push('<g><rect x="'+x+'" y="'+y+'" width="'+MOD_W+'" height="'+h+'" rx="8" fill="#2b2f36" stroke="#495057"/>',
   '<text x="'+(x+12)+'" y="'+(y+22)+'" font-size="12" font-weight="700" fill="#f8f9fa">'+esc(m.title.length>26?m.title.slice(0,25)+'…':m.title)+'<title>'+esc(m.title+' · '+m.power)+'</title></text>');
  m.lines.forEach((l,li)=>{
   const ly=y+40+li*MOD_LINE-5,color=l.kind==='power'?'#e03131':l.kind==='ground'?'#adb5bd':WIRE_COLORS[l.kind];
   parts.push('<circle cx="'+pinSide+'" cy="'+ly+'" r="4.5" fill="'+color+'" stroke="#12171e"/>',
    '<text x="'+(m.side==='left'?pinSide-10:pinSide+10)+'" y="'+(ly+4)+'" font-size="11" font-family="monospace" fill="#dee2e6" text-anchor="'+(m.side==='left'?'end':'start')+'">'+esc(l.label+(l.note?' ('+l.note+')':''))+'</text>');
  });
  if(m.badge)parts.push(badge(m.side==='left'?x+MOD_W-14:x+MOD_W-14,y+14,m.badge,'warning'));
  parts.push('</g>');
 });
 for(const b of vm.badges)parts.push(badge(b.side==='left'?pinX('left')-22:pinX('right')+22,pinY(b.row),b.message,b.level));
 const head='<text x="20" y="30" font-size="17" font-weight="700" fill="#f8f9fa">'+esc(L.title)+'</text>'
  +'<text x="20" y="50" font-size="11" fill="#adb5bd">'+esc(tr('Вид згори · червоний — живлення, сірий — GND · клацніть дріт, щоб прочитати, куди він іде'))+'</text>'
  +(L.note?'<text x="20" y="68" font-size="11" fill="#adb5bd">'+esc(L.note)+'</text>':'');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" font-family="Segoe UI, Roboto, Arial, sans-serif">'+parts.join('')+head+'</svg>';
}
function badge(x:number,y:number,message:string,level:'error'|'warning'){
 return '<g class="bv-badge"><title>'+esc(message)+'</title><circle cx="'+x+'" cy="'+y+'" r="9" fill="'+(level==='error'?'#fa5252':'#fcc419')+'" stroke="#12171e" stroke-width="2"/><text x="'+x+'" y="'+(y+4)+'" text-anchor="middle" font-size="12" font-weight="900" fill="#12171e">!</text></g>';
}

/** A net: a board pin or supply and every module pin on it. */
export type Net={name:string;nodes:{ref:string;pin:string;name:string}[]};
/**
 * Nets of the board view for PCB tools: the board is U1 (pins L1… / R1… by header position, named
 * as printed), modules are M1…; one net per signal pin, plus one per supply pin and GND.
 */
export function boardNets(vm:BoardViewModel):Net[]{
 const nets=new Map<string,Net>();
 const header=(side:'left'|'right',row:number)=>(side==='left'?vm.layout.left:vm.layout.right)[row];
 for(const w of vm.wires){
  const h=header(w.from.side,w.from.row),m=vm.modules[w.module],line=m.lines[w.line];
  const name=w.kind==='ground'?'GND':w.kind==='power'?(h.power==='3V3'?'+3V3':'+5V'):h.gpio!==undefined?'GPIO'+h.gpio:h.label;
  const net=nets.get(name)??{name,nodes:[]};
  const boardNode={ref:'U1',pin:(w.from.side==='left'?'L':'R')+(w.from.row+1),name:h.label};
  if(!net.nodes.some(n=>n.ref==='U1'&&(w.kind==='ground'||w.kind==='power'?true:n.pin===boardNode.pin)))net.nodes.push(boardNode);
  net.nodes.push({ref:'M'+(w.module+1),pin:String(w.line+1),name:line.label});
  nets.set(name,net);
 }
 return [...nets.values()];
}
const q=(s:string)=>'"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
/** KiCad netlist (s-expression, version E) — for «Import Netlist» in the PCB editor or as a reference. */
export function kicadNetlist(vm:BoardViewModel,source='payalnik'):string{
 const comps=['    (comp (ref "U1") (value '+q(vm.layout.title)+') (libsource (lib "payalnik") (part "board") (description '+q(vm.layout.chip)+')))',
  ...vm.modules.map((m,i)=>'    (comp (ref "M'+(i+1)+'") (value '+q(m.title)+') (libsource (lib "payalnik") (part "module") (description '+q(m.power)+')))')];
 const nets=boardNets(vm).map((n,i)=>'    (net (code "'+(i+1)+'") (name '+q('/'+n.name)+')\n'+n.nodes.map(x=>'      (node (ref '+q(x.ref)+') (pin '+q(x.pin)+') (pinfunction '+q(x.name)+'))').join('\n')+')');
 return '(export (version "E")\n  (design (source '+q(source)+') (tool "Payalnik Studio IDE"))\n  (components\n'+comps.join('\n')+')\n  (nets\n'+nets.join('\n')+'))\n';
}
/** The same connections as a table (CSV, «;» separated so Excel in Ukrainian opens it as columns). */
export function connectionsCsv(vm:BoardViewModel):string{
 const cell=(s:string)=>/[;"\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
 const rows=[['Net','Board pin','Module','Module pin'].join(';')];
 for(const n of boardNets(vm)){
  const boardPins=n.nodes.filter(x=>x.ref==='U1').map(x=>x.name).join(' / ');
  for(const x of n.nodes.filter(x=>x.ref!=='U1'))rows.push([n.name,boardPins,vm.modules[Number(x.ref.slice(1))-1].title,x.name].map(cell).join(';'));
 }
 return rows.join('\r\n')+'\r\n';
}
