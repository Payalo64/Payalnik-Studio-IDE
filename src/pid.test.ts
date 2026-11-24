import {describe,it,expect} from 'vitest';
import {defaultPID,freshPID,pidStep,pidConfig} from './pid';
import {Simulator} from './simulator';
import {generate,type Block,type Project} from './core';
const block=(id:string,kind:Block['kind'],extra:Partial<Block>={}):Block=>({id,kind,pin:0,value:false,number:0,interval:100,x:0,y:0,...extra});
describe('PID controller',()=>{
 it('saturates and avoids windup',()=>{const s=freshPID(),c={...defaultPID,kp:1,ki:1,max:10};expect(pidStep(s,100,0,0,100,c)).toBe(10);for(let t=100;t<=1000;t+=100)pidStep(s,100,0,t,100,c);expect(s.integral).toBe(0);expect(pidStep(s,0,0,1100,100,c)).toBe(0);});
 it('holds output until sample time',()=>{const s=freshPID();expect(pidStep(s,10,0,0,100,defaultPID)).toBe(10);expect(pidStep(s,20,0,50,100,defaultPID)).toBe(10);expect(pidStep(s,20,0,100,100,defaultPID)).toBeCloseTo(20.2);});
 it('rejects invalid gains and bounds',()=>{expect(()=>pidConfig({...defaultPID,kp:-1})).toThrow();expect(()=>pidConfig({...defaultPID,min:300})).toThrow();});
 it('generates and simulates a connected PID',()=>{const p:Project={version:1,blocks:[block('sp','number',{number:10}),block('pv','number',{number:2}),block('p','pid')],wires:[{source:'sp',target:'p',port:'a'},{source:'pv',target:'p',port:'b'}]};expect(generate(p)).toContain('studio_pid(pid_p,v_sp,v_pv');expect(new Simulator(p).step().values.p).toBe(8);});
});
describe('counter U/D',()=>{it('counts rising edges, cancels simultaneous edges, resets',()=>{const p:Project={version:1,blocks:[block('u','input',{pin:1}),block('d','input',{pin:2}),block('r','input',{pin:3}),block('c','counterUD')],wires:[{source:'u',target:'c',port:'a'},{source:'d',target:'c',port:'b'},{source:'r',target:'c',port:'reset'}]};const s=new Simulator(p);expect(s.step({u:true}).values.c).toBe(1);expect(s.step({u:true}).values.c).toBe(1);s.step({});expect(s.step({u:true,d:true}).values.c).toBe(1);s.step({});expect(s.step({d:true}).values.c).toBe(0);s.step({});expect(s.step({d:true}).values.c).toBe(-1);expect(s.step({r:true}).values.c).toBe(0);expect(generate(p)).toContain('INT32_MAX');});});
