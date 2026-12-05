import {describe,it,expect} from 'vitest';
import boardsTxt from '../src-tauri/firmware/boards.txt?raw';
import {boards,validateBoard,digitalPins,type BoardId} from './boards';
import {autoPins} from './peripherals';
import type {Project,Kind,Block} from './core';

const table=boardsTxt
 .split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>l.split('|').map(x=>x.trim()));
const one=(pin:number,kind:Kind,extra:Partial<Block>={}):Project=>({version:1,blocks:[{id:'a',pin,kind,x:0,y:0,value:false,...extra}],wires:[]});

describe('board table',()=>{
 it('lists every pin profile exactly once with a matching PlatformIO target',()=>{
  expect(table.map(r=>r[0]).sort()).toEqual(Object.keys(boards).sort());
  for(const [id,platform,target,fqbn] of table){
   const b=boards[id as BoardId];
   expect(platform.split('@')[0]).toBe(b.platform);expect(platform).toMatch(/@\d+\.\d+\.\d+$/);
   expect(target).toBe(b.target);
   expect(fqbn.split(':')[0]).toBe({atmelavr:'arduino',espressif8266:'esp8266',espressif32:'esp32'}[b.platform]);
  }
 });
 it('maps the Nano bootloaders to the same bootloader in PlatformIO and Arduino CLI',()=>{
  const row=(id:string)=>table.find(r=>r[0]===id)!;
  expect(row('nanoatmega328')).toEqual(['nanoatmega328','atmelavr@5.1.0','nanoatmega328','arduino:avr:nano:cpu=atmega328old']);
  expect(row('nanoatmega328new')[3]).toBe('arduino:avr:nano:cpu=atmega328');
  expect(row('nanoatmega168')[3]).toBe('arduino:avr:nano:cpu=atmega168');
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

function range(a:number,b:number){return Array.from({length:b-a+1},(_,i)=>a+i);}
