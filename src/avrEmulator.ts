import {CPU,avrInstruction,AVRTimer,timer0Config,timer1Config,timer2Config,AVRIOPort,portBConfig,portCConfig,portDConfig,AVRADC,adcConfig,PinState} from 'avr8js';
import type {Block,Project} from './core';
import type {BoardId} from './boards';
import type {Scenario,ScenarioStep} from './scenarios';

/**
 * Runs project scenarios on the compiled firmware of an ATmega328P/168 board (Uno, Nano) in the
 * avr8js emulator, at 16 MHz with Timer0–2, ports B/C/D and the ADC. Used by the device panel after
 * a build and by CI (scripts/avr-scenarios.cjs). Only pins are observable: digital outputs as
 * levels, PWM from the timer's OCR register. millis() advances in 1.024 ms steps, so a failing
 * check is re-tried for up to TOLERANCE_MS — firmware outputs may change a little later than in
 * the simulator, never earlier.
 */
export const AVR_BOARDS:BoardId[]=['uno','nanoatmega328','nanoatmega328new','nanoatmega168'];
const F_CPU=16e6,CYCLES_PER_MS=F_CPU/1000,BOOT_MS=50,SETTLE_MS=1,TOLERANCE_MS=20;
export const AVR_MAX_MS=60000;
// D0–D7 = PORTD, D8–D13 = PORTB, A0–A5 (14–19) = PORTC / ADC0–5.
const portOf=(pin:number):['B'|'C'|'D',number]=>pin<8?['D',pin]:pin<14?['B',pin-8]:['C',pin-14];
// analogWrite pins: timer control register, COM bit, OCR register (data-space addresses).
const PWM:Record<number,[number,number,number]>={3:[0xB0,5,0xB4],5:[0x44,5,0x48],6:[0x44,7,0x47],9:[0x80,7,0x88],10:[0x80,5,0x8A],11:[0xB0,7,0xB3]};

/** Intel HEX text → program memory words (32 KB flash image). */
export function hexToFlash(hex:string):Uint16Array{
 const flash=new Uint8Array(0x8000);
 for(const line of hex.split(/\r?\n/)){
  if(!line.startsWith(':'))continue;
  const n=parseInt(line.slice(1,3),16),addr=parseInt(line.slice(3,7),16),type=parseInt(line.slice(7,9),16);
  if(type===0)for(let i=0;i<n&&addr+i<flash.length;i++)flash[addr+i]=parseInt(line.slice(9+2*i,11+2*i),16);
 }
 return new Uint16Array(flash.buffer);
}

export class Atmega328{
 readonly cpu:CPU;
 private ports:Record<'B'|'C'|'D',AVRIOPort>;
 private adc:AVRADC;
 constructor(hex:string){
  this.cpu=new CPU(hexToFlash(hex));
  for(const c of [timer0Config,timer1Config,timer2Config])new AVRTimer(this.cpu,c);
  this.ports={B:new AVRIOPort(this.cpu,portBConfig),C:new AVRIOPort(this.cpu,portCConfig),D:new AVRIOPort(this.cpu,portDConfig)};
  this.adc=new AVRADC(this.cpu,adcConfig);
 }
 run(ms:number){const end=this.cpu.cycles+Math.round(ms*CYCLES_PER_MS);while(this.cpu.cycles<end){avrInstruction(this.cpu);this.cpu.tick();}}
 setDigital(pin:number,high:boolean){const [p,i]=portOf(pin);this.ports[p].setPin(i,high);}
 /** IDE ADC scale 0–4095 → volts on a 5 V, 10-bit ADC. */
 setAnalog(pin:number,value:number){this.adc.channelValues[pin-14]=Math.max(0,Math.min(4095,value))/4095*5;}
 digital(pin:number){const [p,i]=portOf(pin);return this.ports[p].pinState(i)===PinState.High;}
 pwm(pin:number){const r=PWM[pin],d=this.cpu.data;if(r&&d[r[0]]&1<<r[1])return d[r[2]];return this.digital(pin)?255:0;}
}

type Driver=(u:Atmega328,v:boolean|number)=>void;
function driver(b:Block|undefined):Driver|null{
 if(!b)return null;
 if(b.kind==='input')return (u,v)=>u.setDigital(b.pin,Boolean(v));
 if(b.kind==='adc')return (u,v)=>u.setAnalog(b.pin,Number(v));
 if(b.kind==='pir'&&b.pins?.out!==undefined)return (u,v)=>u.setDigital(b.pins!.out,Boolean(v));
 return null;
}
function probe(b:Block|undefined):((u:Atmega328)=>boolean|number)|null{
 if(b?.kind==='output')return u=>u.digital(b.pin);
 if(b?.kind==='pwm')return u=>u.pwm(b.pin);
 return null;
}
const matches=(got:boolean|number,t:ScenarioStep&{op:'expect'})=>t.value!==undefined
 ?typeof t.value==='boolean'?got===t.value:Math.abs(Number(got)-t.value)<=1
 :(t.min===undefined||Number(got)>=t.min-1)&&(t.max===undefined||Number(got)<=t.max+1);

export type AvrResult={name:string;status:'passed'|'failed'|'skipped';checks:number;notes:string[]};
/** One scenario on a fresh emulated chip. Skipped when an input or its length cannot be emulated. */
export function runScenarioOnAvr(project:Project,scenario:Scenario,hex:string):AvrResult{
 const blocks=new Map(project.blocks.map(b=>[b.id,b]));
 const base={name:scenario.name,checks:0};
 const missing=scenario.steps.find(t=>t.op==='set'&&!driver(blocks.get(t.block)));
 if(missing&&missing.op==='set')return {...base,status:'skipped',notes:['Input '+(blocks.get(missing.block)?.kind??missing.block)+' has no emulator model']};
 if(scenario.steps.reduce((t,x)=>t+(x.op==='wait'?x.ms:0),0)>AVR_MAX_MS)return {...base,status:'skipped',notes:['Longer than '+AVR_MAX_MS/1000+' s']};
 const u=new Atmega328(hex);u.run(BOOT_MS);
 const notes:string[]=[];let checks=0,ok=true;
 for(const [i,t] of scenario.steps.entries()){
  if(t.op==='set'){driver(blocks.get(t.block))!(u,t.value);u.run(SETTLE_MS);}
  else if(t.op==='wait')u.run(t.ms);
  else{
   const read=t.block!==undefined?probe(blocks.get(t.block)):null;
   if(!read)continue;
   checks++;
   let got=read(u),extra=0;
   while(!matches(got,t)&&extra<TOLERANCE_MS){u.run(1);extra++;got=read(u);}
   if(!matches(got,t)){ok=false;notes.push('Step '+(i+1)+': '+t.block+' = '+String(got)+', expected '+(t.value!==undefined?String(t.value):t.min+'…'+t.max));break;}
   if(extra)notes.push('Step '+(i+1)+' +'+extra+' ms');
  }
 }
 if(!checks&&ok)return {...base,status:'skipped',notes:['Checks only internal blocks or variables']};
 return {name:scenario.name,status:ok?'passed':'failed',checks,notes};
}
