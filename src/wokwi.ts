import {usesPin,type Block,type Project} from './core';
import {boards,type BoardId} from './boards';
import {isPeripheral,peripheralPins,peripherals,type PeripheralKind} from './peripherals';
import {isSensor} from './sensors';
import {spiPins} from './spiBus';
import {tftPins} from './tftDisplays';
import {isLinkKind} from './link';
import {isModbusKind} from './modbus';

/**
 * Wokwi export: the project as a Wokwi simulator project — diagram.json (board, a part per module,
 * wires), sketch.ino, libraries.txt for wokwi.com, and wokwi.toml for the Wokwi VS Code extension
 * after an Arduino CLI build. Modules Wokwi has no part for, and pins its board lacks, are reported
 * as warnings instead of being drawn wrong.
 */
type Family='avr'|'esp32'|'pico';
type WokwiBoard={type:string;attrs?:Record<string,string>;family:Family;pin:(n:number)=>string|null;gnd:string;logic:string;v5:string;v33:string;left:number;serial?:[number,number]};

const named=(pins:number[],extra:Record<number,string>={})=>(n:number)=>extra[n]??(pins.includes(n)?String(n):null);
const avr=(a0:number,analog:number)=>(n:number)=>n>=0&&n<a0?String(n):n>=a0&&n<a0+analog?'A'+(n-a0):null;
const ESP32_PINS=[0,2,4,5,12,13,14,15,16,17,18,19,21,22,23,25,26,27,32,33,34,35];
const S3_PINS=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,35,36,37,38,39,40,41,42,45,46,47,48];
const C3_PINS=[0,1,2,3,4,5,6,7,8,9,10,18,19];
const C6_PINS=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,15,18,19,20,21,22,23];
const c3:WokwiBoard={type:'board-esp32-c3-devkitm-1',family:'esp32',pin:named(C3_PINS,{20:'RX',21:'TX'}),gnd:'GND.1',logic:'3V3.1',v5:'5V.1',v33:'3V3.1',left:220,serial:[21,20]};
/** Boards Wokwi simulates with the Arduino core; pin names come from the Wokwi part definitions. */
export const WOKWI_BOARDS:Partial<Record<BoardId,WokwiBoard>>={
 uno:{type:'wokwi-arduino-uno',family:'avr',pin:avr(14,6),gnd:'GND.1',logic:'5V',v5:'5V',v33:'3.3V',left:330},
 nanoatmega328:{type:'wokwi-arduino-nano',family:'avr',pin:avr(14,8),gnd:'GND.1',logic:'5V',v5:'5V',v33:'3.3V',left:250},
 nanoatmega328new:{type:'wokwi-arduino-nano',family:'avr',pin:avr(14,8),gnd:'GND.1',logic:'5V',v5:'5V',v33:'3.3V',left:250},
 megaatmega2560:{type:'wokwi-arduino-mega',family:'avr',pin:avr(54,16),gnd:'GND.1',logic:'5V',v5:'5V',v33:'3.3V',left:480},
 esp32dev:{type:'board-esp32-devkit-c-v4',family:'esp32',pin:named(ESP32_PINS,{1:'TX',3:'RX',36:'VP',39:'VN'}),gnd:'GND.1',logic:'3V3',v5:'5V',v33:'3V3',left:220,serial:[1,3]},
 'esp32-s3-devkitc-1':{type:'board-esp32-s3-devkitc-1',family:'esp32',pin:named(S3_PINS,{43:'TX',44:'RX'}),gnd:'GND.1',logic:'3V3.1',v5:'5V',v33:'3V3.1',left:220,serial:[43,44]},
 'esp32-c3-devkitm-1':c3,
 'esp32-c3-supermini':c3,
 'esp32-c6-devkitc-1':{type:'board-esp32-c6-devkitc-1',family:'esp32',pin:named(C6_PINS,{16:'TX',17:'RX'}),gnd:'GND.1',logic:'3V3',v5:'5V',v33:'3V3',left:220,serial:[16,17]},
 rpipico:{type:'wokwi-pi-pico',attrs:{env:'arduino-community'},family:'pico',pin:n=>boards.rpipico.gpio.includes(n)?'GP'+n:null,gnd:'GND.8',logic:'3V3',v5:'VBUS',v33:'3V3',left:200},
};
export const wokwiSupported=(board:BoardId)=>!!WOKWI_BOARDS[board];

