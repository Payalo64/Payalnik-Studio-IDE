import {describe,it,expect} from 'vitest';
import {Simulator} from './simulator';
import {generate,type Block,type Project} from './core';
import type {SignalKind} from './signalBlocks';
const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,interval:1000,x:0,y:0,...extra});
function graph(kind:SignalKind,input=false):Project{return {version:1,blocks:[...(input?[block('adc','input',{pin:34})]:[]),block(kind,'out')],wires:input?[{source:'input',target:'out',port:'a'}]:[]};}
describe('timed signal blocks',()=>{
 it.each([['sineGen',0,1,0,-1],['squareGen',1,1,-1,-1],['triangleGen',-1,0,1,0],['sawGen',-1,-0.5,0,0.5]] as const)('%s quarter periods',(kind,...expected)=>{const p=graph(kind),s=new Simulator(p);expected.forEach((v,i)=>expect(s.step({},i===0?0:250).values.out).toBeCloseTo(Number(v),8));expect(s.step({},250).values.out).toBeCloseTo(Number(expected[0]),8);expect(generate(p)).toContain('studio_phase(sg_out,studio_now,1000UL)');s.reset();expect(s.step({},100).values.out).toBeCloseTo(Number(expected[0]),8);});
 it('low pass uses elapsed time',()=>{const s=new Simulator(graph('lowPass',true));expect(s.step({input:0},0).values.out).toBe(0);expect(s.step({input:100},1000).values.out).toBe(50);expect(s.step({input:100},1000).values.out).toBe(75);});
 it('holds samples until period expires',()=>{const s=new Simulator(graph('sampleHold',true));expect(s.step({input:10},0).values.out).toBe(10);expect(s.step({input:30},999).values.out).toBe(10);expect(s.step({input:30},1).values.out).toBe(30);});
 it('numeric memory returns previous cycle',()=>{const s=new Simulator(graph('numericDelay',true));expect(s.step({input:10}).values.out).toBe(0);expect(s.step({input:20}).values.out).toBe(10);s.reset();expect(s.step({input:30}).values.out).toBe(0);});
 it('rejects invalid period',()=>{const p=graph('sineGen');p.blocks[0].interval=0;expect(()=>generate(p)).toThrow('Invalid timer interval');});
});

describe('control and window filters',()=>{
 it('ramp limits change in both directions',()=>{const s=new Simulator(graph('ramp',true));expect(s.step({input:20},0).values.out).toBe(0);expect(s.step({input:20},1000).values.out).toBe(1);expect(s.step({input:0},500).values.out).toBe(0.5);});
 it('integrator accumulates with elapsed time',()=>{const s=new Simulator(graph('integrator',true));expect(s.step({input:10},0).values.out).toBe(0);expect(s.step({input:10},500).values.out).toBe(5);expect(s.step({input:10},500).values.out).toBe(10);});
 it('derivative handles zero elapsed time',()=>{const s=new Simulator(graph('derivative',true));expect(s.step({input:10},0).values.out).toBe(0);expect(s.step({input:20},0).values.out).toBe(0);expect(s.step({input:20},500).values.out).toBe(20);});
 it('peak hold expires',()=>{const s=new Simulator(graph('peakHold',true));expect(s.step({input:100},0).values.out).toBe(100);expect(s.step({input:10},999).values.out).toBe(100);expect(s.step({input:10},1).values.out).toBe(10);});
 it('moving average uses last five sampled values',()=>{const s=new Simulator(graph('movingAverage',true));for(const n of [1,2,3,4,5])s.step({input:n},1000);expect(s.step({input:100},1).values.out).toBeCloseTo(3);expect(s.step({input:6},999).values.out).toBeCloseTo(4);s.reset();expect(s.step({input:100},0).values.out).toBe(100);});
 it('median rejects an outlier',()=>{const s=new Simulator(graph('medianFilter',true));for(const n of [1,2,1000,3])s.step({input:n},1000);expect(s.step({input:4},1000).values.out).toBe(3);});
 it('hysteresis retains state between symmetric thresholds',()=>{const s=new Simulator(graph('hysteresis',true));expect(s.step({input:1000}).values.out).toBe(1);expect(s.step({input:0}).values.out).toBe(1);});
 it('dead band suppresses small values',()=>{const s=new Simulator(graph('deadBand',true));expect(s.step({input:999}).values.out).toBe(0);expect(s.step({input:1001}).values.out).toBe(1001);});
});
