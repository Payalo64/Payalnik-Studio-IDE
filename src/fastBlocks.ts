/**
 * Fast blocks (stage 7): frequency meter, PWM generator, pulse generator, watchdog and quadrature
 * decoder. On an FPGA they run at the clock (27 MHz: microsecond reactions, MHz signals); on a
 * microcontroller and in the simulator they run the same algorithm once per cycle, with micros()
 * or simulated time. One definition gives C++, Verilog and the simulator step, so scenarios check
 * all three against each other.
 *
 * Parameters:
 *   freqMeter  interval = gate time, ms (10, 100 or 1000) → NUM, Hz
 *   pwmGen     number = frequency, Hz;  input NUM = duty, % (0…100) → BOOL
 *   pulseGen   interval = period, µs; number = width, µs;  input BOOL = enable → BOOL
 *   watchdog   interval = timeout, µs;  a = heartbeat (any change), b = reset → BOOL trip (latched)
 *   quadrature a = A, b = B (A leads B forward, x4) → NUM position
 */
export const FAST_KINDS=['freqMeter','pwmGen','pulseGen','watchdog','quadrature'] as const;
export type FastKind=typeof FAST_KINDS[number];
export const isFastKind=(k:string):k is FastKind=>(FAST_KINDS as readonly string[]).includes(k);
export type FastParam={field:'interval'|'number';label:string;unit:string;min:number;max:number;default:number;choices?:number[]};
export const fastBlocks:Record<FastKind,{label:string;ports:string[];input:'bool'|'number';output:'bool'|'number';params:FastParam[]}>={
 freqMeter:{label:'ЧАСТОТОМІР',ports:['a'],input:'bool',output:'number',params:[{field:'interval',label:'Час вимірювання',unit:'мс',min:10,max:1000,default:1000,choices:[10,100,1000]}]},
 pwmGen:{label:'ШІМ-ГЕНЕРАТОР',ports:['a'],input:'number',output:'bool',params:[{field:'number',label:'Частота',unit:'Гц',min:1,max:1_000_000,default:1000}]},
 pulseGen:{label:'ГЕНЕРАТОР ІМПУЛЬСІВ',ports:['a'],input:'bool',output:'bool',params:[{field:'interval',label:'Період',unit:'мкс',min:1,max:100_000_000,default:1000},{field:'number',label:'Тривалість імпульсу',unit:'мкс',min:0,max:100_000_000,default:100}]},
 watchdog:{label:'СТОРОЖ',ports:['a','b'],input:'bool',output:'bool',params:[{field:'interval',label:'Тайм-аут',unit:'мкс',min:1,max:1_000_000_000,default:100_000}]},
 quadrature:{label:'ЕНКОДЕР A/B',ports:['a','b'],input:'bool',output:'number',params:[]},
};
type B={id:string;kind:FastKind;interval?:number;number?:number};
const int=(v:unknown,lo:number,hi:number)=>Number.isInteger(v)&&(v as number)>=lo&&(v as number)<=hi;
/** Parameter check (generator, simulator and FPGA). */
export function validateFast(b:B){
 for(const prm of fastBlocks[b.kind].params){
  const v=b[prm.field];
  if(!int(v,prm.min,prm.max)||prm.choices&&!prm.choices.includes(v as number))throw Error('Invalid fast block setting: '+b.id);
 }
 if(b.kind==='pulseGen'&&b.number!>b.interval!)throw Error('Pulse longer than its period: '+b.id);
}
/** Quadrature step: +1 forward (A leads), −1 back, 0 for no change or a skipped state. */
export function quadStep(prev:number,cur:number):number{
 const k=prev*4+cur;
 return [2,11,13,4].includes(k)?1:[1,7,14,8].includes(k)?-1:0;
}
const pwmThreshold=(duty:number,period:number)=>Math.floor(Math.min(100,Math.max(0,Math.round(duty)))*period/100);

