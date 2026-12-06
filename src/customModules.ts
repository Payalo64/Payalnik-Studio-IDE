import type {Block,Project} from './core';

/**
 * Custom modules: any sensor or device the studio has no block for, described by the user — its
 * pins, parameters, the values it gives the scheme and the commands it takes, and C++ templates
 * for globals, setup() and loop(). Blocks «МОДУЛЬ ▸» read a value, «МОДУЛЬ ◂» set a command,
 * like the I²C devices: the module is configured once, the blocks pick what they use.
 *
 * Templates use placeholders, replaced at generation:
 *   {{pin.<role>}}  the GPIO number            {{param.<name>}}  the parameter value
 *   {{value.<name>}} a double the code assigns  {{command.<name>}} a double the scheme sets
 *   {{id}}          the module id, for unique names
 * The module's loop code runs at the start of loop(): values are fresh for the scheme, commands
 * take effect on the next cycle (like variables).
 *
 * Safety: templates may not contain preprocessor lines (no #include of local files, no #define);
 * headers go in the include list. PlatformIO libraries come from the registry only
 * (owner/Name@version), never URLs or paths; the build asks before fetching them, because a
 * library may run scripts while it builds. Values are NUM: compare them for a BOOL.
 */
export type ModulePin={role:string;label:string;mode:'in'|'out'|'io';gpio:number};
export type ModuleParam={name:string;value:number};
export type ModuleSignal={name:string;sim?:number};
export type CustomModule={id:string;name:string;pins:ModulePin[];params:ModuleParam[];values:ModuleSignal[];commands:ModuleSignal[];
 includes:string[];libs:string[];code:{globals:string;setup:string;loop:string}};
export const MODULE_KINDS=['modRead','modWrite'] as const;
export type ModuleKind=typeof MODULE_KINDS[number];
export const isModuleKind=(k:string):k is ModuleKind=>(MODULE_KINDS as readonly string[]).includes(k);
export const MODULE_LIMIT=8, MODULE_PINS=8, MODULE_SIGNALS=8, MODULE_PARAMS=8, MODULE_CODE_MAX=8000;
export const MODULE_ID=/^[A-Za-z][A-Za-z0-9_]{0,19}$/;
export const SIGNAL_NAME=/^[a-z][a-z0-9_]{0,15}$/;
export const INCLUDE=/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,40}(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,40})?\.(?:h|hpp)$/;
/** PlatformIO registry spec: owner/Name@version or Name@version, no URLs, paths or shell characters. */
export const LIB_SPEC=/^(?!.*\.\.)(?:[A-Za-z0-9][A-Za-z0-9_.-]{0,39}\/)?[A-Za-z0-9][A-Za-z0-9 _.+-]{0,60}@[~^]?\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const NAME=/^[^<>&"\\\u0000-\u001f]{1,32}$/;
const PLACEHOLDER=/\{\{\s*([a-z]+)(?:\.([A-Za-z0-9_]+))?\s*\}\}/g;
const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const unique=(xs:string[])=>new Set(xs).size===xs.length;

/** Removes strings, character literals and comments, so braces and # can be checked. */
export function stripCode(code:string):string{
 return code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g,m=>m.startsWith('/')?m.replace(/[^\n]/g,' '):'""');
}
/** Problems of one template: preprocessor lines, unbalanced braces, unknown placeholders. */
export function templateProblems(code:string,m:CustomModule):string[]{
 const out:string[]=[];
 if(code.length>MODULE_CODE_MAX)out.push('Module code too long');
 const bare=stripCode(code);
 if(/^\s*#/m.test(bare))out.push('Module code may not contain # lines; use the include list');
 let depth=0;for(const c of bare){if(c==='{'||c==='('||c==='[')depth++;else if(c==='}'||c===')'||c===']'){depth--;if(depth<0)break;}}
 if(depth!==0)out.push('Module code has unbalanced brackets');
 if(/\b(?:studio_|STUDIO_|v_[A-Za-z]|pv_[A-Za-z])/.test(bare.replace(/\{\{[^}]*\}\}/g,'')))out.push('Module code may not use the studio\'s own names (studio_, v_, pv_)');
 for(const [,kind,name] of code.matchAll(PLACEHOLDER)){
  const ok=kind==='id'&&name===undefined||kind==='pin'&&m.pins.some(p=>p.role===name)||kind==='param'&&m.params.some(p=>p.name===name)
   ||kind==='value'&&m.values.some(v=>v.name===name)||kind==='command'&&m.commands.some(c=>c.name===name);
  if(!ok)out.push('Unknown placeholder {{'+kind+(name?'.'+name:'')+'}}');
 }
 return out;
}

