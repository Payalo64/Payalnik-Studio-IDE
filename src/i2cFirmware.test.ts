import {describe,it,expect} from 'vitest';
import {i2cFirmware} from './i2cFirmware';
import type {Project} from './core';
const p:Project={version:1,blocks:[],wires:[]};
describe('I2C firmware',()=>{
 it('initializes ESP32 custom pins',()=>expect(i2cFirmware('esp32dev',{bus:{sda:21,scl:22,frequency:400000},devices:[]},p)).toEqual({includes:['#include <Wire.h>'],setup:['  Wire.begin(21, 22);','  Wire.setClock(400000UL);']}));
 it('uses fixed AVR pins',()=>expect(i2cFirmware('uno',{bus:{sda:18,scl:19,frequency:100000},devices:[]},p).setup[0]).toBe('  Wire.begin();'));
 it('rejects invalid pins before generation',()=>expect(()=>i2cFirmware('esp32dev',{bus:{sda:34,scl:22,frequency:100000},devices:[]},p)).toThrow());
});
