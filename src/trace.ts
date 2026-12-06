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
