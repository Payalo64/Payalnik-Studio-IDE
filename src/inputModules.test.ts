import {describe,it,expect} from 'vitest';
import {generate,ports,outputType,type Project,type Block,type Kind} from './core';
import {peripherals,simulatePeripheral,freshPeripheral,KEYPAD_KEYS,keypadCode,hc165Bit,autoPins} from './peripherals';
import {Simulator} from './simulator';
import {standParts} from './stand';
import {validateBoard,boards,digitalPins} from './boards';
import {i2cCatalog} from './i2cCatalog';
import {i2cDrivers} from './i2cDrivers';
import {inoSketch} from './inoExport';

const block=(kind:Kind,id:string,extra:Partial<Block>={}):Block=>({id,kind,pin:0,x:0,y:0,value:false,...extra});
const keypad=()=>block('keypad','kp',{pins:{r1:2,r2:3,r3:4,r4:5,c1:6,c2:7,c3:8,c4:9}});
const one=(b:Block):Project=>({version:1,blocks:[b],wires:[]});

describe('4×4 keypad',()=>{
 it('maps legends to codes: digits, A–D 10–13, * 14, # 15',()=>{
  expect(KEYPAD_KEYS.map(keypadCode)).toEqual([1,2,3,10,4,5,6,11,7,8,9,12,14,0,15,13]);
  expect(keypadCode('?')).toBe(-1);
  expect(outputType('keypad')).toBe('number');expect(ports('keypad')).toEqual([]);
 });
 it('scans rows as open-drain lows over pulled-up columns, with a 20 ms debounce',()=>{
  const c=generate(one(keypad()));
  expect(c).toContain('static const int8_t K[16] = {1, 2, 3, 10, 4, 5, 6, 11, 7, 8, 9, 12, 14, 0, 15, 13};');
  expect(c).toContain('pinMode(6, INPUT_PULLUP);');expect(c).toContain('pinMode(2, INPUT);');
  expect(c).toContain('pinMode(R[r], OUTPUT); digitalWrite(R[r], LOW);');expect(c).toContain('pinMode(R[r], INPUT); }');
  expect(c).toContain('>= 20UL) kp_key_kp = k;');expect(c).toContain('double v_kp = kp_key_kp;');
 });
 it('simulates the same debounce: a key counts after 20 ms of steady contact',()=>{
  const b=keypad() as Block&{kind:'keypad'},s=freshPeripheral();
  const step=(ext:number,dt:number)=>simulatePeripheral(b,s,()=>false,ext,dt);
  expect(step(-1,10)).toBe(-1);
  expect(step(5,10)).toBe(-1);expect(step(5,10)).toBe(-1);expect(step(5,10)).toBe(5);
  expect(step(-1,10)).toBe(5);expect(step(-1,25)).toBe(-1);
  expect(step(99,30)).toBe(-1);
 });
 it('appears on the stand and fits ATtiny85 only by pin count',()=>{
  expect(standParts(one(keypad())).inputs).toEqual([{kind:'keypad',id:'kp',pin:2,blockId:'kp'}]);
  const t=boards.attiny85;expect(Object.keys(autoPins('keypad',{...t,gpio:digitalPins(t)},new Set()))).toHaveLength(5);
  expect(validateBoard(one(keypad()),'uno')).toEqual([]);
 });
});

describe('74HC165 input registers',()=>{
 const sr=(n=1)=>block('hc165','sr',{number:n,pins:{pl:2,cp:3,q7:4}});
 it('reads 8 inputs per chip, D0 of the first chip as bit 0',()=>{
  expect([0,1,7,8,15].map(hc165Bit)).toEqual([7,6,0,15,8]);
  const c=generate(one(sr(2)));
  expect(c).toContain('digitalWrite(2, LOW); delayMicroseconds(5); digitalWrite(2, HIGH);');
  expect(c).toContain('for (uint8_t i = 0; i < 16; i++) { if (digitalRead(4)) v |= 1UL << ((i & ~7) + 7 - (i & 7));');
  expect(c).toContain('double v_sr = (double)sr165_sr;');
 });
 it('limits the chain to 3 chips (24 bits exact even in a 32-bit AVR double)',()=>{
  expect(peripherals.hc165.param).toMatchObject({min:1,max:3});
  expect(()=>generate(one(sr(4)))).toThrow('Invalid parameter');
 });
 it('simulates the switches of the stand, masked to the chain length',()=>{
  const b=sr(1) as Block&{kind:'hc165'};
  expect(simulatePeripheral(b,freshPeripheral(),()=>false,0x1a5,0)).toBe(0xa5);
  expect(simulatePeripheral(b,freshPeripheral(),()=>false,undefined,0)).toBe(0);
  const sim=new Simulator(one(sr(3)));
  expect(sim.step({sr:0xabcdef}).values.sr).toBe(0xabcdef);
  expect(standParts(one(sr(2))).inputs[0]).toMatchObject({kind:'switches',count:16});
 });
});

describe('DS1307 real-time clock',()=>{
 it('reads hours, minutes and seconds like the DS3231 and starts a halted clock',()=>{
  expect(Object.keys(i2cCatalog.DS1307.measurements)).toEqual(['hour','minute','second']);
  const d=i2cDrivers([{id:'rtc',model:'DS1307',address:0x68}]);
  expect(d.includes).toContain('#include <RTClib.h>');
  expect(d.globals).toContain('static RTC_DS1307 studio_i2c_0;');
  expect(d.setup).toEqual(['  studio_i2c_0_ready = studio_i2c_0.begin(&Wire);','  if (studio_i2c_0_ready && !studio_i2c_0.isrunning()) studio_i2c_0.adjust(DateTime(F(__DATE__), F(__TIME__)));']);
 });
});

describe('INO export',()=>{
 it('forward-declares studio structs after the includes so .ino prototypes compile',()=>{
  const p:Project={version:1,blocks:[block('number','n',{number:1}),block('pid','pid',{interval:100})],wires:[{source:'n',target:'pid',port:'a'},{source:'n',target:'pid',port:'b'}]};
  const code=generate(p),ino=inoSketch(code),lines=ino.split('\n');
  expect(lines.slice(0,2)).toEqual(['#include <Arduino.h>','#include <math.h>']);
  expect(lines).toContain('struct StudioPID;');
  expect(lines.indexOf('struct StudioPID;')).toBeLessThan(lines.findIndex(l=>l.includes('studio_pid(StudioPID &s')));
  expect(ino.replace(/^\/\/ Forward.*\n(struct \w+;\n)+/m,'')).toBe(code);
  expect(inoSketch('void setup(){}\nvoid loop(){}\n')).toBe('void setup(){}\nvoid loop(){}\n');
 });
});
