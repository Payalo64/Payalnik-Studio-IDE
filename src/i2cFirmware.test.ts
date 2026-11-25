import {describe,it,expect} from 'vitest';
import {i2cFirmware} from './i2cFirmware';
import type {Project} from './core';
const p:Project={version:1,blocks:[],wires:[]};
describe('I2C firmware',()=>{
 it('initializes ESP32 custom pins',()=>expect(i2cFirmware('esp32dev',{bus:{sda:21,scl:22,frequency:400000},devices:[]},p)).toEqual({globals:[],includes:['#include <Wire.h>'],setup:['  Wire.begin(21, 22);','  Wire.setClock(400000UL);']}));
 it('includes selected sensor initialization',()=>{const r=i2cFirmware('esp32dev',{bus:{sda:21,scl:22,frequency:100000},devices:[{id:'bme',model:'BME280',address:118}]},p);expect(r.includes).toContain('#include <Adafruit_BME280.h>');expect(r.globals).toContain('static Adafruit_BME280 studio_i2c_0;');expect(r.globals.join('\n')).toContain('static double studio_i2c_0_temperature()');expect(r.setup[2]).toContain('studio_i2c_0.begin(0x76, &Wire)');expect(r.setup[r.setup.length-1]).toBe('  Wire.setClock(100000UL);');});
 it('uses fixed AVR pins',()=>expect(i2cFirmware('uno',{bus:{sda:18,scl:19,frequency:100000},devices:[]},p).setup[0]).toBe('  Wire.begin();'));
 it('rejects invalid pins before generation',()=>expect(()=>i2cFirmware('esp32dev',{bus:{sda:34,scl:22,frequency:100000},devices:[]},p)).toThrow());
});
