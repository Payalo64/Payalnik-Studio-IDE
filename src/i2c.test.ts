import {describe,it,expect} from 'vitest';
import {i2cCatalog,isI2cModel,validateI2cModel,type I2cModel} from './i2cCatalog';
import {validateI2c,validateI2cConfig,i2cDefaultPins,hasI2c,type I2cBus,type I2cConfig} from './i2cBus';
import {i2cDrivers} from './i2cDrivers';
import {i2cMeasurement} from './i2cMeasurements';
import {i2cFirmware} from './i2cFirmware';
import {generate,type Project,type Block} from './core';
import {validateBoard,boards,type BoardId} from './boards';
import {Simulator} from './simulator';
import {standParts} from './stand';
import {parseProject,serializeProject,emptyDoc} from './projectFile';

// Catalog, bus, driver and measurement tests come from the WIP in #15, adapted to the merged design.
const p:Project={version:1,blocks:[],wires:[]};
const bus:I2cBus={sda:21,scl:22,frequency:100000};

describe('I2C catalog',()=>{
 for(const model of Object.keys(i2cCatalog) as I2cModel[])it(model+' validates supported addresses',()=>{
  for(const address of i2cCatalog[model].addresses)expect(()=>validateI2cModel(model,address)).not.toThrow();
  expect(()=>validateI2cModel(model,0x08)).toThrow(/address/);
 });
 it('rejects unknown and inherited models',()=>{expect(isI2cModel('toString')).toBe(false);expect(()=>validateI2cModel('unknown',0x76)).toThrow(/model/);});
 it('gives every measurement a usable stand range',()=>{
  for(const model of Object.keys(i2cCatalog) as I2cModel[])for(const m of Object.values(i2cCatalog[model].measurements)){
   expect(m.min<m.max&&m.initial>=m.min&&m.initial<=m.max&&m.step>0).toBe(true);expect(m.label).toMatch(/[а-яіїєґ]/i);
  }
 });
});

describe('I2C validation',()=>{
 it('accepts ESP32 bus',()=>expect(validateI2c('esp32dev',bus,[{id:'a',address:0x76}],p)).toEqual([]));
 it('rejects blank device identifiers',()=>expect(()=>validateI2c('esp32dev',bus,[{id:'  ',address:118}],p)).toThrow(/ID/));
 it('rejects duplicate addresses',()=>expect(()=>validateI2c('esp32dev',bus,[{id:'a',address:0x76},{id:'b',address:0x76}],p)).toThrow(/address/));
 it('rejects input-only and repeated pins',()=>{for(const sda of [34,22])expect(()=>validateI2c('esp32dev',{...bus,sda},[],p)).toThrow();});
 it('enforces fixed AVR pins',()=>{
  expect(()=>validateI2c('uno',bus,[],p)).toThrow(/Fixed/);expect(validateI2c('uno',{...bus,sda:18,scl:19},[],p)).toEqual([]);
  expect(validateI2c('nanoatmega168',{...bus,sda:18,scl:19},[],p)).toEqual([]);
  expect(validateI2c('megaatmega2560',{...bus,sda:20,scl:21},[],p)).toEqual([]);
 });
 it('rejects GPIO used by blocks and by peripheral roles',()=>{
  expect(()=>validateI2c('esp32dev',bus,[],{...p,blocks:[{id:'a',kind:'output',pin:21,value:false,x:0,y:0}]})).toThrow(/conflict/);
  expect(()=>validateI2c('esp32dev',bus,[],{...p,blocks:[{id:'s',kind:'servo',pin:0,pins:{sig:22},value:false,x:0,y:0}]})).toThrow(/conflict/);
 });
 it('uses the LCDWiki I²C connector and rejects it on boards without one',()=>{
  expect(validateI2c('lcdwiki-e32r40t',{...bus,sda:32,scl:25},[],p)).toEqual([]);
  expect(()=>validateI2c('lcdwiki-e32r35t',{...bus,sda:25,scl:32},[],p)).toThrow(/SDA 32, SCL 25/);
  expect(()=>validateI2c('lcdwiki-e32r28t',bus,[],p)).toThrow(/no I2C connector/);
  expect(['lcdwiki-e32r24p','lcdwiki-e32r28t','lcdwiki-e32r28t-1'].some(id=>hasI2c(id as BoardId))).toBe(false);
 });
 it('limits RP2040/RP2350 Wire to I2C0 pin pairs',()=>{
  expect(validateI2c('rpipico',{...bus,sda:4,scl:5},[],p)).toEqual([]);
  expect(validateI2c('rpipico2w',{...bus,sda:20,scl:21},[],p)).toEqual([]);
  expect(()=>validateI2c('rpipico',{...bus,sda:2,scl:3},[],p)).toThrow(/I2C0/);
 });
 it('has valid default pins for every board with I²C',()=>{
  for(const id of Object.keys(boards) as BoardId[]){if(!hasI2c(id))continue;const [sda,scl]=i2cDefaultPins(id);expect(()=>validateI2c(id,{sda,scl,frequency:100000},[],p),id).not.toThrow();}
 });
 it.each<[string,unknown]>([['missing bus',{devices:[]}],['bad frequency',{bus:{...bus,frequency:200000},devices:[]}],['too many devices',{bus,devices:Array.from({length:17},(_,i)=>({id:'d'+i,address:8+i}))}],['bad id',{bus,devices:[{id:'a b',address:9}]}]])
  ('rejects config with %s',(_,c)=>expect(()=>validateI2cConfig(c)).toThrow());
});

