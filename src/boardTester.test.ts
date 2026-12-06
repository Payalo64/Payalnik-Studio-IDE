import {describe,expect,it} from 'vitest';
import {boards,type BoardId} from './boards';
import {feedTester,pinVerdict,testerCommand,testerPlan,testerSketch,testerState,testerSupported} from './boardTester';

describe('board tester',()=>{
 it('leaves the serial link and the I²C bus alone',()=>{
  const p=testerPlan('esp32dev');
  expect(p.pins).not.toContain(1);expect(p.pins).not.toContain(3);expect(p.pins).not.toContain(21);expect(p.pins).not.toContain(22);
  expect(p.skipped).toContainEqual({pin:1,why:'link'});expect(p.skipped).toContainEqual({pin:21,why:'i2c'});
  expect(p.noPull).toEqual([34,35,36,39]);expect(p.pullDown).toBe(true);
  // The project's bus wins over the default pins.
  expect(testerPlan('esp32dev',{sda:25,scl:26}).pins).toContain(21);
  // Native USB pins stay out on the S3; AVR has no pull-down.
  expect(testerPlan('esp32-s3-devkitc-1').pins).not.toContain(19);
  expect(testerPlan('uno').pullDown).toBe(false);expect(testerPlan('uno').pins).not.toContain(0);
 });
 it('writes a sketch for every board with a serial port',()=>{
  for(const id of Object.keys(boards) as BoardId[]){
   if(!testerSupported(id)){expect(()=>testerSketch(id)).toThrow();continue;}
   const s=testerSketch(id);
   expect(s,id).toContain('PAYALNIK-TEST 1 '+id);expect(s,id).not.toMatch(/undefined|NaN|\$\{/);
   expect(s.includes('INPUT_PULLDOWN'),id).toBe(testerPlan(id).pullDown);
  }
  expect(testerSketch('rpipico')).toContain('Wire.setSDA(4);Wire.setSCL(5);Wire.begin();');
  expect(testerSketch('uno')).toContain(' Wire.begin();');
  expect(testerSketch('esp32dev')).toContain('Wire.begin(21,22);');
 });
 it('reads the tester output, whole scans only',()=>{
  let s=testerState();
  s=feedTester(s,'PAYALNIK-TEST 1 esp32dev\r\nI2C BEGIN\r\nI2C 60\r\nI2C 1');
  expect(s.board).toBe('esp32dev');expect(s.i2c).toBeNull();
  s=feedTester(s,'04\r\nI2C END\r\nPINS BEGIN\r\nPIN 4 1 0 0\r\nPIN 5 0 0 0\r\n');
  expect(s.i2c).toEqual([60,104]);expect(s.pins.size).toBe(0);
  s=feedTester(s,'PIN 13 1 1 1\r\nPIN 34 - - 1\r\nADC 34 2048\r\nPINS END\r\n');
  expect(s.scans).toBe(1);
  expect([...s.pins.values()].map(pinVerdict)).toEqual(['free','low','high','unknown']);
  expect(s.pins.get(34)?.adc).toBe(2048);
  // A blinking pin keeps its last reading.
  s=feedTester(s,'BLINK 4\nPINS BEGIN\nPIN 5 1 0 0\nPINS END\n');
  expect(s.blink).toBe(4);expect([...s.pins.keys()].sort()).toEqual([4,5]);
  expect(pinVerdict({pin:2,up:1,down:null,plain:1})).toBe('pulledUp');
  expect(testerCommand('B',13)).toEqual([0xa5,66,13]);
 });
});
