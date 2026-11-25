import {describe,it,expect} from 'vitest';
import {pinInventory} from './pinInventory';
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
  expect(pinInventory(p,'esp32dev').find(r=>r.pin===4)).toMatchObject({occupied:true,owners:[{id:'temp'},{id:'hum'}]});
 });
});
