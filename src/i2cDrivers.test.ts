import {describe,it,expect} from 'vitest';
import {i2cDrivers} from './i2cDrivers';
import {i2cCatalog,type I2cModel} from './i2cCatalog';
describe('I2C drivers',()=>{
 for(const model of Object.keys(i2cCatalog) as I2cModel[])it(model+' generates initialization',()=>{
  const r=i2cDrivers([{id:'test',model,address:i2cCatalog[model].addresses[0]}]);
  expect(r.includes).toHaveLength(1);expect(r.globals.join(' ')).toContain('studio_i2c_0_ready = false');expect(r.setup[0]).toContain('studio_i2c_0.begin(');
 });
 it('deduplicates headers but not instances',()=>{
  const r=i2cDrivers([{id:'a',model:'BME280',address:118},{id:'b',model:'BME280',address:119}]);
  expect(r.includes).toHaveLength(1);expect(r.setup).toHaveLength(2);expect(r.setup[1]).toContain('studio_i2c_1.begin(0x77');
 });
});
