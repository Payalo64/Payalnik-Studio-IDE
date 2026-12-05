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

/** VCD identifier for the i-th variable: printable ASCII 33…126, base 94. */
export function vcdCode(i:number){let s='';do{s=String.fromCharCode(33+i%94)+s;i=Math.floor(i/94)-1;}while(i>=0);return s;}
// VCD names are ASCII: Ukrainian block names are transliterated (KMU 2010 table, simplified).
const UA:Record<string,string>={а:'a',б:'b',в:'v',г:'h',ґ:'g',д:'d',е:'e',є:'ie',ж:'zh',з:'z',и:'y',і:'i',ї:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ь:'',ю:'iu',я:'ia','’':'',"'":''};
const translit=(s:string)=>[...s].map(c=>{const l=c.toLowerCase(),t=UA[l];return t===undefined?c:c===l?t:t.toUpperCase();}).join('');
const vcdName=(s:string)=>translit(s).replace(/[^A-Za-z0-9_]+/g,'_').replace(/^_+|_+$/g,'').slice(0,64)||'signal';
/**
 * Value Change Dump (IEEE 1364) for PulseView/GTKWave: time unit 1 ms, boolean channels as
 * 1-bit wires, numeric channels as `real`. Only changes are written, after an initial $dumpvars.
 */
export function traceVCD(history:Frame[],ids:string[],label:(id:string)=>string=id=>id){
 const bool=ids.map(id=>history.every(f=>!Object.hasOwn(f.values,id)||typeof f.values[id]==='boolean'));
 const names=new Map<string,number>();
 const head=['$version Payalnik Studio IDE $end','$timescale 1 ms $end','$scope module fbd $end',
  ...ids.map((id,i)=>{let n=vcdName(label(id));const k=names.get(n)??0;names.set(n,k+1);if(k)n+='_'+(k+1);return '$var '+(bool[i]?'wire 1':'real 64')+' '+vcdCode(i)+' '+n+' $end';}),
  '$upscope $end','$enddefinitions $end'];
 const value=(i:number,v:unknown)=>bool[i]?(v===true?'1':'0')+vcdCode(i):'r'+(typeof v==='number'&&Number.isFinite(v)?String(v):'0')+' '+vcdCode(i);
 const out:string[]=[],last:string[]=ids.map(()=>'');
 let time=-1;
 history.forEach((f,k)=>{
  const changes:string[]=[];
  ids.forEach((id,i)=>{if(!Object.hasOwn(f.values,id))return;const v=value(i,f.values[id]);if(v!==last[i]){last[i]=v;changes.push(v);}});
  if(k===0){out.push('#'+f.time,'$dumpvars',...changes,'$end');time=f.time;return;}
  if(!changes.length)return;
  // Several frames can share a time (scenario steps without delay): keep the last state of that time.
  if(f.time===time){out.push(...changes);return;}
  out.push('#'+f.time,...changes);time=f.time;
 });
 return [...head,...out].join('\n')+'\n';
}

/** Number of times a block's value changes in the frames. */
export function changeCount(history:Frame[],id:string){let n=0,last:number|undefined;for(const p of samples(history,id)){if(last!==undefined&&p.value!==last)n++;last=p.value;}return n;}
/**
 * Channels to show for a scenario run: the blocks it sets and checks (in step order), then the
 * blocks that change most, up to `limit` and only blocks present in the frames.
 */
export function scenarioChannels(steps:readonly {op:string;block?:string}[],history:Frame[],limit=4):string[]{
 const present=new Set(history.flatMap(f=>Object.keys(f.values)));
 const out:string[]=[];
 const take=(id:string|undefined)=>{if(id&&present.has(id)&&!out.includes(id)&&out.length<limit)out.push(id);};
 for(const s of steps)if(s.op==='set'||s.op==='expect')take(s.block);
 [...present].map(id=>({id,n:changeCount(history,id)})).filter(c=>c.n>0).sort((a,b)=>b.n-a.n||a.id.localeCompare(b.id)).forEach(c=>take(c.id));
 return out;
}
