import {describe,it,expect} from 'vitest';
import {generate,type Project} from './core';
const p:Project={version:1,blocks:[{id:'a',kind:'input',pin:4,value:false,x:0,y:0},{id:'b',kind:'output',pin:5,value:false,x:100,y:0}],wires:[{source:'a',target:'b',port:'a'}]};
describe('generator',()=>{it('generates GPIO sketch',()=>{expect(generate(p)).toContain('digitalWrite(5, v_a ? HIGH : LOW);');});it('rejects missing input',()=>{expect(()=>generate({...p,wires:[]})).toThrow('Missing input');});it('rejects duplicate pins',()=>{expect(()=>generate({...p,blocks:p.blocks.map(b=>({...b,pin:4}))})).toThrow('duplicate GPIO');});it('rejects cycles',()=>{const blocks=p.blocks.map(b=>({...b,kind:'not' as const}));expect(()=>generate({...p,blocks,wires:[...p.wires,{source:'b',target:'a',port:'a'}]})).toThrow('Cycle');});});

describe('analog blocks',()=>{
 const analog:Project={version:1,blocks:[{id:'adc',kind:'adc',pin:34,value:false,x:0,y:0},{id:'pwm',kind:'pwm',pin:25,value:false,x:100,y:0}],wires:[{source:'adc',target:'pwm',port:'a'}]};
 it('generates analog IO',()=>{expect(generate(analog)).toContain('analogRead(34)');expect(generate(analog)).toContain('analogWrite(25');});
 it('rejects mismatched types',()=>{expect(()=>generate({...analog,blocks:[analog.blocks[0],{...analog.blocks[1],kind:'output'}]})).toThrow('Signal type mismatch');});
 it('rejects nonfinite constants',()=>{expect(()=>generate({version:1,blocks:[{id:'n',kind:'number',pin:0,value:false,number:Infinity,x:0,y:0}],wires:[]})).toThrow('Invalid number');});
});
