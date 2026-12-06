import {convertAnalog,analogPresets} from './analogSensors';
export type ExtraKind="nand"|"nor"|"xnor"|"divide"|"modulo"|"absolute"|"minimum"|"maximum"|"sqrt"|"power"|"negate"|"floor"|"ceil"|"less"|"equal"|"notEqual"|"greaterEqual"|"lessEqual"|"boolToNumber"|"numberToBool"|"percent"|"adcToPwm"|"round"|"truncate"|"sin"|"cos"|"tan"|"log"|"log10"|"exp"|"sign"|"hypot"|"average2"|"degrees"|"radians"|"limit"|"scale"|"adcPercent"|"adcPercentInverse"|"analogCalibrated";
type Signal=boolean|number;
type Definition={label:string;arity:1|2;input:'bool'|'number';output:'bool'|'number';cpp:(a:string,b:string)=>string;evaluate:(a:Signal,b:Signal)=>Signal};
export const extraBlocks:Record<ExtraKind,Definition>={
 nand:{label:"NAND",arity:2,input:'bool',output:'bool',cpp:(a,b)=>`!(${a} && ${b})`,evaluate:(x,y)=>{const a=Boolean(x),b=Boolean(y);return !(a && b);}},
 nor:{label:"NOR",arity:2,input:'bool',output:'bool',cpp:(a,b)=>`!(${a} || ${b})`,evaluate:(x,y)=>{const a=Boolean(x),b=Boolean(y);return !(a || b);}},
 xnor:{label:"XNOR",arity:2,input:'bool',output:'bool',cpp:(a,b)=>`${a} == ${b}`,evaluate:(x,y)=>{const a=Boolean(x),b=Boolean(y);return a === b;}},
 divide:{label:"DIV",arity:2,input:'number',output:'number',cpp:(a,b)=>`${b} == 0 ? 0.0 : ${a} / ${b}`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return b === 0 ? 0 : a / b;}},
 modulo:{label:"MOD",arity:2,input:'number',output:'number',cpp:(a,b)=>`${b} == 0 ? 0.0 : fmod(${a}, ${b})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return b === 0 ? 0 : a % b;}},
 absolute:{label:"ABS",arity:1,input:'number',output:'number',cpp:(a,b)=>`fabs(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.abs(a);}},
 minimum:{label:"MIN",arity:2,input:'number',output:'number',cpp:(a,b)=>`fmin(${a}, ${b})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.min(a,b);}},
 maximum:{label:"MAX",arity:2,input:'number',output:'number',cpp:(a,b)=>`fmax(${a}, ${b})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.max(a,b);}},
 sqrt:{label:"SQRT",arity:1,input:'number',output:'number',cpp:(a,b)=>`${a} < 0 ? 0.0 : sqrt(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a < 0 ? 0 : Math.sqrt(a);}},
 power:{label:"POW",arity:2,input:'number',output:'number',cpp:(a,b)=>`pow(${a}, ${b})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.pow(a,b);}},
 negate:{label:"NEG",arity:1,input:'number',output:'number',cpp:(a,b)=>`-${a}`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return -a;}},
 floor:{label:"FLOOR",arity:1,input:'number',output:'number',cpp:(a,b)=>`floor(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.floor(a);}},
 ceil:{label:"CEIL",arity:1,input:'number',output:'number',cpp:(a,b)=>`ceil(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.ceil(a);}},
 less:{label:"LESS",arity:2,input:'number',output:'bool',cpp:(a,b)=>`${a} < ${b}`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a < b;}},
 equal:{label:"EQUAL",arity:2,input:'number',output:'bool',cpp:(a,b)=>`${a} == ${b}`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a === b;}},
 notEqual:{label:"NEQ",arity:2,input:'number',output:'bool',cpp:(a,b)=>`${a} != ${b}`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a !== b;}},
 greaterEqual:{label:"GTE",arity:2,input:'number',output:'bool',cpp:(a,b)=>`${a} >= ${b}`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a >= b;}},
 lessEqual:{label:"LTE",arity:2,input:'number',output:'bool',cpp:(a,b)=>`${a} <= ${b}`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a <= b;}},
 boolToNumber:{label:"BOOL→NUM",arity:1,input:'bool',output:'number',cpp:(a,b)=>`${a} ? 1.0 : 0.0`,evaluate:(x,y)=>{const a=Boolean(x),b=Boolean(y);return a ? 1 : 0;}},
 numberToBool:{label:"NUM→BOOL",arity:1,input:'number',output:'bool',cpp:(a,b)=>`${a} != 0`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a !== 0;}},
 percent:{label:"PERCENT",arity:2,input:'number',output:'number',cpp:(a,b)=>`${b} == 0 ? 0.0 : (${a} / ${b}) * 100.0`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return b === 0 ? 0 : (a / b)*100;}},
 adcToPwm:{label:"ADC→PWM",arity:1,input:'number',output:'number',cpp:(a,b)=>`fmin(4095.0, fmax(0.0,${a})) * 255.0 / 4095.0`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.min(4095,Math.max(0,a))*255/4095;}},
 round:{label:"ROUND",arity:1,input:'number',output:'number',cpp:(a,b)=>`round(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a<0?-Math.round(-a):Math.round(a);}},
 truncate:{label:"TRUNC",arity:1,input:'number',output:'number',cpp:(a,b)=>`trunc(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.trunc(a);}},
 sin:{label:"SIN",arity:1,input:'number',output:'number',cpp:(a,b)=>`sin(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.sin(a);}},
 cos:{label:"COS",arity:1,input:'number',output:'number',cpp:(a,b)=>`cos(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.cos(a);}},
 tan:{label:"TAN",arity:1,input:'number',output:'number',cpp:(a,b)=>`tan(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.tan(a);}},
 log:{label:"LN",arity:1,input:'number',output:'number',cpp:(a,b)=>`${a}>0?log(${a}):0.0`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a>0?Math.log(a):0;}},
 log10:{label:"LOG10",arity:1,input:'number',output:'number',cpp:(a,b)=>`${a}>0?log10(${a}):0.0`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a>0?Math.log10(a):0;}},
 exp:{label:"EXP",arity:1,input:'number',output:'number',cpp:(a,b)=>`exp(${a})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.exp(a);}},
 sign:{label:"SIGN",arity:1,input:'number',output:'number',cpp:(a,b)=>`(${a}>0)-(${a}<0)`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a>0?1:a<0?-1:0;}},
 hypot:{label:"HYPOT",arity:2,input:'number',output:'number',cpp:(a,b)=>`hypot(${a},${b})`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.hypot(a,b);}},
 average2:{label:"AVG2",arity:2,input:'number',output:'number',cpp:(a,b)=>`${a}/2.0+${b}/2.0`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a/2+b/2;}},
 degrees:{label:"RAD→DEG",arity:1,input:'number',output:'number',cpp:(a,b)=>`${a}*(180.0/3.141592653589793)`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a*(180/Math.PI);}},
 radians:{label:"DEG→RAD",arity:1,input:'number',output:'number',cpp:(a,b)=>`${a}*(3.141592653589793/180.0)`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a*(Math.PI/180);}},
 limit:{label:"LIMIT ±",arity:2,input:'number',output:'number',cpp:(a,b)=>`fmin(fabs(${b}),fmax(-fabs(${b}),${a}))`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return Math.min(Math.abs(b),Math.max(-Math.abs(b),a));}},
 adcPercent:{label:"ADC → %",arity:1,input:'number',output:'number',cpp:(a)=>`fmin(4095.0,fmax(0.0,${a}))*100.0/4095.0`,evaluate:(a)=>convertAnalog(Number(a),analogPresets.percent)},
 adcPercentInverse:{label:"ADC → % INV",arity:1,input:'number',output:'number',cpp:(a)=>`100.0-fmin(4095.0,fmax(0.0,${a}))*100.0/4095.0`,evaluate:(a)=>convertAnalog(Number(a),analogPresets.invertedPercent)},
 // The calibration (raw → value endpoints) is per block: core.ts and simulator.ts handle it before the table.
 analogCalibrated:{label:"ADC CALIBRATED",arity:1,input:'number',output:'number',cpp:(a)=>a,evaluate:(a)=>Number(a)},
 scale:{label:"SCALE",arity:2,input:'number',output:'number',cpp:(a,b)=>`${a}*${b}`,evaluate:(x,y)=>{const a=Number(x),b=Number(y);return a*b;}},
};
export const isExtra=(kind:string):kind is ExtraKind=>Object.hasOwn(extraBlocks,kind);
export function finiteOrZero(n:number){return Number.isFinite(n)?n:0;}
