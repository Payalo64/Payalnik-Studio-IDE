import {describe,it,expect} from 'vitest';
import boardsTxt from '../src-tauri/firmware/boards.txt?raw';
import {boards,validateBoard,digitalPins,LIMITED_BLOCKS,LIMITED_PERIPHERALS} from './boards';
import {generate,type Project,type Kind,type Block} from './core';
import {peripherals} from './peripherals';
import {localize} from './messages';

const block=(kind:Kind,id:string,extra:Partial<Block>={}):Block=>({id,kind,pin:0,x:0,y:0,value:false,...extra});
const one=(b:Block):Project=>({version:1,blocks:[b],wires:[]});
const row=(id:string)=>boardsTxt.split(/\r?\n/).map(l=>l.trim()).find(l=>l.startsWith(id+'|'))!.split('|');

describe('ATtiny85',()=>{
 const t=boards.attiny85;
 it('exposes PB0–PB4 with ADC on PB2/PB3/PB4 and PWM on PB0/PB1/PB4 (PB5 is RESET)',()=>{
  expect(t.gpio).toEqual([0,1,2,3,4]);expect(digitalPins(t)).toEqual([0,1,2,3,4]);
  expect(t.adc).toEqual([2,3,4]);expect(t.pwm).toEqual([0,1,4]);
  expect(()=>validateBoard(one(block('output','o',{pin:5})),'attiny85')).toThrow('unavailable');
  expect(()=>validateBoard(one(block('adc','a',{pin:0})),'attiny85')).toThrow('no ADC');
  expect(()=>validateBoard(one(block('pwm','p',{pin:2})),'attiny85')).toThrow('no supported PWM');
  expect(validateBoard(one(block('adc','a',{pin:3})),'attiny85')).toEqual([]);
 });
 it('builds with ATTinyCore 1.5.2 at 8 MHz internal in PlatformIO and Arduino CLI',()=>{
  expect(row('attiny85')).toEqual(['attiny85','atmelavr','atmelavr@5.1.0','attiny85','ATTinyCore:avr:attinyx5:chip=85,clock=8internal']);
 });
 it('reads ADC channels, not pin numbers, through analogRead',()=>{
  const c=generate(one(block('adc','a',{pin:4})));
  expect(c).toContain('#define STUDIO_ADC_CH(p) ((p) == 2 ? A1 : (p) == 4 ? A2 : A3)');
  expect(c).toContain('analogRead(STUDIO_ADC_CH(pin))');
  expect(c).toContain('studio_adc(4)');
 });
 it('rejects library blocks, I²C, colour displays and the serial UI',()=>{
  for(const kind of ['dht22Temp','servo','ws2812','rfid','sdlog'] as Kind[])
   expect(()=>validateBoard(one(block(kind,'x',{pin:1,pins:{}})),'attiny85'),kind).toThrow('without libraries');
  expect(()=>validateBoard(one(block('uiBool','u')),'attiny85')).toThrow('without libraries: uiBool');
  expect(()=>validateBoard({version:1,blocks:[],wires:[],i2c:{bus:{sda:0,scl:2,frequency:100000},devices:[]}},'attiny85')).toThrow('without libraries: i2c');
  expect(localize('This board supports only blocks without libraries: servo')).toContain('лише блоки без бібліотек');
 });
 it('accepts every library-free peripheral',()=>{
  // Every library-free peripheral except the 8-wire keypad fits the 5 GPIO of an ATtiny85.
  for(const kind of LIMITED_PERIPHERALS.filter(k=>k!=='keypad'))expect(peripherals[kind as keyof typeof peripherals].roles.length,kind).toBeLessThanOrEqual(5);
  expect(peripherals.keypad.roles).toHaveLength(8);
  expect(validateBoard(one(block('tm1637','tm',{pins:{clk:0,dio:1}})),'attiny85')).toEqual([]);
 });
 it('warns when a project is too big for 8 KB flash',()=>{
  const many:Project={version:1,blocks:Array.from({length:LIMITED_BLOCKS+1},(_,i)=>block('number','n'+i,{number:i})),wires:[]};
  const w=validateBoard(many,'attiny85');
  expect(w).toHaveLength(1);expect(localize(w[0])).toContain('8 КБ');
  expect(validateBoard({...many,blocks:many.blocks.slice(1)},'attiny85')).toEqual([]);
 });
});

describe('LGT8F328P',()=>{
 const l=boards.lgt8f328p;
 it('is a Nano-compatible pinout where A6/A7 are also digital',()=>{
  expect(l.gpio).toHaveLength(22);expect(l.inputOnly).toEqual([]);expect(l.analogOnly).toEqual([]);
  expect(validateBoard(one(block('output','o',{pin:21})),'lgt8f328p')).toEqual([]);
  expect(validateBoard(one(block('adc','a',{pin:20})),'lgt8f328p')).toEqual([]);
 });
 it('builds only with Arduino CLI and the lgt8fx core',()=>{
  expect(l.cliOnly).toBe(true);
  expect(row('lgt8f328p')).toEqual(['lgt8f328p','atmelavr','-','-','lgt8fx:avr:328']);
 });
 it('allows library-free blocks but not library ones',()=>{
  expect(()=>validateBoard(one(block('ds18b20Temp','d',{pin:2})),'lgt8f328p')).toThrow('without libraries');
  expect(validateBoard(one(block('hcsr04','h',{pins:{trig:2,echo:3}})),'lgt8f328p')).toEqual([]);
 });
});
