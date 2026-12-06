import {describe,it,expect} from 'vitest';
import {crc8,encodeFrame,FrameParser,SnapshotAssembler,debugLayout,projectSignature,helloFrame,streamFrame,forceFrame,releaseFrame,MSG} from './debugProtocol';
import {generate,type Block,type Kind,type Project} from './core';
import {examples} from './examples';

const block=(kind:Kind,id:string,extra:Partial<Block>={}):Block=>({id,kind,pin:0,x:0,y:0,value:false,...extra});
const ton=examples.find(e=>e.id==='ton-relay')!.project;

describe('debug protocol',()=>{
 it('uses CRC-8 (poly 0x07) and frames type, length and payload',()=>{
  expect(crc8(new TextEncoder().encode('123456789'))).toBe(0xF4);
  expect(Array.from(helloFrame())).toEqual([0xA5,0x01,0,crc8([1,0])]);
  expect(Array.from(streamFrame(50)).slice(0,5)).toEqual([0xA5,0x02,2,50,0]);
  expect(Array.from(releaseFrame('all')).slice(3,5)).toEqual([0xFF,0xFF]);
  expect(forceFrame(3,2.5).length).toBe(10);
 });
 it('parses frames split across reads, skips noise and frames with a bad CRC',()=>{
  const info=encodeFrame(MSG.info,[0x78,0x56,0x34,0x12,7,0,1]),ack=encodeFrame(MSG.ack,[2,0,1]);
  const bad=Uint8Array.from(ack);bad[bad.length-1]^=0xFF;
  const all=[0x00,0x13,...info,...bad,0xA5,...ack];
  const p=new FrameParser();
  const got=[...p.push(all.slice(0,5)),...p.push(all.slice(5))];
  expect(got).toEqual([{type:'info',signature:0x12345678,count:7,version:1},{type:'ack',index:2,forced:true}]);
  expect(p.crcErrors).toBe(1);
 });
 it('assembles snapshot chunks of one stamp into a whole snapshot',()=>{
  const a=new SnapshotAssembler(3);
  expect(a.add({type:'snapshot',millis:100,start:0,values:[1,2]})).toBeNull();
  expect(a.add({type:'snapshot',millis:150,start:2,values:[9]})).toBeNull();
  expect(a.add({type:'snapshot',millis:150,start:0,values:[4,5]})).toEqual({millis:150,values:[4,5,9]});
 });
 it('indexes watched blocks in evaluation order, the same table the firmware gets',()=>{
  const layout=debugLayout(ton);
  expect(layout.map(e=>[e.id,e.type])).toEqual([['btn','bool'],['ton','bool'],['relay','bool']]);
  const code=generate(ton,{debug:true});
  expect([...code.matchAll(/\/\/ dbg\[(\d+)\] = (\w+)/g)].map(m=>m[2])).toEqual(layout.map(e=>e.id));
  expect(code).toContain('Serial.begin(115200);');
  expect(code).toContain('DBG_FORCE(1, v_ton);');
  expect(code).toContain('  bool dbg_pin_relay = v_ton;\n  DBG_FORCE(2, dbg_pin_relay);\n  digitalWrite(9, dbg_pin_relay ? HIGH : LOW);');
  expect(code).toContain('dbg_put32(r, 0x'+projectSignature(ton).toString(16).toUpperCase().padStart(8,'0')+'UL)');
  expect(generate(ton)).not.toContain('dbg_');
 });
 it('signs the logic, not block positions or test scenarios',()=>{
  const s=projectSignature(ton);
  expect(projectSignature({...ton,blocks:ton.blocks.map(b=>({...b,x:b.x+50})),scenarios:[]})).toBe(s);
  expect(projectSignature({...ton,blocks:ton.blocks.map(b=>b.kind==='timer'?{...b,interval:3001}:b)})).not.toBe(s);
  const p:Project={version:1,blocks:[block('number','n',{number:1}),block('getNumber','g',{variable:'x'})],wires:[],variables:[{name:'x',type:'int',initial:0}]};
  expect(debugLayout(p).map(e=>e.type)).toEqual(['number','number']);
 });
});