export type WokwiPart={type:string;id:string;top:number;left:number;rotate?:number;attrs:Record<string,string>};
export type WokwiConnection=[string,string,string,string[]];
export type WokwiDiagram={version:1;author:string;editor:'wokwi';parts:WokwiPart[];connections:WokwiConnection[];dependencies:Record<string,never>};
export const MCU='mcu';
const COLOR={out:'green',in:'blue',analog:'orange',bus:'violet',gnd:'black',vcc:'red'};

/** Builds diagram.json for the project on the board; warnings list what is not simulated. */
export function wokwiDiagram(p:Project,board:BoardId):{diagram:WokwiDiagram;warnings:string[]}{
 const found=WOKWI_BOARDS[board];
 if(!found)throw Error('Wokwi has no simulation for this board');
 const wb:WokwiBoard=found;
 const parts:WokwiPart[]=[{type:wb.type,id:MCU,top:0,left:0,attrs:{...wb.attrs}}];
 const connections:WokwiConnection[]=[],warnings:string[]=[],counters:Record<string,number>={};
 let slot=0;
 const place=(type:string,base:string,attrs:Record<string,string>={})=>{
  const id=base+(counters[base]=(counters[base]??0)+1);
  parts.push({type,id,top:-60+Math.floor(slot/4)*190,left:wb.left+(slot%4)*170,attrs});slot++;
  return id;
 };
 /** A helper part (pull resistor) drawn next to the part it belongs to, without taking a grid slot. */
 const beside=(of:string,type:string,base:string,attrs:Record<string,string>)=>{
  const host=parts.find(x=>x.id===of)!,id=base+(counters[base]=(counters[base]??0)+1);
  parts.push({type,id,top:host.top+70,left:host.left+90,rotate:90,attrs});
  return id;
 };
 const wire=(a:string,b:string,color:string)=>connections.push([a,b,color,[]]);
 const usedPins=new Set<number>();
 /** Wires a board GPIO to a part pin; a GPIO the Wokwi board lacks becomes a warning. */
 const gpio=(n:number,to:string,color:string,what:string)=>{
  const name=wb.pin(n);
  if(name===null){warnings.push(what+': GPIO '+n+' — Wokwi board has no such pin, wire skipped');return;}
  usedPins.add(n);wire(MCU+':'+name,to,color);
 };
 const power=(id:string,vcc:string|null,gnd:string|null,supply=wb.logic)=>{
  if(gnd)wire(id+':'+gnd,MCU+':'+wb.gnd,COLOR.gnd);
  if(vcc)wire(id+':'+vcc,MCU+':'+supply,COLOR.vcc);
 };
 const spi=spiPins[board];
 const spiBus=(id:string,what:string,names:{sck:string;mosi:string;miso:string})=>{
  if(!spi){warnings.push(what+': no SPI pins for this board');return;}
  gpio(spi.sck,id+':'+names.sck,COLOR.bus,what);gpio(spi.mosi,id+':'+names.mosi,COLOR.bus,what);gpio(spi.miso,id+':'+names.miso,COLOR.bus,what);
 };
 const unsupported=(what:string)=>warnings.push(what+': no Wokwi part, not simulated');
 const sensorParts=new Map<string,string>();

 for(const b of p.blocks){
  const what=b.id+' ('+b.kind+')';
  if(isPeripheral(b.kind))peripheral(b as Block&{kind:PeripheralKind},what);
  else if(usesPin(b.kind))pinBlock(b,what);
 }
 function pinBlock(b:Block,what:string){
  switch(b.kind){
   case 'output':case 'pwm':{
    const id=place('wokwi-led','led',{color:b.kind==='pwm'?'yellow':'red',label:b.id});
    gpio(b.pin,id+':A',COLOR.out,what);power(id,null,'C');return;
   }
   case 'input':{
    // The studio reads inputs active-high with a pull-down: button to VCC, 10 kΩ to GND.
    const id=place('wokwi-pushbutton','btn',{color:'green',label:b.id});
    const r=beside(id,'wokwi-resistor','r',{value:'10000'});
    gpio(b.pin,id+':1.l',COLOR.in,what);wire(id+':2.l',MCU+':'+wb.logic,COLOR.vcc);
    wire(r+':1',id+':1.r',COLOR.in);wire(r+':2',MCU+':'+wb.gnd,COLOR.gnd);return;
   }
   case 'adc':{
    const id=place('wokwi-potentiometer','pot');
    gpio(b.pin,id+':SIG',COLOR.analog,what);power(id,'VCC','GND');return;
   }
   case 'dht22Temp':case 'dht22Humidity':case 'ds18b20Temp':{
    const key=(b.kind==='ds18b20Temp'?'ds':'dht')+':'+b.pin;
    if(sensorParts.has(key))return;
    if(b.kind==='ds18b20Temp'){
     const id=place('wokwi-ds18b20','ds');sensorParts.set(key,id);
     gpio(b.pin,id+':DQ',COLOR.in,what);power(id,'VCC','GND');
     const r=beside(id,'wokwi-resistor','r',{value:'4700'});wire(r+':1',id+':DQ',COLOR.in);wire(r+':2',MCU+':'+wb.logic,COLOR.vcc);
    }else{
     const id=place('wokwi-dht22','dht');sensorParts.set(key,id);
     gpio(b.pin,id+':SDA',COLOR.in,what);power(id,'VCC','GND');
    }
    return;
   }
   default:
    if(isSensor(b.kind))warnings.push(what+': Wokwi simulates DHT22 only, not simulated');
  }
 }
 function peripheral(b:Block&{kind:PeripheralKind},what:string){
  const pins=Object.fromEntries(peripheralPins(b).map(({role,pin})=>[role.role,pin]));
  const io=(role:string,to:string)=>gpio(pins[role],to,peripherals[b.kind].roles.find(r=>r.role===role)?.mode==='in'?COLOR.in:COLOR.out,what);
  switch(b.kind){
   case 'buzzer':{const id=place('wokwi-buzzer','bz');io('out',id+':2');power(id,null,'1');return;}
   case 'hcsr04':{const id=place('wokwi-hc-sr04','sonar');io('trig',id+':TRIG');io('echo',id+':ECHO');power(id,'VCC','GND',wb.v5);return;}
   case 'encoder':{const id=place('wokwi-ky-040','enc');io('clk',id+':CLK');io('dt',id+':DT');power(id,'VCC','GND');return;}
   case 'servo':{const id=place('wokwi-servo','servo');io('sig',id+':PWM');power(id,'V+','GND',wb.v5);return;}
   case 'ws2812':{
    const count=Math.min(Math.max(Math.round(b.number??8),1),300);
    const id=place('wokwi-led-ring','ring',{pixels:String(count)});io('din',id+':DIN');power(id,'VCC','GND',wb.v5);return;
   }
   case 'tm1637':{const id=place('wokwi-tm1637-7segment','sevseg',{color:'red'});io('clk',id+':CLK');io('dio',id+':DIO');power(id,'VCC','GND');return;}
   case 'pir':{const id=place('wokwi-pir-motion-sensor','pir');io('out',id+':OUT');power(id,'VCC','GND');return;}
   case 'hx711':{const id=place('wokwi-hx711','cell',{type:'5kg'});io('dout',id+':DT');io('sck',id+':SCK');power(id,'VCC','GND');return;}
   case 'stepper':{
    const drv=place('wokwi-a4988','drv'),motor=place('wokwi-stepper-motor','motor');
    io('step',drv+':STEP');io('dir',drv+':DIR');power(drv,'VDD','GND');
    wire(drv+':RESET',drv+':SLEEP','gray');
    for(const [a,m] of [['1B','B-'],['1A','B+'],['2A','A+'],['2B','A-']])wire(drv+':'+a,motor+':'+m,'gray');
    return;
   }
   case 'hc595':{
    const id=place('wokwi-74hc595','sr');io('ds',id+':DS');io('shcp',id+':SHCP');io('stcp',id+':STCP');
    power(id,'VCC','GND');wire(id+':OE',MCU+':'+wb.gnd,COLOR.gnd);wire(id+':MR',MCU+':'+wb.logic,COLOR.vcc);
    for(let q=0;q<8;q++){const led=place('wokwi-led','led',{color:'red',label:'Q'+q});wire(id+':Q'+q,led+':A',COLOR.out);power(led,null,'C');}
    return;
   }
   case 'hc165':{
    const chips=Math.min(Math.max(Math.round(b.number??1),1),3);
    let prev='';
    for(let c=0;c<chips;c++){
     const id=place('wokwi-74hc165','sin'),sw=place('wokwi-dip-switch-8','sw');
     power(id,'VCC','GND');wire(id+':CE',MCU+':'+wb.gnd,COLOR.gnd);
     if(c===0){io('pl',id+':PL');io('cp',id+':CP');io('q7',id+':Q7');}
     else{wire(prev+':DS',id+':Q7',COLOR.bus);wire(id+':PL',prev+':PL',COLOR.out);wire(id+':CP',prev+':CP',COLOR.out);}
     // A switch that is on ties its input to VCC.
     for(let d=0;d<8;d++){wire(sw+':'+(d+1)+'a',id+':D'+d,COLOR.in);wire(sw+':'+(d+1)+'b',MCU+':'+wb.logic,COLOR.vcc);}
     prev=id;
    }
    return;
   }
   case 'keypad':{
    const id=place('wokwi-membrane-keypad','keypad');
    for(const r of ['r1','r2','r3','r4','c1','c2','c3','c4'])io(r,id+':'+r.toUpperCase());
    return;
   }
   case 'rfid':{
    const id=place('board-mfrc522','rfid');io('cs',id+':SDA');io('rst',id+':RST');
    spiBus(id,what,{sck:'SCK',mosi:'MOSI',miso:'MISO'});power(id,'3.3V','GND',wb.v33);return;
   }
   case 'sdlog':{
    const id=place('wokwi-microsd-card','sd');io('cs',id+':CS');
    spiBus(id,what,{sck:'SCK',mosi:'DI',miso:'DO'});power(id,'VCC','GND');return;
   }
   default:unsupported(what);
  }
 }
 for(const d of p.displays??[]){
  const what=d.id+' ('+d.model+')';
  if(d.model!=='ILI9341'){unsupported(what);continue;}
  const id=place('wokwi-ili9341','tft');
  const role:Record<string,string>={cs:'CS',dc:'D/C',rst:'RST'};
  for(const {role:r,pin} of tftPins(d))gpio(pin,id+':'+role[r],COLOR.out,what);
  spiBus(id,what,{sck:'SCK',mosi:'MOSI',miso:'MISO'});power(id,'VCC','GND');wire(id+':LED',MCU+':'+wb.logic,COLOR.vcc);
 }
 if(p.i2c){
  for(const dev of p.i2c.devices){
   const what=dev.id+' ('+(dev.model??'I2C')+' 0x'+dev.address.toString(16)+')',addr='0x'+dev.address.toString(16);
   let id:string;
   switch(dev.model){
    case 'LCD1602':id=place('wokwi-lcd1602','lcd',{pins:'i2c',i2cAddress:addr});power(id,'VCC','GND');break;
    case 'LCD2004':id=place('wokwi-lcd2004','lcd',{pins:'i2c',i2cAddress:addr});power(id,'VCC','GND');break;
    case 'SSD1306':id=place('board-ssd1306','oled',{i2cAddress:addr});power(id,'VCC','GND');break;
    case 'DS1307':id=place('wokwi-ds1307','rtc');power(id,'5V','GND');break;
    case 'MPU6050':
     id=place('wokwi-mpu6050','imu');power(id,'VCC','GND');
     if(dev.address===0x69)wire(id+':AD0',MCU+':'+wb.logic,COLOR.vcc);
     break;
    default:unsupported(what);continue;
   }
   gpio(p.i2c.bus.sda,id+':SDA',COLOR.bus,what);gpio(p.i2c.bus.scl,id+':SCL',COLOR.bus,what);
  }
 }
 // ESP32 boards print to Wokwi's serial monitor only through wired UART0 pins.
 if(wb.serial&&!wb.serial.some(n=>usedPins.has(n))){
  wire(MCU+':'+wb.pin(wb.serial[0]),'$serialMonitor:RX','');
  wire(MCU+':'+wb.pin(wb.serial[1]),'$serialMonitor:TX','');
 }
 if(p.web)warnings.push('Web panel: not included (needs Wi-Fi passwords); test it on the board');
 if(p.ble)warnings.push('BLE panel: not simulated in Wokwi');
 if(p.blocks.some(b=>isLinkKind(b.kind)))warnings.push('Link between boards: not simulated in Wokwi');
 if(p.blocks.some(b=>isModbusKind(b.kind)))warnings.push('Modbus: not simulated in Wokwi');
 if(p.modules?.length)warnings.push('Custom modules: not simulated in Wokwi; their pins are not wired');
 return {diagram:{version:1,author:'Payalnik Studio',editor:'wokwi',parts,connections,dependencies:{}},warnings};
}

