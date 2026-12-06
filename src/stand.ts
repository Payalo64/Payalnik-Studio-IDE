import type {Block,Project} from './core';
import {isSensor,sensors,type SensorKind} from './sensors';
import type {Signal} from './simulator';
import {i2cCatalog,isI2cModel,displayOf,type Measurement,type DisplayGeometry} from './i2cCatalog';
import type {ScreenText} from './displayText';
import {tftGeometry,tftSize,tftModels} from './tftDisplays';
import {isPeripheral,peripheralPins,HCSR04_MIN_CM,HCSR04_MAX_CM,DEFAULT_COLOR,type PeripheralKind} from './peripherals';

/**
 * Virtual test bench: the parts that stand in for real hardware during simulation, derived from
 * the scheme so there is nothing to configure. Inputs write simulator inputs; outputs mirror the
 * last frame.
 */
export type SensorChannel={blockId:string;quantity:'temperature'|'humidity';min:number;max:number;unit:string};
/** One measurement of an I²C device on the stand; every block reading it gets the same value. */
export type I2cChannel=Measurement&{measurement:string;blockIds:string[]};
export type StandPart=
 |{kind:'button';id:string;pin:number;blockId:string}
 |{kind:'pot';id:string;pin:number;blockId:string;max:number}
 |{kind:'led';id:string;pin:number;blockId:string}
 |{kind:'pwm';id:string;pin:number;blockId:string}
 |{kind:'sensor';id:string;pin:number;model:string;element:'wokwi-dht22'|'wokwi-ds18b20';channels:SensorChannel[]}
 |{kind:'distance';id:string;pin:number;blockId:string;min:number;max:number}
 |{kind:'encoder';id:string;pin:number;blockId:string}
 |{kind:'buzzer';id:string;pin:number;blockId:string}
 |{kind:'stepper';id:string;pin:number;blockId:string}
 |{kind:'servo';id:string;pin:number;blockId:string}
 |{kind:'i2c';id:string;pin:number;model:string;address:number;element:string|null;channels:I2cChannel[]}
 |{kind:'screen';id:string;pin:number;model:string;address:number;geometry:DisplayGeometry;fields:{blockId:string;screen:ScreenText}[];size?:{w:number;h:number};round?:boolean}
 |{kind:'player';id:string;pin:number;blockId:string;volume:number;trackFrom:string|null}
 |{kind:'rfid';id:string;pin:number;blockId:string}
 |{kind:'sd';id:string;pin:number;blockId:string}
 |{kind:'motion';id:string;pin:number;blockId:string}
 |{kind:'scale';id:string;pin:number;blockId:string;max:number}
 |{kind:'shift';id:string;pin:number;blockId:string;label:string}
 |{kind:'keypad';id:string;pin:number;blockId:string}
 |{kind:'switches';id:string;pin:number;blockId:string;count:number}
 |{kind:'strip';id:string;pin:number;blockId:string;count:number;color:string}
 |{kind:'linkIn';id:string;pin:-1;blockId:string;channel:number;alive:boolean;label?:string}
 |{kind:'linkOut';id:string;pin:-1;blockId:string;channel:number;label?:string}
 |{kind:'digits';id:string;pin:number;blockId:string;model:'TM1637'|'MAX7219';digits:4|8;decimals:number};

const LED_COLORS=['red','green','yellow','blue','orange','white'];
export const ledColor=(index:number)=>LED_COLORS[index%LED_COLORS.length];

