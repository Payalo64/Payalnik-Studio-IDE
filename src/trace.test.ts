import {describe,it,expect} from 'vitest';
import {appendFrame,samples,statistics,traceCSV,TRACE_LIMIT} from './trace';
import type {Frame} from './simulator';
describe('trace instruments',()=>{
 it('retains exactly the latest 1000 frames',()=>{let h:Frame[]=[];for(let i=0;i<TRACE_LIMIT+5;i++)h=appendFrame(h,{time:i,values:{a:i}});expect(h.length).toBe(TRACE_LIMIT);expect(h[0].time).toBe(5);});
 it('converts boolean signals to digital levels',()=>expect(samples([{time:0,values:{a:false}},{time:10,values:{a:true}}],'a')).toEqual([{time:0,value:0},{time:10,value:1}]));
 it('computes statistics',()=>expect(statistics([{time:0,values:{a:-2}},{time:10,values:{a:4}}],'a')).toEqual({min:-2,max:4,mean:1,peakToPeak:6,count:2}));
 it('skips absent signals',()=>expect(statistics([{time:0,values:{}}],'a')).toBeNull());
 it('exports virtual time and signal values',()=>expect(traceCSV([{time:10,values:{a:true,b:42}},{time:20,values:{a:false}}],['a','b'])).toBe('time_ms,"a","b"\r\n10,1,42\r\n20,0,\r\n'));
});

import {crossings,pulseMeasurements,triggeredWindow,changeCount,scenarioChannels} from './trace';
describe('pulse measurements',()=>{
 const p=Array.from({length:21},(_,i)=>({time:i*10,value:i%5===1||i%5===2?1:0}));
 it('measures complete 50 ms periods and 40 percent duty',()=>expect(pulseMeasurements(p,0.5)).toEqual({periodMs:50,frequencyHz:20,dutyPercent:40,cycles:3}));
 it('detects both edge directions',()=>{expect(crossings(p,0.5,'rising')).toEqual([10,60,110,160]);expect(crossings(p,0.5,'falling')).toEqual([30,80,130,180]);});
 it('requires at least two rising edges',()=>expect(pulseMeasurements(p.slice(0,4),0.5)).toBeNull());
 it('returns a complete capture with 25 percent pretrigger',()=>{const h=p.map(s=>({time:s.time,values:{a:s.value}}));expect(triggeredWindow(h,'a',0.5,'rising',100)).toEqual({start:85,end:185,trigger:110});});
 it('rejects insufficient capture',()=>expect(triggeredWindow(p.slice(0,3).map(s=>({time:s.time,values:{a:s.value}})),'a',0.5,'rising',100)).toBeNull());
});

describe('oscilloscope channels for a scenario run',()=>{
 const f=(time:number,values:Record<string,boolean|number>)=>({time,values});
 const frames=[f(0,{btn:false,led:false,t1:0,noise:0,still:5}),f(10,{btn:true,led:false,t1:1,noise:1,still:5}),f(20,{btn:true,led:true,t1:2,noise:0,still:5}),f(30,{btn:false,led:true,t1:3,noise:1,still:5})];
 it('counts value changes',()=>{expect(changeCount(frames,'t1')).toBe(3);expect(changeCount(frames,'still')).toBe(0);expect(changeCount(frames,'missing')).toBe(0);});
 it('takes the blocks the scenario sets and checks, then the busiest ones',()=>{
  const steps=[{op:'set',block:'btn'},{op:'wait'},{op:'expect',block:'led'},{op:'expect',variable:'x'},{op:'set',block:'gone'}];
  expect(scenarioChannels(steps,frames)).toEqual(['btn','led','noise','t1']);
  expect(scenarioChannels(steps,frames,3)).toEqual(['btn','led','noise']);
  expect(scenarioChannels([],frames)).toEqual(['noise','t1','btn','led']);
  expect(scenarioChannels(steps,[])).toEqual([]);
 });
});
