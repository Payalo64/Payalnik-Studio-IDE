import {describe,it,expect} from 'vitest';
import {i2cCatalog,type I2cModel} from './i2cCatalog';
import {i2cMeasurement} from './i2cMeasurements';
describe('I2C measurements',()=>{
 for(const model of Object.keys(i2cCatalog) as I2cModel[])for(const key of Object.keys(i2cCatalog[model].measurements))it(model+' '+key,()=>{
  const r=i2cMeasurement(model,2,key);
  expect(r.name).toBe('studio_i2c_2_'+key);
  expect(r.code).toContain('if (!studio_i2c_2_ready) return NAN');
  expect(r.code).toContain('isfinite(v)');
 });
 it('rejects invalid references',()=>{
  expect(()=>i2cMeasurement('BME280',0,'toString')).toThrow();
  expect(()=>i2cMeasurement('BME280',-1,'temperature')).toThrow();
 });
});
