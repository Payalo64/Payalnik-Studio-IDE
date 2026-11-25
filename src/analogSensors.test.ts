import {describe,it,expect} from 'vitest';
import {convertAnalog,analogPresets} from './analogSensors';
describe('Analog calibration',()=>{
 it('maps endpoints and midpoint',()=>{expect(convertAnalog(0,analogPresets.percent)).toBe(0);expect(convertAnalog(4095,analogPresets.percent)).toBe(100);expect(convertAnalog(2047.5,analogPresets.percent)).toBe(50);});
 it('supports inverted response',()=>{expect(convertAnalog(0,analogPresets.invertedPercent)).toBe(100);expect(convertAnalog(4095,analogPresets.invertedPercent)).toBe(0);});
 it('clamps outside calibration',()=>{expect(convertAnalog(-1,analogPresets.percent)).toBe(0);expect(convertAnalog(5000,analogPresets.percent)).toBe(100);});
 it('rejects invalid input',()=>{expect(()=>convertAnalog(NaN,analogPresets.percent)).toThrow();expect(()=>convertAnalog(1,{...analogPresets.percent,rawMax:0})).toThrow();});
});
