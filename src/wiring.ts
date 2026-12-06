import {usesPin,type Block,type Kind,type Project} from './core';
import {isPeripheral,peripheralPins,peripherals,type PeripheralKind} from './peripherals';
import {isSensor} from './sensors';
import {spiPins,usesSpi} from './spiBus';
import {tftPins} from './tftDisplays';
import {isI2cModel} from './i2cCatalog';
import {boards,type BoardId} from './boards';

/**
 * Wiring diagram generated from the project: the board with every pin the scheme uses on the left,
 * a card per module on the right (its pins, supply, note) and a coloured wire from each board pin
 * to the module pin. Rendered as a standalone SVG (light background, prints well) that the
 * hardware tab shows and exports to SVG, PNG and PDF.
 */
export type WireKind='out'|'in'|'analog'|'bus';
export type CardLine={label:string;pin:number;kind:WireKind};
export type Card={title:string;id?:string;lines:CardLine[];power:string;note?:string};
export type WiringModel={board:string;voltage:number;cards:Card[];pins:number[]};

const ESP8266_D:Record<number,string>={16:'D0',5:'D1',4:'D2',0:'D3',2:'D4',14:'D5',12:'D6',13:'D7',15:'D8',3:'RX',1:'TX',17:'A0'};
/** The name printed next to the pin on the board's silkscreen. */
export function pinName(board:BoardId,pin:number):string{
 const b=boards[board];
 if(board==='attiny85')return 'PB'+pin;
 if(b.platform==='atmelavr'){const a=board==='megaatmega2560'?54:14;return pin>=a?'A'+(pin-a):'D'+pin;}
 if(board==='nodemcuv2'||board==='d1_mini')return ESP8266_D[pin]?ESP8266_D[pin]+(pin===17?'':' (GPIO'+pin+')'):'GPIO'+pin;
 if(b.platform==='raspberrypi')return 'GP'+pin+(pin>=26&&pin<=28?' / A'+(pin-26):'');
 return 'GPIO'+pin;
}

const supply=(v:number)=>(v===3.3?'3,3':String(v))+' В';
/** Module supply: most run from the board's logic voltage; some need their own source. */
function powerOf(kind:string,board:number):string{
 switch(kind){
  case 'rfid':return '3,3 В (не 5 В!), GND';
  case 'keypad':return 'живлення не потрібне (пасивна матриця)';
  case 'servo':return '5 В від окремого джерела, GND спільний з платою';
  case 'ws2812':return '5 В від окремого джерела (до 60 мА на піксель), GND спільний';
  case 'stepper':return 'логіка драйвера — '+supply(board)+'; двигун — від джерела драйвера';
  case 'uln2003':return '5 В для двигуна, GND спільний';
  case 'hcsr04':return '5 В, GND'+(board<5?'; ECHO через дільник 1 кОм / 2 кОм':'');
  case 'dfplayer':return '3,3–5 В, GND; динамік на SPK1/SPK2';
  case 'output':return 'навантаження понад 20 мА — через транзистор або модуль реле';
  case 'pwm':return 'світлодіод через резистор; двигун, нагрівач — через MOSFET';
  case 'input':return 'кнопка до '+supply(board)+', стягувальний резистор 10 кОм на GND';
  case 'adc':return 'не більше '+supply(board)+' на вході';
  default:return supply(board)+', GND';
 }
}
const roleKind=(mode:'in'|'out'|'adc'):WireKind=>mode==='adc'?'analog':mode==='in'?'in':'out';

