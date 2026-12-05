import {describe,expect,it} from 'vitest';
import depsText from '../src-tauri/firmware/sensor_deps.txt?raw';
import {generate,type Project} from './core';
import {examples} from './examples';
import {inoSketch} from './inoExport';
import {WOKWI_BOARDS,wokwiDiagram,wokwiFiles,wokwiLibraries,wokwiToml,wokwiSupported,MCU} from './wokwi';
import {crc32,zipStore} from './zip';
import type {BoardId} from './boards';

/** Pin names of the Wokwi parts the export uses (wokwi-elements, wokwi-boards and docs.wokwi.com). */
const range=(a:number,b:number)=>Array.from({length:b-a+1},(_,i)=>String(a+i));
const PART_PINS:Record<string,string[]>={
 'wokwi-arduino-uno':[...range(0,13),'A0','A1','A2','A3','A4','A5','GND.1','GND.2','GND.3','5V','3.3V','VIN','AREF','IOREF','RESET'],
 'wokwi-arduino-nano':[...range(0,13),'A0','A1','A2','A3','A4','A5','A6','A7','GND.1','GND.2','5V','3.3V','VIN','AREF','RESET'],
 'wokwi-arduino-mega':[...range(0,53),...Array.from({length:16},(_,i)=>'A'+i),'GND.1','GND.2','GND.3','5V','3.3V','VIN'],
 'board-esp32-devkit-c-v4':['3V3','EN','VP','VN','34','35','32','33','25','26','27','14','12','GND.1','13','5V','GND.2','23','22','TX','RX','21','GND.3','19','18','5','17','16','4','0','2','15'],
 'board-esp32-s3-devkitc-1':['3V3.1','3V3.2','RST','4','5','6','7','15','16','17','18','8','3','46','9','10','11','12','13','14','5V','GND.1','GND.2','TX','RX','1','2','42','41','40','39','38','37','36','35','0','45','48','47','21','20','19','GND.3','GND.4'],
 'board-esp32-c3-devkitm-1':['GND.1','3V3.1','3V3.2','2','3','GND.2','RST','GND.3','0','1','10','GND.4','5V.1','5V.2','GND.5','GND.6','19','18','GND.7','4','5','6','7','GND.8','8','9','GND.9','RX','TX','GND.10'],
 'board-esp32-c6-devkitc-1':['3V3','RST','4','5','6','7','0','1','8','10','11','2','3','5V','GND.1','GND.2','12','13','GND.3','9','18','19','20','21','22','23','15','RX','TX','GND.4'],
 'wokwi-pi-pico':[...[...range(0,22),'26','27','28'].map(n=>'GP'+n),...range(1,8).map(n=>'GND.'+n),'3V3','VBUS','VSYS','RUN'],
 'wokwi-led':['A','C'],'wokwi-resistor':['1','2'],'wokwi-pushbutton':['1.l','1.r','2.l','2.r'],'wokwi-potentiometer':['GND','SIG','VCC'],
 'wokwi-dht22':['VCC','SDA','NC','GND'],'wokwi-ds18b20':['VCC','DQ','GND'],'wokwi-buzzer':['1','2'],'wokwi-hc-sr04':['VCC','TRIG','ECHO','GND'],
 'wokwi-ky-040':['CLK','DT','SW','VCC','GND'],'wokwi-servo':['GND','V+','PWM'],'wokwi-led-ring':['GND','VCC','DIN','DOUT'],
 'wokwi-tm1637-7segment':['CLK','DIO','VCC','GND'],'wokwi-pir-motion-sensor':['VCC','OUT','GND'],'wokwi-hx711':['VCC','DT','SCK','GND'],
 'wokwi-a4988':['ENABLE','MS1','MS2','MS3','RESET','SLEEP','STEP','DIR','GND','VDD','1B','1A','2A','2B','VMOT'],'wokwi-stepper-motor':['A-','A+','B+','B-'],
 'wokwi-74hc595':['DS','SHCP','STCP','OE','Q0','Q1','Q2','Q3','Q4','Q5','Q6','Q7','Q7S','MR','GND','VCC'],
 'wokwi-74hc165':['D0','D1','D2','D3','D4','D5','D6','D7','PL','CP','CE','Q7','Q7_N','DS','GND','VCC'],
 'wokwi-dip-switch-8':[...range(1,8).map(n=>n+'a'),...range(1,8).map(n=>n+'b')],
 'wokwi-membrane-keypad':['R1','R2','R3','R4','C1','C2','C3','C4'],'board-mfrc522':['SDA','SCK','MOSI','MISO','IRQ','GND','RST','3.3V'],
 'wokwi-microsd-card':['CD','DO','GND','SCK','VCC','DI','CS'],'wokwi-ili9341':['VCC','GND','CS','RST','D/C','MOSI','SCK','LED','MISO'],
 'wokwi-lcd1602':['GND','VCC','SDA','SCL'],'wokwi-lcd2004':['GND','VCC','SDA','SCL'],'board-ssd1306':['GND','VCC','SCL','SDA'],
 'wokwi-ds1307':['GND','5V','SDA','SCL','SQW'],'wokwi-mpu6050':['INT','AD0','XCL','XDA','SDA','SCL','GND','VCC'],
};
function checkDiagram(p:Project,board:BoardId){
 const {diagram,warnings}=wokwiDiagram(p,board);
 const types=new Map(diagram.parts.map(x=>[x.id,x.type]));
 expect(types.size).toBe(diagram.parts.length);
 for(const c of diagram.connections)for(const end of c.slice(0,2) as string[]){
  const [id,pin]=end.split(':');
  if(id==='$serialMonitor'){expect(['RX','TX']).toContain(pin);continue;}
  const type=types.get(id);
  expect(type,end).toBeDefined();
  expect(PART_PINS[type!],type+' '+pin).toContain(pin);
 }
 return {diagram,warnings};
}
const blk=(id:string,kind:string,extra:Record<string,unknown>={})=>({id,kind,pin:0,value:false,x:0,y:0,...extra}) as Project['blocks'][number];

