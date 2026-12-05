import type {Block,Kind,Project,Wire} from './core';
import {inputType,outputType,ports,usesPin} from './core';
import {isSensor} from './sensors';
import {isPeripheral} from './peripherals';
import {isLinkKind} from './link';
import {isModbusKind} from './modbus';

/**
 * Macros: a part of a scheme saved as one block with named inputs and outputs, kept in the project
 * («бібліотека макросів») and edited in its own canvas tab.
 *
 * Inside a macro, «MACRO IN» blocks bring an input in and «MACRO OUT» blocks take an output out;
 * a macro block on the scheme (kind "macro") has one input handle per input and one output handle per
 * output. A wire from a macro output names it in `from`.
 *
 * Everything downstream — generator, simulator, board checks — works on the expanded project:
 * each macro block is replaced by a copy of its contents with ids «<block>_<inner>», so every
 * instance keeps its own timers and counters. Macros hold logic only: no pins, modules, buses,
 * links or variable writers, which would clash between instances. Macros may use other macros (up to
 * MACRO_DEPTH levels), never themselves.
 */
export type MacroPort={name:string;type:'bool'|'number'};
export type MacroDef={id:string;name:string;inputs:MacroPort[];outputs:MacroPort[];blocks:Block[];wires:Wire[]};
export const MACRO_KINDS=['macro','macroIn','macroOut'] as const;
export type MacroKind=typeof MACRO_KINDS[number];
export const isMacroKind=(k:string):k is MacroKind=>(MACRO_KINDS as readonly string[]).includes(k);
export const MACRO_LIMIT=32, MACRO_PORTS=8, MACRO_BLOCKS=200, MACRO_DEPTH=4;
export const MACRO_ID=/^[A-Za-z][A-Za-z0-9_]{0,23}$/;
export const PORT_NAME=/^[A-Za-z][A-Za-z0-9_]{0,11}$/;
const NAME=/^[^<>&"\\\u0000-\u001f]{1,24}$/;
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);

/** Blocks a macro may contain: logic only (no pins, modules, buses, links, UI inputs or variable writers). */
export const macroAllowed=(k:Kind)=>!usesPin(k)&&!isSensor(k)&&!isPeripheral(k)&&!isLinkKind(k)&&!isModbusKind(k)
 &&!['i2cRead','i2cPort','i2cText','uiBool','uiNumber','setBool','setNumber'].includes(k);

const portsOk=(v:unknown)=>Array.isArray(v)&&v.length<=MACRO_PORTS&&v.every(x=>isObj(x)&&typeof x.name==='string'&&PORT_NAME.test(x.name)&&(x.type==='bool'||x.type==='number'))
 &&new Set(v.map(x=>(x as MacroPort).name)).size===v.length;
/** Shape check for project files; `block` and `wire` are the project file's own checks. */
export function validateMacros(v:unknown,block:(b:unknown)=>boolean,wire:(w:unknown)=>boolean):MacroDef[]|undefined{
 if(v===undefined)return undefined;
 if(!Array.isArray(v)||v.length>MACRO_LIMIT)throw Error('Invalid macros');
 const ids=new Set<string>();
 for(const m of v){
  if(!isObj(m)||typeof m.id!=='string'||!MACRO_ID.test(m.id)||ids.has(m.id)||typeof m.name!=='string'||!NAME.test(m.name)||!portsOk(m.inputs)||!portsOk(m.outputs)
   ||!Array.isArray(m.blocks)||m.blocks.length>MACRO_BLOCKS||!m.blocks.every(block)||!Array.isArray(m.wires)||!m.wires.every(wire))throw Error('Invalid macros');
  ids.add(m.id);
 }
 return v as MacroDef[];
}

