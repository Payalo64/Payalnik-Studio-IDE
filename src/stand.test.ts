import {describe,it,expect} from 'vitest';
import {standParts,sensorDefault,asBool,duty,ledColor} from './stand';
import type {Block,Project} from './core';

const block=(kind:Block['kind'],id:string,pin:number,extra:Partial<Block>={}):Block=>({kind,id,pin,value:false,interval:2000,x:0,y:0,...extra});

describe('virtual stand',()=>{
 it('maps inputs, outputs and sensors to parts, sorted by GPIO',()=>{
  const p:Project={version:1,blocks:[block('output','fan',2),block('input','btn',15),block('adc','pot',34),block('pwm','dim',5),block('input','en',4),block('not','n',0)],wires:[]};
  const {inputs,outputs}=standParts(p);
  expect(inputs.map(i=>[i.kind,i.pin])).toEqual([['button',4],['button',15],['pot',34]]);
  expect(outputs.map(o=>[o.kind,o.pin])).toEqual([['led',2],['pwm',5]]);
 });
 it('joins DHT temperature and humidity on one pin into one part',()=>{
  const p:Project={version:1,blocks:[block('dht22Temp','t',16),block('dht22Humidity','h',16),block('ds18b20Temp','w',17)],wires:[]};
  const {inputs}=standParts(p);
  expect(inputs).toHaveLength(2);
  const dht=inputs[0];
  expect(dht).toMatchObject({kind:'sensor',pin:16,model:'DHT22',element:'wokwi-dht22'});
  if(dht.kind!=='sensor')throw Error('expected sensor');
  expect(dht.channels.map(c=>[c.blockId,c.quantity,c.unit])).toEqual([['h','humidity','%'],['t','temperature','°C']]);
  expect(inputs[1]).toMatchObject({kind:'sensor',model:'DS18B20',element:'wokwi-ds18b20'});
 });
 it('an empty or logic-only scheme has an empty stand',()=>{
  expect(standParts({version:1,blocks:[block('and','a',0)],wires:[]})).toEqual({inputs:[],outputs:[]});
 });
 it('starts sensors at room conditions within their range',()=>{
  expect(sensorDefault({blockId:'t',quantity:'temperature',min:-40,max:80,unit:'°C'})).toBe(22);
  expect(sensorDefault({blockId:'h',quantity:'humidity',min:20,max:90,unit:'%'})).toBe(45);
  expect(sensorDefault({blockId:'x',quantity:'temperature',min:30,max:80,unit:'°C'})).toBe(30);
 });
 it('reads outputs as on/off and PWM duty',()=>{
  expect([asBool(true),asBool(false),asBool(1),asBool(0),asBool(undefined)]).toEqual([true,false,true,false,false]);
  expect([duty(0),duty(127.5),duty(255),duty(400),duty(-3),duty(true),duty(undefined)]).toEqual([0,0.5,1,1,0,0,0]);
  expect(ledColor(0)).toBe('red');expect(ledColor(6)).toBe('red');
 });
});
