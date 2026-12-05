import {describe,it,expect} from 'vitest';
import {addPort,blockOutputs,blockPorts,checkMacro,deleteMacro,expandMacros,macroFromSelection,macroView,newMacro,removePort,renameMacro,renamePort,setPortType,withMacroView,type MacroDef} from './macros';
import {generate,type Block,type Kind,type Project,type Wire} from './core';
import {Simulator} from './simulator';
import {validateBoard} from './boards';
import {checkProject} from './check';
import {parseProject,serializeProject,emptyDoc} from './projectFile';
import {localize} from './messages';

const b=(id:string,kind:Kind,extra:Partial<Block>={}):Block=>({id,kind,pin:0,value:false,interval:1000,x:0,y:0,...extra});
const w=(source:string,target:string,port='a',from?:string):Wire=>({source,target,port,...(from?{from}:{})});
/** Start/stop latch with an on-delay: start → SR → TON → output. */
const plain=():Project=>({version:1,blocks:[b('start','input',{pin:32}),b('stop','input',{pin:33}),b('sr','sr'),b('ton','timer',{interval:300}),b('lamp','output',{pin:25}),b('motor','output',{pin:26})],
 wires:[w('start','sr','a'),w('stop','sr','b'),w('sr','ton'),w('ton','lamp'),w('sr','motor')]});
/** The same latch as a macro «Пуск із затримкою» with inputs start/stop and outputs run/ready. */
const latch:MacroDef={id:'latch',name:'Пуск із затримкою',inputs:[{name:'start',type:'bool'},{name:'stop',type:'bool'}],outputs:[{name:'run',type:'bool'},{name:'ready',type:'bool'}],
 blocks:[b('i1','macroIn',{port:'start'}),b('i2','macroIn',{port:'stop'}),b('sr','sr'),b('ton','timer',{interval:300}),b('o1','macroOut',{port:'run'}),b('o2','macroOut',{port:'ready'})],
 wires:[w('i1','sr','a'),w('i2','sr','b'),w('sr','ton'),w('sr','o1'),w('ton','o2')]};
const withMacro=(n=1):Project=>({version:1,macros:[latch],
 blocks:[b('start','input',{pin:32}),b('stop','input',{pin:33}),...Array.from({length:n},(_,i)=>b('m'+(i+1),'macro',{macro:'latch'})),b('lamp','output',{pin:25}),b('motor','output',{pin:26})],
 wires:[...Array.from({length:n},(_,i)=>[w('start','m'+(i+1),'start'),w('stop','m'+(i+1),'stop')]).flat(),w('m1','lamp','a','ready'),w('m1','motor','a','run')]});
function run(p:Project,steps:Record<string,boolean>[]){const s=new Simulator(p);return steps.map(i=>{const v=s.step(i,100).values;return [v.lamp,v.motor];});}
const script=[{start:true,stop:false},{start:false,stop:false},{start:false,stop:false},{start:false,stop:false},{start:false,stop:false},{start:false,stop:true},{start:false,stop:false}];

