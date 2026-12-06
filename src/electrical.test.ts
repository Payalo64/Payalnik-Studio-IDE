import {describe,expect,it} from 'vitest';
import {type Block,type Project} from './core';
import {electricalIssues} from './electrical';
import {checkProject} from './check';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,x:0,y:0,...extra});
const project=(blocks:Block[],extra:Partial<Project>={}):Project=>({version:1,blocks,wires:[],...extra});
const codes=(p:Project,board:Parameters<typeof electricalIssues>[1])=>electricalIssues(p,board).map(i=>i.code);
const espnow:Partial<Project>={link:{transport:'espnow',network:1,wifiChannel:1}};

describe('electrical checks',()=>{
 it('flags an ADC2 pin on an ESP32 that turns Wi-Fi on, and suggests ADC1 pins',()=>{
  const p=project([block('adc','pot',{pin:26}),block('linkSend','tx',{number:0,interval:1000})],espnow);
  const [i]=electricalIssues(p,'esp32dev');
  expect(i).toMatchObject({code:'adc2Wifi',level:'error',pins:[26],blockId:'pot'});
  expect(i.message).toContain('ESP-NOW');expect(i.message).toContain('GPIO 32, 33, 34, 35, 36, 39');
  // ADC1 pins, no Wi-Fi, or another chip family: nothing to say.
  expect(codes(project([block('adc','pot',{pin:34}),block('linkSend','tx',{number:0})],espnow),'esp32dev')).toEqual([]);
  expect(codes(project([block('adc','pot',{pin:26})]),'esp32dev')).toEqual([]);
  expect(codes(project([block('adc','pot',{pin:26})],{link:{transport:'uart',network:1,uart:{tx:17,rx:16,baud:115200}}}),'esp32dev')).toEqual([]);
  // A web panel turns Wi-Fi on too; the C3 has a single ADC2 pin.
  const web={title:'t',hostname:'h',mode:'ap' as const,apSsid:'s',widgets:[]};
  expect(codes(project([block('adc','pot',{pin:5})],{web}),'esp32-c3-devkitm-1')).toEqual(['adc2Wifi']);
  expect(codes(project([block('adc','pot',{pin:2})],{web}),'esp32-c3-devkitm-1')).toEqual([]);
 });
 it('warns about 5 V signals and 3.3 V modules on the wrong board',()=>{
  const sonar=block('hcsr04','us',{pins:{trig:26,echo:27},interval:100});
  expect(electricalIssues(project([sonar]),'esp32dev')[0]).toMatchObject({code:'echo5v',pins:[27]});
  expect(codes(project([{...sonar,pins:{trig:8,echo:9}}]),'uno')).toEqual([]);
  const strip=block('ws2812','led',{pins:{din:13},number:5});
  expect(electricalIssues(project([strip]),'esp32dev')[0]).toMatchObject({code:'ws2812Level',pins:[13]});
  expect(codes(project([{...strip,pins:{din:6}}]),'uno')).toEqual([]);
  const rfid=block('rfid','card',{pins:{cs:10,rst:9},interval:200});
  const [r]=electricalIssues(project([rfid]),'uno');
  expect(r.code).toBe('rc522Level');expect([...r.pins].sort((a,b)=>a-b)).toEqual([9,10,11,13]);
  expect(codes(project([{...rfid,pins:{cs:5,rst:4}}]),'esp32dev')).toEqual([]);
 });
 it('asks for a separate supply for servos, long strips and too many modules',()=>{
  expect(codes(project([block('servo','s1',{pins:{sig:13}}),block('servo','s2',{pins:{sig:14}})]),'esp32dev')).toEqual(['servoSupply']);
  expect(codes(project([block('ws2812','led',{pins:{din:6},number:30})]),'uno')).toEqual(['stripSupply']);
  expect(codes(project([block('ws2812','led',{pins:{din:6},number:6})]),'uno')).toEqual([]);
  // Three stepper drivers (28BYJ-48) from the 5 V pin of an ESP32 board on USB: 720 mA.
  const steppers=[1,2,3].map(n=>block('uln2003','m'+n,{pins:{in1:n*4,in2:n*4+1,in3:n*4+2,in4:n*4+3}}));
  const budget=electricalIssues(project(steppers),'esp32dev').filter(i=>i.code==='railBudget');
  expect(budget).toHaveLength(1);expect(budget[0].message).toContain('720');expect(budget[0].message).toContain('5V');
  // An ATtiny85 or an ESP-01 is powered by whatever the user wires: no estimate.
  expect(codes(project(steppers.slice(0,1).map(b=>({...b,pins:{in1:0,in2:1,in3:2,in4:3}}))),'attiny85')).toEqual([]);
 });
 it('shows in «Перевірити» without repeating the HC-SR04 board warning',()=>{
  const p=project([block('adc','pot',{pin:26}),block('linkSend','tx',{number:0,interval:1000}),block('hcsr04','us',{pins:{trig:18,echo:19},interval:100})],espnow);
  const issues=checkProject(p,'esp32dev');
  expect(issues.filter(i=>/ADC2/.test(i.message))).toHaveLength(1);
  expect(issues.find(i=>/ADC2/.test(i.message))?.level).toBe('error');
  expect(issues.filter(i=>/дільник/.test(i.message))).toHaveLength(1);
 });
 it('knows the supply quirks of common modules',()=>{
  // The 6-pin microSD module wants 5 V on a 3.3 V board; on a 5 V board it is fine.
  const sd=project([block('sdlog','sd',{pins:{cs:5},interval:1000})]);
  expect(codes(sd,'esp32dev')).toContain('sdSupply');expect(codes(sd,'uno')).not.toContain('sdSupply');
  // An I²C LCD backpack pulls the bus up to 5 V: a warning on the ESP32 bus pins.
  const lcd=project([],{i2c:{bus:{sda:21,scl:22,frequency:100000},devices:[{id:'lcd',model:'LCD1602',address:0x27}]}});
  expect(electricalIssues(lcd,'esp32dev').find(i=>i.code==='i2cPullup5v')?.pins).toEqual([21,22]);
  expect(codes(lcd,'uno')).not.toContain('i2cPullup5v');
  // RC522 on a Nano hangs on the USB chip's 3V3.
  const rf=project([block('rfid','rf',{pins:{cs:10,rst:9}})]);
  expect(codes(rf,'nanoatmega328')).toContain('rail3v3');expect(codes(rf,'uno')).not.toContain('rail3v3');
 });
});
