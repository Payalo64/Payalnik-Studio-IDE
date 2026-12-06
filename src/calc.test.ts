import {describe,expect,it} from 'vitest';
import {armTorque,batteryPack,batteryRuntime,capacitorCode,capacitorToCode,CELLS,divider,dividerFor,eNearest,eUp,gears,ledResistor,regulatorHeat,
 resistorFromBands,resistorToBands,smdResistor,stepperVref,stripSupply,wheelSpeed} from './calc';

describe('calculators',()=>{
 it('picks series values',()=>{
  expect(eUp(150,'E12')).toBe(150);expect(eUp(151,'E12')).toBe(180);expect(eUp(0.95,'E24')).toBe(1);
  expect(eNearest(4600,'E12')).toBe(4700);expect(eNearest(9800,'E96')).toBe(9760);
 });
 it('sizes an LED resistor',()=>{
  const r=ledResistor(5,2,20);
  expect(r).toMatchObject({exact:150,nominal:150,mA:20,watts:0.06,rated:0.125});
  expect(r.bands).toEqual(['brown','green','brown','gold']);
  // 3.3 V and a blue LED: 10 mA → 20 Ω exact, 22 Ω from E12, a bit less current.
  expect(ledResistor(3.3,3.1,10)).toMatchObject({nominal:22});
  expect(()=>ledResistor(3,3.1,10)).toThrow();
 });
 it('solves voltage dividers',()=>{
  expect(divider(5,10000,15000)).toEqual({vout:3,uA:200,watts:0.001,rout:6000});
  const d=dividerFor(5,3.3);
  expect(Math.abs(d.vout-3.3)).toBeLessThan(0.05);
  expect(d.r1).toBeGreaterThan(0);expect(d.r2).toBeGreaterThan(0);
 });
 it('estimates battery runtime',()=>{
  const r=batteryRuntime(2600,80,10,0,90,0);
  expect(r.hours).toBeCloseTo(29.3,1);expect(r.avgMa).toBe(80);
  // Sleeping 99 % of the time: the average drops to ~0.81 mA and self-discharge starts to matter.
  const s=batteryRuntime(2600,80,10,99,90,3);
  expect(s.avgMa).toBeCloseTo(0.8099,3);expect(s.days).toBeGreaterThan(30);
 });
 it('sizes a supply for an LED strip and the wire drop',()=>{
  const s=stripSupply(12,14.4,5,20,2,0.75);
  expect(s).toMatchObject({watts:72,amps:6,psuWatts:87,psuAmps:7.2,atStrip:11.44});
  expect(s.drop).toBeCloseTo(0.56,2);expect(s.dropPct).toBeCloseTo(4.7,1);
  expect(s.wireFor3).toBe(1.5);
  expect(stripSupply(12,14.4,5,20,2,0.75,true).drop).toBeCloseTo(0.28,2);
 });
 it('reads and writes resistor colour bands',()=>{
  expect(resistorFromBands(['yellow','violet','red','gold'])).toEqual({ohms:4700,tolerance:5});
  expect(resistorFromBands(['brown','black','black','red','brown'])).toEqual({ohms:10000,tolerance:1});
  expect(resistorFromBands(['red','red','black','gold','brown','red'])).toEqual({ohms:22,tolerance:1,tcr:50});
  expect(resistorToBands(4700)).toEqual(['yellow','violet','red','gold']);
  expect(resistorToBands(10000,5)).toEqual(['brown','black','black','red','brown']);
  expect(resistorToBands(4.7)).toEqual(['yellow','violet','gold','gold']);
  expect(()=>resistorFromBands(['gold','violet','red','gold'])).toThrow();
 });
 it('decodes SMD resistor codes',()=>{
  expect(smdResistor('103').ohms).toBe(10000);expect(smdResistor('1002').ohms).toBe(10000);
  expect(smdResistor('4R7').ohms).toBe(4.7);expect(smdResistor('R100').ohms).toBe(0.1);
  expect(smdResistor('01C').ohms).toBe(10000);expect(smdResistor('68X').ohms).toBe(49.9);
  expect(()=>smdResistor('ABC')).toThrow();
 });
 it('decodes capacitor markings',()=>{
  expect(capacitorCode('104')).toMatchObject({pf:100000,nf:100,uf:0.1,code:'104'});
  expect(capacitorCode('474').nf).toBe(470);expect(capacitorCode('4n7').pf).toBe(4700);expect(capacitorCode('100n').code).toBe('104');
  expect(capacitorCode('2A104J')).toMatchObject({nf:100,volts:100,tolerance:'±5 %'});
  expect(capacitorCode('104J 630V')).toMatchObject({volts:630,tolerance:'±5 %'});
  expect(capacitorCode('1H473K')).toMatchObject({nf:47,volts:50});
  expect(capacitorToCode(22)).toBe('220');expect(capacitorToCode(4700)).toBe('472');
 });
 it('sets stepper driver Vref',()=>{
  // 1.7 A motor at 80 % = 1.36 A: A4988 with R068 → 0.74 V; DRV8825 with R100 → 0.68 V.
  expect(stepperVref('A4988',1.7)).toMatchObject({amps:1.36,vref:0.74,overLimit:true});
  expect(stepperVref('DRV8825',1.7).vref).toBe(0.68);
  expect(stepperVref('A4988',1,100,0.1).vref).toBe(0.8);
  const t=stepperVref('TMC2209',1,100);expect(t.rms).toBe(true);expect(t.vref).toBeCloseTo(1.414,2);
 });
 it('plans a battery pack',()=>{
  const b=batteryPack(CELLS['18650 Samsung 35E'],36,10,15);
  expect(b).toMatchObject({s:10,p:3,cells:30,nominal:36,full:42,bmsA:20,chargerV:42,chargerA:5.18,ah:10.35});
  // A high current with small cells: current, not capacity, sets P.
  expect(batteryPack(CELLS['18650 Samsung 35E'],12,2,30)).toMatchObject({s:3,p:4,limitedBy:'current'});
 });
 it('computes gears, arms and wheels',()=>{
  expect(gears([{driver:12,driven:36}],3000,0.5)).toMatchObject({ratio:3,rpm:1000,torque:1.425,reversed:true,undercut:true});
  expect(armTorque([{cm:12,g:40},{cm:10,g:30}],55,100,2)).toEqual({torque:3.61,withFactor:7.22});
  expect(wheelSpeed(65,200)).toEqual({ms:0.681,kmh:2.45});
 });
 it('warns about a hot linear regulator',()=>{
  expect(regulatorHeat(5,3.3,111)).toMatchObject({celsius:42,hot:false});
  expect(regulatorHeat(12,3.3,100).celsius).toBeCloseTo(103.3,1);
  expect(regulatorHeat(12,3.3,130).hot).toBe(true);
  expect(regulatorHeat(12,3.3,100).maxMaForHeat).toBe(127);
 });
});