describe('macros',()=>{
 it('expand into prefixed copies that behave like the original scheme',()=>{
  const x=expandMacros(withMacro());
  expect(x.blocks.map(q=>q.id).sort()).toEqual(['lamp','m1_sr','m1_ton','motor','start','stop']);
  expect(x.wires).toContainEqual(w('start','m1_sr','a'));
  expect(x.wires).toContainEqual(w('m1_ton','lamp'));
  expect(x.wires.every(q=>q.from===undefined)).toBe(true);
  expect(run(withMacro(),script)).toEqual(run(plain(),script));
  expect(generate(withMacro())).toContain('m1_ton');
 });
 it('give every instance its own state',()=>{
  const p=withMacro(2);
  const x=expandMacros(p);
  expect(x.blocks.filter(q=>q.kind==='timer').map(q=>q.id).sort()).toEqual(['m1_ton','m2_ton']);
  expect(validateBoard(p,'esp32dev')).toEqual([]);
 });
 it('leave projects without macro blocks untouched',()=>{const p=plain();expect(expandMacros(p)).toBe(p);});
 it('nest, pass inputs straight through and refuse recursion',()=>{
  const wrap:MacroDef={id:'wrap',name:'Обгортка',inputs:[{name:'go',type:'bool'},{name:'halt',type:'bool'}],outputs:[{name:'q',type:'bool'},{name:'echo',type:'bool'}],
   blocks:[b('a','macroIn',{port:'go'}),b('h','macroIn',{port:'halt'}),b('inner','macro',{macro:'latch'}),b('q','macroOut',{port:'q'}),b('e','macroOut',{port:'echo'})],
   wires:[w('a','inner','start'),w('h','inner','stop'),w('inner','q','a','ready'),w('a','e')]};
  const p:Project={version:1,macros:[latch,wrap],blocks:[b('start','input',{pin:32}),b('stop','input',{pin:33}),b('top','macro',{macro:'wrap'}),b('lamp','output',{pin:25}),b('motor','output',{pin:26})],
   wires:[w('start','top','go'),w('stop','top','halt'),w('top','lamp','a','q'),w('top','motor','a','echo')]};
  const x=expandMacros(p);
  expect(x.blocks.map(q=>q.id).sort()).toEqual(['lamp','motor','start','stop','top_inner_sr','top_inner_ton']);
  expect(x.wires).toContainEqual(w('start','motor'));
  expect(x.wires).toContainEqual(w('top_inner_ton','lamp'));
  const self:MacroDef={...latch,id:'loop',blocks:[...latch.blocks,b('again','macro',{macro:'loop'})]};
  expect(()=>expandMacros({...withMacro(),macros:[self],blocks:withMacro().blocks.map(q=>q.kind==='macro'?{...q,macro:'loop'}:q)})).toThrow('Macro uses itself: loop');
 });
 it('report wiring and content problems',()=>{
  const p=withMacro();
  expect(()=>expandMacros({...p,wires:p.wires.filter(q=>!(q.target==='m1'&&q.port==='stop'))})).toThrow('Macro input not connected: m1.stop');
  expect(()=>expandMacros({...p,blocks:p.blocks.map(q=>q.kind==='macro'?{...q,macro:'nope'}:q)})).toThrow('Unknown macro: m1');
  expect(()=>expandMacros({...p,macros:[{...latch,blocks:[...latch.blocks,b('led','output',{pin:2})]}]})).toThrow('Block not allowed in a macro: latch.led');
  expect(()=>expandMacros({...p,macros:[{...latch,wires:latch.wires.filter(q=>q.target!=='o2')}]})).toThrow('Macro output not connected inside: latch.ready');
  expect(()=>expandMacros({...plain(),blocks:[...plain().blocks,b('x','macroIn',{port:'a'})]})).toThrow('outside a macro');
  expect(localize('Macro input not connected: m1.stop')).toContain('не під\'єднано');
  const issues=checkProject({...p,wires:p.wires.filter(q=>!(q.target==='m1'&&q.port==='stop'))},'esp32dev');
  expect(issues.find(i=>i.blockId==='m1')).toBeDefined();
  expect(checkMacro({...latch,wires:[...latch.wires,w('ton','o1')].filter(q=>!(q.source==='sr'&&q.target==='o1'))},[latch])).toEqual([]);
  expect(checkMacro({...latch,inputs:[...latch.inputs,{name:'spare',type:'number'}]},[latch])).toEqual(['Macro input is not used inside: spare']);
 });
 it('know the ports of macro blocks',()=>{
  const m=b('m1','macro',{macro:'latch'});
  expect(blockPorts(m,[latch])).toEqual(['start','stop']);
  expect(blockOutputs(m,[latch])).toEqual(['run','ready']);
  expect(blockPorts(b('o','macroOut',{port:'run'}))).toEqual(['a']);
  expect(blockOutputs(b('o','macroOut'))).toEqual([]);
  expect(blockOutputs(b('n','not'))).toEqual(['out']);
 });
 it('are made from a selection, with outside wires as ports',()=>{
  const r=macroFromSelection(plain(),['sr','ton'],'latch1','Засувка');
  expect(r.macro.inputs).toEqual([{name:'in1',type:'bool'},{name:'in2',type:'bool'}]);
  expect(r.macro.outputs).toEqual([{name:'out1',type:'bool'},{name:'out2',type:'bool'}]);
  expect(r.project.blocks.some(q=>q.id==='sr')).toBe(false);
  expect(r.project.blocks.find(q=>q.id==='latch1')).toMatchObject({kind:'macro',macro:'latch1'});
  expect(checkMacro(r.macro,r.project.macros!)).toEqual([]);
  expect(run(r.project,script)).toEqual(run(plain(),script));
  expect(()=>macroFromSelection(plain(),['start','sr'],'x','x')).toThrow('Block not allowed in a macro: start');
  expect(()=>macroFromSelection(plain(),[],'x','x')).toThrow('Select blocks');
 });
 it('are edited through a view of the project',()=>{
  const p=withMacro(),v=macroView(p,'latch');
  expect(v.blocks).toBe(latch.blocks);
  const edited=withMacroView(p,'latch',{...v,blocks:[...v.blocks,b('spare','not')],variables:[{name:'x',type:'bool',initial:false}]});
  expect(edited.blocks).toBe(p.blocks);
  expect(edited.macros![0].blocks.some(q=>q.id==='spare')).toBe(true);
  expect(edited.variables).toEqual([{name:'x',type:'bool',initial:false}]);
 });
 it('are saved in the project file',()=>{
  const text=serializeProject({...emptyDoc(),logic:withMacro()},'esp32dev','test');
  expect(parseProject(text).doc.logic.macros).toEqual([latch]);
  const bad=JSON.parse(text);bad.logic.macros[0].inputs.push({name:'start',type:'bool'});
  expect(()=>parseProject(JSON.stringify(bad))).toThrow();
 });
});

