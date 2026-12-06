import {describe,it,expect} from 'vitest';
import {generate,ports,inputType,outputType,type Block,type Project} from './core';
import {validateBoard,boards} from './boards';
import {Simulator} from './simulator';
import {autoPins,joystickAxis,peripherals} from './peripherals';
import {standParts} from './stand';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const buzzer=(extra:Partial<Block>={})=>block('buzzer','bz',{pins:{out:25},number:2000,...extra});
const sonar=(extra:Partial<Block>={})=>block('hcsr04','us',{pins:{trig:26,echo:27},interval:100,...extra});
const encoder=()=>block('encoder','enc',{pins:{clk:32,dt:33}});
const stepper=(extra:Partial<Block>={})=>block('stepper','sm',{pins:{step:18,dir:19},number:400,...extra});
const project=(blocks:Block[],wires:Project['wires']=[]):Project=>({version:1,blocks,wires});

describe('peripheral blocks',()=>{
 it('expose ports and signal types',()=>{
  expect(ports('buzzer')).toEqual(['a']);expect(inputType('buzzer')).toBe('bool');expect(outputType('buzzer')).toBeNull();
  expect(ports('hcsr04')).toEqual([]);expect(outputType('hcsr04')).toBe('number');
  expect(ports('encoder')).toEqual(['reset']);expect(inputType('encoder')).toBe('bool');
  expect(ports('stepper')).toEqual(['a']);expect(inputType('stepper')).toBe('number');expect(outputType('stepper')).toBe('number');
 });
 it('generate setup, state and loop code without third-party libraries',()=>{
  const p=project([block('input','in',{pin:4}),block('adc','a',{pin:34}),buzzer(),sonar(),encoder(),stepper()],
   [{source:'in',target:'bz',port:'a'},{source:'in',target:'enc',port:'reset'},{source:'a',target:'sm',port:'a'}]);
  const c=generate(p);
  expect(c).toContain('tone(25, 2000);');expect(c).toContain('noTone(25);');
  expect(c).toContain('pinMode(26, OUTPUT);');expect(c).toContain('pinMode(27, INPUT);');expect(c).toContain('pulseIn(27, HIGH, 25000UL)');
  expect(c).toContain('pinMode(32, INPUT_PULLUP);');expect(c).toContain('static const int8_t T[16]');expect(c).toContain('if (v_in) enc_p_enc = 0;');
  expect(c).toContain('studio_to_int(v_a)');expect(c).toContain('const uint32_t half = 1250UL;');
  expect(c).not.toMatch(/#include <(?!Arduino|math)/);
 });
 it.each<[string,Block[]]>([
  ['duplicate pin across blocks',[block('input','in',{pin:25}),buzzer()]],
  ['duplicate pin inside one block',[sonar({pins:{trig:26,echo:26}})]],
  ['missing pin',[sonar({pins:{trig:26}})]],
 ])('rejects %s',(_,blocks)=>expect(()=>generate(project(blocks))).toThrow('Invalid or duplicate GPIO'));
 it.each<[string,Block]>([
  ['buzzer frequency',buzzer({number:20}),],
  ['sonar period',sonar({interval:10})],
  ['stepper speed',stepper({number:0})],
 ])('rejects out-of-range %s',(_,b)=>expect(()=>generate(project([b]))).toThrow('Invalid parameter'));
});

describe('board checks for peripherals',()=>{
 it('allows inputs on input-only pins but not outputs',()=>{
  expect(()=>validateBoard(project([sonar({pins:{trig:26,echo:34}})]),'esp32dev')).not.toThrow();
  expect(()=>validateBoard(project([sonar({pins:{trig:34,echo:27}})]),'esp32dev')).toThrow('input-only');
  expect(()=>validateBoard(project([buzzer({pins:{out:70}})]),'esp32dev')).toThrow('unavailable');
 });
 it('warns about 5 V echo on 3.3 V boards and Timer2 on AVR',()=>{
  expect(validateBoard(project([sonar()]),'esp32dev')).toContain(peripherals.hcsr04.note);
  expect(validateBoard(project([buzzer({pins:{out:8}})]),'uno')).toContain(peripherals.buzzer.note);
  expect(validateBoard(project([sonar({pins:{trig:8,echo:9}})]),'uno')).not.toContain(peripherals.hcsr04.note);
 });
 it('auto-assigns distinct pins suited to each role',()=>{
  const pins=autoPins('hcsr04',boards.esp32dev,new Set([0,2]));
  expect(pins.trig).not.toBe(pins.echo);
  expect(boards.esp32dev.inputOnly).not.toContain(pins.trig);
  expect([0,2]).not.toContain(pins.trig);expect(boards.esp32dev.caution).not.toContain(pins.trig);
  expect(()=>validateBoard(project([sonar({pins}),buzzer({pins:autoPins('buzzer',boards.esp32dev,new Set(Object.values(pins)))})]),'esp32dev')).not.toThrow();
 });
});

describe('peripheral simulation',()=>{
 it('the stepper approaches its target at the set speed and stops there',()=>{
  const p=project([block('number','t',{number:100}),stepper()],[{source:'t',target:'sm',port:'a'}]);
  const s=new Simulator(p);
  expect(s.step({},100).values.sm).toBe(40);expect(s.step({},100).values.sm).toBe(80);expect(s.step({},100).values.sm).toBe(100);expect(s.step({},100).values.sm).toBe(100);
 });
 it('the encoder follows the stand and resets to zero',()=>{
  const p=project([block('input','r',{pin:4}),encoder()],[{source:'r',target:'enc',port:'reset'}]);
  const s=new Simulator(p);
  expect(s.step({enc:3,r:false}).values.enc).toBe(3);expect(s.step({enc:5,r:true}).values.enc).toBe(0);expect(s.step({enc:7,r:false}).values.enc).toBe(2);
 });
 it('the sonar reports the stand distance and 0 outside its range',()=>{
  const s=new Simulator(project([sonar()]));
  expect(s.step({us:57}).values.us).toBe(57);expect(s.step({us:1}).values.us).toBe(0);expect(s.step({}).values.us).toBe(100);
 });
 it('appear on the virtual stand',()=>{
  const {inputs,outputs}=standParts(project([buzzer(),sonar(),encoder(),stepper()]));
  expect(inputs.map(i=>i.kind)).toEqual(['distance','encoder']);expect(outputs.map(o=>o.kind)).toEqual(['stepper','buzzer']);
 });
});

describe('JOYSTICK AXIS',()=>{
 const j=(pin:number,dz=8)=>({id:'jx',kind:'joystick',pin:0,value:false,number:dz,pins:{axis:pin},x:0,y:0}) as Project['blocks'][number];
 it('maps the ADC to −100…100 with a dead zone, the same in firmware and simulator',()=>{
  expect(joystickAxis(2047.5,8)).toBe(0);
  expect(joystickAxis(2100,8)).toBe(0);
  expect(joystickAxis(4095,8)).toBe(100);
  expect(joystickAxis(0,8)).toBe(-100);
  expect(joystickAxis(3071.25,0)).toBeCloseTo(50,6);
  const code=generate({version:1,blocks:[j(34)],wires:[]});
  expect(code).toContain('const double c = (studio_adc(34) - 2047.5) / 20.475, m = fabs(c); v_jx = m <= 8.0 ? 0.0 : copysign(fmin(100.0, (m - 8.0) * 100.0 / (100.0 - 8.0)), c);');
  const sim=new Simulator({version:1,blocks:[j(34)],wires:[]});
  expect(sim.step({}).values.jx).toBe(0);
  expect(sim.step({jx:4095}).values.jx).toBe(100);
 });
 it('needs an ADC pin and picks one',()=>{
  expect(()=>validateBoard({version:1,blocks:[j(5)],wires:[]},'esp32dev')).toThrow('GPIO 5 has no ADC');
  expect(boards.esp32dev.adc).toContain(autoPins('joystick',boards.esp32dev,new Set()).axis);
 });
});
