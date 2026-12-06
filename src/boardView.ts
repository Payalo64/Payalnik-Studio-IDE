import type {Kind,Project} from './core';
import {boards,isLcdwiki,validateBoard,type BoardId} from './boards';
import {pinName,wiringModel,WIRE_COLORS,type WireKind} from './wiring';
import {electricalIssues} from './electrical';
import {localize} from './messages';
import {tr} from './i18n';
import {moduleArt,drawArt,artBody} from './moduleArt';
import {displayOf} from './i2cCatalog';

/**
 * «Вид плати»: the board seen from above with its real header order, the modules beside it, a wire
 * from every used pin to its module pin plus each module's supply and ground, and a «!» on pins and
 * modules that need attention (electrical check, boot/USB pins). Drawn as SVG like the wiring
 * diagram; every wire carries a description the panel shows when it is clicked.
 */
export type HeaderPin={label:string;gpio?:number;power?:'3V3'|'5V'|'GND'|'VIN'|'VBUS'|'VCC';heading?:boolean};
export type BoardLayout={title:string;chip:string;width:number;left:HeaderPin[];right:HeaderPin[];usb:'top'|'bottom';note?:string;
 /** Drawn from the back (display boards: the connectors are there), with the module at the far end from USB. */
 back?:boolean};
/** How the board looks: PCB colour, what sits in the middle (a shielded module with its antenna, a bare chip, a DIP chip, a display), the USB socket and the buttons. */
export type BoardLook={pcb:string;mcu:'shield'|'qfn'|'dip'|'display';usb:'micro'|'c'|'b'|'none';buttons:string[]};
const BLACK='#1b1f24',BLUE='#1c3f78',TEAL='#00727a',GREEN='#1e6b3a';
export function boardLook(id:BoardId):BoardLook{
 if(isLcdwiki(id))return {pcb:BLACK,mcu:'shield',usb:'c',buttons:['RST','BOOT']};
 switch(id){
  case 'esp32dev':return {pcb:BLACK,mcu:'shield',usb:'micro',buttons:['EN','BOOT']};
  case 'uno':return {pcb:TEAL,mcu:'dip',usb:'b',buttons:['RESET']};
  case 'megaatmega2560':return {pcb:TEAL,mcu:'qfn',usb:'b',buttons:['RESET']};
  case 'nanoatmega328':case 'nanoatmega328new':case 'nanoatmega168':case 'lgt8f328p':return {pcb:BLUE,mcu:'qfn',usb:'micro',buttons:['RESET']};
  case 'rpipico':case 'rpipico2w':return {pcb:GREEN,mcu:'qfn',usb:'micro',buttons:['BOOTSEL']};
  case 'nodemcuv2':return {pcb:BLACK,mcu:'shield',usb:'micro',buttons:['RST','FLASH']};
  case 'd1_mini':return {pcb:BLUE,mcu:'shield',usb:'micro',buttons:['RESET']};
  case 'esp32-c3-supermini':return {pcb:BLACK,mcu:'qfn',usb:'c',buttons:['BOOT','RST']};
  case 'esp32-c3-devkitm-1':return {pcb:BLACK,mcu:'shield',usb:'micro',buttons:['BOOT','RESET']};
  case 'esp32-c6-devkitc-1':case 'esp32-s3-devkitc-1':return {pcb:BLACK,mcu:'shield',usb:'c',buttons:['BOOT','RST']};
  case 'attiny85':return {pcb:'#2b2f36',mcu:'dip',usb:'none',buttons:[]};
  case 'esp01_1m':return {pcb:BLACK,mcu:'qfn',usb:'none',buttons:[]};
 }
 return {pcb:BLUE,mcu:'qfn',usb:'micro',buttons:[]};
}