describe('I2C drivers and measurements',()=>{
 for(const model of Object.keys(i2cCatalog) as I2cModel[])it(model+' generates initialization',()=>{
  const r=i2cDrivers([{id:'test',model,address:i2cCatalog[model].addresses[0]}]);
  expect(r.includes).toHaveLength(i2cCatalog[model].header?1:0);expect(r.globals.join(' ')).toContain('studio_i2c_0_ready = false');expect(r.setup[0]).toContain('studio_i2c_0.begin(');
 });
 it('deduplicates headers but not instances',()=>{
  const r=i2cDrivers([{id:'a',model:'BME280',address:118},{id:'b',model:'BME280',address:119}]);
  expect(r.includes).toHaveLength(1);expect(r.setup).toHaveLength(2);expect(r.setup[1]).toContain('studio_i2c_1.begin(0x77');
 });
 it('drives BH1750 without a library',()=>{
  const r=i2cDrivers([{id:'l',model:'BH1750',address:0x23}]);
  expect(r.globals[0]).toContain('struct StudioBH1750');expect(r.globals[0]).toContain('cmd(0x10)');expect(r.globals[0]).toContain('v / 1.2');
 });
 for(const model of Object.keys(i2cCatalog) as I2cModel[])for(const key of Object.keys(i2cCatalog[model].measurements))it(model+' '+key,()=>{
  const r=i2cMeasurement(model,2,key);
  expect(r.name).toBe('studio_i2c_2_'+key);expect(r.code).toContain('if (!studio_i2c_2_ready) return NAN');expect(r.code).toContain('isfinite(v)');
 });
 it('rejects invalid references',()=>{expect(()=>i2cMeasurement('BME280',0,'toString')).toThrow();expect(()=>i2cMeasurement('BME280',-1,'temperature')).toThrow();});
 it('starts the bus on every core family',()=>{
  const s=i2cFirmware({bus:{sda:4,scl:5,frequency:400000},devices:[]}).setup.join('\n');
  expect(s).toContain('#if defined(ARDUINO_ARCH_AVR)\n  Wire.begin();\n#elif defined(ARDUINO_ARCH_RP2040)\n  Wire.setSDA(4);\n  Wire.setSCL(5);\n  Wire.begin();\n#else\n  Wire.begin(4, 5);\n#endif\n  Wire.setClock(400000UL);');
 });
});

