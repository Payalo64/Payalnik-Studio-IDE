import type {Frame} from './simulator';
export const TRACE_LIMIT=1000;
export function appendFrame(history:Frame[],frame:Frame):Frame[]{return [...history,frame].slice(-TRACE_LIMIT);}
export function samples(history:Frame[],id:string){return history.flatMap(f=>Object.hasOwn(f.values,id)?[{time:f.time,value:Number(f.values[id])}]:[]).filter(p=>Number.isFinite(p.value));}
export function statistics(history:Frame[],id:string){
 const p=samples(history,id);if(!p.length)return null;
 const values=p.map(v=>v.value);const min=Math.min(...values),max=Math.max(...values);
 return {min,max,mean:values.reduce((a,b)=>a+b,0)/values.length,peakToPeak:max-min,count:p.length};
}
export function traceCSV(history:Frame[],ids:string[]){
 const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
 return [['time_ms',...ids.map(quote)].join(','),...history.map(f=>[f.time,...ids.map(id=>Object.hasOwn(f.values,id)?Number(f.values[id]):'')].join(','))].join('\r\n')+'\r\n';
}

export type Sample={time:number;value:number};
export type Edge='rising'|'falling';
export function crossings(p:Sample[],level:number,edge:Edge):number[]{
 if(!Number.isFinite(level))return [];
 const result:number[]=[];
 for(let i=1;i<p.length;i++){
  const a=p[i-1],b=p[i];
  if(b.time<=a.time)continue;
  if(edge==='rising'?a.value<level&&b.value>=level:a.value>=level&&b.value<level)result.push(b.time);
 }
 return result;
}
export function pulseMeasurements(p:Sample[],level:number){
 const rises=crossings(p,level,'rising'),falls=crossings(p,level,'falling');
 if(rises.length<2)return null;
 const first=rises[0],last=rises[rises.length-1],elapsed=last-first;
 if(elapsed<=0)return null;
 const period=elapsed/(rises.length-1);
 let high=0;
 for(let i=0;i<rises.length-1;i++){
  const fall=falls.find(t=>t>rises[i]&&t<rises[i+1]);
  if(fall===undefined)return null;
  high+=fall-rises[i];
 }
 return {periodMs:period,frequencyHz:1000/period,dutyPercent:100*high/elapsed,cycles:rises.length-1};
}
export function triggeredWindow(history:Frame[],id:string,level:number,edge:Edge,span:number){
 if(!Number.isFinite(span)||span<=0||!history.length)return null;
 const start=history[0].time,end=history[history.length-1].time;
 const pre=span*0.25,post=span-pre;
 const trigger=crossings(samples(history,id),level,edge).filter(t=>t-pre>=start&&t+post<=end).at(-1);
 return trigger===undefined?null:{start:trigger-pre,end:trigger+post,trigger};
}
