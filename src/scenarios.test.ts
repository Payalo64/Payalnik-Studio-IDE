import {describe,it,expect} from 'vitest';
import {runScenario,runScenarios,validateScenarios,settable,SCENARIO_LIMIT,type Scenario} from './scenarios';
import {parseProject,serializeProject,emptyDoc} from './projectFile';
import {traceVCD,vcdCode} from './trace';
import {localize} from './messages';
import type {Project,Block,Kind} from './core';

const block=(kind:Kind,id:string,extra:Partial<Block>={}):Block=>({id,kind,pin:0,x:0,y:0,value:false,...extra});
/** Button on GPIO 4 → TON 3 s → relay on GPIO 5; the level also goes to a variable. */
const ton:Project={version:1,
 blocks:[block('input','btn',{pin:4}),block('timer','t',{interval:3000}),block('output','relay',{pin:5}),block('setBool','w',{variable:'on'})],
 wires:[{source:'btn',target:'t',port:'a'},{source:'t',target:'relay',port:'a'},{source:'t',target:'w',port:'a'}],
 variables:[{name:'on',type:'bool',initial:false}]};
const pass:Scenario={name:'TON 3 с',steps:[
 {op:'expect',block:'relay',value:false},
 {op:'set',block:'btn',value:true},{op:'wait',ms:2990},{op:'expect',block:'relay',value:false},
 {op:'wait',ms:10},{op:'expect',block:'relay',value:true},{op:'expect',variable:'on',value:true},
 {op:'set',block:'btn',value:false},{op:'expect',block:'relay',value:false}]};

describe('scenarios',()=>{
 it('runs «button → TON 3 s → relay» on the simulator with exact timing',()=>{
  const r=runScenario(ton,pass);
  expect(r.failures).toEqual([]);expect(r.passed).toBe(true);expect(r.time).toBe(3000);
  expect(r.frames[0].time).toBe(0);
 });
 it('reports the failing step with the value and the time',()=>{
  const r=runScenario(ton,{name:'early',steps:[{op:'set',block:'btn',value:true},{op:'wait',ms:1000},{op:'expect',block:'relay',value:true}]});
  expect(r.passed).toBe(false);
  expect(r.failures).toEqual([{step:3,message:'relay = FALSE, expected TRUE at 1000 ms'}]);
  expect(localize(r.failures[0].message)).toBe('relay = FALSE, очікувалось TRUE (на 1000 мс)');
 });
 it('checks numeric ranges and float tolerance',()=>{
  const p:Project={version:1,blocks:[block('adc','a',{pin:34}),block('number','k',{number:0.1}),block('multiply','m')],wires:[{source:'a',target:'m',port:'a'},{source:'k',target:'m',port:'b'}]};
  const r=runScenario(p,{name:'adc',steps:[{op:'set',block:'a',value:3},{op:'expect',block:'m',value:0.3},{op:'expect',block:'m',min:0.2,max:0.4},{op:'expect',block:'m',max:0.1}]});
  expect(r.failures.map(f=>f.step)).toEqual([4]);
  expect(r.failures[0].message).toBe('m = 0.3, expected −∞ … 0.1 at 0 ms');
 });
 it('rejects unknown blocks, outputs as inputs and unknown variables per step',()=>{
  const r=runScenario(ton,{name:'bad',steps:[{op:'set',block:'nope',value:true},{op:'set',block:'relay',value:true},{op:'expect',variable:'x',value:1},{op:'expect',block:'gone',value:true}]});
  expect(r.failures.map(f=>f.message)).toEqual(['Unknown block nope','Block relay cannot be set','Unknown variable x','Unknown block gone']);
  expect(localize('Block relay cannot be set')).toContain('не можна встановлювати');
 });
 it('knows which blocks a scenario may drive',()=>{
  for(const k of ['input','adc','uiBool','uiNumber','i2cRead','dht22Temp','encoder','keypad','hc165','pir'] as Kind[])expect(settable(k),k).toBe(true);
  for(const k of ['output','pwm','timer','servo','number'] as Kind[])expect(settable(k),k).toBe(false);
 });
 it('validates the stored shape and runs every scenario of a project',()=>{
  expect(validateScenarios(undefined)).toEqual([]);
  expect(()=>validateScenarios([{name:'',steps:[]}])).toThrow('Invalid scenarios');
  expect(()=>validateScenarios([{name:'a',steps:[{op:'wait',ms:0}]}])).toThrow('Invalid scenarios');
  expect(()=>validateScenarios([{name:'a',steps:[{op:'expect',block:'x'}]}])).toThrow('Invalid scenarios');
  expect(()=>validateScenarios([{name:'a',steps:[{op:'expect',block:'x',variable:'y',value:1}]}])).toThrow('Invalid scenarios');
  expect(()=>validateScenarios([{name:'a',steps:[{op:'expect',block:'x',min:2,max:1}]}])).toThrow('Invalid scenarios');
  expect(()=>validateScenarios(Array.from({length:SCENARIO_LIMIT+1},(_,i)=>({name:'s'+i,steps:[]})))).toThrow('Invalid scenarios');
  expect(runScenarios({...ton,scenarios:[pass,{...pass,name:'copy'}]}).map(r=>r.passed)).toEqual([true,true]);
 });
 it('survives a save and load of the project file',()=>{
  const doc={...emptyDoc(),logic:{...ton,scenarios:[pass]}};
  const back=parseProject(serializeProject(doc,'uno','test'));
  expect(back.doc.logic.scenarios).toEqual([pass]);
  expect(()=>parseProject(serializeProject({...doc,logic:{...ton,scenarios:[{name:'x',steps:[{op:'jump'}]}]}} as never,'uno','test'))).toThrow('Invalid scenarios');
 });
});

describe('VCD export',()=>{
 it('numbers identifiers in printable ASCII',()=>{
  expect([0,1,93,94,95].map(vcdCode)).toEqual(['!','"','~','!!','!"']);
 });
 it('writes booleans as wires, numbers as reals, and only changes',()=>{
  const r=runScenario({...ton,blocks:[...ton.blocks,block('number','n',{number:2.5})]},pass);
  const vcd=traceVCD(r.frames,['btn','relay','n'],id=>({btn:'Кнопка GPIO 4',relay:'relay',n:'n'}[id]!));
  const lines=vcd.trim().split('\n');
  expect(lines.slice(0,8)).toEqual(['$version Payalnik Studio IDE $end','$timescale 1 ms $end','$scope module fbd $end',
   '$var wire 1 ! Knopka_GPIO_4 $end','$var wire 1 " relay $end','$var real 64 # n $end','$upscope $end','$enddefinitions $end']);
  expect(lines.slice(8,14)).toEqual(['#0','$dumpvars','0!','0"','r2.5 #','$end']);
  expect(lines).toContain('#3000');
  expect(lines.filter(l=>l==='1"')).toHaveLength(1);
  expect(lines.at(-1)).toBe('0"');
 });
 it('keeps channel names unique',()=>{
  const vcd=traceVCD([{time:0,values:{a:true,b:false}}],['a','b'],()=>'same');
  expect(vcd).toContain('$var wire 1 ! same $end');expect(vcd).toContain('$var wire 1 " same_2 $end');
 });
});
