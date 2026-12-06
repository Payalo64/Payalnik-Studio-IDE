import {describe,it,expect} from 'vitest';
import {generate,type Block,type Project} from './core';
import {validateBoard,type BoardId} from './boards';
import {linkFrame,parseLinkStream,validateLinkConfig,validateLinkBlocks,rpUart,megaUart,type LinkConfig} from './link';
import {Simulator} from './simulator';
import {standParts} from './stand';
import {pinUses} from './pinMap';
import {parseProject,serializeProject,emptyDoc} from './projectFile';

const B=(id:string,kind:string,o:Partial<Block>={})=>({id,kind,pin:0,value:false,x:0,y:0,...o}) as Block;
const uart=(tx:number,rx:number,baud:LinkConfig extends {uart?:infer U}?U extends {baud:infer X}?X:never:never=9600):LinkConfig=>({transport:'uart',network:3,uart:{tx,rx,baud}});
const espnow:LinkConfig={transport:'espnow',network:5,wifiChannel:6};
const project=(link:LinkConfig|undefined,blocks:Block[]=[B('n','number',{number:21.5}),B('s','linkSend',{number:4,interval:1000}),B('r','linkRecv',{number:7}),B('ok','linkAlive',{number:7,interval:3000})]):Project=>({version:1,link,blocks,wires:blocks.some(b=>b.id==='s')?[{source:'n',target:'s',port:'a'}]:[]});

describe('link frames',()=>{
 it('round-trips through the reference parser and survives noise',()=>{
  const f=linkFrame(5,4,21.5);
  expect(Array.from(f.slice(0,4))).toEqual([0xA5,0x5A,5,4]);
  const bad=Uint8Array.from(f);bad[8]^=1;
  const other=linkFrame(6,4,1);
  const stream=[0x00,0xA5,0x13,...bad,0xA5,...f,...other,...linkFrame(5,31,-2.25)];
  expect(parseLinkStream(stream,5)).toEqual([{channel:4,value:21.5},{channel:31,value:-2.25}]);
 });
});

describe('link settings',()=>{
 it('validates transport, network, Wi-Fi channel and UART',()=>{
  expect(validateLinkConfig(undefined)).toBeUndefined();
  expect(validateLinkConfig(espnow)).toEqual(espnow);
  for(const bad of [{transport:'lora',network:1},{transport:'espnow',network:256,wifiChannel:1},{transport:'espnow',network:1,wifiChannel:14},{transport:'uart',network:1,uart:{tx:4,rx:4,baud:9600}},{transport:'uart',network:1,uart:{tx:4,rx:5,baud:250000}},{transport:'uart',network:1},{...espnow,extra:1}])
   expect(()=>validateLinkConfig(bad)).toThrow('Invalid link settings');
 });
 it('checks channels, single senders and periods',()=>{
  expect(()=>validateLinkBlocks(project(undefined))).toThrow('need link settings');
  expect(()=>validateLinkBlocks(project(espnow,[B('a','linkRecv',{number:32})]))).toThrow('Invalid link channel');
  expect(()=>validateLinkBlocks({...project(espnow,[B('n','number'),B('a','linkSend',{number:1,interval:1000}),B('b','linkSend',{number:1,interval:1000})]),wires:[{source:'n',target:'a',port:'a'},{source:'n',target:'b',port:'a'}]})).toThrow('more than one sender');
  expect(()=>validateLinkBlocks(project(espnow,[B('a','linkAlive',{number:1,interval:50})]))).toThrow('Invalid link timeout');
 });
 it('maps fixed UART pins on Mega and RP2040',()=>{
  expect([megaUart(18,19),megaUart(16,17),megaUart(14,15),megaUart(18,17)]).toEqual([1,2,3,null]);
  expect([rpUart(0,1),rpUart(4,5),rpUart(8,9),rpUart(0,5)]).toEqual([1,2,2,null]);
 });
});

