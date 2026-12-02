import {describe,it,expect} from 'vitest';
import {generate,ports,type Block,type Project} from './core';
import {validateBoard,boards,type BoardId} from './boards';
import {Simulator} from './simulator';
import {spiPins,spiReserved} from './spiBus';
import {standParts} from './stand';
import {validateI2c,type I2cConfig} from './i2cBus';
import {i2cDrivers} from './i2cDrivers';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const rfid=(cs=5,rst=4)=>block('rfid','rf',{pins:{cs,rst},interval:1000});
const sd=(cs=15)=>block('sdlog','sd',{pins:{cs},interval:2000});
const withSd=(b:Block[]=[]):Project=>({version:1,blocks:[block('number','n',{number:1.5}),sd(),...b],wires:['a','b','c','d'].map(port=>({source:'n',target:'sd',port}))});

describe('SPI modules',()=>{
 it('share one SPI.begin() before the devices start',()=>{
  const c=generate(withSd([rfid()]));
  expect(c.split('SPI.begin();').length-1).toBe(1);
  expect(c.indexOf('SPI.begin();')).toBeLessThan(c.indexOf('rf_rf.PCD_Init();'));
  expect(c).toContain('#include <SPI.h>');expect(c).toContain('#include <MFRC522.h>');expect(c).toContain('#include <SD.h>');
 });
 it('read RFID cards with WUPA so a card left on the reader stays detected',()=>{
  const c=generate({version:1,blocks:[rfid()],wires:[]});
  expect(c).toContain('static MFRC522 rf_rf(5, 4);');expect(c).toContain('PICC_WakeupA(atqa, &len) == MFRC522::STATUS_OK');expect(c).toContain('PICC_HaltA()');
  expect(c).toContain('>= 1000UL) rf_uid_rf = 0;');expect(c).not.toContain('SD.h');
 });
 it('append CSV rows with the right open mode per core',()=>{
  const c=generate(withSd());
  expect(c).toContain('#if defined(ARDUINO_ARCH_ESP32)\n#define STUDIO_SD_APPEND FILE_APPEND\n#else\n#define STUDIO_SD_APPEND FILE_WRITE\n#endif');
  expect(c).toContain('f.println("ms,a,b,c,d")');expect(c).toContain("f.print((unsigned long)studio_now); f.print(','); f.print(v_n, 3);");
  expect(c).toContain('>= 2000UL)) { sd_s_sd = true;');expect(c).toContain('bool v_sd = sd_ok_sd;');
  expect(ports('sdlog')).toEqual(['a','b','c','d']);
 });
 it('reserve the hardware SPI pins on every board that has them',()=>{
  for(const id of Object.keys(boards) as BoardId[]){
   const s=spiPins[id];
   if(!s){expect(()=>spiReserved(id,withSd())).toThrow('no SPI');continue;}
   for(const pin of [s.mosi,s.miso,s.sck])expect(boards[id].gpio,id).toContain(pin);
  }
  expect(spiReserved('esp32dev',{version:1,blocks:[],wires:[]})).toEqual([]);
 });
 it('reject blocks on SPI pins, AVR SS as input and SD on the ATmega168',()=>{
  expect(()=>validateBoard(withSd([block('output','o',{pin:23})]),'esp32dev')).toThrow('SPI bus');
  expect(()=>validateBoard(withSd([block('output','o',{pin:23})]),'esp32-c3-devkitm-1')).toThrow();
  const uno=(extra:Block[])=>({...withSd(extra),blocks:[block('number','n',{number:1}),block('sdlog','sd',{pins:{cs:4},interval:1000}),...extra]});
  expect(()=>validateBoard(uno([]),'uno')).not.toThrow();
  expect(()=>validateBoard(uno([block('input','i',{pin:10})]),'uno')).toThrow('SS pin');
  expect(()=>validateBoard(uno([]),'nanoatmega168')).toThrow('RAM');
  expect(()=>validateBoard({version:1,blocks:[rfid(0,2)],wires:[]},'esp01_1m')).toThrow('no SPI');
 });
 it('keep I2C off the SPI pins',()=>{
  const cfg:I2cConfig={bus:{sda:6,scl:7,frequency:100000},devices:[]};
  expect(()=>validateI2c('esp32-c3-devkitm-1',cfg.bus,[],withSd())).toThrow('SPI bus');
  expect(validateI2c('esp32-c3-devkitm-1',cfg.bus,[],{version:1,blocks:[],wires:[]})).toEqual([]);
 });
 it('simulate card hold time and SD presence',()=>{
  const sim=new Simulator(withSd([rfid()]));
  expect(sim.step({},100).values.rf).toBe(0);
  expect(sim.step({rf:0x12345678},100).values.rf).toBe(0x12345678);
  expect(sim.step({rf:0},600).values.rf).toBe(0x12345678);
  expect(sim.step({rf:0},400).values.rf).toBe(0);
  expect(sim.step({},100).values.sd).toBe(true);expect(sim.step({sd:false},100).values.sd).toBe(false);
 });
 it('put the reader and the card slot on the stand',()=>{
  expect(standParts(withSd([rfid()])).inputs.map(x=>x.kind).sort()).toEqual(['rfid','sd']);
 });
});

describe('PCF8574',()=>{
 const cfg:I2cConfig={bus:{sda:21,scl:22,frequency:100000},devices:[{id:'io',model:'PCF8574',address:0x20}]};
 const bits=(on:boolean[])=>({blocks:[block('constant','t',{value:true}),block('constant','f',{value:false})],wires:on.map((x,i)=>({source:x?'t':'f',target:'w',port:'d'+i}))});
 const scheme=(extra:Block[]=[]):Project=>{const b=bits([true,false,true,false,false,false,false,true]);return {version:1,blocks:[...b.blocks,block('i2cPort','w',{device:'io'}),...extra],wires:b.wires,i2c:cfg};};
 it('drives P0–P7 without a library and reads the port back',()=>{
  const c=generate(scheme([block('i2cRead','r',{device:'io',measurement:'port',interval:50})]));
  expect(c).toContain('struct StudioPCF8574');expect(c).toContain('studio_i2c_0.begin(0x20)');expect(c).not.toMatch(/#include <PCF/);
  expect(c).toContain('if (studio_i2c_0_ready && v != i2c_w_w) { i2c_w_w = v; if (!studio_i2c_0.write(v)) i2c_w_w = -1; }');
  expect(c).toContain('static double studio_i2c_0_port()');
  expect(ports('i2cPort')).toEqual(['d0','d1','d2','d3','d4','d5','d6','d7']);
 });
 it('allows one writer per expander and only on PCF8574',()=>{
  expect(()=>generate(scheme([block('i2cPort','w2',{device:'io'})]))).toThrow();
  expect(()=>generate({...scheme(),i2c:{...cfg,devices:[{id:'io',model:'BME280',address:0x76}]}})).toThrow('I2C binding');
  expect(()=>validateBoard(scheme(),'esp32dev')).not.toThrow();
 });
 it('supports PCF8574A addresses',()=>{
  expect(i2cDrivers([{id:'x',model:'PCF8574',address:0x3f}]).setup[0]).toContain('.begin(0x3f)');
 });
 it('simulates the written byte and shows it on the stand',()=>{
  const sim=new Simulator(scheme());
  expect(sim.step({},100).values.w).toBe(0b10000101);
  expect(standParts(scheme()).outputs[0]).toMatchObject({kind:'shift',label:'PCF8574 0x20'});
 });
});
