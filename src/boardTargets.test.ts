import {describe,it,expect} from 'vitest';
import boardsTxt from '../src-tauri/firmware/boards.txt?raw';
import {boards,validateBoard,digitalPins,type BoardId} from './boards';
import {autoPins} from './peripherals';
import {generate,type Project,type Kind,type Block} from './core';

const table=boardsTxt
 .split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>l.split('|').map(x=>x.trim()));
const one=(pin:number,kind:Kind,extra:Partial<Block>={}):Project=>({version:1,blocks:[{id:'a',pin,kind,x:0,y:0,value:false,...extra}],wires:[]});

describe('board table',()=>{
 it('lists every pin profile exactly once with a matching PlatformIO target',()=>{
  expect(table.map(r=>r[0]).sort()).toEqual(Object.keys(boards).sort());
  for(const [id,family,platform,target,fqbn] of table){
   const b=boards[id as BoardId];
   expect(family).toBe(b.platform);
   // Boards without a PlatformIO platform (LGT8F328P) build only with Arduino CLI.
   if(b.cliOnly){expect([platform,target]).toEqual(['-','-']);expect(fqbn).toBe('lgt8fx:avr:328');continue;}
   // Versions are pinned: name@x.y.z, a release zip, or a git commit.
   expect(platform).toMatch(new RegExp('^('+family+'@\\d+\\.\\d+\\.\\d+|https://github\\.com/.+/releases/download/[^/]+/.+\\.zip|https://github\\.com/.+\\.git#[0-9a-f]{40})$'));
   expect(target).toBe(b.target);
   expect(fqbn.split(':')[0]).toBe(id==='attiny85'?'ATTinyCore':{atmelavr:'arduino',espressif8266:'esp8266',espressif32:'esp32',raspberrypi:'rp2040'}[b.platform]);
  }
 });
 it('maps the Nano bootloaders to the same bootloader in PlatformIO and Arduino CLI',()=>{
  const row=(id:string)=>table.find(r=>r[0]===id)!;
  expect(row('nanoatmega328')).toEqual(['nanoatmega328','atmelavr','atmelavr@5.1.0','nanoatmega328','arduino:avr:nano:cpu=atmega328old']);
  expect(row('nanoatmega328new')[4]).toBe('arduino:avr:nano:cpu=atmega328');
  expect(row('nanoatmega168')[4]).toBe('arduino:avr:nano:cpu=atmega168');
 });
 it('keeps profiles self-consistent',()=>{
  for(const [id,b] of Object.entries(boards)){
   for(const list of [b.adc,b.inputOnly,b.analogOnly,b.caution,b.pwm])for(const p of list)expect(b.gpio.includes(p),id+' GPIO '+p).toBe(true);
   for(const p of b.analogOnly)expect(b.adc.includes(p)&&b.inputOnly.includes(p),id+' analog-only '+p).toBe(true);
   for(const p of b.pwm)expect(b.inputOnly.includes(p),id+' PWM on input-only '+p).toBe(false);
  }
 });
});

describe('new boards',()=>{
 it.each<[BoardId,number]>([['nodemcuv2',17],['d1_mini',17],['nanoatmega328',20],['nanoatmega328new',21],['nanoatmega168',20]])('%s: GPIO %s is analog-only',(id,pin)=>{
  expect(()=>validateBoard(one(pin,'adc'),id)).not.toThrow();
  expect(()=>validateBoard(one(pin,'input'),id)).toThrow('analog-only');
  expect(digitalPins(boards[id])).not.toContain(pin);
 });
 it('never auto-assigns analog-only pins to peripheral roles',()=>{
  const nano=boards.nanoatmega168,pins=autoPins('hcsr04',{...nano,gpio:digitalPins(nano)},new Set(range(0,18)));
  expect(Object.values(pins)).toEqual([19]);
 });
 it('ESP-01 exposes GPIO0–3 only, without ADC',()=>{
  expect(()=>validateBoard(one(4,'output'),'esp01_1m')).toThrow('unavailable');
  expect(()=>validateBoard(one(2,'adc'),'esp01_1m')).toThrow('no ADC');
  expect(validateBoard(one(2,'output'),'esp01_1m')[0]).toContain('GPIO 2');
 });
 it('ESP32-C3 SuperMini has no GPIO 18/19 (USB) and warns on the LED/BOOT pins',()=>{
  expect(()=>validateBoard(one(18,'input'),'esp32-c3-supermini')).toThrow('unavailable');
  expect(validateBoard(one(8,'output'),'esp32-c3-supermini')).toHaveLength(1);
  expect(validateBoard(one(5,'output'),'esp32-c3-supermini')).toEqual([]);
 });
 it('D1 mini has no PWM on GPIO16',()=>{
  expect(()=>validateBoard(one(16,'pwm'),'d1_mini')).toThrow('no supported PWM');
  expect(validateBoard(one(14,'pwm'),'d1_mini')).toEqual([]);
 });
});

describe('core 3.x and RP2040 boards',()=>{
 it('ESP32-C6 builds with the pinned pioarduino release (Arduino core 3.3)',()=>{
  const row=table.find(r=>r[0]==='esp32-c6-devkitc-1')!;
  expect(row[2]).toContain('/55.03.311/');expect(row[4]).toBe('esp32:esp32:esp32c6');
  expect(()=>validateBoard(one(10,'output'),'esp32-c6-devkitc-1')).toThrow('unavailable');
  expect(validateBoard(one(8,'output'),'esp32-c6-devkitc-1')).toHaveLength(1);
  expect(validateBoard(one(6,'adc'),'esp32-c6-devkitc-1')).toEqual([]);
  expect(()=>validateBoard(one(7,'adc'),'esp32-c6-devkitc-1')).toThrow('no ADC');
 });
 it('Pico boards expose GP0–22 and GP26–28, with ADC on 26–28',()=>{
  for(const id of ['rpipico','rpipico2w'] as const){
   expect(()=>validateBoard(one(25,'output'),id)).toThrow('unavailable');
   expect(validateBoard(one(28,'adc'),id)).toEqual([]);
   expect(()=>validateBoard(one(22,'adc'),id)).toThrow('no ADC');
  }
  expect(validateBoard(one(2,'input'),'rpipico')).toEqual([]);
  expect(validateBoard(one(2,'input'),'rpipico2w')[0]).toContain('E9');
 });
 it('read the RP2040/RP2350 ADC at 12 bits like the ESP32 boards',()=>{
  const c=generate(one(26,'adc'));
  expect(c).toContain('#if defined(ARDUINO_ARCH_RP2040)\n  analogReadResolution(12);\n#endif');
 });
});

function range(a:number,b:number){return Array.from({length:b-a+1},(_,i)=>a+i);}