/** Shape and template checks for one module (project files, imports and the editor). */
export function moduleProblems(m:unknown):string[]{
 if(!isObj(m))return ['Invalid module'];
 const pins=m.pins,params=m.params,values=m.values,commands=m.commands,code=m.code;
 const shape=typeof m.id==='string'&&MODULE_ID.test(m.id)&&typeof m.name==='string'&&NAME.test(m.name)
  &&Array.isArray(pins)&&pins.length<=MODULE_PINS&&pins.every(p=>isObj(p)&&typeof p.role==='string'&&SIGNAL_NAME.test(p.role)&&typeof p.label==='string'&&NAME.test(p.label)&&['in','out','io'].includes(p.mode as string)&&Number.isInteger(p.gpio)&&(p.gpio as number)>=0&&(p.gpio as number)<=69)&&unique(pins.map(p=>(p as ModulePin).role))
  &&Array.isArray(params)&&params.length<=MODULE_PARAMS&&params.every(p=>isObj(p)&&typeof p.name==='string'&&SIGNAL_NAME.test(p.name)&&finite(p.value))&&unique(params.map(p=>(p as ModuleParam).name))
  &&[values,commands].every(list=>Array.isArray(list)&&list.length<=MODULE_SIGNALS&&list.every(s=>isObj(s)&&typeof s.name==='string'&&SIGNAL_NAME.test(s.name)&&(s.sim===undefined||finite(s.sim)))&&unique(list.map(s=>(s as ModuleSignal).name)))
  &&Array.isArray(m.includes)&&m.includes.length<=8&&m.includes.every(i=>typeof i==='string'&&INCLUDE.test(i)&&!i.includes('..'))
  &&Array.isArray(m.libs)&&m.libs.length<=8&&m.libs.every(l=>typeof l==='string'&&LIB_SPEC.test(l))
  &&isObj(code)&&['globals','setup','loop'].every(k=>typeof code[k]==='string');
 if(!shape)return ['Invalid module'];
 const mod=m as CustomModule;
 if(!mod.values.length&&!mod.commands.length)return ['Module needs at least one value or command'];
 return [...new Set((['globals','setup','loop'] as const).flatMap(k=>templateProblems(mod.code[k],mod)))];
}
export function validateModules(v:unknown):CustomModule[]|undefined{
 if(v===undefined)return undefined;
 if(!Array.isArray(v)||v.length>MODULE_LIMIT||!v.every(m=>moduleProblems(m).length===0)||!unique(v.map(m=>(m as CustomModule).id)))throw Error('Invalid custom modules');
 return v as CustomModule[];
}

/** C++ names. */
export const valueVar=(m:{id:string},name:string)=>'mod_'+m.id+'_'+name;
export const commandVar=(m:{id:string},name:string)=>'mod_'+m.id+'_cmd_'+name;
const num=(n:number)=>Number.isInteger(n)?String(n):String(n);
/** Fills the placeholders of a template. */
export function fill(code:string,m:CustomModule):string{
 return code.replace(PLACEHOLDER,(_,kind:string,name?:string)=>kind==='id'?m.id:kind==='pin'?String(m.pins.find(p=>p.role===name)!.gpio)
  :kind==='param'?'('+num(m.params.find(p=>p.name===name)!.value)+')':kind==='value'?valueVar(m,name!):commandVar(m,name!));
}
/** Library lines the desktop build turns into PlatformIO lib_deps (see firmware_config.rs). */
export const LIB_MARK='// payalnik-lib: ';

