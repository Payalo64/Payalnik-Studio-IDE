import {describe,it,expect} from 'vitest';
import {generate,ports,inputType,outputType,type Block,type Project} from './core';
import {validateBoard} from './boards';
import {Simulator} from './simulator';
import {peripherals,tm1637Text,max7219Text,servoChannel,LEDC_CHANNELS} from './peripherals';
import {standParts,segments,rgbLevels} from './stand';
import {parseProject,serializeProject,emptyDoc} from './projectFile';
import {isKind} from './kinds';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const servo=(id='sv',sig=18)=>block('servo',id,{pins:{sig}});
const strip=(extra:Partial<Block>={})=>block('ws2812','np',{pins:{din:23},number:10,color:'#ff8000',...extra});
const tm=(extra:Partial<Block>={})=>block('tm1637','tm',{pins:{clk:21,dio:22},number:4,...extra});
const mx=(extra:Partial<Block>={})=>block('max7219','mx',{pins:{din:25,clk:26,cs:27},interval:1,...extra});
const project=(blocks:Block[],wires:Project['wires']=[]):Project=>({version:1,blocks,wires});
const fed=(...targets:string[])=>project([block('number','n',{number:42}),...targets.map(t=>t==='sv'?servo():t==='np'?strip():t==='tm'?tm():mx())],targets.map(t=>({source:'n',target:t,port:'a'})));

describe('display and actuator blocks',()=>{
 it('take one number input and have no output',()=>{
  for(const k of ['servo','ws2812','tm1637','max7219'] as const){expect(ports(k)).toEqual(['a']);expect(inputType(k)).toBe('number');expect(outputType(k)).toBeNull();expect(isKind(k)).toBe(true);}
 });
 it('drive TM1637, MAX7219 and the ESP32 servo without libraries',()=>{
  const c=generate(fed('sv','tm','mx'));
  expect(c).toContain('struct StudioTM1637');expect(c).toContain('tm_tm.begin(21, 22);');expect(c).toContain('tm_tm.show(v_n, 4);');
  expect(c).toContain('struct StudioMAX7219');expect(c).toContain('mx_mx.begin(25, 26, 27);');expect(c).toContain('mx_mx.show(v_n, 1);');
  expect(c).toContain('sv_sv.attach(18, 0, 0);');expect(c).toContain('ledcAttach(p, 50, 14);');expect(c).toContain('ledcSetup(ch, 50, 14);');
  expect(c).not.toContain('Adafruit_NeoPixel');
 });
 it('emit each runtime once however many blocks use it',()=>{
  const c=generate(project([block('number','n',{number:90}),servo('a',18),servo('b',19)],[{source:'n',target:'a',port:'a'},{source:'n',target:'b',port:'a'}]));
  expect(c.split('struct StudioServo {').length-1).toBe(2);// ESP32 and Servo.h variants
  expect(c).toContain('sv_a.attach(18, 0, 0);');expect(c).toContain('sv_b.attach(19, 1, 0);');
 });
 it('pass the PWM pin count to servos so ESP32 core 2.x channels avoid analogWrite',()=>{
  const c=generate(project([block('number','n',{number:90}),block('pwm','p',{pin:4}),servo()],[{source:'n',target:'p',port:'a'},{source:'n',target:'sv',port:'a'}]));
  expect(c).toContain('sv_sv.attach(18, 0, 1);');
 });
 it('use Adafruit NeoPixel for WS2812 with the chosen colour',()=>{
  const c=generate(fed('np'));
  expect(c).toContain('#include <Adafruit_NeoPixel.h>');
  expect(c).toContain('static Adafruit_NeoPixel np_np(10, 23, NEO_GRB + NEO_KHZ800);');
  expect(c).toContain('np_np.Color(255, 128, 0)');expect(c).toContain('isnan(pct) ? 0');
 });
 it.each<[string,Block]>([
  ['strip without colour',strip({color:undefined})],
  ['strip with bad colour',strip({color:'red'})],
  ['strip too long',strip({number:301})],
  ['TM1637 brightness',tm({number:8})],
  ['MAX7219 decimals',mx({interval:4})],
 ])('reject %s',(_,b)=>expect(()=>generate(project([b]))).toThrow());
 it('limit servos and strips to four each',()=>{
  const servos=(n:number)=>project([block('number','n',{number:90}),...Array.from({length:n},(_,i)=>servo('s'+i,12+i))],Array.from({length:n},(_,i)=>({source:'n',target:'s'+i,port:'a'})));
  expect(()=>generate(servos(5))).toThrow('Too many servo blocks');
  expect(()=>generate(servos(4))).not.toThrow();
 });
});

