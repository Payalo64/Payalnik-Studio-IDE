import {fastBlocks,freshFast,simulateFast,type FastKind,type FastState} from './fastBlocks';
import type {CustomModule} from './customModules';
import {expandMacros} from './macros';
import {isSensor,sensors} from './sensors';
import {pidConfig,pidStep,freshPID,type PIDState} from './pid';
import {isSignal,signalBlocks,freshSignal,type SignalState} from './signalBlocks';
import {isStateful,statefulBlocks,freshState,type RuntimeState} from './statefulBlocks';
import {extraBlocks,isExtra,finiteOrZero} from './extraBlocks';
import {convertAnalog,analogPresets} from './analogSensors';
import {generate,ports,type Project,type Block} from './core';
import {isPeripheral,simulatePeripheral,freshPeripheral,type PeripheralKind,type PeripheralState} from './peripherals';
import {i2cCatalog,isI2cModel} from './i2cCatalog';
import {isVarKind,varKinds,coerce,validateVariables,type Variable} from './variables';
export type Signal=boolean|number;
export type Frame={time:number;values:Record<string,Signal>;variables?:Record<string,Signal>};
const clamp=(n:number,max:number)=>Math.max(0,Math.min(max,Math.trunc(n)));
export class Simulator {
 private order:Block[]=[];
 private sources=new Map<string,string>();
 private timers=new Map<string,number>();
 private counters=new Map<string,{prev:boolean;count:number}>();
 private signalStates=new Map<string,SignalState>();
 private pids=new Map<string,PIDState>();
 private upDown=new Map<string,{up:boolean;down:boolean;count:number}>();
 private states=new Map<string,RuntimeState>();
 private time=0;
 private varDefs:Variable[]=[];
 private periph=new Map<string,PeripheralState>();
 private vars=new Map<string,Signal>();
 private i2cHold=new Map<string,{t:number;v:number}>();
 private i2cRange=new Map<string,{min:number;max:number;initial:number}>();
 constructor(project:Project){
  const p=structuredClone(expandMacros(project));
  generate(p,{uiInputs:Object.fromEntries(p.blocks.filter(b=>b.kind==='uiBool'||b.kind==='uiNumber').map(b=>[b.id,'0']))});
  for(const b of p.blocks)if(b.kind==='i2cRead'){const d=p.i2c!.devices.find(x=>x.id===b.device)!;if(isI2cModel(d.model))this.i2cRange.set(b.id,(i2cCatalog[d.model].measurements as Record<string,{min:number;max:number;initial:number}>)[b.measurement!]);}
  const blocks=new Map(p.blocks.map(b=>[b.id,b]));
  for(const w of p.wires)this.sources.set(w.target+':'+w.port,w.source);
  const done=new Set<string>();
  const visit=(b:Block)=>{if(done.has(b.id))return;for(const port of ports(b.kind))visit(blocks.get(this.sources.get(b.id+':'+port)!)!);done.add(b.id);this.order.push(b);};
  p.blocks.forEach(visit);
  this.varDefs=validateVariables(p.variables);
  this.modules=p.modules??[];
  this.resetVariables();
 }
 private moduleSim(b:Block):number{return this.modules.find(m=>m.id===b.device)?.values.find(x=>x.name===b.measurement)?.sim??0;}
 private modules:CustomModule[]=[];
 private fast=new Map<string,FastState>();
 reset(){this.time=0;this.timers.clear();this.counters.clear();this.states.clear();this.signalStates.clear();this.pids.clear();this.upDown.clear();this.periph.clear();this.i2cHold.clear();this.fast.clear();this.resetVariables();}
 private resetVariables(){this.vars=new Map(this.varDefs.map(v=>[v.name,v.initial]));}
 /** Values every variable holds now (after the last step). */
 variables():Record<string,Signal>{return Object.fromEntries(this.vars);}
 step(inputs:Record<string,Signal>={},delta=100):Frame{
  if(!Number.isSafeInteger(delta)||delta<0||delta>60000||!Number.isSafeInteger(this.time+delta))throw Error('Invalid simulation time step');
  this.time+=delta;
  const values:Record<string,Signal>=Object.create(null);
  const start=new Map(this.vars);
  for(const b of this.order){
   const arg=(port:string)=>values[this.sources.get(b.id+':'+port)!];
   const n=(port:string)=>Number(arg(port));
   const external=Object.hasOwn(inputs,b.id)?inputs[b.id]:undefined;
   const analog=(max:number)=>typeof external==='number'&&Number.isFinite(external)?clamp(external,max):0;
   let v:Signal=false;
   if(isPeripheral(b.kind)){const s=this.periph.get(b.id)??freshPeripheral();v=simulatePeripheral(b as Block&{kind:PeripheralKind},s,port=>arg(port),external,delta);this.periph.set(b.id,s);}else if(isVarKind(b.kind)){const def=this.varDefs.find(d=>d.name===b.variable)!;if(varKinds[b.kind].read)v=start.get(def.name)!;else{v=coerce(def.type,arg('a'));this.vars.set(def.name,v);}}else if(isSensor(b.kind)){const d=sensors[b.kind];v=typeof external==='number'&&Number.isFinite(external)?Math.max(d.min,Math.min(d.max,external)):Math.max(0,d.min);}else if(b.kind==='pid'){const s=this.pids.get(b.id)??freshPID();v=pidStep(s,n('a'),n('b'),this.time,b.interval!,pidConfig(b.pid));this.pids.set(b.id,s);}else if(b.kind==='counterUD'){const s=this.upDown.get(b.id)??{up:false,down:false,count:0};const up=Boolean(arg('a')),down=Boolean(arg('b'));if(arg('reset'))s.count=0;else if((up&&!s.up)!==(down&&!s.down))s.count=Math.max(-2147483648,Math.min(2147483647,s.count+(up&&!s.up?1:-1)));s.up=up;s.down=down;v=s.count;this.upDown.set(b.id,s);}else if(isSignal(b.kind)){const state=this.signalStates.get(b.id)??freshSignal();v=finiteOrZero(signalBlocks[b.kind].evaluate(n('a'),state,this.time,b.interval!));this.signalStates.set(b.id,state);}else if(isStateful(b.kind)){const state=this.states.get(b.id)??freshState();v=statefulBlocks[b.kind].evaluate(Boolean(arg('a')),Boolean(arg('b')),state,this.time,b.interval??1);this.states.set(b.id,state);}else if(b.kind==='analogCalibrated'){v=finiteOrZero(convertAnalog(Number.isFinite(n('a'))?n('a'):0,b.calibration??analogPresets.percent));}else if(isExtra(b.kind)){v=extraBlocks[b.kind].evaluate(arg('a'),arg('b'));if(typeof v==='number')v=finiteOrZero(v);}else switch(b.kind){
    case 'input':case 'uiBool':case 'linkAlive':case 'mbOk':v=external===true;break;
    // The stand plays the other boards: it supplies what a channel receives.
    case 'linkRecv':case 'mbRead':v=typeof external==='number'&&Number.isFinite(external)?external:0;break;
    // A custom module's value: what the stand or a scenario sets, else the value given for simulation.
    case 'modRead':v=typeof external==='number'&&Number.isFinite(external)?external:this.moduleSim(b);break;
    case 'modWrite':v=n('a');break;
    case 'freqMeter':case 'pwmGen':case 'pulseGen':case 'watchdog':case 'quadrature':{const s=this.fast.get(b.id)??freshFast();v=simulateFast(b as Block&{kind:FastKind},s,arg('a') as boolean|number,fastBlocks[b.kind as FastKind].ports[1]?arg('b'):undefined,this.time);this.fast.set(b.id,s);break;}
    case 'linkSend':case 'mbWrite':v=n('a');break;
    case 'adc':v=analog(4095);break;
    case 'i2cText':v=Number(arg('a'));break;
    case 'i2cPort':v=[0,1,2,3,4,5,6,7].reduce((n,i)=>arg('d'+i)?n|1<<i:n,0);break;
    case 'sensorOk':{const s=this.order.find(x=>x.id===b.device),x=b.device!==undefined&&Object.hasOwn(inputs,b.device)?inputs[b.device]:undefined;v=!!s&&isSensor(s.kind)&&typeof x==='number'&&Number.isFinite(x)&&x>=sensors[s.kind].min&&x<=sensors[s.kind].max;break;}
    case 'i2cRead':{
     // Sampled every interval like the firmware; the stand supplies the reading.
     const r=this.i2cRange.get(b.id)!,h=this.i2cHold.get(b.id);
     if(!h||this.time-h.t>=b.interval!)this.i2cHold.set(b.id,{t:this.time,v:typeof external==='number'&&Number.isFinite(external)?Math.max(r.min,Math.min(r.max,external)):r.initial});
     v=this.i2cHold.get(b.id)!.v;break;
    }
    case 'uiNumber':v=analog(100);break;
    case 'constant':v=b.value;break;
    case 'number':v=b.number!;break;
    case 'not':v=!arg('a');break;
    case 'and':v=Boolean(arg('a')&&arg('b'));break;
    case 'or':v=Boolean(arg('a')||arg('b'));break;
    case 'xor':v=arg('a')!==arg('b');break;
    case 'add':v=n('a')+n('b');break;
    case 'subtract':v=n('a')-n('b');break;
    case 'multiply':v=n('a')*n('b');break;
    case 'greater':v=n('a')>n('b');break;
    case 'output':v=Boolean(arg('a'));break;
    case 'pwm':v=clamp(n('a'),255);break;
    case 'timer':{
     if(!arg('a'))this.timers.delete(b.id);
     else if(!this.timers.has(b.id))this.timers.set(b.id,this.time);
     v=this.timers.has(b.id)&&this.time-this.timers.get(b.id)!>=b.interval!;
     break;
    }
    case 'counter':{
     const state=this.counters.get(b.id)??{prev:false,count:0};
     const current=Boolean(arg('a'));
     if(current&&!state.prev)state.count=Math.min(4294967295,state.count+1);
     state.prev=current;this.counters.set(b.id,state);v=state.count;break;
    }
   }
   if(typeof v==='number'&&!Number.isFinite(v))throw Error('Nonfinite signal: '+b.id);
   values[b.id]=v;
  }
  return {time:this.time,values,variables:this.variables()};
 }
}
