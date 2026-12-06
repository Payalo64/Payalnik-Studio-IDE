import {describe,it,expect} from 'vitest';
import {extraBlocks,type ExtraKind} from './extraBlocks';
import {generate,type Block,type Project} from './core';
import {Simulator,type Signal} from './simulator';
const cases:[ExtraKind,Signal,Signal,Signal][]=[
['nand',true,true,false],['nor',false,false,true],['xnor',true,true,true],
['divide',6,4,1.5],['modulo',6,4,2],['absolute',-6,0,6],['minimum',6,4,4],['maximum',6,4,6],['sqrt',9,0,3],['power',2,3,8],['negate',6,0,-6],['floor',-1.2,0,-2],['ceil',1.2,0,2],['less',4,6,true],['equal',4,4,true],['notEqual',4,6,true],['greaterEqual',4,4,true],['lessEqual',4,4,true],['boolToNumber',true,false,1],['numberToBool',-1,0,true],['percent',25,100,25],['adcToPwm',4095,0,255],
["round",-2.5,0,-3],
["truncate",-2.9,0,-2],
["sin",0,0,0],
["cos",0,0,1],
["tan",0,0,0],
["log",1,0,0],
["log10",100,0,2],
["exp",0,0,1],
["sign",-7,0,-1],
["hypot",3,4,5],
["average2",4,8,6],
["degrees",0,0,0],
["radians",180,0,3.141592653589793],
["limit",12,5,5],
["scale",4,2.5,10]
];
const graph=(kind:ExtraKind,a:Signal,b:Signal):Project=>{
 const block=(id:string,v:Signal):Block=>({id,kind:typeof v==='boolean'?'constant':'number',value:typeof v==='boolean'?v:false,number:typeof v==='number'?v:0,pin:0,x:0,y:0});
 const blocks:Block[]=[block('a',a),{id:'out',kind,value:false,pin:0,x:0,y:0}];
 const wires=[{source:'a',target:'out',port:'a'}];
 if(extraBlocks[kind].arity===2){blocks.push(block('b',b));wires.push({source:'b',target:'out',port:'b'});}
 return {version:1,blocks,wires};
};
describe('additional blocks',()=>{
 it.each(cases)('%s evaluates and generates', (kind,a,b,expected)=>{
 const p=graph(kind,a,b);expect(new Simulator(p).step().values.out).toBe(expected);
 expect(generate(p)).toContain('v_out = ');
 });
 it('defines zero fallback for invalid math',()=>{
 for(const [kind,a,b] of [['divide',1,0],['modulo',1,0],['sqrt',-1,0],['power',-1,0.5],['log',0,0],['log10',-1,0],['exp',10000,0]] as const)
 expect(new Simulator(graph(kind,a,b)).step().values.out).toBe(0);
 });
});
