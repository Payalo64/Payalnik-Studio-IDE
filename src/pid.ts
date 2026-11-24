export type PIDConfig={kp:number;ki:number;kd:number;min:number;max:number};
export const defaultPID:PIDConfig={kp:1,ki:0.1,kd:0,min:0,max:255};
export function pidConfig(raw:unknown):PIDConfig {
 if(raw===undefined)return {...defaultPID};
 if(!raw||typeof raw!=='object')throw Error('Invalid PID configuration');
 const p=raw as PIDConfig;
 if(![p.kp,p.ki,p.kd,p.min,p.max].every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1e6)||p.kp<0||p.ki<0||p.kd<0||p.min>=p.max)throw Error('Invalid PID configuration');
 return {kp:p.kp,ki:p.ki,kd:p.kd,min:p.min,max:p.max};
}
export type PIDState={ready:boolean;last:number;measurement:number;integral:number;output:number};
export const freshPID=():PIDState=>({ready:false,last:0,measurement:0,integral:0,output:0});
export function pidStep(s:PIDState,sp:number,pv:number,now:number,period:number,c:PIDConfig){
 const clamp=(v:number)=>Math.min(c.max,Math.max(c.min,v));
 const e=sp-pv;
 if(!s.ready){s.ready=true;s.last=now;s.measurement=pv;s.output=clamp(c.kp*e);return s.output;}
 const elapsed=now-s.last;if(elapsed<period)return s.output;
 const dt=elapsed/1000,d=-c.kd*(pv-s.measurement)/dt,p=c.kp*e;
 const trial=s.integral+c.ki*e*dt,u=p+trial+d;
 if((u>=c.min&&u<=c.max)||(u>c.max&&e<0)||(u<c.min&&e>0))s.integral=trial;
 s.output=clamp(p+s.integral+d);s.last=now;s.measurement=pv;return s.output;
}
export function pidCpp(s:string,a:string,b:string,period:number,c:PIDConfig){
 const num=(v:number)=>'('+String(v)+')';
 return `studio_pid(${s},${a},${b},studio_now,${period}UL,${[c.kp,c.ki,c.kd,c.min,c.max].map(num).join(',')})`;
}
export const pidRuntime='struct StudioPID { bool ready; uint32_t last; double measurement, integral, output; };\nstatic inline double studio_pid(StudioPID &s,double sp,double pv,uint32_t now,uint32_t period,double kp,double ki,double kd,double lo,double hi){ double e=sp-pv; if(!s.ready){s.ready=true;s.last=now;s.measurement=pv;s.output=fmin(hi,fmax(lo,kp*e));return s.output;} uint32_t elapsed=now-s.last;if(elapsed<period)return s.output; double dt=elapsed/1000.0,d=-kd*(pv-s.measurement)/dt,p=kp*e;double trial=s.integral+ki*e*dt,u=p+trial+d;if((u>=lo&&u<=hi)||(u>hi&&e<0)||(u<lo&&e>0))s.integral=trial;s.output=fmin(hi,fmax(lo,p+s.integral+d));s.last=now;s.measurement=pv;return s.output;}';
