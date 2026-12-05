import {describe,it,expect} from 'vitest';
import {fastBlocks,fastCpp,freshFast,quadStep,simulateFast,validateFast,FAST_KINDS} from './fastBlocks';
import {generate,type Block,type Kind,type Project} from './core';
import {examples} from './examples';
import {runScenario} from './scenarios';
import {verilogLogic,verilogTestbench} from './fpga';

const b=(id:string,kind:Kind,extra:Partial<Block>={}):Block=>({id,kind,pin:0,value:false,interval:1000,x:0,y:0,...extra});
describe('fast blocks',()=>{
 it('decode quadrature steps in both directions and ignore skips',()=>{
  const fwd=[0,2,3,1,0],back=[0,1,3,2,0];
  expect(fwd.slice(1).reduce((s,c,i)=>s+quadStep(fwd[i],c),0)).toBe(4);
  expect(back.slice(1).reduce((s,c,i)=>s+quadStep(back[i],c),0)).toBe(-4);
  expect(quadStep(0,3)).toBe(0);
  expect(quadStep(2,2)).toBe(0);
 });
 it('simulate pulses, PWM, frequency and the watchdog in time',()=>{
  const pulse={id:'p',kind:'pulseGen' as const,interval:200000,number:50000},s=freshFast();
  expect([0,40,50,190,200,240,260].map(t=>simulateFast(pulse,s,true,undefined,t))).toEqual([true,true,false,false,true,true,false]);
  const pwm={id:'w',kind:'pwmGen' as const,number:1};
  expect([0,249,250,999,1000].map(t=>simulateFast(pwm,freshFast(),25,undefined,t))).toEqual([true,true,false,false,true]);
  expect(simulateFast(pwm,freshFast(),0,undefined,0)).toBe(false);
  const f={id:'f',kind:'freqMeter' as const,interval:100},fs=freshFast();
  let out:number|boolean=0;for(let t=0;t<=100;t+=10)out=simulateFast(f,fs,(t/10)%2===1,undefined,t);
  expect(out).toBe(50*10/10);
  const d={id:'d',kind:'watchdog' as const,interval:300000},ds=freshFast();
  expect(simulateFast(d,ds,false,false,0)).toBe(false);
  expect(simulateFast(d,ds,false,false,299)).toBe(false);
  expect(simulateFast(d,ds,false,false,300)).toBe(true);
  expect(simulateFast(d,ds,true,false,310)).toBe(true);
  expect(simulateFast(d,ds,true,true,320)).toBe(false);
 });
 it('check parameters',()=>{
  expect(()=>validateFast({id:'f',kind:'freqMeter',interval:50})).toThrow('Invalid fast block setting: f');
  expect(()=>validateFast({id:'p',kind:'pulseGen',interval:100,number:200})).toThrow('Pulse longer than its period: p');
  expect(()=>validateFast({id:'w',kind:'pwmGen',number:0})).toThrow();
  for(const k of FAST_KINDS)validateFast({id:'x',kind:k,...Object.fromEntries(fastBlocks[k].params.map(x=>[x.field,x.default]))});
 });
 it('generate C++ for microcontrollers',()=>{
  const c=fastCpp({id:'q',kind:'quadrature'},p=>'in_'+p);
  expect(c.body).toContain('const uint8_t cur = (in_a ? 2 : 0) | (in_b ? 1 : 0);');
  expect(fastCpp({id:'w',kind:'pwmGen',number:1000},()=>'x').body).toContain('(micros() % 1000UL) < (uint32_t)(floor(constrain(round(x), 0.0, 100.0) * 1000.0 / 100.0));');
  const ex=examples.find(e=>e.id==='fast-blocks')!.project;
  const code=generate(ex);
  for(const s of ['static uint32_t fq_n_freq = 0, fq_t_freq = 0;','pg_t_pulse = micros();','wd_trip_dog','qd_pos_pos'])expect(code).toContain(s);
 });
 it('pass their example scenarios in the simulator and become Verilog',()=>{
  const ex=examples.find(e=>e.id==='fast-blocks')!.project;
  for(const s of ex.scenarios!)expect(runScenario(ex,s).failures).toEqual([]);
  const v=verilogLogic(ex);
  for(const s of ["localparam [63:0] PP_pulse = (64'd200000 * CLK_HZ) / 64'd1000000","wire gate_freq = (ms - st_freq) >= 32'd1000;","localparam [63:0] WT_dog","wire [3:0] k_pos = {ab_pos, v_encA, v_encB};","if (!pause)"])expect(v).toContain(s);
  expect(verilogLogic({...ex,fpga:{board:'tangnano9k',pins:{},fast:['encA']}})).toContain('wire v_encA = SYNC ? sy_encA[1] : in_encA;');
  expect(verilogTestbench(ex,ex.scenarios![0])).toContain('PASS');
 });
 it('fit wires of the right types',()=>{
  const p:Project={version:1,blocks:[b('n','number',{number:50}),b('w','pwmGen',{number:1000}),b('o','output',{pin:9})],wires:[{source:'n',target:'w',port:'a'},{source:'w',target:'o',port:'a'}]};
  expect(generate(p)).toContain('bool v_w');
 });
});