const g=(gpio:number,label=String(gpio)):HeaderPin=>({label,gpio});
const pw=(power:NonNullable<HeaderPin['power']>,label:string=power):HeaderPin=>({label,power});
const nc=(label:string):HeaderPin=>({label});
/** A connector's name: a row without a pin; the pins up to the next heading sit in one housing. */
const hd=(label:string):HeaderPin=>({label,heading:true});
const nano:Omit<BoardLayout,'title'>={chip:'ATmega328P',width:180,usb:'top',
 left:[g(13,'D13'),pw('3V3'),nc('REF'),g(14,'A0'),g(15,'A1'),g(16,'A2'),g(17,'A3'),g(18,'A4'),g(19,'A5'),g(20,'A6'),g(21,'A7'),pw('5V'),nc('RST'),pw('GND'),pw('VIN')],
 right:[g(12,'D12'),g(11,'D11'),g(10,'D10'),g(9,'D9'),g(8,'D8'),g(7,'D7'),g(6,'D6'),g(5,'D5'),g(4,'D4'),g(3,'D3'),g(2,'D2'),pw('GND'),nc('RST'),g(0,'RX0'),g(1,'TX1')]};
const pico:Omit<BoardLayout,'title'>={chip:'RP2040',width:210,usb:'top',
 left:[g(0,'GP0'),g(1,'GP1'),pw('GND'),g(2,'GP2'),g(3,'GP3'),g(4,'GP4'),g(5,'GP5'),pw('GND'),g(6,'GP6'),g(7,'GP7'),g(8,'GP8'),g(9,'GP9'),pw('GND'),g(10,'GP10'),g(11,'GP11'),g(12,'GP12'),g(13,'GP13'),pw('GND'),g(14,'GP14'),g(15,'GP15')],
 right:[pw('VBUS'),nc('VSYS'),pw('GND'),nc('3V3_EN'),pw('3V3','3V3 OUT'),nc('ADC_VREF'),g(28,'GP28'),pw('GND','AGND'),g(27,'GP27'),g(26,'GP26'),nc('RUN'),g(22,'GP22'),pw('GND'),g(21,'GP21'),g(20,'GP20'),g(19,'GP19'),g(18,'GP18'),pw('GND'),g(17,'GP17'),g(16,'GP16')]};

/**
 * LCDWiki ESP32-32E display boards seen from the back (the side with the module and the 1.25 mm
 * connectors), turned so that USB-C is at the top: the connectors of the long top edge become the
 * right column, those of the bottom edge the left one. Pin order of the 4.0″ (E32R40T) as printed on
 * its interface drawing on lcdwiki.com; the 3.2″ and 3.5″ boards of the same series share the
 * connector set, the 2.4″/2.8″ ones differ (SPI CS on IO27, a 3-pin expansion, the I²C pins drive touch).
 */
function lcdwikiLayout(id:BoardId,name:string):BoardLayout{
 const large=boards[id].gpio.includes(25),onboard=[hd('RGB LED'),g(22,'R'),g(16,'G'),g(17,'B'),hd('microSD'),g(5,'CS')];
 const left=[hd('BAT'),nc('BAT−'),nc('BAT+'),hd('UART'),pw('5V'),pw('GND'),nc('TXD'),nc('RXD'),...onboard];
 const spi=(cs:number)=>[hd('SPI'),g(cs,'IO'+cs+' CS'),g(18,'IO18 SCK'),g(19,'IO19 MISO'),g(23,'IO23 MOSI')];
 return large?{title:name.replace(/ \+ .*$/,''),chip:'ESP32-32E',width:250,usb:'top',
  note:id==='lcdwiki-e32r40t'?tr('USB угорі. Порядок контактів — з креслення на lcdwiki.com; R, G, B і microSD — на самій платі.'):tr('USB угорі. Порядок контактів — як на 4″ платі тієї ж серії: звірте з написами біля роз’ємів.'),
  back:true,left,right:[hd('IN'),g(39,'IO39'),g(35,'IO35'),hd('SPEAK'),nc('SPK'),nc('SPK'),...spi(21),hd('I2C'),pw('GND'),g(25,'IO25 SCL'),g(32,'IO32 SDA'),pw('3V3','3.3V')]}
  :{title:name.replace(/ \+ .*$/,''),chip:'ESP32-32E',width:250,usb:'top',
  note:tr('USB угорі. Порядок контактів 2,4/2,8″ плат не опубліковано — звірте з написами. I²C немає: IO25/IO32 — сенсор.'),
  back:true,left,right:[hd('IN'),g(35,'IO35'),pw('3V3','3.3V'),pw('GND'),hd('SPEAK'),nc('SPK'),nc('SPK'),...spi(27)]};
}

