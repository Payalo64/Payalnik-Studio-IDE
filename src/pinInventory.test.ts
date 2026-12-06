import {describe,it,expect} from 'vitest';
import {filterPins,pinInventory} from './pinInventory';
import {boards,type BoardId} from './boards';
import type {Project} from './core';
const empty:Project={version:1,blocks:[],wires:[]};
describe('GPIO inventory',()=>{
 it('covers every supported board without duplicate pins',()=>{
  for(const id of Object.keys(boards) as BoardId[]){
   const rows=pinInventory(empty,id);
   expect(rows.map(r=>r.pin)).toEqual(boards[id].gpio);
   expect(new Set(rows.map(r=>r.pin)).size).toBe(rows.length);
   expect(rows.every(r=>!r.occupied)).toBe(true);
  }
 });
 it('marks input-only ADC pins',()=>{
  expect(pinInventory(empty,'esp32dev').find(r=>r.pin===34)).toMatchObject({adc:true,inputOnly:true,pwm:false});
 });
 it('lists both owners of a shared DHT pin',()=>{
  const p:Project={...empty,blocks:[{id:'temp',kind:'dht22Temp',pin:4,value:false,interval:2000,x:0,y:0},{id:'hum',kind:'dht22Humidity',pin:4,value:false,interval:2000,x:0,y:0}]};
  const r=pinInventory(p,'esp32dev').find(r=>r.pin===4)!;
  expect(r.occupied).toBe(true);
  expect(r.owners).toEqual([{id:'temp',kind:'dht22Temp'},{id:'hum',kind:'dht22Humidity'}]);
 });
});
describe('GPIO inventory filters and buses',()=>{
 it('lists the I2C bus and filters free / used / ADC / PWM pins',()=>{
  const p:Project={...empty,blocks:[{id:'led',kind:'output',pin:2,value:false,x:0,y:0}],i2c:{bus:{sda:21,scl:22,frequency:100000},devices:[]}} as Project;
  const rows=pinInventory(p,'esp32dev');
  expect(rows.find(r=>r.pin===21)!.uses[0].use).toBe('I²C SDA');
  expect(rows.find(r=>r.pin===21)!.owners).toEqual([]);
  expect(filterPins(rows,'used').map(r=>r.pin)).toEqual([2,21,22]);
  expect(filterPins(rows,'free').some(r=>r.pin===2)).toBe(false);
  expect(filterPins(rows,'adc').every(r=>r.adc)).toBe(true);
  expect(filterPins(rows,'pwm').every(r=>r.pwm)).toBe(true);
 });
});
