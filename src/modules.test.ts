import {describe,it,expect} from 'vitest';
import {generate,ports,inputType,outputType,type Block,type Project} from './core';
import {validateBoard} from './boards';
import {Simulator} from './simulator';
import {HALF_STEP,peripherals} from './peripherals';
import {standParts} from './stand';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const pir=()=>block('pir','pir',{pins:{out:27}});
const scale=(extra:Partial<Block>={})=>block('hx711','hx',{pins:{dout:32,sck:33},number:420,...extra});
const uln=(extra:Partial<Block>={})=>block('uln2003','ul',{pins:{in1:16,in2:17,in3:18,in4:19},number:500,...extra});
const sr=()=>block('hc595','sr',{pins:{ds:21,shcp:22,stcp:23}});
const project=(blocks:Block[],wires:Project['wires']=[]):Project=>({version:1,blocks,wires});
const all=()=>project([block('input','b',{pin:4}),block('number','n',{number:100}),pir(),scale(),uln(),sr()],[
 {source:'b',target:'hx',port:'tare'},{source:'n',target:'ul',port:'a'},
 ...[0,1,2,3,4,5,6,7].map(i=>({source:i%2?'b':'pir',target:'sr',port:'d'+i}))]);

describe('module blocks',()=>{
 it('expose ports and types',()=>{
  expect(ports('pir')).toEqual([]);expect(outputType('pir')).toBe('bool');
  expect(ports('hx711')).toEqual(['tare']);expect(inputType('hx711')).toBe('bool');expect(outputType('hx711')).toBe('number');
  expect(ports('uln2003')).toEqual(['a']);expect(inputType('uln2003')).toBe('number');expect(outputType('uln2003')).toBe('number');
  expect(ports('hc595')).toEqual(['d0','d1','d2','d3','d4','d5','d6','d7']);expect(inputType('hc595')).toBe('bool');expect(outputType('hc595')).toBeNull();
 });
 it('generate drivers without libraries',()=>{
  const c=generate(all());
  expect(c).toContain('bool v_pir = digitalRead(27) == HIGH;');
  expect(c).toContain('struct StudioHX711');expect(c).toContain('hx_hx.begin(32, 33);');expect(c).toContain('if (v_b && hx_hx.ok) hx_off_hx = hx_hx.raw;');expect(c).toContain('/ 420.0');
  expect(c).toContain('static const uint8_t STUDIO_HALF_STEP[8] = {1, 3, 2, 6, 4, 12, 8, 9};');expect(c).toContain('>= 2000UL');expect(c).toContain('studio_uln2003(16, 17, 18, 19, 0);');
  expect(c).toContain('shiftOut(21, 22, MSBFIRST, v);');expect(c).toContain('(v_pir ? 1 : 0) | (v_b ? 2 : 0)');
  expect(c).not.toMatch(/#include <(?!Arduino|math)/);
 });
 it('half-step table energises one or two neighbouring coils',()=>{
  for(let i=0;i<8;i++){const a=HALF_STEP[i],b=HALF_STEP[(i+1)%8];expect([1,2]).toContain(a.toString(2).split('1').length-1);expect((a^b).toString(2).split('1').length-1).toBe(1);}
 });
 it.each<[string,Block]>([
  ['zero HX711 factor',scale({number:0})],
  ['HX711 factor out of range',scale({number:2e7})],
  ['ULN2003 too fast',uln({number:1001})],
  ['ULN2003 missing pin',uln({pins:{in1:16,in2:17,in3:18}})],
 ])('reject %s',(_,b)=>expect(()=>generate(project([block('number','n'),block('input','b',{pin:4}),b],ports(b.kind).map(port=>({source:port==='a'?'n':'b',target:b.id,port}))))).toThrow());
 it('accept a negative HX711 factor (reversed load cell wiring)',()=>{
  expect(generate(project([block('input','b',{pin:4}),scale({number:-420})],[{source:'b',target:'hx',port:'tare'}]))).toContain('/ -420.0');
 });
 it('fit the Uno and keep PIR and DOUT off analog-only pins',()=>{
  expect(()=>validateBoard(all(),'esp32dev')).not.toThrow();
  expect(()=>validateBoard(project([block('pir','p',{pins:{out:20}})]),'nanoatmega328')).toThrow('analog-only');
 });
});

describe('module simulation and stand',()=>{
 it('reads motion and load from the stand and tares',()=>{
  const sim=new Simulator(all());
  let f=sim.step({pir:true,hx:250,b:false},100);
  expect(f.values.pir).toBe(true);expect(f.values.hx).toBe(250);expect(f.values.sr).toBe(0b01010101);
  f=sim.step({pir:false,hx:250,b:true},100);expect(f.values.hx).toBe(0);expect(f.values.sr).toBe(0b10101010);
  f=sim.step({pir:false,hx:400,b:false},100);expect(f.values.hx).toBe(150);
 });
 it('moves the 28BYJ-48 at the set speed',()=>{
  const sim=new Simulator(all());
  expect(sim.step({},100).values.ul).toBe(50);
  expect(sim.step({},100).values.ul).toBe(100);
  expect(sim.step({},100).values.ul).toBe(100);
 });
 it('places PIR, scale, motor and register on the bench',()=>{
  const {inputs,outputs}=standParts(all());
  expect(inputs.map(p=>p.kind)).toEqual(['button','motion','scale']);
  expect(outputs.map(p=>p.kind)).toEqual(['stepper','shift']);
 });
 it('describe every new block in Ukrainian',()=>{
  for(const k of ['pir','hx711','uln2003','hc595'] as const)expect(peripherals[k].note).toMatch(/[а-яіїєґ]/i);
 });
});
