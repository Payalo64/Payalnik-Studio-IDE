import {describe,it,expect} from 'vitest';
import {Simulator} from './simulator';
import {generate,type Block,type Kind,type Project} from './core';
import {statefulBlocks,type StatefulKind} from './statefulBlocks';
const b=(id:string,kind:Kind,pin=0):Block=>({id,kind,pin,value:false,x:0,y:0,interval:100});
const graph=(kind:StatefulKind):Project=>{
 const n=statefulBlocks[kind].arity;
 return {version:1,blocks:[...(n>0?[b('a','input',4)]:[]),...(n>1?[b('b','input',5)]:[]),b('q',kind)],wires:[...(n>0?[{source:'a',target:'q',port:'a'}]:[]),...(n>1?[{source:'b',target:'q',port:'b'}]:[])]};
};
const sequence=(kind:StatefulKind,inputs:boolean[])=>{const s=new Simulator(graph(kind));return inputs.map(a=>s.step({a},100).values.q);};
describe('stateful blocks',()=>{
 it('rising edge',()=>expect(sequence('rising',[false,true,true,false,true])).toEqual([false,true,false,false,true]));
 it('falling edge',()=>expect(sequence('falling',[false,true,true,false,false])).toEqual([false,false,false,true,false]));
 it('toggle',()=>expect(sequence('toggle',[false,true,true,false,true])).toEqual([false,true,true,true,false]));
 it('memory',()=>expect(sequence('memory',[false,true,false,true])).toEqual([false,false,true,false]));
 it('SR and RS priorities',()=>{expect(new Simulator(graph('sr')).step({a:true,b:true}).values.q).toBe(true);expect(new Simulator(graph('rs')).step({a:true,b:true}).values.q).toBe(false);});
 it('TOF',()=>expect(sequence('tof',[false,true,false,false])).toEqual([false,true,true,false]));
 it('TP',()=>expect(sequence('tp',[false,true,true,false,true])).toEqual([false,true,false,false,true]));
 it('BLINK',()=>expect(sequence('blink',[false,true,true,true,false])).toEqual([false,true,false,true,false]));
 it('CLOCK',()=>expect(sequence('clock',[false,false,false])).toEqual([true,false,true]));
 it('generates all stateful blocks',()=>{for(const kind of Object.keys(statefulBlocks) as StatefulKind[])expect(generate(graph(kind))).toContain('v_q = q;');});
 it('reset clears state',()=>{const s=new Simulator(graph('toggle'));s.step({a:true});s.reset();expect(s.step({a:false}).values.q).toBe(false);});
});
