/**
 * Peripheral blocks that drive modules through one or more named GPIO roles and need no
 * third-party library: buzzer (tone), HC-SR04 ultrasonic ranger, KY-040 rotary encoder,
 * STEP/DIR stepper driver (A4988, DRV8825, TB6600).
 */
export type PinMode='in'|'out';
export type PeripheralKind='buzzer'|'hcsr04'|'encoder'|'stepper';
export type Role={role:string;label:string;mode:PinMode};
type Param={field:'number'|'interval';label:string;min:number;max:number;default:number};
type Def={label:string;roles:Role[];ports:string[];input:'bool'|'number';output:'number'|null;param?:Param;note?:string};

export const peripherals:Record<PeripheralKind,Def>={
 buzzer:{label:'ЗУМЕР',roles:[{role:'out',label:'OUT',mode:'out'}],ports:['a'],input:'bool',output:null,param:{field:'number',label:'Частота, Гц',min:31,max:20000,default:2000},note:'На AVR tone() займає Timer2: ШІМ на пінах 3 і 11 недоступний.'},
 hcsr04:{label:'HC-SR04 см',roles:[{role:'trig',label:'TRIG',mode:'out'},{role:'echo',label:'ECHO',mode:'in'}],ports:[],input:'bool',output:'number',param:{field:'interval',label:'Період вимірювання, мс',min:60,max:60000,default:100},note:'ECHO видає 5 В: на платах 3,3 В потрібен дільник напруги.'},
 encoder:{label:'ЕНКОДЕР KY-040',roles:[{role:'clk',label:'CLK',mode:'in'},{role:'dt',label:'DT',mode:'in'}],ports:['reset'],input:'bool',output:'number'},
 stepper:{label:'КРОКОВИЙ STEP/DIR',roles:[{role:'step',label:'STEP',mode:'out'},{role:'dir',label:'DIR',mode:'out'}],ports:['a'],input:'number',output:'number',param:{field:'number',label:'Швидкість, кроків/с',min:1,max:5000,default:400},note:'Один крок за цикл програми: реальна швидкість обмежена часом циклу.'},
};
export const isPeripheral=(k:string):k is PeripheralKind=>Object.hasOwn(peripherals,k);
export const HCSR04_MIN_CM=2, HCSR04_MAX_CM=400;

type PinBlock={id:string;kind:PeripheralKind;pins?:Record<string,number>;number?:number;interval?:number};
export function peripheralPins(b:PinBlock):{role:Role;pin:number}[]{
 return peripherals[b.kind].roles.map(role=>({role,pin:b.pins?.[role.role] as number}));
}
export function validatePeripheral(b:PinBlock){
 const d=peripherals[b.kind];
 for(const {role,pin} of peripheralPins(b))if(!Number.isInteger(pin)||pin<0||pin>69)throw Error('Invalid or duplicate GPIO: '+String(pin)+' ('+role.label+') '+b.id);
 if(d.param){const v=b[d.param.field];if(!Number.isInteger(v)||v!<d.param.min||v!>d.param.max)throw Error('Invalid parameter: '+b.id);}
}
/** Default pins for a new block: the lowest free GPIOs of the board that suit each role. */
export function autoPins(kind:PeripheralKind,board:{gpio:number[];inputOnly:number[];caution:number[]},used:Set<number>):Record<string,number>{
 const out:Record<string,number>={},taken=new Set(used);
 for(const role of peripherals[kind].roles){
  const ok=board.gpio.filter(p=>!taken.has(p)&&(role.mode==='in'||!board.inputOnly.includes(p)));
  const pin=ok.find(p=>!board.caution.includes(p))??ok[0];
  if(pin!==undefined){out[role.role]=pin;taken.add(pin);}
 }
 return out;
}

