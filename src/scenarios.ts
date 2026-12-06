import type {Block,Kind,Project} from './core';
import {Simulator,type Frame,type Signal} from './simulator';
import {isSensor} from './sensors';

/**
 * Test scenarios of a project: «set input → wait → expect output». They run on the FBD simulator
 * in the IDE and in CI, and later on the AVR emulator, so one scenario checks the logic and the
 * generated firmware against each other.
 */
export type ScenarioStep=
 |{op:'set';block:string;value:boolean|number}
 |{op:'wait';ms:number}
 |{op:'expect';block?:string;variable?:string;value?:boolean|number;min?:number;max?:number};
export type Scenario={name:string;steps:ScenarioStep[]};
export type ScenarioFailure={step:number;message:string};
export type ScenarioResult={name:string;passed:boolean;failures:ScenarioFailure[];frames:Frame[];time:number};

export const SCENARIO_LIMIT=50, SCENARIO_STEPS=200, SCENARIO_NAME=80, SCENARIO_WAIT_MAX=600000;
/** Simulation step inside «wait»; matches the default loop budget the firmware runs at. */
export const SCENARIO_TICK=10;

/** Peripherals whose output comes from the outside world (the stand) rather than from wires. */
const EXTERNAL_PERIPHERALS=new Set<Kind>(['hcsr04','encoder','pir','hx711','rfid','keypad','hc165','sdlog']);
/** Blocks a scenario may drive: GPIO/ADC inputs, dashboard inputs, sensors, I²C readings and input modules. */
export function settable(kind:Kind){return kind==='modRead'||kind==='input'||kind==='adc'||kind==='uiBool'||kind==='uiNumber'||kind==='i2cRead'||isSensor(kind)||EXTERNAL_PERIPHERALS.has(kind);}
/** Whether the driven value of a block is a boolean (buttons, switches, PIR, SD card presence). */
export function settableBool(kind:Kind){return kind==='input'||kind==='uiBool'||kind==='pir'||kind==='sdlog';}

const isObj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const signal=(v:unknown):v is Signal=>typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);

/** Shape check for project files; references to blocks are checked when a scenario runs. */
export function validateScenarios(v:unknown):Scenario[]{
 if(v===undefined)return [];
 if(!Array.isArray(v)||v.length>SCENARIO_LIMIT)throw Error('Invalid scenarios');
 for(const s of v){
  if(!isObj(s)||typeof s.name!=='string'||!s.name.trim()||s.name.length>SCENARIO_NAME||!Array.isArray(s.steps)||s.steps.length>SCENARIO_STEPS)throw Error('Invalid scenarios');
  for(const t of s.steps){
   if(!isObj(t))throw Error('Invalid scenarios');
   const ok=t.op==='set'?typeof t.block==='string'&&signal(t.value)
    :t.op==='wait'?Number.isSafeInteger(t.ms)&&(t.ms as number)>0&&(t.ms as number)<=SCENARIO_WAIT_MAX
    :t.op==='expect'?(typeof t.block==='string')!==(typeof t.variable==='string')&&(t.value===undefined||signal(t.value))&&(t.min===undefined||finite(t.min))&&(t.max===undefined||finite(t.max))&&(t.value!==undefined||t.min!==undefined||t.max!==undefined)&&!(t.value!==undefined&&(t.min!==undefined||t.max!==undefined))&&!(finite(t.min)&&finite(t.max)&&t.min>t.max)
    :false;
   if(!ok)throw Error('Invalid scenarios');
  }
 }
 return v as Scenario[];
}

const show=(v:Signal|undefined)=>v===undefined?'nothing':typeof v==='boolean'?(v?'TRUE':'FALSE'):String(Math.round(v*1e6)/1e6);
/** Booleans compare exactly; numbers within a relative 1e-6 (float firmware vs double simulator). */
function equal(got:Signal|undefined,want:Signal){
 if(typeof want==='boolean')return got===want;
 return typeof got==='number'&&Math.abs(got-want)<=1e-6*Math.max(1,Math.abs(want));
}

/** Runs one scenario from a fresh simulator. Time starts at 0 with one evaluation of the logic. */
export function runScenario(project:Project,scenario:Scenario,tick=SCENARIO_TICK):ScenarioResult{
 const sim=new Simulator(project),blocks=new Map<string,Block>(project.blocks.map(b=>[b.id,b]));
 const inputs:Record<string,Signal>={},frames:Frame[]=[],failures:ScenarioFailure[]=[];
 let frame=sim.step(inputs,0);frames.push(frame);
 scenario.steps.forEach((t,i)=>{
  const n=i+1;
  if(t.op==='set'){
   const b=blocks.get(t.block);
   if(!b){failures.push({step:n,message:'Unknown block '+t.block});return;}
   if(!settable(b.kind)){failures.push({step:n,message:'Block '+t.block+' cannot be set'});return;}
   inputs[t.block]=settableBool(b.kind)?Boolean(t.value):Number(t.value);
   frame=sim.step(inputs,0);frames.push(frame);
  }else if(t.op==='wait'){
   for(let left=t.ms;left>0;left-=tick){frame=sim.step(inputs,Math.min(tick,left));frames.push(frame);}
  }else{
   let got:Signal|undefined,what:string;
   if(t.block!==undefined){
    if(!blocks.has(t.block)){failures.push({step:n,message:'Unknown block '+t.block});return;}
    got=frame.values[t.block];what=t.block;
   }else{
    const vars=frame.variables??{};
    if(!Object.hasOwn(vars,t.variable!)){failures.push({step:n,message:'Unknown variable '+t.variable});return;}
    got=vars[t.variable!];what=t.variable!;
   }
   if(t.value!==undefined){if(!equal(got,t.value))failures.push({step:n,message:what+' = '+show(got)+', expected '+show(t.value)+' at '+frame.time+' ms'});}
   else{
    const v=Number(got);
    if(typeof got!=='number'&&typeof got!=='boolean'||t.min!==undefined&&!(v>=t.min)||t.max!==undefined&&!(v<=t.max))
     failures.push({step:n,message:what+' = '+show(got)+', expected '+(t.min!==undefined?show(t.min):'−∞')+' … '+(t.max!==undefined?show(t.max):'∞')+' at '+frame.time+' ms'});
   }
  }
 });
 return {name:scenario.name,passed:failures.length===0,failures,frames,time:frame.time};
}

export const runScenarios=(project:Project,tick=SCENARIO_TICK)=>validateScenarios(project.scenarios).map(s=>runScenario(project,s,tick));