describe('link firmware',()=>{
 it('generates ESP-NOW for ESP32 and ESP8266 with a queue from the Wi-Fi task',()=>{
  const p=project(espnow),c=generate(p);
  for(const s of ['#include <esp_now.h>','#include <espnow.h>','esp_wifi_set_channel(6, WIFI_SECOND_CHAN_NONE);','wifi_set_channel(6);','esp_now_register_recv_cb(studio_link_rx);','ESP_ARDUINO_VERSION_MAJOR >= 3','portENTER_CRITICAL(&studio_link_mux)','d[2] != 5','studio_link_poll(studio_now);','case 7: lrv_7 = v;','studio_link_send(4, v);','double v_r = lrv_7;','bool v_ok = lrs_7 && (uint32_t)(studio_now - lrt_7) < 3000UL;'])expect(c).toContain(s);
  expect(c.indexOf('studio_link_poll(studio_now);')).toBeLessThan(c.indexOf('double v_r = lrv_7;'));
  expect(validateBoard(p,'esp32dev').join()).toContain('ESP-NOW: every board');
  validateBoard(p,'d1_mini');
  expect(()=>validateBoard(p,'uno')).toThrow('ESP-NOW needs');
  expect(()=>validateBoard({...p,web:{} as Project['web']},'esp32dev')).toThrow();
 });
 it('generates UART per board family and rejects unusable pins',()=>{
  const c=generate(project(uart(18,19,115200)));
  for(const s of ['#define STUDIO_LINK_BEGIN() Serial1.begin(115200, SERIAL_8N1, 19, 18)','#define STUDIO_LINK_UART Serial1','static SoftwareSerial studio_link_uart(19, 18);','studio_link_buf[2] == 3'])expect(c).toContain(s);
  expect(generate(project(uart(16,17))).includes('#define STUDIO_LINK_UART Serial2')).toBe(true);
  expect(generate(project(uart(4,5))).includes('Serial2.setTX(4); Serial2.setRX(5);')).toBe(true);
  validateBoard(project(uart(16,17,115200)),'megaatmega2560');
  expect(()=>validateBoard(project(uart(4,5)),'megaatmega2560')).toThrow('hardware UART');
  validateBoard(project(uart(4,5,115200)),'rpipico');
  expect(()=>validateBoard(project(uart(2,3)),'rpipico')).toThrow('UART0');
  expect(validateBoard(project(uart(4,5)),'uno').join()).toContain('Software serial');
  expect(()=>validateBoard(project(uart(4,5,115200)),'nanoatmega328')).toThrow('57600');
  expect(()=>validateBoard(project(uart(1,5)),'uno')).toThrow('USB serial');
  expect(()=>validateBoard(project(uart(16,34)),'esp32dev')).not.toThrow();
  expect(()=>validateBoard(project(uart(34,16)),'esp32dev')).toThrow('input-only');
  expect(()=>validateBoard(project(uart(4,5)),'attiny85')).toThrow();
  const taken={...project(uart(4,5)),blocks:[...project(uart(4,5)).blocks,B('led','output',{pin:4})]};
  expect(()=>validateBoard(taken,'esp32dev')).toThrow('duplicate GPIO: 4');
  expect(pinUses(project(uart(4,5)),'esp32dev',k=>k).filter(u=>u.kind.startsWith('link.')).map(u=>u.pin)).toEqual([4,5]);
 });
 it('emits nothing when the settings exist without link blocks',()=>{
  const c=generate({...project(espnow,[B('n','number',{number:1})]),wires:[]});
  expect(c).not.toContain('studio_link');
 });
 it('compiles on every board family it accepts',()=>{
  const ok:[BoardId,LinkConfig][]=[['esp32-c3-devkitm-1',espnow],['esp32-c6-devkitc-1',uart(4,5)],['nodemcuv2',uart(4,5)],['rpipico2w',uart(8,9)],['lcdwiki-e32r40t',uart(21,35)]];
  for(const [id,cfg] of ok)expect(()=>validateBoard(project(cfg),id),id).not.toThrow();
 });
});

describe('link on the bench',()=>{
 it('lets the stand play the other board',()=>{
  const p=project(espnow);
  const sim=new Simulator(p);
  expect(sim.step({},100).values).toMatchObject({s:21.5,r:0,ok:false});
  expect(sim.step({r:42,ok:true},100).values).toMatchObject({r:42,ok:true});
  const {inputs,outputs}=standParts(p);
  expect(inputs.filter(x=>x.kind==='linkIn').map(x=>x.kind==='linkIn'&&[x.blockId,x.channel,x.alive])).toEqual([['ok',7,true],['r',7,false]]);
  expect(outputs.find(x=>x.kind==='linkOut')).toMatchObject({blockId:'s',channel:4});
 });
 it('saves the settings in the project file',()=>{
  const doc={...emptyDoc(),logic:project(uart(4,5))};
  const back=parseProject(serializeProject(doc,'esp32dev','test'));
  expect(back.doc.logic.link).toEqual(uart(4,5));
  expect(()=>parseProject(serializeProject({...doc,logic:{...doc.logic,link:{transport:'x'} as unknown as LinkConfig}},'esp32dev','test'))).toThrow();
 });
});