export function standParts(p:Project):{inputs:StandPart[];outputs:StandPart[]}{
 const inputs:StandPart[]=[],outputs:StandPart[]=[];
 const bySensorPin=new Map<number,Extract<StandPart,{kind:'sensor'}>>();
 const pinOf=(b:Block)=>isPeripheral(b.kind)?Math.min(...peripheralPins(b as Block&{kind:PeripheralKind}).map(x=>x.pin)):b.pin;
 const sorted=[...p.blocks].sort((a,b)=>pinOf(a)-pinOf(b)||a.id.localeCompare(b.id));
 for(const b of sorted){
  switch(b.kind){
   case 'input':inputs.push({kind:'button',id:b.id,pin:b.pin,blockId:b.id});break;
   case 'adc':inputs.push({kind:'pot',id:b.id,pin:b.pin,blockId:b.id,max:4095});break;
   case 'output':outputs.push({kind:'led',id:b.id,pin:b.pin,blockId:b.id});break;
   case 'pwm':outputs.push({kind:'pwm',id:b.id,pin:b.pin,blockId:b.id});break;
   case 'hcsr04':inputs.push({kind:'distance',id:b.id,pin:pinOf(b),blockId:b.id,min:HCSR04_MIN_CM,max:HCSR04_MAX_CM});break;
   case 'encoder':inputs.push({kind:'encoder',id:b.id,pin:pinOf(b),blockId:b.id});break;
   case 'buzzer':outputs.push({kind:'buzzer',id:b.id,pin:pinOf(b),blockId:b.id});break;
   case 'stepper':case 'uln2003':outputs.push({kind:'stepper',id:b.id,pin:pinOf(b),blockId:b.id});break;
   case 'dfplayer':outputs.push({kind:'player',id:b.id,pin:pinOf(b),blockId:b.id,volume:b.number??20,trackFrom:p.wires.find(w=>w.target===b.id&&w.port==='a')?.source??null});break;
   case 'rfid':inputs.push({kind:'rfid',id:b.id,pin:pinOf(b),blockId:b.id});break;
   case 'sdlog':inputs.push({kind:'sd',id:b.id,pin:pinOf(b),blockId:b.id});break;
   // A joystick axis is a potentiometer on the stand (centre 2048 = 0).
   case 'joystick':inputs.push({kind:'pot',id:b.id,pin:pinOf(b),blockId:b.id,max:4095});break;
   case 'pir':inputs.push({kind:'motion',id:b.id,pin:pinOf(b),blockId:b.id});break;
   case 'keypad':inputs.push({kind:'keypad',id:b.id,pin:pinOf(b),blockId:b.id});break;
   case 'hc165':inputs.push({kind:'switches',id:b.id,pin:pinOf(b),blockId:b.id,count:8*(b.number??1)});break;
   case 'hx711':inputs.push({kind:'scale',id:b.id,pin:pinOf(b),blockId:b.id,max:SCALE_MAX});break;
   case 'hc595':outputs.push({kind:'shift',id:b.id,pin:pinOf(b),blockId:b.id,label:'74HC595 GPIO '+pinOf(b)});break;
   // The stand stands in for the other boards of the link: it sets what a channel receives.
   case 'linkRecv':case 'linkAlive':inputs.push({kind:'linkIn',id:b.id,pin:-1,blockId:b.id,channel:b.number??0,alive:b.kind==='linkAlive'});break;
   case 'linkSend':outputs.push({kind:'linkOut',id:b.id,pin:-1,blockId:b.id,channel:b.number??0});break;
   // Modbus: the stand plays the other side of the bus (master or slave devices).
   case 'mbRead':case 'mbOk':inputs.push({kind:'linkIn',id:b.id,pin:-1,blockId:b.id,channel:0,alive:b.kind==='mbOk',label:'Modbus '+(b.kind==='mbOk'&&p.modbus?.mode==='slave'?'':b.device??'')});break;
   case 'modRead':inputs.push({kind:'linkIn',id:b.id,pin:-1,blockId:b.id,channel:0,alive:false,label:(p.modules?.find(m=>m.id===b.device)?.name??b.device??'')+' · '+(b.measurement??'')});break;
   case 'modWrite':outputs.push({kind:'linkOut',id:b.id,pin:-1,blockId:b.id,channel:0,label:(p.modules?.find(m=>m.id===b.device)?.name??b.device??'')+' · '+(b.measurement??'')});break;
   case 'mbWrite':outputs.push({kind:'linkOut',id:b.id,pin:-1,blockId:b.id,channel:0,label:'Modbus '+(b.device??'')});break;
   case 'servo':outputs.push({kind:'servo',id:b.id,pin:pinOf(b),blockId:b.id});break;
   case 'ws2812':outputs.push({kind:'strip',id:b.id,pin:pinOf(b),blockId:b.id,count:b.number??8,color:b.color??DEFAULT_COLOR});break;
   case 'tm1637':outputs.push({kind:'digits',id:b.id,pin:pinOf(b),blockId:b.id,model:'TM1637',digits:4,decimals:0});break;
   case 'max7219':outputs.push({kind:'digits',id:b.id,pin:pinOf(b),blockId:b.id,model:'MAX7219',digits:8,decimals:b.interval??0});break;
   default:
    if(isSensor(b.kind))addSensor(b,b.kind,bySensorPin,inputs);
  }
 }
 addI2c(p,inputs);
 if(p.i2c)for(const d of p.i2c.devices){const g=displayOf(d.model);if(!g)continue;const fields=p.blocks.filter(b=>b.kind==='i2cText'&&b.device===d.id&&b.screen).map(b=>({blockId:b.id,screen:b.screen!}));outputs.push({kind:'screen',id:d.id,pin:p.i2c.bus.sda,model:d.model!,address:d.address,geometry:g,fields});}
 for(const d of p.displays??[]){const fields=p.blocks.filter(b=>b.kind==='i2cText'&&b.device===d.id&&b.screen).map(b=>({blockId:b.id,screen:b.screen!}));outputs.push({kind:'screen',id:d.id,pin:d.pins.cs,model:d.model,address:-1,geometry:tftGeometry(d),fields,size:tftSize(d),round:tftModels[d.model].round});}
 for(const b of p.blocks)if(b.kind==='i2cPort'){const d=p.i2c?.devices.find(x=>x.id===b.device);outputs.push({kind:'shift',id:b.id,pin:p.i2c?.bus.sda??0,blockId:b.id,label:'PCF8574 0x'+(d?.address??0).toString(16)});}
 return {inputs,outputs};
}