const cfg:I2cConfig={bus,devices:[{id:'env',model:'BME280',address:0x76},{id:'imu',model:'MPU6050',address:0x68}]};
const read=(id:string,device:string,measurement:string,interval=1000):Block=>({id,kind:'i2cRead',pin:0,value:false,device,measurement,interval,x:0,y:0});
const scheme=(blocks:Block[]):Project=>({version:1,blocks,wires:[],i2c:cfg});

describe('I2C blocks',()=>{
 it('generate a sampled read that keeps the last good value',()=>{
  const c=generate(scheme([read('t','env','temperature',2000),read('az','imu','accelZ',50)]));
  expect(c).toContain('#include <Wire.h>');expect(c).toContain('#include <Adafruit_BME280.h>');expect(c).toContain('#include <Adafruit_MPU6050.h>');
  expect(c).toContain('static double studio_i2c_0_temperature()');expect(c).toContain('static double studio_i2c_1_accelZ()');
  expect(c).not.toContain('studio_i2c_0_pressure');
  expect(c).toContain('>= 2000UL) { i2c_s_t = true; i2c_t_t = studio_now; const double r = studio_i2c_0_temperature(); if (isfinite(r)) i2c_v_t = r; }');
  expect(c).toContain('double v_az = i2c_v_az;');
 });
 it.each<[string,Project]>([
  ['no bus',{version:1,blocks:[read('t','env','temperature')],wires:[]}],
  ['unknown device',scheme([read('t','nope','temperature')])],
  ['measurement of another model',scheme([read('t','env','gyroX')])],
  ['interval below 10 ms',scheme([read('t','env','temperature',5)])],
 ])('reject %s',(_,proj)=>expect(()=>generate(proj)).toThrow(/I2C/));
 it('are validated against the board',()=>{
  expect(()=>validateBoard(scheme([read('t','env','temperature')]),'esp32dev')).not.toThrow();
  expect(()=>validateBoard(scheme([read('t','env','temperature')]),'uno')).toThrow(/Fixed/);
 });
 it('simulate the stand value, sampled at the block interval',()=>{
  const sim=new Simulator(scheme([read('t','env','temperature',300)]));
  expect(sim.step({},100).values.t).toBe(22);
  expect(sim.step({t:30},100).values.t).toBe(22);
  expect(sim.step({t:30},100).values.t).toBe(22);
  expect(sim.step({t:30},100).values.t).toBe(30);
  expect(sim.step({t:500},300).values.t).toBe(85);
 });
 it('show one stand part per device with shared channels',()=>{
  const {inputs}=standParts(scheme([read('t','env','temperature'),read('t2','env','temperature'),read('h','env','humidity'),read('gx','imu','gyroX')]));
  const env=inputs.find(x=>x.kind==='i2c'&&x.id==='env');
  expect(env).toMatchObject({model:'BME280',address:0x76,element:null});
  if(env?.kind==='i2c')expect(env.channels.map(c=>[c.measurement,c.blockIds])).toEqual([['temperature',['t','t2']],['humidity',['h']]]);
  expect(inputs.find(x=>x.kind==='i2c'&&x.id==='imu')).toMatchObject({element:'wokwi-mpu6050'});
 });
 it('survive save and load',()=>{
  const logic=scheme([read('t','env','temperature')]);
  const back=parseProject(serializeProject({...emptyDoc(),logic},'esp32dev','0.9.5'));
  expect(back.doc.logic.i2c).toEqual(cfg);expect(back.doc.logic.blocks[0]).toMatchObject({device:'env',measurement:'temperature'});
  expect(()=>parseProject(serializeProject({...emptyDoc(),logic:{...logic,i2c:{...cfg,bus:{...bus,sda:22}}}},'esp32dev','0.9.5'))).toThrow();
 });
});