/** Header order as printed on the board (top view); boards without a known layout get a generic one. */
export function boardLayout(id:BoardId):BoardLayout{
 const name=boards[id].name;
 if(isLcdwiki(id))return lcdwikiLayout(id,name);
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
  case 'megaatmega2560':return {title:'Arduino Mega 2560',chip:'ATmega2560',width:270,usb:'top',note:tr('Плату показано повернутою, як Uno; подвійний роз’єм 22–53 на краю плати — продовженням правого ряду.'),
   left:[nc('IOREF'),nc('RESET'),pw('3V3'),pw('5V'),pw('GND'),pw('GND'),pw('VIN'),...Array.from({length:16},(_,i)=>g(54+i,'A'+i))],
   right:[nc('SCL'),nc('SDA'),nc('AREF'),pw('GND'),...[13,12,11,10,9,8,7,6,5,4,3,2].map(n=>g(n,'D'+n)),g(1,'TX0'),g(0,'RX0'),g(14,'TX3'),g(15,'RX3'),g(16,'TX2'),g(17,'RX2'),g(18,'TX1'),g(19,'RX1'),g(20,'SDA'),g(21,'SCL'),
    pw('5V'),...Array.from({length:32},(_,i)=>g(22+i,'D'+(22+i))),pw('GND')]};
  // Espressif DevKits: header tables from the user guides (J1 left, J3 right; antenna up, USB down).
  case 'esp32-c3-devkitm-1':return {title:'ESP32-C3-DevKitM-1',chip:'ESP32-C3-MINI-1',width:220,usb:'bottom',
   left:[pw('GND'),pw('3V3'),pw('3V3'),g(2,'IO2'),g(3,'IO3'),pw('GND'),nc('RST'),pw('GND'),g(0,'IO0'),g(1,'IO1'),g(10,'IO10'),pw('GND'),pw('5V'),pw('5V'),pw('GND')],
   right:[pw('GND'),g(21,'TX'),g(20,'RX'),pw('GND'),g(9,'IO9'),g(8,'IO8'),pw('GND'),g(7,'IO7'),g(6,'IO6'),g(5,'IO5'),g(4,'IO4'),pw('GND'),g(18,'IO18'),g(19,'IO19'),pw('GND')]};
  case 'esp32-c6-devkitc-1':return {title:'ESP32-C6-DevKitC-1',chip:'ESP32-C6-WROOM-1',width:230,usb:'bottom',note:tr('Піни 10 і 11 на платі є, але в профілі плати Payalnik їх немає — вони показані без підключення.'),
   left:[pw('3V3'),nc('RST'),g(4),g(5),g(6),g(7),g(0),g(1),g(8),nc('10'),nc('11'),g(2),g(3),pw('5V'),pw('GND','G'),nc('NC')],
   right:[pw('GND','G'),g(16,'TX'),g(17,'RX'),g(15),g(23),g(22),g(21),g(20),g(19),g(18),g(9),pw('GND','G'),g(13),g(12),pw('GND','G'),nc('NC')]};
  case 'esp32-s3-devkitc-1':return {title:'ESP32-S3-DevKitC-1',chip:'ESP32-S3-WROOM-1',width:240,usb:'bottom',note:tr('Піни 35–37 на платі є, але зайняті вісімковою PSRAM модуля — у Payalnik вони недоступні.'),
   left:[pw('3V3'),pw('3V3'),nc('RST'),g(4),g(5),g(6),g(7),g(15),g(16),g(17),g(18),g(8),g(3),g(46),g(9),g(10),g(11),g(12),g(13),g(14),pw('5V'),pw('GND','G')],
   right:[pw('GND','G'),g(43,'TX'),g(44,'RX'),g(1),g(2),g(42),g(41),g(40),g(39),g(38),nc('37'),nc('36'),nc('35'),g(0),g(45),g(48),g(47),g(21),g(20),g(19),pw('GND','G'),pw('GND','G')]};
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
export type BoardModule={title:string;id?:string;side:'left'|'right';lines:{label:string;kind:WireKind|'power'|'ground'|'free';note?:string}[];power:string;badge?:string;art?:string};
export type BoardBadge={side:'left'|'right';row:number;message:string;level:'error'|'warning'};
export type BoardViewModel={layout:BoardLayout;look:BoardLook;modules:BoardModule[];wires:BoardWire[];badges:BoardBadge[];notes:string[]};

/** Modules fed from 5 V whatever the board's logic voltage; servos and strips from their own 5 V. */
const FIVE_V:Kind[]=['hcsr04','uln2003','max7219','dfplayer','sdlog'] as Kind[];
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
 // The I²C card is drawn as its display when the bus carries one (LCD backpack first: its pin order differs).
 const shown=(p.i2c?.devices??[]).map(d=>displayOf(d.model)?.kind),oled=shown.includes('lcd')?'lcd' as const:shown.includes('oled')?'oled' as const:undefined;let drawn=false;
 for(const c of m.cards){
  if(c.lines.length===1&&c.lines[0].kind==='out'&&onboard[c.lines[0].pin]){
   notes.push(tr('{0}: GPIO {1} — вбудований RGB-світлодіод плати ({2}, світиться при LOW), дроти не потрібні.',c.title,c.lines[0].pin,onboard[c.lines[0].pin]));
   continue;
  }
  const pins=c.lines.map(l=>where.get(l.pin)).filter(Boolean) as {side:'left'|'right'}[];
  const side=pins.filter(x=>x.side==='left').length>pins.length/2?'left':'right';
  const kind=kindOf(c.id),own=kind&&OWN_5V.includes(kind),five=kind&&FIVE_V.includes(kind)||v===5;
  const mi=modules.length,art=moduleArt(kind,c.title,c.lines,oled);
  // Lines in the module's own header order: its signals, supply and ground where the real module has
  // them, pins the project leaves free shown but not wired. Without a drawing: signals, then VCC, GND.
  const lines:BoardModule['lines']=[],at=new Map<number,number>();let vccLine=-1,gndLine=-1;
  const used=new Set<number>();
  for(const pin of art?.pins??[]){
   const li=pin.ref?c.lines.findIndex((l,i)=>!used.has(i)&&l.label===pin.ref):-1;
   if(pin.ref==='VCC'&&vccLine<0){vccLine=lines.length;lines.push({label:pin.label,kind:'power',note:own?tr('окреме 5 В'):undefined});}
   else if(pin.ref==='GND'&&gndLine<0){gndLine=lines.length;lines.push({label:pin.label,kind:'ground'});}
   else if(li>=0){used.add(li);at.set(li,lines.length);lines.push({label:pin.label,kind:c.lines[li].kind,note:pin.hint});}
   else lines.push({label:pin.label,kind:'free',note:pin.hint==='SPI'?tr('шина SPI'):pin.hint});
  }
  c.lines.forEach((l,li)=>{if(!used.has(li)){at.set(li,lines.length);lines.push({label:l.label,kind:l.kind});}});
  if(!art){vccLine=lines.length;lines.push({label:'VCC',kind:'power',note:own?tr('окреме 5 В'):undefined});gndLine=lines.length;lines.push({label:'GND',kind:'ground'});}
  c.lines.forEach((l,li)=>{
   const from=where.get(l.pin);if(!from)return;
   const dir=l.kind==='out'?tr('плата → модуль'):l.kind==='bus'?tr('шина в обидва боки'):tr('модуль → плата');
   wires.push({from,module:mi,line:at.get(li)!,color:WIRE_COLORS[l.kind],kind:l.kind,info:tr('{0} → {1} {2} · {3}',pinInfo(l.pin),c.title,lines[at.get(li)!].label,dir)});
  });
  const vcc=own||vccLine<0?null:powerPin(five?'5v':'logic',side),gnd=gndLine<0?null:powerPin('gnd',side);
  if(vcc){const h=(vcc.side==='left'?layout.left:layout.right)[vcc.row];wires.push({from:vcc,module:mi,line:vccLine,color:'#e03131',kind:'power',info:tr('Живлення: {0} → {1} {2}',h.label,c.title,lines[vccLine].label)});}
  if(gnd)wires.push({from:gnd,module:mi,line:gndLine,color:'#adb5bd',kind:'ground',info:tr('Земля: GND → {0} {1}',c.title,lines[gndLine].label)});
  if(art)drawn=true;
  modules.push({title:c.title,id:c.id,side,lines,power:c.power,...(art?{art:art.name}:{})});
 }
 if(drawn)notes.push(tr('Піни модулів — у порядку, як на поширених модулях; у інших виробників порядок може відрізнятися: звіряйте з написами.'));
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
 return {layout,look:boardLook(board),modules,wires,badges,notes};
}