describe('Wokwi export',()=>{
 it('maps every example to valid parts and pins on Uno, ESP32 and the board it targets',()=>{
  for(const e of examples)for(const board of new Set<BoardId>([e.board,'uno','esp32dev'])){
   if(!wokwiSupported(board))continue;
   checkDiagram(e.project,board);
  }
 });
 it('wires every Wokwi board pin name for every GPIO the board profile has, or warns',()=>{
  for(const board of Object.keys(WOKWI_BOARDS) as BoardId[]){
   const p:Project={version:1,blocks:[blk('o','output',{pin:2})],wires:[]};
   const {diagram}=checkDiagram(p,board);
   expect(diagram.parts[0].id).toBe(MCU);
  }
 });
 it('draws modules with their supply, bus and helper parts',()=>{
  const p:Project={version:1,wires:[],blocks:[
   blk('b','input',{pin:2}),blk('t','dht22Temp',{pin:4}),blk('h','dht22Humidity',{pin:4}),blk('s','servo',{pins:{sig:5}}),
   blk('k','keypad',{pins:{r1:12,r2:13,r3:14,r4:15,c1:16,c2:17,c3:18,c4:19}}),blk('in','hc165',{number:2,pins:{pl:21,cp:22,q7:23}}),
   blk('st','stepper',{pins:{step:25,dir:26}}),blk('sd','sdlog',{pins:{cs:27}}),
  ],i2c:{bus:{sda:32,scl:33,frequency:100000},devices:[{id:'d',address:0x27,model:'LCD1602'},{id:'m',address:0x69,model:'MPU6050'},{id:'x',address:0x76,model:'BME280'}]}};
  const {diagram,warnings}=checkDiagram(p,'esp32dev');
  const count=(t:string)=>diagram.parts.filter(x=>x.type===t).length;
  expect(count('wokwi-dht22')).toBe(1);
  expect(count('wokwi-74hc165')).toBe(2);
  expect(count('wokwi-dip-switch-8')).toBe(2);
  expect(diagram.parts.find(x=>x.type==='wokwi-lcd1602')!.attrs).toEqual({pins:'i2c',i2cAddress:'0x27'});
  const has=(a:string,b:string)=>diagram.connections.some(c=>(c[0]===a&&c[1]===b)||(c[0]===b&&c[1]===a));
  expect(has('mcu:2','btn1:1.l')).toBe(true);
  expect(has('r1:2','mcu:GND.1')).toBe(true);
  expect(has('servo1:V+','mcu:5V')).toBe(true);
  expect(has('imu1:AD0','mcu:3V3')).toBe(true);
  expect(has('mcu:23','sd1:DI')).toBe(true);
  expect(has('mcu:18','sd1:SCK')).toBe(true);
  expect(has('mcu:TX','$serialMonitor:RX')).toBe(true);
  expect(warnings.join('\n')).toContain('BME280');
 });
 it('reports modules and pins Wokwi cannot simulate',()=>{
  const p:Project={version:1,wires:[],blocks:[blk('a','dht11Temp',{pin:4}),blk('m','max7219',{pins:{din:5,clk:6,cs:7}}),blk('o','output',{pin:14})],web:{} as Project['web']};
  const {warnings}=wokwiDiagram(p,'esp32-c6-devkitc-1');
  expect(warnings.some(w=>w.startsWith('a (dht11Temp): Wokwi simulates DHT22 only'))).toBe(true);
  expect(warnings.some(w=>w.startsWith('m (max7219)'))).toBe(true);
  expect(warnings.some(w=>w.includes('GPIO 14'))).toBe(true);
  expect(warnings.some(w=>w.startsWith('Web panel'))).toBe(true);
  expect(()=>wokwiDiagram(p,'nodemcuv2')).toThrow('Wokwi has no simulation');
 });
 it('lists Arduino libraries with the desktop build tag filter',()=>{
  expect(wokwiLibraries('#include <DHT.h>\n',"esp32dev",depsText)).toEqual(['DHT sensor library@1.4.6','Adafruit Unified Sensor@1.1.15']);
  expect(wokwiLibraries('#include <DallasTemperature.h>\n','esp32-c6-devkitc-1',depsText)).toEqual(['OneWire','DallasTemperature@3.11.0']);
  expect(wokwiLibraries('#include <DallasTemperature.h>\n','uno',depsText)).toEqual(['OneWire@2.3.8','DallasTemperature@3.11.0']);
  expect(wokwiLibraries('#include <Servo.h>\n','uno',depsText)).toEqual(['Servo@1.2.2']);
  expect(wokwiLibraries('#include <Servo.h>\n','esp32dev',depsText)).toEqual([]);
 });
 it('builds the file set and wokwi.toml paths',()=>{
  expect(wokwiToml('uno')).toContain("firmware = 'build/sketch.ino.hex'");
  expect(wokwiToml('esp32dev')).toContain("firmware = 'build/sketch.ino.merged.bin'");
  expect(wokwiToml('rpipico')).toContain("firmware = 'build/sketch.ino.uf2'");
  const e=examples.find(x=>x.project.blocks.some(b=>b.kind==='dht22Temp'))??examples[0];
  const code=generate(e.project);
  const {files}=wokwiFiles(e.project,'uno',code,depsText,'arduino:avr:uno',inoSketch);
  expect(files.map(f=>f.name)).toEqual(['sketch/sketch.ino','sketch/diagram.json','sketch/libraries.txt','sketch/wokwi.toml','sketch/README.txt']);
  expect(JSON.parse(files[1].data).parts[0].type).toBe('wokwi-arduino-uno');
  expect(files[4].data).toContain('--fqbn arduino:avr:uno');
 });
});