/** Input ports of a block: a macro block's come from its definition. */
export function blockPorts(b:Block,macros:readonly MacroDef[]=[]):string[]{
 if(b.kind==='macro')return macros.find(m=>m.id===b.macro)?.inputs.map(x=>x.name)??[];
 if(b.kind==='macroOut')return ['a'];
 if(b.kind==='macroIn')return [];
 return ports(b.kind);
}
/** Output handles: "out" for ordinary blocks, the output names for a macro block, none for MACRO OUT. */
export function blockOutputs(b:Block,macros:readonly MacroDef[]=[]):string[]{
 if(b.kind==='macro')return macros.find(m=>m.id===b.macro)?.outputs.map(x=>x.name)??[];
 if(b.kind==='macroIn')return ['out'];
 if(b.kind==='macroOut')return [];
 return outputType(b.kind)===null?[]:['out'];
}
/** Signal type of an output; `current` is the macro being edited (for MACRO IN). */
export function blockOutType(b:Block,handle:string,macros:readonly MacroDef[]=[],current?:MacroDef):'bool'|'number'|null{
 if(b.kind==='macro')return macros.find(m=>m.id===b.macro)?.outputs.find(x=>x.name===handle)?.type??null;
 if(b.kind==='macroIn')return current?.inputs.find(x=>x.name===b.port)?.type??null;
 if(b.kind==='macroOut')return null;
 return outputType(b.kind);
}
export function blockInType(b:Block,port:string,macros:readonly MacroDef[]=[],current?:MacroDef):'bool'|'number'|null{
 if(b.kind==='macro')return macros.find(m=>m.id===b.macro)?.inputs.find(x=>x.name===port)?.type??null;
 if(b.kind==='macroOut')return current?.outputs.find(x=>x.name===b.port)?.type??null;
 if(b.kind==='macroIn')return null;
 return inputType(b.kind);
}

/** The project as seen while a macro is edited: its blocks and wires, everything else shared. */
export function macroView(p:Project,id:string):Project{
 const m=p.macros?.find(x=>x.id===id);
 return m?{...p,blocks:m.blocks,wires:m.wires}:p;
}
/** Writes an edited macro view back: its blocks and wires into the macro, the rest into the project. */
export function withMacroView(p:Project,id:string,view:Project):Project{
 return {...view,blocks:p.blocks,wires:p.wires,macros:(view.macros??p.macros??[]).map(m=>m.id===id?{...m,blocks:view.blocks,wires:view.wires}:m)};
}

/** A new macro made from a selection: the selected blocks move into it, outside wires become ports. */
export function macroFromSelection(p:Project,ids:readonly string[],id:string,name:string):{project:Project;macro:MacroDef;block:Block}{
 const inside=new Set(ids),picked=p.blocks.filter(b=>inside.has(b.id));
 if(!picked.length)throw Error('Select blocks for the macro');
 const bad=picked.find(b=>!macroAllowed(b.kind));
 if(bad)throw Error('Block not allowed in a macro: '+bad.id);
 const macros=p.macros??[];
 const inputs:MacroPort[]=[],outputs:MacroPort[]=[],blocks:Block[]=picked.map(b=>structuredClone(b)),wires:Wire[]=[],outer:Wire[]=[];
 const minX=Math.min(...picked.map(b=>b.x)),minY=Math.min(...picked.map(b=>b.y)),maxX=Math.max(...picked.map(b=>b.x));
 const free=(base:string,taken:{name:string}[])=>{for(let n=1;;n++)if(!taken.some(t=>t.name===base+n))return base+n;};
 const typeOf=(src:Block,from?:string)=>blockOutType(src,from??'out',macros);
 // Wires coming in: one input per outside source (one source feeding two blocks is one input).
 const inBy=new Map<string,string>();
 for(const w of p.wires){
  const s=inside.has(w.source),t=inside.has(w.target);
  if(s&&t){wires.push({...w});continue;}
  if(!s&&t){
   const key=w.source+'|'+(w.from??'');
   let name=inBy.get(key);
   if(!name){
    const type=typeOf(p.blocks.find(b=>b.id===w.source)!,w.from);if(!type)throw Error('Invalid project');
    name=free('in',inputs);inputs.push({name,type});inBy.set(key,name);
    blocks.push({id:'in_'+name,kind:'macroIn',port:name,pin:0,value:false,x:minX-200,y:minY+inputs.length*80,interval:1000});
    outer.push({source:w.source,target:id,port:name,...(w.from?{from:w.from}:{})});
   }
   wires.push({source:'in_'+name,target:w.target,port:w.port});
  }
 }
 // Wires going out: one output per inside source.
 const outBy=new Map<string,string>();
 for(const w of p.wires){
  if(!inside.has(w.source)||inside.has(w.target))continue;
  const key=w.source+'|'+(w.from??'');
  let name=outBy.get(key);
  if(!name){
   const type=typeOf(p.blocks.find(b=>b.id===w.source)!,w.from);if(!type)throw Error('Invalid project');
   name=free('out',outputs);outputs.push({name,type});outBy.set(key,name);
   blocks.push({id:'out_'+name,kind:'macroOut',port:name,pin:0,value:false,x:maxX+260,y:minY+outputs.length*80,interval:1000});
   wires.push({source:w.source,target:'out_'+name,port:'a',...(w.from?{from:w.from}:{})});
  }
  outer.push({source:id,target:w.target,port:w.port,from:name});
 }
 if(inputs.length>MACRO_PORTS||outputs.length>MACRO_PORTS)throw Error('Macro has too many inputs or outputs');
 const macro:MacroDef={id,name,inputs,outputs,blocks,wires};
 const block:Block={id,kind:'macro',macro:id,pin:0,value:false,interval:1000,x:minX,y:minY};
 const project={...p,blocks:[...p.blocks.filter(b=>!inside.has(b.id)),block],wires:[...p.wires.filter(w=>!inside.has(w.source)&&!inside.has(w.target)),...outer],macros:[...macros,macro]};
 return {project,macro,block};
}

