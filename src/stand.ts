import type {Block,Project} from './core';
import {isSensor,sensors,type SensorKind} from './sensors';
import type {Signal} from './simulator';
import {isPeripheral,peripheralPins,HCSR04_MIN_CM,HCSR04_MAX_CM,type PeripheralKind} from './peripherals';

/**
 * Virtual test bench: the parts that stand in for real hardware during simulation, derived from
 * the scheme so there is nothing to configure. Inputs write simulator inputs; outputs mirror the
 * last frame.
 */
export type SensorChannel={blockId:string;quantity:'temperature'|'humidity';min:number;max:number;unit:string};
export type StandPart=
 |{kind:'button';id:string;pin:number;blockId:string}
 |{kind:'pot';id:string;pin:number;blockId:string;max:number}
 |{kind:'led';id:string;pin:number;blockId:string}
 |{kind:'pwm';id:string;pin:number;blockId:string}
 |{kind:'sensor';id:string;pin:number;model:string;element:'wokwi-dht22'|'wokwi-ds18b20';channels:SensorChannel[]}
 |{kind:'distance';id:string;pin:number;blockId:string;min:number;max:number}
 |{kind:'encoder';id:string;pin:number;blockId:string}
 |{kind:'buzzer';id:string;pin:number;blockId:string}
 |{kind:'stepper';id:string;pin:number;blockId:string};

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
   case 'stepper':outputs.push({kind:'stepper',id:b.id,pin:pinOf(b),blockId:b.id});break;
   default:
    if(isSensor(b.kind))addSensor(b,b.kind,bySensorPin,inputs);
  }
 }
 return {inputs,outputs};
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
