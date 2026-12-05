import {boards,isLcdwiki,type BoardId} from './boards';

/**
 * Small schematic pictures of the supported boards for the board picker: drawn shapes (PCB colour,
 * connectors, chip, RF can, headers), not photos, so they stay light and licence-free.
 */
type Shape='uno'|'mega'|'nano'|'tiny'|'devkit'|'mini'|'nodemcu'|'d1'|'esp01'|'pico'|'display';
const SHAPE:Record<BoardId,Shape>={uno:'uno',megaatmega2560:'mega',nanoatmega328:'nano',nanoatmega328new:'nano',nanoatmega168:'nano',lgt8f328p:'nano',attiny85:'tiny',
 esp32dev:'devkit','esp32-s3-devkitc-1':'devkit','esp32-c6-devkitc-1':'devkit','esp32-c3-devkitm-1':'devkit','esp32-c3-supermini':'mini',nodemcuv2:'nodemcu',d1_mini:'d1',esp01_1m:'esp01',rpipico:'pico',rpipico2w:'pico','lcdwiki-e32r24p':'display','lcdwiki-e32r28t':'display','lcdwiki-e32r28t-1':'display','lcdwiki-e32r32p':'display','lcdwiki-e32r35t':'display','lcdwiki-e32r40t':'display'};
const PCB:Record<Shape,string>={uno:'#1e6fa8',mega:'#1e6fa8',nano:'#1f5fa0',tiny:'#2b2b2b',devkit:'#1d1d1f',mini:'#202124',nodemcu:'#1d1d1f',d1:'#1b5fae',esp01:'#1d1d1f',pico:'#1f7a3a',display:'#1d1d1f'};

const pins=(x:number,y:number,n:number,step=6,vertical=false)=>Array.from({length:n},(_,i)=>`<rect x="${vertical?x:x+i*step}" y="${vertical?y+i*step:y}" width="4" height="4" fill="#d4af37"/>`).join('');
const can=(x:number,y:number,w:number,h:number)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#c9cdd2" stroke="#8a9099"/><path d="M${x+3} ${y-6} h4 v4 h4 v-4 h4 v4 h4 v-4 h4" fill="none" stroke="#d4af37" stroke-width="1.5"/>`;
const chip=(x:number,y:number,w:number,h:number)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="#111"/>`;
const usb=(x:number,y:number,w:number,h:number)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="#b8bec6" stroke="#7d848d"/>`;