type Logic={blocks:Block[];wires:Wire[]};
/** Expands the macro blocks of one level; MACRO IN/OUT of the level itself stay. */
function expand(logic:Logic,defs:readonly MacroDef[],stack:string[]):Logic{
 if(!logic.blocks.some(b=>b.kind==='macro'))return logic;
 const blocks:Block[]=[],wires:Wire[]=[];
 // For each instance: where each input goes inside, and which inside source each output is.
 const consumers=new Map<string,{target:string;port:string}[]>();
 const outputs=new Map<string,{source:string;from?:string}>();
 const instances=new Map<string,Block>();
 for(const b of logic.blocks){
  if(b.kind!=='macro'){blocks.push(b);continue;}
  const def=defs.find(m=>m.id===b.macro);
  if(!def)throw Error('Unknown macro: '+b.id);
  if(stack.includes(def.id))throw Error('Macro uses itself: '+def.id);
  if(stack.length>=MACRO_DEPTH)throw Error('Macros nested too deep: '+b.id);
  instances.set(b.id,b);
  for(const x of def.blocks)if(!macroAllowed(x.kind))throw Error('Block not allowed in a macro: '+def.id+'.'+x.id);
  const inner=expand({blocks:def.blocks,wires:def.wires},defs,[...stack,def.id]);
  const ins=new Map(inner.blocks.filter(x=>x.kind==='macroIn').map(x=>[x.id,x.port!]));
  const outs=new Map(inner.blocks.filter(x=>x.kind==='macroOut').map(x=>[x.id,x.port!]));
  for(const [,name] of ins)if(!def.inputs.some(i=>i.name===name))throw Error('Macro input block has no port: '+def.id+'.'+name);
  for(const [,name] of outs)if(!def.outputs.some(o=>o.name===name))throw Error('Macro output block has no port: '+def.id+'.'+name);
  const rename=(id:string)=>b.id+'_'+id;
  for(const x of inner.blocks)if(x.kind!=='macroIn'&&x.kind!=='macroOut')blocks.push({...x,id:rename(x.id)});
  for(const w of inner.wires){
   const inName=ins.get(w.source),outName=outs.get(w.target);
   if(outName!==undefined){
    if(outputs.has(b.id+'.'+outName))throw Error('Macro output has two sources: '+def.id+'.'+outName);
    outputs.set(b.id+'.'+outName,inName!==undefined?{source:'@'+b.id+'.'+inName}:{source:rename(w.source),...(w.from?{from:w.from}:{})});
   }else if(inName!==undefined){
    const key=b.id+'.'+inName;consumers.set(key,[...consumers.get(key)??[],{target:rename(w.target),port:w.port}]);
   }else wires.push({...w,source:rename(w.source),target:rename(w.target)});
  }
  for(const o of def.outputs)if(!outputs.has(b.id+'.'+o.name))throw Error('Macro output not connected inside: '+def.id+'.'+o.name);
 }
 // The real source of a signal, following macro outputs and «input straight to output» passages.
 const feeds=new Map(logic.wires.filter(w=>instances.has(w.target)).map(w=>[w.target+'.'+w.port,w]));
 const resolve=(source:string,from:string|undefined,depth=0):{source:string;from?:string}|null=>{
  if(depth>64)throw Error('Macro wiring loops');
  if(source.startsWith('@')){const w=feeds.get(source.slice(1));return w?resolve(w.source,w.from,depth+1):null;}
  if(!instances.has(source))return {source,...(from?{from}:{})};
  const o=outputs.get(source+'.'+(from??''));
  if(!o)throw Error('Unknown macro output: '+source+'.'+(from??''));
  return resolve(o.source,o.from,depth+1);
 };
 const add=(w:Wire)=>{const r=resolve(w.source,w.from);if(!r)return;const n:Wire={source:r.source,target:w.target,port:w.port};if(r.from)n.from=r.from;wires.push(n);};
 for(const w of wires.splice(0))add(w);
 for(const w of logic.wires){
  if(instances.has(w.target))continue;
  add(w);
 }
 for(const [key,list] of consumers){
  const w=feeds.get(key);
  if(!w)throw Error('Macro input not connected: '+key);
  for(const c of list)add({source:w.source,...(w.from?{from:w.from}:{}),target:c.target,port:c.port});
 }
 return {blocks,wires};
}