const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
const PITCH=26,MOD_W=190,MOD_LINE=20,GAP=40,CH=9,ART_H=76;
const artH=(m:BoardModule)=>m.art?ART_H:0;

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
 const modH=(m:BoardModule)=>40+artH(m)+m.lines.length*MOD_LINE;
 const place=(list:{m:BoardModule;i:number}[])=>{let y=top;const pos=new Map<number,number>();for(const x of list){pos.set(x.i,y);y+=modH(x.m)+18;}return {pos,end:y};};
 const lp=place(leftMods),rp=place(rightMods);
 const width=Math.max(boardX+boardW+30+rightW,640),height=Math.max(top+boardH+40,lp.end,rp.end)+50;
 const modX=(side:'left'|'right')=>side==='left'?20:boardX+boardW+30+rightW-MOD_W-20;
 const modPinY=(mi:number,line:number)=>((vm.modules[mi].side==='left'?lp.pos:rp.pos).get(mi)??top)+40+artH(vm.modules[mi])+line*MOD_LINE-5;
 const look=vm.look,us={micro:{w:30,h:12},c:{w:34,h:14},b:{w:50,h:44},none:{w:0,h:0}}[look.usb];
 const usbY=L.usb==='top'?top-(look.usb==='b'?14:6):top+boardH-us.h+(look.usb==='b'?14:6);
 const display=look.mcu==='display';
 const chipH=display?boardH-120:Math.min(150,boardH/3),chipY=L.back?top+boardH-chipH-34:top+(display?40:L.usb==='top'?(look.usb==='b'?64:44):20);
 const modY=(mi:number)=>(vm.modules[mi].side==='left'?lp.pos:rp.pos).get(mi)??top;
 return {L,look,us,rows,top,boardX,boardW,boardH,inL,inR,width,height,lp,rp,pinX,pinY,modX,modY,modH,modPinY,usbY,chipY,chipH};
}
/** The raised part in the middle: the shield can (without its antenna end), the chip, or the display. */
function mcuBox(G:ReturnType<typeof boardGeometry>){
 const x=G.boardX+G.inL,w=G.boardW-G.inL-G.inR,y=G.chipY,h=G.chipH;
 if(G.look.mcu==='qfn'){const s=Math.min(w,h,70);return {x:x+(w-s)/2,y:y+(h-s)/2,w:s,h:s};}
 if(G.look.mcu==='dip'){const dw=Math.min(w*0.55,46);return {x:x+(w-dw)/2,y,w:dw,h};}
 if(G.look.mcu==='shield'){const ant=Math.min(34,h*0.25);return G.L.usb==='bottom'?{x,y:y+ant,w,h:h-ant}:{x,y,w,h:h-ant};}
 return {x,y,w,h};
}
/** Boxes for the 3D bench: board, chip, USB socket, header pins and module bodies, in SVG pixels. */
export function benchBoxes(vm:BoardViewModel){
 const G=boardGeometry(vm);
 const pins=[...G.L.left.map((_,row)=>({x:G.pinX('left'),y:G.pinY(row)})),...G.L.right.map((_,row)=>({x:G.pinX('right'),y:G.pinY(row)}))];
 return {width:G.width,height:G.height,
  board:{x:G.boardX,y:G.top,w:G.boardW,h:G.boardH},
  pcb:G.look.pcb,
  chip:{...mcuBox(G),label:G.L.chip,kind:G.look.mcu},
  usb:G.look.usb==='none'?null:{x:G.boardX+G.boardW/2-G.us.w/2,y:G.usbY,w:G.us.w,h:G.us.h},
  pins,
  modules:vm.modules.map((m,i)=>({x:G.modX(m.side),y:G.modY(i),w:MOD_W,h:G.modH(m),title:m.title,color:m.art?artBody(m.art):'#1d2025'}))};
}