/** SVG markup (120×72) for a board; text-free, so it needs no escaping. */
export function boardArt(id:BoardId):string{
 const s=SHAPE[id],c=PCB[s];
 let body='';
 switch(s){
  case 'uno':body=`<rect x="8" y="10" width="104" height="54" rx="4" fill="${c}"/>${usb(2,16,18,14)}<rect x="2" y="44" width="14" height="12" fill="#222"/>${pins(36,13,12)}${pins(44,59,10)}<rect x="50" y="30" width="44" height="10" fill="#111"/>${pins(52,28,8,5)}${pins(52,40,8,5)}`;break;
  case 'mega':body=`<rect x="2" y="12" width="116" height="50" rx="4" fill="${c}"/>${usb(0,18,14,12)}${pins(28,15,14)}${pins(30,57,12)}${pins(108,16,7,6,true)}${chip(56,28,20,20)}`;break;
  case 'nano':body=`<rect x="10" y="24" width="100" height="26" rx="2" fill="${c}"/>${usb(4,31,12,12)}${pins(20,26,14)}${pins(20,44,14)}${chip(56,31,14,12)}`;break;
  case 'tiny':body=`<rect x="36" y="20" width="48" height="32" rx="3" fill="${c}"/><circle cx="44" cy="28" r="3" fill="#555"/>${[0,1,2,3].map(i=>`<rect x="${41+i*11}" y="12" width="5" height="9" fill="#c9cdd2"/><rect x="${41+i*11}" y="51" width="5" height="9" fill="#c9cdd2"/>`).join('')}`;break;
  case 'devkit':body=`<rect x="6" y="20" width="108" height="34" rx="2" fill="${c}"/>${pins(14,22,16)}${pins(14,48,16)}${can(76,27,28,20)}${usb(0,29,12,14)}`;break;
  case 'mini':body=`<rect x="34" y="14" width="52" height="46" rx="3" fill="${c}"/>${usb(50,8,20,9)}${pins(38,20,8,6,true)}${pins(78,20,8,6,true)}${chip(52,30,16,14)}<rect x="52" y="50" width="16" height="5" fill="#ccc"/>`;break;
  case 'nodemcu':body=`<rect x="8" y="16" width="104" height="42" rx="2" fill="${c}"/>${pins(18,18,15)}${pins(18,52,15)}${can(64,26,34,22)}${usb(2,30,12,14)}`;break;
  case 'd1':body=`<rect x="30" y="10" width="60" height="54" rx="3" fill="${c}"/>${pins(34,16,8,6,true)}${pins(82,16,8,6,true)}${can(44,24,32,22)}${usb(52,58,16,9)}`;break;
  case 'esp01':body=`<rect x="28" y="18" width="64" height="36" rx="2" fill="${c}"/>${pins(32,24,4,6,true)}${pins(38,24,4,6,true)}${chip(56,28,16,14)}<path d="M76 22 h12 v6 h-8 v6 h8 v6 h-8 v6 h8" fill="none" stroke="#d4af37" stroke-width="1.5"/>`;break;
  case 'pico':body=`<rect x="6" y="22" width="108" height="30" rx="2" fill="${c}"/>${pins(14,22,16)}${pins(14,48,16)}${usb(0,30,10,12)}${chip(50,30,14,14)}${id==='rpipico2w'?can(78,29,18,14):''}`;break;
  case 'display':body=`<rect x="10" y="8" width="100" height="58" rx="3" fill="${c}"/><rect x="16" y="13" width="88" height="48" fill="#2f6fd6"/><path d="M24 48 l14 -14 l10 8 l16 -18 l18 22" fill="none" stroke="#e8f2ff" stroke-width="2"/>`;break;
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 72" width="120" height="72" aria-hidden="true">${body}</svg>`;
}

/** Radio and other features worth showing on the card. */
export function boardFeatures(id:BoardId):string[]{
 const b=boards[id],f:string[]=[];
 if(b.platform==='espressif32')f.push(id==='esp32-c6-devkitc-1'?'Wi-Fi 6 · BLE · Zigbee/Thread':id==='esp32-s3-devkitc-1'||id.startsWith('esp32-c3')?'Wi-Fi · BLE 5':'Wi-Fi · BLE');
 if(b.platform==='espressif8266')f.push('Wi-Fi');
 if(id==='rpipico2w')f.push('Wi-Fi · BLE');
 if(isLcdwiki(id))f.push((id==='lcdwiki-e32r35t'||id==='lcdwiki-e32r40t'?'екран 480×320':'екран 320×240')+' + сенсор, microSD, RGB-світлодіод');
 f.push((b.voltage===3.3?'3,3':String(b.voltage))+' В','GPIO: '+b.gpio.length,'АЦП: '+b.adc.length+' × '+b.adcBits+' біт');
 if(b.limited)f.push('8 КБ флеш — лише базові блоки');
 if(b.cliOnly)f.push('лише Arduino CLI');
 return f;
}
export type BoardFamily='Arduino AVR'|'ESP32'|'ESP8266'|'Raspberry Pi Pico'|'Плати з екраном'|'Інші';
export function boardFamily(id:BoardId):BoardFamily{
 const b=boards[id];
 if(isLcdwiki(id))return 'Плати з екраном';
 if(id==='attiny85'||id==='lgt8f328p')return 'Інші';
 return b.platform==='atmelavr'?'Arduino AVR':b.platform==='espressif32'?'ESP32':b.platform==='espressif8266'?'ESP8266':'Raspberry Pi Pico';
}
export const BOARD_FAMILIES:BoardFamily[]=['Arduino AVR','ESP32','ESP8266','Raspberry Pi Pico','Плати з екраном','Інші'];