/**
 * The project with every macro block replaced by its contents, ready for the generator and the
 * simulator. A project without macro blocks comes back unchanged.
 */
export function expandMacros(p:Project):Project{
 if(p.blocks.some(b=>b.kind==='macroIn'||b.kind==='macroOut'))throw Error('Macro input or output outside a macro');
 if(!p.blocks.some(b=>b.kind==='macro'))return p;
 const out=expand({blocks:p.blocks,wires:p.wires},p.macros??[],[]);
 if(out.wires.some(w=>w.from!==undefined))throw Error('Invalid project');
 return {...p,blocks:out.blocks,wires:out.wires};
}

/** Checks a macro's own contents and port types (used by the editor while it is open). */
export function checkMacro(def:MacroDef,defs:readonly MacroDef[]):string[]{
 const problems:string[]=[];
 const byId=new Map(def.blocks.map(b=>[b.id,b]));
 for(const b of def.blocks)if(!macroAllowed(b.kind))problems.push('Block not allowed in a macro: '+b.id);
 for(const w of def.wires){
  const s=byId.get(w.source),t=byId.get(w.target);if(!s||!t)continue;
  const out=blockOutType(s,w.from??'out',defs,def),inp=blockInType(t,w.port,defs,def);
  if(out!==inp)problems.push('Signal type mismatch: '+t.id);
 }
 for(const port of def.inputs)if(!def.blocks.some(b=>b.kind==='macroIn'&&b.port===port.name))problems.push('Macro input is not used inside: '+port.name);
 for(const port of def.outputs)if(!def.wires.some(w=>byId.get(w.target)?.kind==='macroOut'&&byId.get(w.target)!.port===port.name))problems.push('Macro output not connected inside: '+def.id+'.'+port.name);
 return problems;
}

// ---------- Library edits (the «Макроси» panel) ----------

type Dir='inputs'|'outputs';
/** Applies `f` to the scheme and to the contents of every macro. */
function everyLogic(p:Project,f:(l:Logic)=>Logic):Project{
 const top=f({blocks:p.blocks,wires:p.wires});
 return {...p,...top,macros:(p.macros??[]).map(m=>({...m,...f({blocks:m.blocks,wires:m.wires})}))};
}
const freeName=(base:string,taken:readonly {name:string}[])=>{for(let n=1;;n++)if(!taken.some(t=>t.name===base+n))return base+n;};
const def=(p:Project,id:string)=>{const m=p.macros?.find(x=>x.id===id);if(!m)throw Error('Unknown macro: '+id);return m;};
const putDef=(p:Project,m:MacroDef):Project=>({...p,macros:(p.macros??[]).map(x=>x.id===m.id?m:x)});
const portKind=(dir:Dir)=>dir==='inputs'?'macroIn':'macroOut';

/** A new, empty macro with one input and one output. */
export function newMacro(p:Project,name:string):{project:Project;macro:MacroDef}{
 const macros=p.macros??[];
 if(macros.length>=MACRO_LIMIT)throw Error('Too many macros');
 let n=1;while(macros.some(m=>m.id==='macro'+n)||p.blocks.some(b=>b.id==='macro'+n))n++;
 const macro:MacroDef={id:'macro'+n,name,inputs:[{name:'in1',type:'bool'}],outputs:[{name:'out1',type:'bool'}],
  blocks:[{id:'in_in1',kind:'macroIn',port:'in1',pin:0,value:false,interval:1000,x:0,y:80},{id:'out_out1',kind:'macroOut',port:'out1',pin:0,value:false,interval:1000,x:480,y:80}],wires:[]};
 return {project:{...p,macros:[...macros,macro]},macro};
}
export function renameMacro(p:Project,id:string,name:string):Project{
 if(!NAME.test(name))throw Error('Invalid macro name');
 return putDef(p,{...def(p,id),name});
}
/** Where a macro is used: blocks on the scheme or inside other macros. */
export const macroUses=(p:Project,id:string)=>[...p.blocks.filter(b=>b.kind==='macro'&&b.macro===id).map(b=>b.id),
 ...(p.macros??[]).flatMap(m=>m.blocks.filter(b=>b.kind==='macro'&&b.macro===id).map(b=>m.id+'.'+b.id))];
