import {describe,it,expect} from 'vitest';
import {Simulator} from './simulator';
import type {Block,Kind,Project,Wire} from './core';
const b=(id:string,kind:Kind,extra:Partial<Block>={}):Block=>({id,kind,pin:0,value:false,x:0,y:0,...extra});
const w=(source:string,target:string,port='a'):Wire=>({source,target,port});
const p=(blocks:Block[],wires:Wire[]=[]):Project=>({version:1,blocks,wires});
describe('virtual FBD runtime',()=>{
 it('evaluates GPIO in topological order',()=>{const s=new Simulator(p([b('out','output',{pin:25}),b('a','input',{pin:32})],[w('a','out')]));expect(s.step({a:true}).values.out).toBe(true);expect(s.step({a:false}).values.out).toBe(false);});
 it('evaluates all boolean combinations',()=>{const s=new Simulator(p([b('a','input',{pin:32}),b('b','input',{pin:33}),b('and','and'),b('or','or'),b('xor','xor'),b('not','not')],[...['and','or','xor'].flatMap(k=>[w('a',k),w('b',k,'b')]),w('a','not')]));for(const a of [false,true])for(const b of [false,true]){const v=s.step({a,b}).values;expect(v.and).toBe(a&&b);expect(v.or).toBe(a||b);expect(v.xor).toBe(a!==b);expect(v.not).toBe(!a);}});
 it('clamps ADC and PWM',()=>{const s=new Simulator(p([b('adc','adc',{pin:34}),b('pwm','pwm',{pin:25})],[w('adc','pwm')]));expect(s.step({adc:5000}).values).toMatchObject({adc:4095,pwm:255});expect(s.step({adc:-20}).values).toMatchObject({adc:0,pwm:0});});
 it('uses deterministic TON time and resets on low',()=>{const s=new Simulator(p([b('a','input'),b('t','timer',{interval:200})],[w('a','t')]));expect(s.step({a:true},0).values.t).toBe(false);expect(s.step({a:true},199).values.t).toBe(false);expect(s.step({a:true},1).values.t).toBe(true);expect(s.step({a:false},10).values.t).toBe(false);expect(s.step({a:true},200).values.t).toBe(false);});
 it('counts rising edges and supports reset',()=>{const s=new Simulator(p([b('a','input'),b('c','counter')],[w('a','c')]));expect(s.step({a:true}).values.c).toBe(1);expect(s.step({a:true}).values.c).toBe(1);s.step({a:false});expect(s.step({a:true}).values.c).toBe(2);s.reset();expect(s.step({a:false},0)).toMatchObject({time:0,values:{c:0}});});
 it('evaluates arithmetic and comparison',()=>{const s=new Simulator(p([b('a','number',{number:6}),b('b','number',{number:4}),b('sum','add'),b('sub','subtract'),b('mul','multiply'),b('gt','greater')],['sum','sub','mul','gt'].flatMap(k=>[w('a',k),w('b',k,'b')])));expect(s.step().values).toMatchObject({sum:10,sub:2,mul:24,gt:true});});
 it('simulates virtual UI signals',()=>{const s=new Simulator(p([b('sw','uiBool'),b('slider','uiNumber'),b('c','constant',{value:true})]));expect(s.step({sw:true,slider:200}).values).toMatchObject({sw:true,slider:100,c:true});});
 it('rejects cyclic and incomplete graphs',()=>{expect(()=>new Simulator(p([b('a','not')],[w('a','a')]))).toThrow('Cycle');expect(()=>new Simulator(p([b('a','not')]))).toThrow('Missing input');});
 it('rejects invalid virtual time',()=>{const s=new Simulator(p([]));expect(()=>s.step({},-1)).toThrow('Invalid simulation time step');});
});