/** Checks module blocks against the module list; returns the modules in use. */
export function validateModuleBlocks(p:Project):CustomModule[]{
 const mods=validateModules(p.modules)??[];
 const used=new Set<string>(),writers=new Set<string>();
 for(const b of p.blocks){
  if(!isModuleKind(b.kind))continue;
  const m=mods.find(x=>x.id===b.device);
  if(!m)throw Error('Unknown custom module: '+b.id);
  const list=b.kind==='modRead'?m.values:m.commands;
  if(!list.some(s=>s.name===b.measurement))throw Error('Unknown module signal: '+b.id);
  if(b.kind==='modWrite'){const key=m.id+'.'+b.measurement;if(writers.has(key))throw Error('Module command has more than one writer: '+b.id);writers.add(key);}
  used.add(m.id);
 }
 return mods.filter(m=>used.has(m.id));
}

/** Firmware parts of the modules in use. */
export function moduleFirmware(mods:CustomModule[],arg:(b:Block,port:string)=>string){
 for(const m of mods){const problems=moduleProblems(m);if(problems.length)throw Error('Module '+m.id+': '+problems[0]);}
 const includes=[...new Set(mods.flatMap(m=>m.includes))].map(i=>'#include <'+i+'>');
 const libs=[...new Set(mods.flatMap(m=>m.libs))].map(l=>LIB_MARK+l);
 const globals=mods.flatMap(m=>[
  '// ---- Custom module «'+m.name.replace(/\*\//g,'* /')+'» ('+m.id+') ----',
  ...m.values.map(v=>'static double '+valueVar(m,v.name)+' = 0.0;'),
  ...m.commands.map(c=>'static double '+commandVar(m,c.name)+' = 0.0;'),
  fill(m.code.globals,m)]);
 const setup=mods.flatMap(m=>[...m.pins.map(p=>p.mode==='in'?'  pinMode('+p.gpio+', INPUT);':p.mode==='out'?'  pinMode('+p.gpio+', OUTPUT);':''),'  {',fill(m.code.setup,m),'  }']).filter(Boolean);
 const loop=mods.flatMap(m=>['  {',fill(m.code.loop,m),'  }']);
 const body=(b:Block)=>{
  const m=mods.find(x=>x.id===b.device)!;
  return b.kind==='modRead'?'  double v_'+b.id+' = studio_finite('+valueVar(m,b.measurement!)+');':'  '+commandVar(m,b.measurement!)+' = studio_finite('+arg(b,'a')+');';
 };
 return {includes:[...libs,...includes],globals,setup,loop,body};
}

/** Module pins for the pin map. */
export const modulePins=(p:Project)=>(p.modules??[]).flatMap(m=>m.pins.map(pin=>({module:m,pin})));

/** A template to start from: HC-SR04-like trigger/echo distance sensor. */
export function exampleModule(id:string):CustomModule{
 return {id,name:'Мій датчик',pins:[{role:'trig',label:'TRIG',mode:'out',gpio:5},{role:'echo',label:'ECHO',mode:'in',gpio:18}],params:[{name:'period',value:100}],
  values:[{name:'distance',sim:50}],commands:[],includes:[],libs:[],
  code:{globals:'static uint32_t {{id}}_last = 0;',
   setup:'digitalWrite({{pin.trig}}, LOW);',
   loop:'if ((uint32_t)(millis() - {{id}}_last) >= {{param.period}}) {\n  {{id}}_last = millis();\n  digitalWrite({{pin.trig}}, HIGH); delayMicroseconds(10); digitalWrite({{pin.trig}}, LOW);\n  const unsigned long us = pulseIn({{pin.echo}}, HIGH, 30000UL);\n  {{value.distance}} = us ? us / 58.0 : -1.0;\n}'}};
}