/** Reads a stored ZIP back through its central directory. */
function unzip(z:Uint8Array):Record<string,string>{
 const v=new DataView(z.buffer,z.byteOffset,z.byteLength),end=z.length-22,dec=new TextDecoder();
 expect(v.getUint32(end,true)).toBe(0x06054b50);
 const n=v.getUint16(end+10,true);let at=v.getUint32(end+16,true);const out:Record<string,string>={};
 for(let i=0;i<n;i++){
  expect(v.getUint32(at,true)).toBe(0x02014b50);
  const crc=v.getUint32(at+16,true),size=v.getUint32(at+24,true),nl=v.getUint16(at+28,true),off=v.getUint32(at+42,true);
  const name=dec.decode(z.subarray(at+46,at+46+nl));
  expect(v.getUint32(off,true)).toBe(0x04034b50);
  const data=z.subarray(off+30+v.getUint16(off+26,true),off+30+v.getUint16(off+26,true)+size);
  expect(crc32(data)).toBe(crc);
  out[name]=dec.decode(data);at+=46+nl;
 }
 return out;
}
describe('zipStore',()=>{
 it('round-trips UTF-8 names and contents',()=>{
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  const z=zipStore([{name:'sketch/sketch.ino',data:'void setup(){}\n'},{name:'sketch/Схема.txt',data:'Привіт'}],new Date(2026,11,5,12,30,10));
  expect(unzip(z)).toEqual({'sketch/sketch.ino':'void setup(){}\n','sketch/Схема.txt':'Привіт'});
 });
 it('rejects unsafe and duplicate names',()=>{
  expect(()=>zipStore([{name:'../x',data:''}])).toThrow('Invalid file name');
  expect(()=>zipStore([{name:'/x',data:''}])).toThrow('Invalid file name');
  expect(()=>zipStore([{name:'a',data:''},{name:'a',data:''}])).toThrow('Duplicate');
 });
});
