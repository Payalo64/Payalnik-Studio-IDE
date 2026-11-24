import {describe,it,expect} from 'vitest';
import {validateBoard} from './boards';
import type {Project,Kind} from './core';
const p=(pin:number,kind:Kind):Project=>({version:1,blocks:[{id:'a',pin,kind,x:0,y:0,value:false}],wires:[]});
describe('board profiles',()=>{it('reserves display GPIO',()=>expect(()=>validateBoard(p(15,'output'),'lcdwiki-e32r40t')).toThrow('unavailable'));it('rejects output on input-only pin',()=>expect(()=>validateBoard(p(35,'output'),'lcdwiki-e32r40t')).toThrow('input-only'));it('allows input on IO35',()=>expect(validateBoard(p(35,'adc'),'lcdwiki-e32r40t').length).toBeGreaterThan(0));});