describe('servo LEDC channels (arduino-esp32 2.x)',()=>{
 it('sit right under analogWrite on an odd channel, never on the tone timer',()=>{
  expect(servoChannel(16,0,0)).toBe(15);expect(servoChannel(16,1,0)).toBe(13);expect(servoChannel(16,2,1)).toBe(12);
  expect(servoChannel(6,0,3)).toBe(2);expect(servoChannel(6,1,1)).toBe(2);expect(servoChannel(6,1,2)).toBe(-1);expect(servoChannel(6,3,0)).toBe(-1);
 });
 it('never share a timer with analogWrite or tone',()=>{
  for(const total of [6,8,16])for(let pwm=0;pwm<=total;pwm++)for(let s=0;s<4;s++){
   const ch=servoChannel(total,pwm,s);if(ch<0)continue;
   const analog=new Set(Array.from({length:pwm},(_,i)=>total-1-i));
   expect(ch>=2).toBe(true);expect(analog.has(ch)).toBe(false);expect(analog.has(ch^1)).toBe(false);
  }
 });
 it('are checked per board',()=>{
  const many=(n:number,pwm:number)=>project([...Array.from({length:n},(_,i)=>servo('s'+i,[0,1,3,4][i])),...Array.from({length:pwm},(_,i)=>block('pwm','p'+i,{pin:[5,18,19,21][i]}))]);
  expect(LEDC_CHANNELS['esp32-c3-devkitm-1']).toBe(6);
  expect(()=>validateBoard(many(4,0),'esp32-c3-devkitm-1')).not.toThrow();
  expect(()=>validateBoard(many(3,1),'esp32-c3-devkitm-1')).toThrow('Not enough LEDC channels');
  expect(()=>validateBoard(many(2,2),'esp32-c3-devkitm-1')).not.toThrow();
  expect(()=>validateBoard(many(4,4),'esp32dev')).not.toThrow();
 });
 it('reject PWM on the AVR timer the Servo library takes',()=>{
  const p=(pin:number)=>project([servo('s',7),block('pwm','p',{pin})]);
  expect(()=>validateBoard(p(9),'uno')).toThrow('PWM is unavailable');
  expect(()=>validateBoard(p(5),'uno')).not.toThrow();
  expect(()=>validateBoard(p(45),'megaatmega2560')).toThrow('PWM is unavailable');
  expect(()=>validateBoard(p(9),'megaatmega2560')).not.toThrow();
 });
});

describe('display text',()=>{
 it.each<[number,string]>([[0,'   0'],[42,'  42'],[-5,'  -5'],[9999,'9999'],[9999.4,'9999'],[9999.5,'----'],[-999,'-999'],[-999.5,'----'],[2.5,'   3'],[-2.5,'  -3'],[NaN,'----'],[Infinity,'----']])
  ('TM1637 shows %s',(v,t)=>expect(tm1637Text(v)).toBe(t));
 it.each<[number,number,string]>([[0,0,'       0'],[12.34,1,'     12.3'],[0.05,2,'     0.05'],[-0.5,1,'     -0.5'],[-1.25,1,'     -1.3'],[99999999,0,'99999999'],[99999999.5,0,'--------'],[-9999999,0,'-9999999'],[-9999999.5,0,'--------'],[1234567.8,1,'1234567.8'],[NaN,2,'--------']])
  ('MAX7219 shows %s with %s decimals',(v,d,t)=>expect(max7219Text(v,d)).toBe(t));
 it('maps text to wokwi segment arrays with decimal points',()=>{
  const s=segments('12.3');
  expect(s).toHaveLength(3);
  expect(s[0]).toEqual([0,1,1,0,0,0,0,0]);expect(s[1][7]).toBe(1);expect(s[2]).toEqual([1,1,1,1,0,0,1,0]);
  expect(segments(' -')).toEqual([[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,1,0]]);
  expect(rgbLevels('#ff0080')).toEqual({r:1,g:0,b:128/255});
 });
});

describe('simulation and stand',()=>{
 it('follow the generated code',()=>{
  const sim=new Simulator(fed('sv','np','tm','mx'));
  const f=sim.step({},100);
  expect(f.values.sv).toBe(42);expect(f.values.np).toBe(4);expect(f.values.tm).toBe(42);expect(f.values.mx).toBe(42);
 });
 it('keep the servo still on NaN and below the 0.5° deadband, like the firmware',()=>{
  const p=project([block('adc','a',{pin:34}),block('multiply','m'),block('number','k',{number:0.01}),servo()],[{source:'a',target:'m',port:'a'},{source:'k',target:'m',port:'b'},{source:'m',target:'sv',port:'a'}]);
  const sim=new Simulator(p);
  expect(sim.step({a:1000},100).values.sv).toBe(10);
  expect(sim.step({a:1040},100).values.sv).toBe(10);
  expect(sim.step({a:1050},100).values.sv).toBe(10.5);
  expect(sim.step({a:4095},100).values.sv).toBe(40.95);
 });
 it('place the parts on the bench',()=>{
  const {outputs}=standParts(fed('sv','np','tm','mx'));
  expect(outputs.map(o=>o.kind)).toEqual(['servo','digits','strip','digits']);// sorted by first pin
  expect(outputs[2]).toMatchObject({count:10,color:'#ff8000'});
  expect(outputs[3]).toMatchObject({model:'MAX7219',digits:8,decimals:1});
 });
 it('survive save and load',()=>{
  const logic=fed('sv','np','tm','mx');
  const back=parseProject(serializeProject({...emptyDoc(),logic},'esp32dev','0.9.1'));
  expect(back.doc.logic.blocks.find(b=>b.id==='np')?.color).toBe('#ff8000');
 });
 it('describe the new kinds in Ukrainian',()=>{
  for(const k of ['servo','ws2812','tm1637','max7219'] as const)expect(peripherals[k].note).toMatch(/[а-яіїєґ]/i);
 });
});