export function wiringModel(p:Project,board:BoardId,label:(k:Kind)=>string):WiringModel{
 const b=boards[board],cards:Card[]=[];
 const blockKind=(x:Block):WireKind=>x.kind==='adc'?'analog':x.kind==='input'||isSensor(x.kind)?'in':'out';
 for(const x of p.blocks){
  if(isPeripheral(x.kind)){
   const d=peripherals[x.kind as PeripheralKind];
   cards.push({title:d.label,id:x.id,lines:peripheralPins(x as Block&{kind:PeripheralKind}).map(({role,pin})=>({label:role.label,pin,kind:roleKind(role.mode)})),power:powerOf(x.kind,b.voltage),...(d.spi?{note:'Також SPI: SCK, MOSI, MISO — див. картку «Шина SPI».'}:{})});
  }else if(usesPin(x.kind)){
   const sensor=isSensor(x.kind);
   cards.push({title:label(x.kind),id:x.id,lines:[{label:sensor?'DATA':x.kind==='adc'?'SIG':x.kind==='input'?'IN':'OUT',pin:x.pin,kind:blockKind(x)}],power:powerOf(x.kind,b.voltage),...(sensor?{note:x.kind==='ds18b20Temp'?'4,7 кОм від DATA до живлення.':'10 кОм від DATA до живлення (на модулях уже є).'}:{})});
  }
 }
 // Several sensor blocks on one pin (DHT temperature + humidity) are one physical sensor.
 const merged:Card[]=[];
 for(const c of cards){
  const twin=merged.find(m=>m.lines.length===1&&c.lines.length===1&&m.lines[0].pin===c.lines[0].pin&&m.lines[0].label==='DATA'&&c.lines[0].label==='DATA');
  if(twin){twin.title+=' + '+c.title;continue;}
  merged.push(c);
 }
 for(const d of p.displays??[])merged.push({title:d.model+' TFT',lines:tftPins(d).map(({role,pin})=>({label:role.toUpperCase(),pin,kind:'out' as const})),power:supply(b.voltage)+', підсвітка LED — '+supply(b.voltage),note:'Також SPI: SCK, MOSI (SDA), MISO — див. картку «Шина SPI».'});
 if(p.i2c){
  const names=p.i2c.devices.map(d=>(isI2cModel(d.model)?d.model:'I²C')+' 0x'+d.address.toString(16)).join(', ');
  merged.push({title:'Шина I²C',lines:[{label:'SDA',pin:p.i2c.bus.sda,kind:'bus'},{label:'SCL',pin:p.i2c.bus.scl,kind:'bus'}],power:supply(b.voltage)+', GND; підтяжки 4,7 кОм (на модулях зазвичай є)',note:names?'Модулі паралельно на шині: '+names+'.':undefined});
 }
 const spi=spiPins[board];
 if(spi&&usesSpi(p))merged.push({title:'Шина SPI',lines:[{label:'SCK',pin:spi.sck,kind:'bus'},{label:'MOSI',pin:spi.mosi,kind:'bus'},{label:'MISO',pin:spi.miso,kind:'bus'}],power:'спільна для всіх SPI-модулів; кожен має свій CS'});
 const pins=[...new Set(merged.flatMap(c=>c.lines.map(l=>l.pin)))].sort((a,c)=>a-c);
 return {board:b.name,voltage:b.voltage,cards:merged,pins};
}

const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
export const WIRE_COLORS:Record<WireKind,string>={out:'#d9480f',in:'#1971c2',analog:'#2f9e44',bus:'#7048e8'};
const PIN_H=22,CARD_W=330,LINE_H=18,BOARD_W=210;

