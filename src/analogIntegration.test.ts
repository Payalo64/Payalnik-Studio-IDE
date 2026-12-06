import {describe,it,expect} from 'vitest';
import {generate,type Project,type Block} from './core';
import {Simulator} from './simulator';
const base={pin:4,value:false,x:0,y:0};
const adc:Block={...base,id:'adcA',kind:'adc'};
const calibrated:Block={...base,id:'calA',kind:'analogCalibrated',calibration:{rawMin:100,rawMax:2100,valueMin:-20,valueMax:80}};
const project:Project={version:1,blocks:[adc,calibrated],wires:[{source:'adcA',target:'calA',port:'a'}]};
describe('analog FBD integration',()=>{
 it('simulates calibrated endpoints and midpoint',()=>{
  const sim=new Simulator(project);
  for(const [raw,value] of [[0,-20],[100,-20],[1100,30],[2100,80],[4095,80]])expect(sim.step({adcA:raw}).values.calA).toBeCloseTo(value);
 });
 it('generates bounded calibrated firmware expression',()=>{
  const code=generate(project);
  expect(code).toContain('double v_calA = studio_finite((1.0 - fmin(1.0, fmax(0.0, (v_adcA - (100)) / 2000.0))) * (-20) + fmin(1.0, fmax(0.0, (v_adcA - (100)) / 2000.0)) * (80));');
 });
 it('rejects reversed raw endpoints',()=>{
  expect(()=>generate({...project,blocks:[adc,{...calibrated,calibration:{rawMin:200,rawMax:100,valueMin:0,valueMax:100}}]})).toThrow(/calibration/);
 });
});