export function peripheralCpp(b:PinBlock,arg:(port:string)=>string):{globals:string[];setup:string[];body:string}{
 const id=b.id,p=Object.fromEntries(peripheralPins(b).map(x=>[x.role.role,x.pin]));
 switch(b.kind){
  case 'buzzer':return {globals:['static bool bz_'+id+' = false;'],setup:['  pinMode('+p.out+', OUTPUT);'],
   body:'  if ('+arg('a')+') { if (!bz_'+id+') { tone('+p.out+', '+b.number+'); bz_'+id+' = true; } } else if (bz_'+id+') { noTone('+p.out+'); bz_'+id+' = false; }'};
  case 'hcsr04':return {globals:['static uint32_t us_t_'+id+' = 0;','static double us_cm_'+id+' = 0;'],setup:['  pinMode('+p.trig+', OUTPUT);','  digitalWrite('+p.trig+', LOW);','  pinMode('+p.echo+', INPUT);'],
   body:'  if ((uint32_t)(studio_now - us_t_'+id+') >= '+b.interval+'UL) { us_t_'+id+' = studio_now; digitalWrite('+p.trig+', LOW); delayMicroseconds(2); digitalWrite('+p.trig+', HIGH); delayMicroseconds(10); digitalWrite('+p.trig+', LOW); const unsigned long d = pulseIn('+p.echo+', HIGH, 25000UL); const double cm = d / 58.0; us_cm_'+id+' = (d && cm >= '+HCSR04_MIN_CM+'.0 && cm <= '+HCSR04_MAX_CM+'.0) ? cm : 0.0; }\n  double v_'+id+' = us_cm_'+id+';'};
  case 'encoder':return {globals:['static uint8_t enc_s_'+id+' = 0;','static int8_t enc_q_'+id+' = 0;','static int32_t enc_p_'+id+' = 0;'],
   setup:['  pinMode('+p.clk+', INPUT_PULLUP);','  pinMode('+p.dt+', INPUT_PULLUP);','  enc_s_'+id+' = (digitalRead('+p.clk+') << 1) | digitalRead('+p.dt+');'],
   body:'  { static const int8_t T[16] = {0,-1,1,0,1,0,0,-1,-1,0,0,1,0,1,-1,0}; const uint8_t s = (digitalRead('+p.clk+') << 1) | digitalRead('+p.dt+'); enc_q_'+id+' += T[(enc_s_'+id+' << 2) | s]; enc_s_'+id+' = s; if (enc_q_'+id+' >= 4) { enc_q_'+id+' = 0; if (enc_p_'+id+' < INT32_MAX) ++enc_p_'+id+'; } else if (enc_q_'+id+' <= -4) { enc_q_'+id+' = 0; if (enc_p_'+id+' > INT32_MIN) --enc_p_'+id+'; } if ('+arg('reset')+') enc_p_'+id+' = 0; }\n  double v_'+id+' = enc_p_'+id+';'};
  case 'stepper':return {globals:['static int32_t sm_pos_'+id+' = 0;','static uint32_t sm_last_'+id+' = 0;','static bool sm_hi_'+id+' = false;'],setup:['  pinMode('+p.step+', OUTPUT);','  pinMode('+p.dir+', OUTPUT);'],
   body:'  { const int32_t target = studio_to_int('+arg('a')+'); const uint32_t now = micros(); const uint32_t half = '+Math.max(1,Math.floor(500000/b.number!))+'UL; if (sm_hi_'+id+') { if ((uint32_t)(now - sm_last_'+id+') >= half) { digitalWrite('+p.step+', LOW); sm_hi_'+id+' = false; sm_last_'+id+' = now; } } else if (target != sm_pos_'+id+' && (uint32_t)(now - sm_last_'+id+') >= half) { const bool fwd = target > sm_pos_'+id+'; digitalWrite('+p.dir+', fwd ? HIGH : LOW); digitalWrite('+p.step+', HIGH); sm_hi_'+id+' = true; sm_last_'+id+' = now; sm_pos_'+id+' += fwd ? 1 : -1; } }\n  double v_'+id+' = sm_pos_'+id+';'};
 }
}

/** Simulator state and step for peripherals; external inputs come from the virtual stand. */
export type PeripheralState={pos:number;base:number;carry:number};
export const freshPeripheral=():PeripheralState=>({pos:0,base:0,carry:0});
export function simulatePeripheral(b:PinBlock,s:PeripheralState,input:(port:string)=>boolean|number,external:boolean|number|undefined,delta:number):boolean|number{
 switch(b.kind){
  case 'buzzer':return Boolean(input('a'));
  case 'hcsr04':{const n=typeof external==='number'&&Number.isFinite(external)?external:100;return n>=HCSR04_MIN_CM&&n<=HCSR04_MAX_CM?n:0;}
  case 'encoder':{const raw=typeof external==='number'&&Number.isFinite(external)?Math.trunc(external):0;if(input('reset'))s.base=raw;return raw-s.base;}
  case 'stepper':{
   const raw=Number(input('a')),target=!Number.isFinite(raw)?0:Math.max(-2147483648,Math.min(2147483647,raw<0?-Math.round(-raw):Math.round(raw)));
   s.carry+=b.number!*delta/1000;
   const steps=Math.floor(s.carry);s.carry-=steps;
   if(target===s.pos)s.carry=0;
   else s.pos+=Math.sign(target-s.pos)*Math.min(steps,Math.abs(target-s.pos));
   return s.pos;
  }
 }
}
