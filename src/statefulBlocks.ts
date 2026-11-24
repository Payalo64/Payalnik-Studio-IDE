export type StatefulKind="rising"|"falling"|"sr"|"rs"|"tof"|"tp"|"blink"|"clock"|"memory"|"toggle";
export type RuntimeState={prev:boolean;q:boolean;start:number};
export const freshState=():RuntimeState=>({prev:false,q:false,start:0});
type Def={label:string;arity:0|1|2;timed:boolean;cpp:(a:string,b:string,s:string,t:number)=>string;evaluate:(a:boolean,b:boolean,s:RuntimeState,now:number,t:number)=>boolean};
export const statefulBlocks:Record<StatefulKind,Def>={
 rising:{label:'R_TRIG',arity:1,timed:false,cpp:(a,b,s,t)=>`const bool q=${a}&&!${s}.prev; ${s}.prev=${a};`,evaluate:(a,b,s,now,t)=>{const q=a&&!s.prev;s.prev=a;return q;}},
 falling:{label:'F_TRIG',arity:1,timed:false,cpp:(a,b,s,t)=>`const bool q=!${a}&&${s}.prev; ${s}.prev=${a};`,evaluate:(a,b,s,now,t)=>{const q=!a&&s.prev;s.prev=a;return q;}},
 sr:{label:'SR',arity:2,timed:false,cpp:(a,b,s,t)=>`${s}.q=${a} || (${s}.q && !${b}); const bool q=${s}.q;`,evaluate:(a,b,s,now,t)=>{s.q=a||(s.q&&!b);const q=s.q;return q;}},
 rs:{label:'RS',arity:2,timed:false,cpp:(a,b,s,t)=>`${s}.q=!${b} && (${a} || ${s}.q); const bool q=${s}.q;`,evaluate:(a,b,s,now,t)=>{s.q=!b&&(a||s.q);const q=s.q;return q;}},
 tof:{label:'TOF',arity:1,timed:true,cpp:(a,b,s,t)=>`if(${a}){${s}.q=true;${s}.start=studio_now;}else if(${s}.prev){${s}.start=studio_now;} ${s}.prev=${a}; if(!${a} && (uint32_t)(studio_now-${s}.start)>=${t}UL)${s}.q=false; const bool q=${s}.q;`,evaluate:(a,b,s,now,t)=>{if(a){s.q=true;s.start=now;}else if(s.prev){s.start=now;}s.prev=a;if(!a&&now-s.start>=t)s.q=false;const q=s.q;return q;}},
 tp:{label:'TP',arity:1,timed:true,cpp:(a,b,s,t)=>`if(${s}.q && (uint32_t)(studio_now-${s}.start)>=${t}UL)${s}.q=false; if(${a}&&!${s}.prev&&!${s}.q){${s}.q=true;${s}.start=studio_now;} ${s}.prev=${a}; const bool q=${s}.q;`,evaluate:(a,b,s,now,t)=>{if(s.q&&now-s.start>=t)s.q=false;if(a&&!s.prev&&!s.q){s.q=true;s.start=now;}s.prev=a;const q=s.q;return q;}},
 blink:{label:'BLINK',arity:1,timed:true,cpp:(a,b,s,t)=>`if(!${a}){${s}.q=false;${s}.prev=false;}else {if(!${s}.prev){${s}.start=studio_now;${s}.prev=true;} ${s}.q=((uint32_t)(studio_now-${s}.start)/${t}UL)%2==0;} const bool q=${s}.q;`,evaluate:(a,b,s,now,t)=>{if(!a){s.q=false;s.prev=false;}else{if(!s.prev){s.start=now;s.prev=true;}s.q=Math.floor((now-s.start)/t)%2===0;}const q=s.q;return q;}},
 clock:{label:'CLOCK',arity:0,timed:true,cpp:(a,b,s,t)=>`if(!${s}.prev){${s}.start=studio_now;${s}.prev=true;} const bool q=((uint32_t)(studio_now-${s}.start)/${t}UL)%2==0;`,evaluate:(a,b,s,now,t)=>{if(!s.prev){s.start=now;s.prev=true;}const q=Math.floor((now-s.start)/t)%2===0;return q;}},
 memory:{label:'MEMORY',arity:1,timed:false,cpp:(a,b,s,t)=>`const bool q=${s}.q; ${s}.q=${a};`,evaluate:(a,b,s,now,t)=>{const q=s.q;s.q=a;return q;}},
 toggle:{label:'TOGGLE',arity:1,timed:false,cpp:(a,b,s,t)=>`if(${a}&&!${s}.prev)${s}.q=!${s}.q; ${s}.prev=${a}; const bool q=${s}.q;`,evaluate:(a,b,s,now,t)=>{if(a&&!s.prev)s.q=!s.q;s.prev=a;const q=s.q;return q;}},
};
export const isStateful=(kind:string):kind is StatefulKind=>Object.hasOwn(statefulBlocks,kind);
