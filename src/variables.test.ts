import {describe,it,expect} from 'vitest';
import {Simulator} from './simulator';
import {generate,ports,outputType,inputType,type Block,type Project} from './core';
import {coerce,toInt,validateVariables,kindFor,type Variable} from './variables';
import {parseProject,serializeProject,emptyDoc} from './projectFile';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,interval:1000,x:0,y:0,...extra});
/** x := x + step every cycle; the classic read-modify-write that needs start-of-cycle reads. */
function accumulator(type:Variable['type'],step:number,initial=0):Project{
 return {version:1,variables:[{name:'x',type,initial}],blocks:[block('getNumber','rd',{variable:'x'}),block('number','k',{number:step}),block('add','sum'),block('setNumber','wr',{variable:'x'})],
  wires:[{source:'rd',target:'sum',port:'a'},{source:'k',target:'sum',port:'b'},{source:'sum',target:'wr',port:'a'}]};
}

describe('variable blocks',()=>{
 it('have the right ports and signal types',()=>{
  expect(ports('getBool')).toEqual([]);expect(ports('setNumber')).toEqual(['a']);
  expect(outputType('getNumber')).toBe('number');expect(outputType('setBool')).toBeNull();expect(inputType('setBool')).toBe('bool');
  expect(kindFor('int',true)).toBe('getNumber');expect(kindFor('bool',false)).toBe('setBool');
 });
 it('read the value from the start of the cycle and write for the next one',()=>{
  const s=new Simulator(accumulator('real',1.5));
  expect(s.step().values.rd).toBe(0);expect(s.step().values.rd).toBe(1.5);
  const f=s.step();expect(f.values.rd).toBe(3);expect(f.variables).toEqual({x:4.5});
 });
 it('INT rounds half away from zero and saturates at int32',()=>{
  expect([toInt(2.5),toInt(-2.5),toInt(2.4),toInt(1e12),toInt(-1e12),toInt(Number.NaN)]).toEqual([3,-3,2,2147483647,-2147483648,0]);
  const s=new Simulator(accumulator('int',0.6));
  expect(s.step().variables).toEqual({x:1});expect(s.step().variables).toEqual({x:2});
  expect(coerce('bool',3)).toBe(true);expect(coerce('real',Number.POSITIVE_INFINITY)).toBe(0);
 });
 it('reset restores initial values',()=>{
  const s=new Simulator(accumulator('int',1,10));s.step();s.step();expect(s.variables()).toEqual({x:12});
  s.reset();expect(s.variables()).toEqual({x:10});expect(s.step().values.rd).toBe(10);
 });
 it('a BOOL flag set in one place drives an output elsewhere',()=>{
  const p:Project={version:1,variables:[{name:'alarm',type:'bool',initial:false}],blocks:[block('input','btn',{pin:4}),block('setBool','w',{variable:'alarm'}),block('getBool','r',{variable:'alarm'}),block('output','led',{pin:2})],
   wires:[{source:'btn',target:'w',port:'a'},{source:'r',target:'led',port:'a'}]};
  const s=new Simulator(p);expect(s.step({btn:true}).values.led).toBe(false);expect(s.step({btn:false}).values.led).toBe(true);expect(s.step({btn:false}).values.led).toBe(false);
 });
});

describe('variable code generation',()=>{
 it('declares typed storage, snapshots reads and converts writes',()=>{
  const int=generate(accumulator('int',1,5));
  expect(int).toContain('static int32_t pv_x = 5;');
  expect(int).toContain('const int32_t vs_x = pv_x;');
  expect(int).toContain('double v_rd = vs_x;');
  expect(int).toContain('pv_x = studio_to_int(v_sum);');
  expect(int.indexOf('const int32_t vs_x')).toBeLessThan(int.indexOf('double v_rd'));
  const real=generate(accumulator('real',1,0.25));
  expect(real).toContain('static double pv_x = 0.25;');expect(real).toContain('pv_x = studio_finite(v_sum);');
 });
 it('skips snapshots for variables nobody reads',()=>{
  const p:Project={version:1,variables:[{name:'unused',type:'bool',initial:true}],blocks:[],wires:[]};
  const c=generate(p);expect(c).toContain('static bool pv_unused = true;');expect(c).not.toContain('vs_unused');
 });
 it.each<[string,Project]>([
  ['unknown variable',{version:1,variables:[],blocks:[block('getBool','r',{variable:'nope'})],wires:[]}],
  ['missing binding',{version:1,variables:[{name:'a',type:'bool',initial:false}],blocks:[block('getBool','r')],wires:[]}],
  ['type mismatch',{version:1,variables:[{name:'n',type:'int',initial:0}],blocks:[block('getBool','r',{variable:'n'})],wires:[]}],
 ])('rejects %s',(_,p)=>expect(()=>generate(p)).toThrow('Invalid variable binding'));
 it('allows one writer per variable',()=>{
  const p:Project={version:1,variables:[{name:'a',type:'bool',initial:false}],blocks:[block('constant','c'),block('setBool','w1',{variable:'a'}),block('setBool','w2',{variable:'a'})],wires:[{source:'c',target:'w1',port:'a'},{source:'c',target:'w2',port:'a'}]};
  expect(()=>generate(p)).toThrow('more than one writer');
 });
});

describe('variable validation',()=>{
 it.each([
  [[{name:'1abc',type:'bool',initial:false}]],
  [[{name:'a',type:'bool',initial:false},{name:'A',type:'int',initial:0}]],
  [[{name:'a',type:'int',initial:1.5}]],
  [[{name:'a',type:'real',initial:Number.NaN}]],
  [[{name:'a',type:'bool',initial:0}]],
  [[{name:'a',type:'word',initial:0}]],
  [[{name:'a'.repeat(40),type:'bool',initial:false}]],
 ])('rejects %j',vars=>expect(()=>validateVariables(vars)).toThrow('Invalid variable'));
 it('accepts a missing list as empty',()=>{expect(validateVariables(undefined)).toEqual([]);});
 it('variables survive the .payalnik round trip',()=>{
  const doc={...emptyDoc(),logic:accumulator('int',2,7)};
  expect(parseProject(serializeProject(doc,'uno','0.8.0')).doc.logic.variables).toEqual([{name:'x',type:'int',initial:7}]);
 });
});