export function deleteMacro(p:Project,id:string):Project{
 const used=macroUses(p,id);
 if(used.length)throw Error('Macro is used: '+used.join(', '));
 return {...p,macros:(p.macros??[]).filter(m=>m.id!==id)};
}
/** Adds a port and its MACRO IN / MACRO OUT block inside. */
export function addPort(p:Project,id:string,dir:Dir,type:'bool'|'number'):Project{
 const m=def(p,id);
 if(m[dir].length>=MACRO_PORTS)throw Error('Macro has too many inputs or outputs');
 const name=freeName(dir==='inputs'?'in':'out',m[dir]);
 const xs=m.blocks.filter(b=>b.kind===portKind(dir)).map(b=>b.y);
 const block:Block={id:freeName(dir==='inputs'?'in_':'out_',m.blocks.map(b=>({name:b.id}))),kind:portKind(dir),port:name,pin:0,value:false,interval:1000,
  x:dir==='inputs'?Math.min(0,...m.blocks.map(b=>b.x)):Math.max(480,...m.blocks.map(b=>b.x)),y:(xs.length?Math.max(...xs):0)+80};
 return putDef(p,{...m,[dir]:[...m[dir],{name,type}],blocks:[...m.blocks,block]});
}
/** Renames a port everywhere: the port list, the blocks inside and the wires of every macro block. */
export function renamePort(p:Project,id:string,dir:Dir,from:string,to:string):Project{
 const m=def(p,id);
 if(from===to)return p;
 if(!PORT_NAME.test(to))throw Error('Invalid port name: '+to);
 if(m[dir].some(x=>x.name===to))throw Error('Port name already used: '+to);
 if(!m[dir].some(x=>x.name===from))throw Error('Unknown macro port: '+from);
 const inst=(l:Logic)=>new Set(l.blocks.filter(b=>b.kind==='macro'&&b.macro===id).map(b=>b.id));
 const q=everyLogic(p,l=>{const ids=inst(l);return {blocks:l.blocks,wires:l.wires.map(w=>dir==='inputs'?(ids.has(w.target)&&w.port===from?{...w,port:to}:w):(ids.has(w.source)&&w.from===from?{...w,from:to}:w))};});
 const n=def(q,id);
 return putDef(q,{...n,[dir]:n[dir].map(x=>x.name===from?{...x,name:to}:x),blocks:n.blocks.map(b=>b.kind===portKind(dir)&&b.port===from?{...b,port:to}:b)});
}
export function setPortType(p:Project,id:string,dir:Dir,name:string,type:'bool'|'number'):Project{
 const m=def(p,id);
 return putDef(p,{...m,[dir]:m[dir].map(x=>x.name===name?{...x,type}:x)});
}
/** Removes a port, its blocks inside and the wires of every macro block that used it. */
export function removePort(p:Project,id:string,dir:Dir,name:string):Project{
 const inst=(l:Logic)=>new Set(l.blocks.filter(b=>b.kind==='macro'&&b.macro===id).map(b=>b.id));
 const q=everyLogic(p,l=>{const ids=inst(l);return {blocks:l.blocks,wires:l.wires.filter(w=>dir==='inputs'?!(ids.has(w.target)&&w.port===name):!(ids.has(w.source)&&w.from===name))};});
 const m=def(q,id);
 const gone=new Set(m.blocks.filter(b=>b.kind===portKind(dir)&&b.port===name).map(b=>b.id));
 return putDef(q,{...m,[dir]:m[dir].filter(x=>x.name!==name),blocks:m.blocks.filter(b=>!gone.has(b.id)),wires:m.wires.filter(w=>!gone.has(w.source)&&!gone.has(w.target))});
}
