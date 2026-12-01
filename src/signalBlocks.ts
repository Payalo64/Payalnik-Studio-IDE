export type SignalKind='sineGen'|'squareGen'|'triangleGen'|'sawGen'|'lowPass'|'sampleHold'|'numericDelay'|'ramp'|'integrator'|'derivative'|'peakHold'|'movingAverage'|'medianFilter'|'hysteresis'|'deadBand';
export type SignalState={ready:boolean;last:number;phase:number;value:number;samples:number[]};
export const freshSignal=():SignalState=>({ready:false,last:0,phase:0,value:0,samples:[]});
type Def={label:string;arity:0|1;cpp:(a:string,s:string,t:number)=>string;evaluate:(a:number,s:SignalState,now:number,t:number)=>number};
const wave=(label:string,expr:string,fn:(p:number)=>number):Def=>({label,arity:0,cpp:(_a,s,t)=>`studio_phase(${s},studio_now,${t}UL); const double q=${expr.replaceAll('PHASE',s+'.phase')};`,evaluate:(_a,s,now,t)=>{advance(s,now,t);return fn(s.phase/t);}});
/** C++ double literal for a finite threshold: 2 → 2.0, 0.25 → 0.25. */
const lit=(t:number)=>Number.isInteger(t)?t+'.0':String(t);
/** Blocks whose `interval` field holds a threshold in signal units (fractional allowed) instead of milliseconds. */
export const isThreshold=(k:string)=>k==='hysteresis'||k==='deadBand';
function advance(s:SignalState,now:number,t:number){if(s.ready)s.phase=(s.phase+(now-s.last)%t)%t;else s.ready=true;s.last=now;}
export const signalBlocks:Record<SignalKind,Def>={
 sineGen:wave('SIN GEN','sin(6.283185307179586*PHASE / PERIOD)',p=>Math.sin(2*Math.PI*p)),
 squareGen:wave('SQUARE GEN','PHASE / PERIOD < 0.5 ? 1.0 : -1.0',p=>p<0.5?1:-1),
 triangleGen:wave('TRIANGLE GEN','1.0-4.0*fabs(PHASE / PERIOD-0.5)',p=>1-4*Math.abs(p-0.5)),
 sawGen:wave('SAW GEN','2.0*PHASE / PERIOD-1.0',p=>2*p-1),
 lowPass:{label:'LOW PASS',arity:1,cpp:(a,s,t)=>`if(!${s}.ready){${s}.ready=true;${s}.value=${a};}else{double dt=(uint32_t)(studio_now-${s}.last); double alpha=dt/(dt+${t}.0); ${s}.value=(1.0-alpha)*${s}.value+alpha*${a};} ${s}.last=studio_now; const double q=${s}.value;`,evaluate:(a,s,now,t)=>{if(!s.ready){s.ready=true;s.value=a;}else{const dt=now-s.last,alpha=dt/(dt+t);s.value=(1-alpha)*s.value+alpha*a;}s.last=now;return s.value;}},
 sampleHold:{label:'SAMPLE HOLD',arity:1,cpp:(a,s,t)=>`if(!${s}.ready||(uint32_t)(studio_now-${s}.last)>=${t}UL){${s}.ready=true;${s}.last=studio_now;${s}.value=${a};} const double q=${s}.value;`,evaluate:(a,s,now,t)=>{if(!s.ready||now-s.last>=t){s.ready=true;s.last=now;s.value=a;}return s.value;}},
 numericDelay:{label:'NUM MEMORY',arity:1,cpp:(a,s)=>`const double q=${s}.value;${s}.value=${a};`,evaluate:(a,s)=>{const q=s.value;s.value=a;return q;}}, 
 ramp:{label:'RAMP',arity:1,cpp:(a,s,t)=>`double step=(uint32_t)(studio_now-${s}.last)/${t}.0; if(!${s}.ready){${s}.ready=true;step=0;} ${s}.last=studio_now; ${s}.value+=fmin(step,fmax(-step,${a}-${s}.value)); const double q=${s}.value;`,evaluate:(a,s,now,t)=>{const step=s.ready?(now-s.last)/t:0;s.ready=true;s.last=now;s.value+=Math.min(step,Math.max(-step,a-s.value));return s.value;}},
 integrator:{label:'INTEGRATOR',arity:1,cpp:(a,s,t)=>`double dt=${s}.ready?(uint32_t)(studio_now-${s}.last)/${t}.0:0.0; ${s}.ready=true;${s}.last=studio_now; ${s}.value=fmin(1000000.0,fmax(-1000000.0,${s}.value+${a}*dt));const double q=${s}.value;`,evaluate:(a,s,now,t)=>{const dt=s.ready?(now-s.last)/t:0;s.ready=true;s.last=now;s.value=Math.min(1e6,Math.max(-1e6,s.value+a*dt));return s.value;}},
 derivative:{label:'DERIVATIVE',arity:1,cpp:(a,s,t)=>`double dt=(uint32_t)(studio_now-${s}.last); const double q=${s}.ready&&dt>0?(${a}-${s}.value)*${t}.0/dt:0.0; if(!${s}.ready||dt>0){${s}.ready=true;${s}.last=studio_now;${s}.value=${a};}`,evaluate:(a,s,now,t)=>{const dt=now-s.last,q=s.ready&&dt>0?(a-s.value)*t/dt:0;if(!s.ready||dt>0){s.ready=true;s.last=now;s.value=a;}return q;}},
 peakHold:{label:'PEAK HOLD',arity:1,cpp:(a,s,t)=>`if(!${s}.ready||${a}>=${s}.value||(uint32_t)(studio_now-${s}.last)>=${t}UL){${s}.ready=true;${s}.last=studio_now;${s}.value=${a};} const double q=${s}.value;`,evaluate:(a,s,now,t)=>{if(!s.ready||a>=s.value||now-s.last>=t){s.ready=true;s.last=now;s.value=a;}return s.value;}}, 
 movingAverage:{label:'MOVING AVG 5',arity:1,cpp:(a,s,t)=>`studio_window_push(${s},${a},studio_now,${t}UL); double sum=0; for(uint8_t i=0;i<${s}.count;i++)sum+=${s}.samples[i]/${s}.count; const double q=sum;`,evaluate:(a,s,now,t)=>{sample(s,a,now,t);return s.samples.reduce((sum,v)=>sum+v/s.samples.length,0);}},
 medianFilter:{label:'MEDIAN 5',arity:1,cpp:(a,s,t)=>`studio_window_push(${s},${a},studio_now,${t}UL); double sorted[5]; for(uint8_t i=0;i<${s}.count;i++){sorted[i]=${s}.samples[i];for(uint8_t j=i;j>0 && sorted[j]<sorted[j-1];j--){double tmp=sorted[j];sorted[j]=sorted[j-1];sorted[j-1]=tmp;}} const uint8_t mid=${s}.count/2; const double q=${s}.count%2?sorted[mid]:sorted[mid-1]/2.0+sorted[mid]/2.0;`,evaluate:(a,s,now,t)=>{sample(s,a,now,t);const v=[...s.samples].sort((a,b)=>a-b),m=Math.floor(v.length/2);return v.length%2?v[m]:v[m-1]/2+v[m]/2;}},
 hysteresis:{label:'HYSTERESIS ±',arity:1,cpp:(a,s,t)=>`if(${a}>=${lit(t)})${s}.value=1.0;else if(${a}<=-${lit(t)})${s}.value=0.0; const double q=${s}.value;`,evaluate:(a,s,now,t)=>{if(a>=t)s.value=1;else if(a<=-t)s.value=0;return s.value;}},
 deadBand:{label:'DEAD BAND ±',arity:1,cpp:(a,s,t)=>`const double q=fabs(${a})<=${lit(t)}?0.0:${a};`,evaluate:(a,s,now,t)=>Math.abs(a)<=t?0:a}
};
function sample(s:SignalState,a:number,now:number,t:number){if(!s.ready||now-s.last>=t){s.ready=true;s.last=now;s.samples.push(a);if(s.samples.length>5)s.samples.shift();}}
export const isSignal=(k:string):k is SignalKind=>Object.hasOwn(signalBlocks,k);
export const signalCpp=(k:SignalKind,a:string,s:string,t:number)=>signalBlocks[k].cpp(a,s,t).replaceAll('PERIOD',t+'.0');
