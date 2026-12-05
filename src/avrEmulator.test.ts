import {describe,it,expect} from 'vitest';
import {Atmega328,hexToFlash,runScenarioOnAvr} from './avrEmulator';
import {examples} from './examples';
import type {Project} from './core';

/** Intel HEX data record with its checksum. */
const record=(addr:number,bytes:number[])=>{const all=[bytes.length,addr>>8,addr&255,0,...bytes];const sum=(-all.reduce((a,b)=>a+b,0))&255;return ':'+[...all,sum].map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();};
// ldi r16,0x20 · out DDRB,r16 · out PORTB,r16 · rjmp . — drives D13 (PB5) high forever.
const blinkHex=[record(0,[0x00,0xE2,0x04,0xB9,0x05,0xB9,0xFF,0xCF]),':00000001FF'].join('\n');

describe('ATmega328P emulator',()=>{
 it('loads Intel HEX into program memory words',()=>{
  const flash=hexToFlash(blinkHex);
  expect(Array.from(flash.slice(0,4))).toEqual([0xE200,0xB904,0xB905,0xCFFF]);
  expect(flash.length).toBe(0x4000);
 });
 it('runs a program and reads pins and the PWM fallback',()=>{
  const u=new Atmega328(blinkHex);
  expect(u.digital(13)).toBe(false);
  u.run(1);
  expect(u.digital(13)).toBe(true);expect(u.pwm(13)).toBe(255);expect(u.digital(12)).toBe(false);
  u.setDigital(2,true);u.setAnalog(14,4095);u.run(1);
 });
 it('skips what it cannot emulate and runs pin checks on a real program',()=>{
  const thermostat=examples.find(e=>e.id==='thermostat')!.project;
  expect(runScenarioOnAvr(thermostat,thermostat.scenarios![0],blinkHex)).toMatchObject({status:'skipped',checks:0});
  const p:Project={version:1,blocks:[{id:'led',kind:'output',pin:13,x:0,y:0,value:false},{id:'c',kind:'constant',pin:0,x:0,y:0,value:true}],wires:[{source:'c',target:'led',port:'a'}]};
  expect(runScenarioOnAvr(p,{name:'on',steps:[{op:'expect',block:'led',value:true}]},blinkHex)).toMatchObject({status:'passed',checks:1});
  const r=runScenarioOnAvr(p,{name:'off',steps:[{op:'expect',block:'led',value:false}]},blinkHex);
  expect(r.status).toBe('failed');expect(r.notes[0]).toBe('Step 1: led = true, expected false');
  expect(runScenarioOnAvr(p,{name:'long',steps:[{op:'wait',ms:70000},{op:'expect',block:'led',value:true}]},blinkHex).status).toBe('skipped');
 });
});