/**
 * libraries.txt: Arduino Library Manager names for the headers the sketch includes, resolved from
 * sensor_deps.txt with the same tag filter as the desktop build (platform family or board,
 * `!tag` excludes). PlatformIO `owner/Name@version` becomes `Name@version`; a Git URL its repo name.
 */
export function wokwiLibraries(code:string,board:BoardId,depsText:string):string[]{
 const tags=[boards[board].platform,boards[board].target];
 const includes=new Set(code.split('\n').map(l=>/^\s*#include\s*<([^>]+)>\s*$/.exec(l)?.[1]).filter((h):h is string=>!!h));
 const out:string[]=[];
 for(const raw of depsText.split(/\r?\n/)){
  const line=raw.trim();
  if(!line||line.startsWith('#'))continue;
  const [header,spec,filter]=line.split('|').map(s=>s.trim());
  if(!header||!spec||!includes.has(header))continue;
  if(filter){
   const fs=filter.split(',').map(s=>s.trim()).filter(Boolean);
   if(fs.some(f=>f.startsWith('!')&&tags.includes(f.slice(1))))continue;
   const plain=fs.filter(f=>!f.startsWith('!'));
   if(plain.length&&!plain.some(f=>tags.includes(f)))continue;
  }
  const name=/^https?:/.test(spec)?(/\/([^/#]+?)(\.git)?(#.*)?$/.exec(spec)?.[1]??''):spec.replace(/^[^/@]+\//,'');
  if(name&&!out.includes(name))out.push(name);
 }
 return out;
}

/** Firmware paths for `arduino-cli compile --output-dir build` of a sketch folder named `sketch`. */
export function wokwiToml(board:BoardId):string{
 const wb=WOKWI_BOARDS[board];
 if(!wb)throw Error('Wokwi has no simulation for this board');
 const fw={avr:'build/sketch.ino.hex',esp32:'build/sketch.ino.merged.bin',pico:'build/sketch.ino.uf2'}[wb.family];
 return '# Wokwi for VS Code: build first with Arduino CLI (see README.txt), then «Wokwi: Start Simulator».\n[wokwi]\nversion = 1\nfirmware = \''+fw+'\'\nelf = \'build/sketch.ino.elf\'\n';
}

export function wokwiReadme(board:BoardId,fqbn:string,warnings:string[]):string{
 const lines=[
  'Payalnik Studio → Wokwi ('+boards[board].name+')',
  '',
  'wokwi.com: створіть новий проєкт для цієї плати й замініть вміст sketch.ino, diagram.json і libraries.txt файлами з цього архіву.',
  'wokwi.com: create a new project for this board and replace sketch.ino, diagram.json and libraries.txt with the files from this archive.',
  '',
  'VS Code (розширення Wokwi) / VS Code (Wokwi extension):',
  '  arduino-cli lib install <бібліотеки з libraries.txt / libraries from libraries.txt>',
  '  arduino-cli compile --fqbn '+fqbn+' --output-dir build .',
  '  F1 → Wokwi: Start Simulator',
  '',
  'Кнопки входів замикають пін на живлення, резистор 10 кОм тягне його до GND — як у схемі підключення студії.',
  'Input buttons connect the pin to the supply, a 10 kΩ resistor pulls it to GND, as in the studio wiring diagram.',
 ];
 if(warnings.length)lines.push('','Не змодельовано / Not simulated:',...warnings.map(w=>'  - '+w));
 return lines.join('\n')+'\n';
}

/** All files of the Wokwi project, in a `sketch/` folder so Arduino CLI accepts it as is. */
export function wokwiFiles(p:Project,board:BoardId,code:string,depsText:string,fqbn:string,sketch:(code:string)=>string):{files:{name:string;data:string}[];warnings:string[]}{
 const {diagram,warnings}=wokwiDiagram(p,board);
 const libs=wokwiLibraries(code,board,depsText);
 return {warnings,files:[
  {name:'sketch/sketch.ino',data:sketch(code)},
  {name:'sketch/diagram.json',data:JSON.stringify(diagram,null,2)+'\n'},
  {name:'sketch/libraries.txt',data:'# Wokwi Library Manager\n'+libs.map(l=>l+'\n').join('')},
  {name:'sketch/wokwi.toml',data:wokwiToml(board)},
  {name:'sketch/README.txt',data:wokwiReadme(board,fqbn,warnings)},
 ]};
}