const I2C_ELEMENTS:Record<string,string>={MPU6050:'wokwi-mpu6050',DS3231:'wokwi-ds1307',DS1307:'wokwi-ds1307'};
function addI2c(p:Project,inputs:StandPart[]){
 if(!p.i2c)return;
 for(const d of p.i2c.devices){
  if(!isI2cModel(d.model))continue;
  const all=i2cCatalog[d.model].measurements as Record<string,Measurement>,channels:I2cChannel[]=[];
  for(const b of p.blocks){
   if(b.kind!=='i2cRead'||b.device!==d.id||!b.measurement||!Object.hasOwn(all,b.measurement))continue;
   const c=channels.find(x=>x.measurement===b.measurement);
   if(c)c.blockIds.push(b.id);else channels.push({...all[b.measurement],measurement:b.measurement,blockIds:[b.id]});
  }
  if(channels.length)inputs.push({kind:'i2c',id:d.id,pin:p.i2c.bus.sda,model:d.model,address:d.address,element:I2C_ELEMENTS[d.model]??null,channels});
 }
}

function addSensor(b:Block,kind:SensorKind,byPin:Map<number,Extract<StandPart,{kind:'sensor'}>>,inputs:StandPart[]){
 const d=sensors[kind];
 const humidity=d.humidity===true;
 const channel:SensorChannel={blockId:b.id,quantity:humidity?'humidity':'temperature',min:d.min,max:d.max,unit:humidity?'%':'°C'};
 const existing=byPin.get(b.pin);
 if(existing&&d.driver==='dht'){existing.channels.push(channel);return;}
 const part:Extract<StandPart,{kind:'sensor'}>={kind:'sensor',id:b.id,pin:b.pin,model:d.model??'DS18B20',element:d.driver==='dht'?'wokwi-dht22':'wokwi-ds18b20',channels:[channel]};
 byPin.set(b.pin,part);inputs.push(part);
}

/** Value a sensor slider starts from: room conditions, clamped to the sensor range. */
export const sensorDefault=(c:SensorChannel)=>Math.min(c.max,Math.max(c.min,c.quantity==='humidity'?45:22));

export const asBool=(v:Signal|undefined)=>v===true||(typeof v==='number'&&v!==0);
/** PWM duty 0..255 → 0..1 for LED brightness. */
export const duty=(v:Signal|undefined)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(1,v/255)):0;

/** Seven-segment patterns, bit 0 = segment A … bit 6 = segment G. */
const SEG:Record<string,number>={'0':0x3f,'1':0x06,'2':0x5b,'3':0x4f,'4':0x66,'5':0x6d,'6':0x7d,'7':0x07,'8':0x7f,'9':0x6f,'-':0x40,' ':0};
/**
 * Display text (one character per digit, a '.' lighting the decimal point of the digit before
 * it) → per-digit segment values A,B,C,D,E,F,G,DP as 0/1, the layout of wokwi-7segment.
 */
export function segments(text:string):number[][]{
 const out:number[][]=[];
 for(const ch of text){
  if(ch==='.'&&out.length){out[out.length-1][7]=1;continue;}
  const bits=SEG[ch]??0;
  out.push([...Array.from({length:7},(_,i)=>(bits>>i)&1),0]);
 }
 return out;
}
/** '#rrggbb' → wokwi-neopixel channel levels 0..1. */
export const rgbLevels=(c:string)=>({r:parseInt(c.slice(1,3),16)/255,g:parseInt(c.slice(3,5),16)/255,b:parseInt(c.slice(5,7),16)/255});
/** Upper end of the load slider for HX711 scales, in the user's calibrated units. */
export const SCALE_MAX=5000;
/** Strip pixels drawn on the stand; longer strips show this many and a count. */
export const STRIP_SHOWN=24;
