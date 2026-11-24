export type SignalKind='sineGen'|'squareGen'|'triangleGen'|'sawGen'|'lowPass'|'sampleHold'|'numericDelay'|'ramp'|'integrator'|'derivative'|'peakHold';
export type SignalState={ready:boolean;last:number;phase:number;value:number};
export const freshSignal=():SignalState=>({ready:false,last:0,phase:0,value:0});
type Def={label:string;arity:0|1;cpp:(a:string,s:string,t:number)=>string;evaluate:(a:number,s:SignalState,now:number,t:number)=>number};
const wave=(label:string,expr:string,fn:(p:number)=>number):Def=>({label,arity:0,cpp:(_a,s,t)=>`studio_phase(${s},studio_now,${t}UL); const double q=${expr.replaceAll('PHASE',s+'.phase')};`,evaluate:(_a,s,now,t)=>{advance(s,now,t);return fn(s.phase/t);}});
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
 peakHold:{label:'PEAK HOLD',arity:1,cpp:(a,s,t)=>`if(!${s}.ready||${a}>=${s}.value||(uint32_t)(studio_now-${s}.last)>=${t}UL){${s}.ready=true;${s}.last=studio_now;${s}.value=${a};} const double q=${s}.value;`,evaluate:(a,s,now,t)=>{if(!s.ready||a>=s.value||now-s.last>=t){s.ready=true;s.last=now;s.value=a;}return s.value;}}
};
export const isSignal=(k:string):k is SignalKind=>Object.hasOwn(signalBlocks,k);
export const signalCpp=(k:SignalKind,a:string,s:string,t:number)=>signalBlocks[k].cpp(a,s,t).replaceAll('PERIOD',t+'.0');