/** `mat:false` leaves the background out (the 3D bench lays the drawing over its own mat). */
export function boardViewSvg(vm:BoardViewModel,selected=-1,mat=true):string{
 const G=boardGeometry(vm),{L,top,boardX,boardW,boardH,inL,inR,width,height,lp,rp,pinX,pinY,modX,modH,modPinY,usbY,chipY,chipH}=G;
 const parts:string[]=[];
 // Mat with dots
 parts.push('<defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.1" fill="#2b3440"/></pattern></defs>',
  mat?'<rect width="100%" height="100%" fill="#12171e"/><rect width="100%" height="100%" fill="url(#dots)"/>':'');
 // Board: PCB in its colour, the MCU as it looks, USB socket and buttons.
 const look=G.look,mcu=mcuBox(G),cx=boardX+boardW/2;
 parts.push('<g><rect x="'+boardX+'" y="'+top+'" width="'+boardW+'" height="'+boardH+'" rx="10" fill="'+look.pcb+'" stroke="#0b0d10" stroke-width="2"/>');
 // Mounting holes in the corners.
 for(const [hx,hy] of [[boardX+9,top+9],[boardX+boardW-9,top+9],[boardX+9,top+boardH-9],[boardX+boardW-9,top+boardH-9]])parts.push('<circle cx="'+hx+'" cy="'+hy+'" r="4" fill="#12171e" stroke="#c9a227" stroke-width="1.5"/>');
 if(look.usb!=='none')parts.push('<rect x="'+(cx-G.us.w/2)+'" y="'+usbY+'" width="'+G.us.w+'" height="'+G.us.h+'" rx="'+(look.usb==='c'?5:2)+'" fill="#ced4da" stroke="#868e96"/>'
  +(look.usb==='b'?'<rect x="'+(cx-14)+'" y="'+(usbY+12)+'" width="28" height="20" rx="2" fill="#495057"/>':'<rect x="'+(cx-G.us.w/2+5)+'" y="'+(usbY+G.us.h/2-2)+'" width="'+(G.us.w-10)+'" height="4" rx="2" fill="#495057"/>'));
 look.buttons.forEach((name,i)=>{
  const bx=cx+(i%2?1:-1)*(G.us.w/2+22+Math.floor(i/2)*30)-7,by=L.usb==='top'?top+14:top+boardH-32;
  parts.push('<rect x="'+bx+'" y="'+by+'" width="14" height="14" rx="2" fill="#dee2e6"/><circle cx="'+(bx+7)+'" cy="'+(by+7)+'" r="4" fill="#343a40"/>',
   '<text x="'+(bx+7)+'" y="'+(L.usb==='top'?by+24:by-3)+'" text-anchor="middle" font-size="7" fill="#ced4da">'+esc(name)+'</text>');
 });
 const chipW=boardW-inL-inR,label=(x:number,y:number,fill:string,size=chipW<90?10:12)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" font-size="'+size+'" font-weight="700" fill="'+fill+'">'+esc(L.chip)+'</text>';
 if(look.mcu==='shield'){
  // The module: PCB antenna end (zigzag) away from the USB, metal can over the chip.
  const ant=Math.min(34,chipH*0.25),ay=L.usb==='bottom'?chipY:chipY+chipH-ant;
  let zig='M '+(boardX+inL+8)+' '+(ay+ant-8);for(let i=0,n=8;i<n;i++){const x0=boardX+inL+8+i*(chipW-16)/n;zig+=' V '+(ay+8)+' H '+(x0+(chipW-16)/n/2)+' V '+(ay+ant-8)+' H '+(x0+(chipW-16)/n);}
  parts.push('<rect x="'+(boardX+inL)+'" y="'+chipY+'" width="'+chipW+'" height="'+chipH+'" rx="2" fill="#20242b" stroke="#0b0d10"/>',
   '<path d="'+zig+'" fill="none" stroke="#c9a227" stroke-width="2"/>',
   '<rect x="'+mcu.x+'" y="'+mcu.y+'" width="'+mcu.w+'" height="'+mcu.h+'" rx="3" fill="#c8ccd2" stroke="#868e96"/>',
   label(mcu.x+mcu.w/2,mcu.y+mcu.h/2+4,'#343a40'));
 }else if(look.mcu==='qfn'){
  parts.push('<rect x="'+mcu.x+'" y="'+mcu.y+'" width="'+mcu.w+'" height="'+mcu.h+'" rx="3" fill="#16181c" stroke="#868e96" stroke-dasharray="2 2"/>',
   '<circle cx="'+(mcu.x+7)+'" cy="'+(mcu.y+7)+'" r="2" fill="#495057"/>',label(mcu.x+mcu.w/2,mcu.y+mcu.h/2+4,'#ced4da',Math.min(10,mcu.w/7)));
 }else if(look.mcu==='dip'){
  for(let i=0;i<14;i++){const ly=mcu.y+8+i*(mcu.h-16)/13;parts.push('<rect x="'+(mcu.x-5)+'" y="'+(ly-2)+'" width="5" height="4" fill="#ced4da"/><rect x="'+(mcu.x+mcu.w)+'" y="'+(ly-2)+'" width="5" height="4" fill="#ced4da"/>');}
  parts.push('<rect x="'+mcu.x+'" y="'+mcu.y+'" width="'+mcu.w+'" height="'+mcu.h+'" rx="2" fill="#16181c"/>','<path d="M '+(mcu.x+mcu.w/2-6)+' '+mcu.y+' a 6 6 0 0 0 12 0" fill="#343a40"/>',
   '<text x="'+(mcu.x+mcu.w/2)+'" y="'+(mcu.y+mcu.h/2)+'" text-anchor="middle" font-size="9" font-weight="700" fill="#ced4da" transform="rotate(90 '+(mcu.x+mcu.w/2)+' '+(mcu.y+mcu.h/2)+')">'+esc(L.chip)+'</text>');
 }else{
  // Display seen through the board: glass, bezel and the active area.
  parts.push('<rect x="'+mcu.x+'" y="'+mcu.y+'" width="'+mcu.w+'" height="'+mcu.h+'" rx="4" fill="#0b0f14" stroke="#495057" stroke-width="2"/>',
   '<rect x="'+(mcu.x+6)+'" y="'+(mcu.y+6)+'" width="'+(mcu.w-12)+'" height="'+(mcu.h-12)+'" fill="#13243a"/>',label(mcu.x+mcu.w/2,mcu.y+mcu.h/2+4,'#74c0fc'));
 }
 parts.push('<text x="'+cx+'" y="'+(L.usb==='top'?top+boardH-16:top+boardH-(look.buttons.length?44:30))+'" text-anchor="middle" font-size="11" fill="#e9ecef">'+esc(L.title)+'</text>');
 const header=(list:HeaderPin[],side:'left'|'right')=>list.forEach((h,row)=>{
  const x=pinX(side),y=pinY(row);
  if(h.heading){
   // Connector: its name and a white 1.25 mm housing around its pins.
   let n=0;while(list[row+1+n]&&!list[row+1+n].heading)n++;
   parts.push('<rect x="'+(x-10)+'" y="'+(y+PITCH/2-6)+'" width="20" height="'+(n*PITCH+6)+'" rx="3" fill="#f1f3f5" stroke="#ced4da"/>',
    '<text x="'+(side==='left'?x-6:x+6)+'" y="'+(y+4)+'" font-size="9" font-weight="700" fill="#ffd43b" text-anchor="'+(side==='left'?'start':'end')+'">'+esc(h.label)+'</text>');
   return;
  }
  const fill=h.power==='GND'?'#212529':h.power?'#c92a2a':h.gpio!==undefined?'#e9ecef':'#495057';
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
  if(m.art)parts.push('<g class="bv-art">'+drawArt(m.art,x+12,y+32,MOD_W-24,ART_H-14)+'</g>');
  m.lines.forEach((l,li)=>{
   const ly=y+40+artH(m)+li*MOD_LINE-5,color=l.kind==='power'?'#e03131':l.kind==='ground'?'#adb5bd':l.kind==='free'?'#495057':WIRE_COLORS[l.kind];
   // Header pins as on the module: a gold pad with the wire colour in the hole.
   parts.push(m.art?'<rect x="'+(pinSide-5.5)+'" y="'+(ly-5.5)+'" width="11" height="11" rx="1.5" fill="#f2c94c"/><circle cx="'+pinSide+'" cy="'+ly+'" r="3" fill="'+color+'"/>':'<circle cx="'+pinSide+'" cy="'+ly+'" r="4.5" fill="'+color+'" stroke="#12171e"/>',
    '<text x="'+(m.side==='left'?pinSide-10:pinSide+10)+'" y="'+(ly+4)+'" font-size="11" font-family="monospace" fill="'+(l.kind==='free'?'#868e96':'#dee2e6')+'" text-anchor="'+(m.side==='left'?'end':'start')+'">'+esc(l.label+(l.note?' ('+l.note+')':''))+'</text>');
  });
  if(m.badge)parts.push(badge(m.side==='left'?x+MOD_W-14:x+MOD_W-14,y+14,m.badge,'warning'));
  parts.push('</g>');
 });
 for(const b of vm.badges)parts.push(badge(b.side==='left'?pinX('left')-22:pinX('right')+22,pinY(b.row),b.message,b.level));
 const head='<text x="20" y="30" font-size="17" font-weight="700" fill="#f8f9fa">'+esc(L.title)+'</text>'
  +'<text x="20" y="50" font-size="11" fill="#adb5bd">'+esc(L.back?tr('Вид ззаду, з боку роз’ємів · червоний — живлення, сірий — GND · клацніть дріт, щоб прочитати, куди він іде'):tr('Вид згори · червоний — живлення, сірий — GND · клацніть дріт, щоб прочитати, куди він іде'))+'</text>'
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