// ---------- Simulator ----------
export type FastState={prev:boolean;count:number;start:number;value:number;trip:boolean;ab:number};
export const freshFast=():FastState=>({prev:false,count:0,start:0,value:0,trip:false,ab:0});
/** One evaluation at `now` ms (the simulator's clock). */
export function simulateFast(b:B,s:FastState,a:boolean|number,bb:boolean|number|undefined,now:number):boolean|number{
 const us=now*1000;
 switch(b.kind){
  case 'freqMeter':{
   if(a&&!s.prev)s.count++;s.prev=Boolean(a);
   if(now-s.start>=b.interval!){s.value=s.count*Math.round(1000/b.interval!);s.count=0;s.start=now;}
   return s.value;}
  case 'pwmGen':{const period=Math.floor(1e6/b.number!);return us%period<pwmThreshold(Number(a),period);}
  case 'pulseGen':{
   if(a&&!s.prev)s.start=now;s.prev=Boolean(a);
   return Boolean(a)&&((now-s.start)*1000)%b.interval!<b.number!;}
  case 'watchdog':{
   if(bb){s.trip=false;s.start=now;}else if(Boolean(a)!==s.prev)s.start=now;
   s.prev=Boolean(a);
   if(!s.trip&&!bb&&(now-s.start)*1000>=b.interval!)s.trip=true;
   return s.trip;}
  case 'quadrature':{const cur=(a?2:0)|(bb?1:0);s.value+=quadStep(s.ab,cur);s.ab=cur;return s.value;}
 }
}

// ---------- Microcontroller (C++) ----------
export function fastCpp(b:B,arg:(port:string)=>string):{state:string[];body:string}{
 validateFast(b);
 const id=b.id,a=arg('a'),bb=fastBlocks[b.kind].ports[1]?arg('b'):'';
 switch(b.kind){
  case 'freqMeter':return {state:['static bool fq_p_'+id+' = false;','static uint32_t fq_n_'+id+' = 0, fq_t_'+id+' = 0;','static double fq_v_'+id+' = 0.0;'],
   body:'  if ('+a+' && !fq_p_'+id+') fq_n_'+id+'++; fq_p_'+id+' = '+a+';\n  if ((uint32_t)(studio_now - fq_t_'+id+') >= '+b.interval+'UL) { fq_v_'+id+' = (double)fq_n_'+id+' * '+Math.round(1000/b.interval!)+'.0; fq_n_'+id+' = 0; fq_t_'+id+' = studio_now; }\n  double v_'+id+' = fq_v_'+id+';'};
  case 'pwmGen':{const P=Math.floor(1e6/b.number!);return {state:[],
   body:'  bool v_'+id+' = (micros() % '+P+'UL) < (uint32_t)(floor(constrain(round('+a+'), 0.0, 100.0) * '+P+'.0 / 100.0));'};}
  case 'pulseGen':return {state:['static bool pg_p_'+id+' = false;','static uint32_t pg_t_'+id+' = 0;'],
   body:'  if ('+a+' && !pg_p_'+id+') pg_t_'+id+' = micros(); pg_p_'+id+' = '+a+';\n  bool v_'+id+' = '+a+' && ((uint32_t)(micros() - pg_t_'+id+') % '+b.interval+'UL) < '+b.number+'UL;'};
  case 'watchdog':return {state:['static bool wd_p_'+id+' = false, wd_trip_'+id+' = false;','static uint32_t wd_t_'+id+' = 0;'],
   body:'  { const uint32_t us = micros(); if ('+bb+') { wd_trip_'+id+' = false; wd_t_'+id+' = us; } else if ('+a+' != wd_p_'+id+') wd_t_'+id+' = us; wd_p_'+id+' = '+a+';\n    if (!wd_trip_'+id+' && !'+bb+' && (uint32_t)(us - wd_t_'+id+') >= '+b.interval+'UL) wd_trip_'+id+' = true; }\n  bool v_'+id+' = wd_trip_'+id+';'};
  case 'quadrature':return {state:['static uint8_t qd_ab_'+id+' = 0;','static int32_t qd_pos_'+id+' = 0;'],
   body:'  { const uint8_t cur = ('+a+' ? 2 : 0) | ('+bb+' ? 1 : 0); const uint8_t k = qd_ab_'+id+' * 4 + cur;\n    if (k == 2 || k == 11 || k == 13 || k == 4) qd_pos_'+id+'++; else if (k == 1 || k == 7 || k == 14 || k == 8) qd_pos_'+id+'--; qd_ab_'+id+' = cur; }\n  double v_'+id+' = qd_pos_'+id+';'};
 }
}

