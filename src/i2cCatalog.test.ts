import {describe,it,expect} from 'vitest';
import {i2cCatalog,isI2cModel,validateI2cModel,type I2cModel} from './i2cCatalog';
describe('I2C catalog',()=>{
 for(const model of Object.keys(i2cCatalog) as I2cModel[])it(model+' validates supported addresses',()=>{
  for(const address of i2cCatalog[model].addresses)expect(()=>validateI2cModel(model,address)).not.toThrow();
  expect(()=>validateI2cModel(model,0x08)).toThrow(/address/);
 });
 it('rejects unknown and inherited models',()=>{expect(isI2cModel('toString')).toBe(false);expect(()=>validateI2cModel('unknown',0x76)).toThrow(/model/);});
});
