import {describe,it,expect} from 'vitest';
import {validateBoard} from './boards';
import type {Project,Kind} from './core';
const p=(pin:number,kind:Kind):Project=>({version:1,blocks:[{id:'a',pin,kind,x:0,y:0,value:false}],wires:[]});
describe('board profiles',()=>{it('reserves display GPIO',()=>expect(()=>validateBoard(p(15,'output'),'lcdwiki-e32r40t')).toThrow('unavailable'));it('rejects output on input-only pin',()=>expect(()=>validateBoard(p(35,'output'),'lcdwiki-e32r40t')).toThrow('input-only'));it('allows input on IO35',()=>expect(validateBoard(p(35,'adc'),'lcdwiki-e32r40t').length).toBeGreaterThan(0));});

describe('additional hardware',()=>{it('rejects C3 unavailable pins',()=>expect(()=>validateBoard(p(34,'adc'),'esp32-c3-devkitm-1')).toThrow('unavailable'));it('accepts NodeMCU A0',()=>expect(validateBoard(p(17,'adc'),'nodemcuv2')).toEqual([]));it('rejects digital A0',()=>expect(()=>validateBoard(p(17,'input'),'nodemcuv2')).toThrow('analog-only'));it('rejects Nano non-PWM pin',()=>expect(()=>validateBoard(p(4,'pwm'),'nanoatmega328')).toThrow('PWM'));it('accepts Nano A7 ADC',()=>expect(validateBoard(p(21,'adc'),'nanoatmega328')).toEqual([]));it('rejects Nano A7 digital input',()=>expect(()=>validateBoard(p(21,'input'),'nanoatmega328')).toThrow('analog-only'));});

describe('Uno and Mega',()=>{it('accepts Uno PWM 9',()=>expect(validateBoard(p(9,'pwm'),'uno')).toEqual([]));it('rejects Uno GPIO 69',()=>expect(()=>validateBoard(p(69,'input'),'uno')).toThrow('unavailable'));it('accepts Mega ADC A15',()=>expect(validateBoard(p(69,'adc'),'megaatmega2560')).toEqual([]));it('accepts Mega PWM 46',()=>expect(validateBoard(p(46,'pwm'),'megaatmega2560')).toEqual([]));});