/** Standalone SVG of the diagram; text is escaped, fonts are generic so it prints anywhere. */
export function wiringSvg(m:WiringModel,board:BoardId,title=''):string{
 const top=70,boardH=Math.max(120,m.pins.length*PIN_H+50),pinY=new Map(m.pins.map((p,i)=>[p,top+40+i*PIN_H]));
 const cardX=BOARD_W+260;let y=top;const parts:string[]=[],wires:string[]=[];
 const cardTop:number[]=[];
 m.cards.forEach((c,ci)=>{
  const noteLines=c.note?wrap(c.note,48):[],powerLines=wrap('Підключення: '+c.power,48);
  const h=34+c.lines.length*LINE_H+(powerLines.length+noteLines.length)*15+10;
  cardTop.push(y);
  parts.push('<g><rect x="'+cardX+'" y="'+y+'" width="'+CARD_W+'" height="'+h+'" rx="8" fill="#ffffff" stroke="#868e96"/>',
   '<text x="'+(cardX+12)+'" y="'+(y+22)+'" font-weight="700" font-size="14">'+esc(c.title)+(c.id?' <tspan font-weight="400" fill="#868e96" font-size="11">'+esc(c.id.length>10?c.id.slice(0,9)+'…':c.id)+'</tspan>':'')+'</text>');
  c.lines.forEach((l,i)=>{
   const ly=y+42+i*LINE_H,color=WIRE_COLORS[l.kind],py=pinY.get(l.pin)!;
   parts.push('<circle cx="'+cardX+'" cy="'+(ly-4)+'" r="4" fill="'+color+'"/><text x="'+(cardX+12)+'" y="'+ly+'" font-size="12">'+esc(l.label)+(l.kind==='out'?' ← ':l.kind==='bus'?' ↔ ':' → ')+esc(pinName(board,l.pin))+'</text>');
   const mid=BOARD_W+60+((ci*17+i*7)%150);
   wires.push('<path d="M '+(40+BOARD_W)+' '+py+' H '+mid+' V '+(ly-4)+' H '+cardX+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round" opacity=".85"/>');
  });
  [...powerLines,...noteLines].forEach((t,i)=>parts.push('<text x="'+(cardX+12)+'" y="'+(y+42+c.lines.length*LINE_H+i*15)+'" font-size="11" fill="'+(i<powerLines.length?'#495057':'#868e96')+'">'+esc(t)+'</text>'));
  parts.push('</g>');
  y+=h+14;
 });
 const height=Math.max(top+boardH+40,y+20),width=cardX+CARD_W+30;
 const pinRows=m.pins.map(p=>{const py=pinY.get(p)!;return '<circle cx="'+(40+BOARD_W)+'" cy="'+py+'" r="5" fill="#212529"/><text x="'+(40+BOARD_W-12)+'" y="'+(py+4)+'" font-size="12" text-anchor="end" font-family="monospace">'+esc(pinName(board,p))+'</text>';}).join('');
 const legend=(['out','in','analog','bus'] as WireKind[]).map((k,i)=>'<rect x="'+(40+i*130)+'" y="'+(height-24)+'" width="14" height="4" fill="'+WIRE_COLORS[k]+'"/><text x="'+(60+i*130)+'" y="'+(height-19)+'" font-size="11">'+({out:'вихід плати',in:'вхід плати',analog:'аналоговий вхід',bus:'шина I²C / SPI'}[k])+'</text>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+(height+10)+'" viewBox="0 0 '+width+' '+(height+10)+'" font-family="Segoe UI, Roboto, Arial, sans-serif" fill="#212529">'
  +'<rect width="100%" height="100%" fill="#f8f9fa"/>'
  +'<text x="40" y="34" font-size="18" font-weight="700">'+esc(title||'Схема підключення')+'</text><text x="40" y="54" font-size="12" fill="#495057">'+esc(m.board+' · логіка '+supply(m.voltage)+' · усі GND з’єднані між собою')+'</text>'
  +'<rect x="40" y="'+top+'" width="'+BOARD_W+'" height="'+boardH+'" rx="10" fill="#1f5f8b"/><text x="56" y="'+(top+24)+'" font-size="13" font-weight="700" fill="#ffffff">'+esc(m.board.length>26?m.board.slice(0,25)+'…':m.board)+'</text>'
  +'<rect x="'+(40+BOARD_W-70)+'" y="'+(top+30)+'" width="70" height="'+(boardH-40)+'" fill="#ffffff" opacity=".92"/>'
  +pinRows+wires.join('')+parts.join('')
  +(m.cards.length?'':'<text x="'+cardX+'" y="'+(top+30)+'" font-size="13" fill="#868e96">У схемі немає блоків, що займають піни.</text>')
  +legend+'</svg>';
}
function wrap(text:string,n:number){const out:string[]=[];let line='';for(const w of text.split(' ')){if((line+' '+w).trim().length>n&&line){out.push(line);line=w;}else line=(line+' '+w).trim();}if(line)out.push(line);return out;}

/**
 * Single-page PDF (A4 width, portrait, taller if needed; A4 landscape for a wide drawing) holding
 * one JPEG image — no PDF library. px*: the JPEG's pixel size; size*: the drawing size in points
 * before fitting the page width.
 */
export function jpegPdf(jpeg:Uint8Array,pxW:number,pxH:number,sizeW=pxW,sizeH=pxH,landscape=false):Uint8Array{
 const pageW=landscape?841.89:595.28,scale=Math.min(1,(pageW-40)/sizeW),w=sizeW*scale,h=sizeH*scale,pageH=Math.max(landscape?595.28:841.89,h+40);
 const enc=new TextEncoder(),chunks:Uint8Array[]=[],offsets:number[]=[];let length=0;
 const push=(b:Uint8Array|string)=>{const u=typeof b==='string'?enc.encode(b):b;chunks.push(u);length+=u.length;};
 const obj=(n:number,body:string,stream?:Uint8Array)=>{offsets[n]=length;push(n+' 0 obj\n'+body);if(stream){push('\nstream\n');push(stream);push('\nendstream');}push('\nendobj\n');};
 const content=enc.encode('q '+w.toFixed(2)+' 0 0 '+h.toFixed(2)+' 20 '+(pageH-20-h).toFixed(2)+' cm /Im0 Do Q');
 push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pageW+' '+pageH.toFixed(2)+'] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
 obj(4,'<< /Type /XObject /Subtype /Image /Width '+pxW+' /Height '+pxH+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>',jpeg);
 obj(5,'<< /Length '+content.length+' >>',content);
 const xref=length;
 push('xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 const out=new Uint8Array(length);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}
 return out;
}
