import {describe,it,expect} from 'vitest';
import {sensors,isSensor,sensorCpp,type SensorKind} from './sensors';
import {generate,type Block,type Project} from './core';
import {Simulator} from './simulator';
import {validateBoard} from './boards';
import {localize} from './messages';

const block=(kind:SensorKind,id='sensorA',pin=4):Block=>({kind,id,pin,value:false,interval:sensors[kind].minInterval,x:0,y:0});
const project=(...blocks:Block[]):Project=>({version:1,blocks,wires:[]});

describe('sensor regression',()=>{
 for(const kind of Object.keys(sensors) as SensorKind[]){
  it(kind+' bounds and invalid input',()=>{
   const d=sensors[kind], sim=new Simulator(project(block(kind)));
   for(const n of [d.min,d.max,(d.min+d.max)/2])expect(sim.step({sensorA:n}).values.sensorA).toBe(n);
   expect(sim.step({sensorA:d.min-1}).values.sensorA).toBe(d.min);
   expect(sim.step({sensorA:d.max+1}).values.sensorA).toBe(d.max);
   for(const n of [NaN,Infinity,-Infinity])expect(sim.step({sensorA:n}).values.sensorA).toBe(Math.max(0,d.min));
   expect(sim.step().values.sensorA).toBe(Math.max(0,d.min));
  });
  it(kind+' generated range guard and minimum interval',()=>{
   const d=sensors[kind], b=block(kind);
   expect(sensorCpp(kind,b.id,b.pin,b.interval!).body).toContain('r>='+d.min+'&&r<='+d.max);
   expect(()=>generate(project({...b,interval:d.minInterval-1}))).toThrow(/sensor interval/);
  });
 }
 it('rejects inherited names',()=>expect(isSensor('toString')).toBe(false));
 it('shares one DHT driver for two measurements',()=>{
  const code=generate(project(block('dht22Temp','temp'),block('dht22Humidity','humidity')));
  expect(code.match(/static DHT dht_gpio_4\(/g)).toHaveLength(1);
  expect(code).toContain('readTemperature()');
  expect(code).toContain('readHumidity()');
 });
 it('rejects conflicting sensor GPIO',()=>expect(()=>generate(project(block('dht11Temp','temp'),block('dht22Humidity','humidity')))).toThrow(/GPIO/));
 it('rejects sensor on input-only ESP32 GPIO',()=>expect(()=>validateBoard(project(block('ds18b20Temp','temp',34)),'esp32dev')).toThrow(/input-only/));
 it('uses nonblocking Dallas conversion and disconnect guard',()=>{
  const code=sensorCpp('ds18b20Temp','temp',4,1000);
  expect(code.setup.join(' ')).toContain('setWaitForConversion(false)');
  expect(code.body).toContain('DEVICE_DISCONNECTED_C');
  expect(code.body).toContain('requestTemperatures()');
 });
});

describe('SENSOR OK: the validity of a DHT / DS18B20 reading',()=>{
 const blk=(id:string,kind:string,extra={})=>({id,kind,pin:4,value:false,interval:2000,x:0,y:0,...extra}) as Project['blocks'][number];
 const p:Project={version:1,blocks:[blk('temp','dht22Temp'),blk('ok','sensorOk',{device:'temp',pin:0}),blk('o','output',{pin:5})],wires:[{source:'ok',target:'o',port:'a'}]};
 it('reads valid_<sensor> in firmware',()=>{
  expect(generate(p)).toContain('bool v_ok = valid_temp;');
  expect(()=>generate({...p,blocks:[blk('ok','sensorOk',{device:'nope',pin:0})],wires:[]})).toThrow('Sensor not found: ok');
  expect(localize('Sensor not found: ok')).toContain('ДАТЧИК OK');
 });
 it('is TRUE in the simulator only for an in-range reading',()=>{
  const sim=new Simulator(p);
  expect(sim.step({}).values.ok).toBe(false);
  expect(sim.step({temp:21.5}).values.ok).toBe(true);
  expect(sim.step({temp:200}).values.ok).toBe(false);
 });
});
