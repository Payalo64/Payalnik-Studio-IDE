import {describe,it,expect} from 'vitest';
import {validateI2c,type I2cBus} from './i2cBus';
import type {Project} from './core';
const p:Project={version:1,blocks:[],wires:[]};
const bus:I2cBus={sda:21,scl:22,frequency:100000};
describe('I2C validation',()=>{
 it('accepts ESP32 bus',()=>expect(validateI2c('esp32dev',bus,[{id:'a',address:0x76}],p)).toEqual([]));
 it('rejects blank device identifiers',()=>expect(()=>validateI2c('esp32dev',bus,[{id:'  ',address:118}],p)).toThrow(/ID/));
 it('rejects duplicate addresses',()=>expect(()=>validateI2c('esp32dev',bus,[{id:'a',address:0x76},{id:'b',address:0x76}],p)).toThrow(/address/));
 it('rejects input-only and repeated pins',()=>{for(const sda of [34,22])expect(()=>validateI2c('esp32dev',{...bus,sda},[],p)).toThrow();});
 it('enforces fixed AVR pins',()=>{expect(()=>validateI2c('uno',bus,[],p)).toThrow();expect(validateI2c('uno',{...bus,sda:18,scl:19},[],p)).toEqual([]);});
 it('rejects occupied GPIO',()=>expect(()=>validateI2c('esp32dev',bus,[],{...p,blocks:[{id:'a',kind:'output',pin:21,value:false,x:0,y:0}]})).toThrow(/conflict/));
 it('rejects unverified LCDWiki bus',()=>expect(()=>validateI2c('lcdwiki-e32r40t',bus,[],p)).toThrow(/not verified/));
});