describe('macro library',()=>{
 it('renames, retypes, adds and removes ports everywhere they are wired',()=>{
  let p=withMacro(2);
  p=renamePort(p,'latch','inputs','start','go');
  expect(p.macros![0].inputs[0].name).toBe('go');
  expect(p.macros![0].blocks.find(q=>q.id==='i1')!.port).toBe('go');
  expect(p.wires).toContainEqual(w('start','m2','go'));
  p=renamePort(p,'latch','outputs','ready','done');
  expect(p.wires).toContainEqual(w('m1','lamp','a','done'));
  expect(run(p,script)).toEqual(run(plain(),script));
  expect(()=>renamePort(p,'latch','inputs','go','stop')).toThrow('Port name already used');
  expect(()=>renamePort(p,'latch','inputs','go','1x')).toThrow('Invalid port name');
  p=addPort(p,'latch','inputs','number');
  expect(p.macros![0].inputs.at(-1)).toEqual({name:'in1',type:'number'});
  expect(p.macros![0].blocks.some(q=>q.kind==='macroIn'&&q.port==='in1')).toBe(true);
  p=removePort(p,'latch','outputs','done');
  expect(p.wires.some(q=>q.from==='done')).toBe(false);
  expect(p.macros![0].blocks.some(q=>q.port==='done')).toBe(false);
  expect(setPortType(p,'latch','inputs','in1','bool').macros![0].inputs.at(-1)!.type).toBe('bool');
 });
 it('creates, renames and deletes macros only when unused',()=>{
  const r=newMacro(plain(),'Новий');
  expect(r.macro.id).toBe('macro1');
  expect(checkMacro(r.macro,[r.macro])).toEqual(['Macro output not connected inside: macro1.out1']);
  expect(renameMacro(r.project,'macro1','Інший').macros![0].name).toBe('Інший');
  expect(deleteMacro(r.project,'macro1').macros).toEqual([]);
  expect(()=>deleteMacro(withMacro(),'latch')).toThrow('Macro is used: m1');
 });
});