// ---------- FPGA (Verilog) ----------
/** Declarations, combinational lines and clocked lines for one fast block (see fpga.ts). */
export function fastVerilog(b:B,a:string,bb:string,v:string,id:string):{decl:string[];comb:string[];seq:string[]}{
 validateFast(b);
 const ticks=(us:number)=>"(64'd"+us+" * CLK_HZ) / 64'd1000000";
 switch(b.kind){
  case 'freqMeter':return {
   decl:["  reg pr_"+id+" = 1'b0;","  reg [31:0] n_"+id+" = 32'd0;","  reg [31:0] st_"+id+" = 32'd0;","  reg signed [31:0] q_"+id+" = 32'sd0;"],
   comb:["  wire [31:0] nn_"+id+" = n_"+id+" + (("+a+" && !pr_"+id+") ? 32'd1 : 32'd0);","  wire gate_"+id+" = (ms - st_"+id+") >= 32'd"+b.interval+";",
    "  wire signed [31:0] "+v+" = gate_"+id+" ? $signed(nn_"+id+" * 32'd"+Math.round(1000/b.interval!)+") : q_"+id+";"],
   seq:["    pr_"+id+" <= "+a+";","    if (gate_"+id+") begin n_"+id+" <= 32'd0; st_"+id+" <= ms; q_"+id+" <= "+v+"; end else n_"+id+" <= nn_"+id+";"]};
  case 'pwmGen':return {
   // The threshold (duty × period / 100) is a table of the 101 duties worked out by the synthesiser:
   // a multiplier and a divider in logic would take hundreds of LUTs.
   decl:["  localparam integer P_"+id+" = CLK_HZ / "+b.number+" > 1 ? CLK_HZ / "+b.number+" : 2;","  reg [31:0] c_"+id+" = 32'd0;","  reg [31:0] thr_"+id+";"],
   comb:["  wire [6:0] d_"+id+" = ("+a+" < 0) ? 7'd0 : ("+a+" > 100) ? 7'd100 : "+a+"[6:0];",
    "  always @* case (d_"+id+")",...Array.from({length:101},(_,d)=>"    7'd"+d+": thr_"+id+" = (64'd"+d+" * P_"+id+") / 64'd100;"),"    default: thr_"+id+" = P_"+id+";","  endcase",
    "  wire "+v+" = c_"+id+" < thr_"+id+";"],
   seq:["    if (!pause) c_"+id+" <= (c_"+id+" + 32'd1 >= P_"+id+") ? 32'd0 : c_"+id+" + 32'd1;"]};
  case 'pulseGen':return {
   decl:["  localparam [63:0] PP_"+id+" = "+ticks(b.interval!)+" > 0 ? "+ticks(b.interval!)+" : 64'd1;","  localparam [63:0] PW_"+id+" = "+ticks(b.number!)+";",
    "  reg pr_"+id+" = 1'b0;","  reg [63:0] ph_"+id+" = 64'd0;"],
   comb:["  wire [63:0] pn_"+id+" = !pr_"+id+" ? 64'd0 : ph_"+id+";","  wire "+v+" = "+a+" && pn_"+id+" < PW_"+id+";"],
   seq:["    pr_"+id+" <= "+a+";","    ph_"+id+" <= !"+a+" ? 64'd0 : pause ? pn_"+id+" : (pn_"+id+" + 64'd1 >= PP_"+id+") ? 64'd0 : pn_"+id+" + 64'd1;"]};
  case 'watchdog':return {
   decl:["  localparam [63:0] WT_"+id+" = "+ticks(b.interval!)+";","  reg pr_"+id+" = 1'b0;","  reg trip_"+id+" = 1'b0;","  reg [63:0] cnt_"+id+" = 64'd0;"],
   comb:["  wire [63:0] cn_"+id+" = ("+bb+" || "+a+" != pr_"+id+") ? 64'd0 : cnt_"+id+";","  wire "+v+" = "+bb+" ? 1'b0 : (trip_"+id+" || cn_"+id+" >= WT_"+id+");"],
   seq:["    pr_"+id+" <= "+a+";","    trip_"+id+" <= "+v+";","    cnt_"+id+" <= (pause || &cn_"+id+") ? cn_"+id+" : cn_"+id+" + 64'd1;"]};
  case 'quadrature':return {
   decl:["  reg [1:0] ab_"+id+" = 2'b00;","  reg signed [31:0] pos_"+id+" = 32'sd0;"],
   comb:["  wire [3:0] k_"+id+" = {ab_"+id+", "+a+", "+bb+"};",
    "  wire signed [31:0] "+v+" = (k_"+id+" == 4'd2 || k_"+id+" == 4'd11 || k_"+id+" == 4'd13 || k_"+id+" == 4'd4) ? pos_"+id+" + 32'sd1 : (k_"+id+" == 4'd1 || k_"+id+" == 4'd7 || k_"+id+" == 4'd14 || k_"+id+" == 4'd8) ? pos_"+id+" - 32'sd1 : pos_"+id+";"],
   seq:["    ab_"+id+" <= {"+a+", "+bb+"};","    pos_"+id+" <= "+v+";"]};
 }
}
