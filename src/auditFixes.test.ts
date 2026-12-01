import {describe,it,expect} from 'vitest';
import {Simulator} from './simulator';
import {generate,type Block,type Project} from './core';
import {generateCombined} from './combined';
import {sensorCpp} from './sensors';
import {isReservedUiId,validateUI,type UIProject} from './uiCore';

const block=(kind:Block['kind'],id:string,extra:Partial<Block>={}):Block=>({kind,id,pin:0,value:false,interval:1000,x:0,y:0,...extra});
const thresholdGraph=(kind:'hysteresis'|'deadBand',threshold:number):Project=>({version:1,blocks:[block('adc','input',{pin:34}),block(kind,'out',{interval:threshold})],wires:[{source:'input',target:'out',port:'a'}]});
const ui=(id:string):UIProject=>({version:1,width:480,height:320,screens:[{id:'uscreen',name:'Main',widgets:[{id,kind:'label',x:0,y:0,w:100,h:30,text:'T',value:0,color:'#ffffff'}]}]});

describe('fractional thresholds',()=>{
 it('hysteresis accepts a fractional threshold in simulation and C++',()=>{
  // ADC readings are whole counts, so the signal is (adc − 2) to reach negative values.
  const p:Project={version:1,blocks:[block('adc','input',{pin:34}),block('number','two',{number:2}),block('subtract','diff'),block('hysteresis','out',{interval:0.5})],
   wires:[{source:'input',target:'diff',port:'a'},{source:'two',target:'diff',port:'b'},{source:'diff',target:'out',port:'a'}]};
  const s=new Simulator(p);
  expect(s.step({input:2}).values.out).toBe(0);
  expect(s.step({input:3}).values.out).toBe(1);
  expect(s.step({input:2}).values.out).toBe(1);
  expect(s.step({input:1}).values.out).toBe(0);
  expect(s.step({input:2}).values.out).toBe(0);
  const code=generate(p);
  expect(code).toContain('>=0.5)');
  expect(code).toContain('<=-0.5)');
  expect(code).not.toContain('0.5.0');
 });
 it('dead band keeps integer thresholds as double literals',()=>{
  expect(generate(thresholdGraph('deadBand',3))).toContain('<=3.0?0.0:');
  expect(generate(thresholdGraph('deadBand',0.25))).toContain('<=0.25?0.0:');
 });
 it.each([0,-1,Number.NaN,Number.POSITIVE_INFINITY,2e9])('rejects threshold %s',t=>{
  expect(()=>generate(thresholdGraph('hysteresis',t))).toThrow('Invalid threshold');
 });
 it('timers still require whole milliseconds',()=>{
  const p:Project={version:1,blocks:[block('sineGen','out',{interval:0.5})],wires:[]};
  expect(()=>generate(p)).toThrow('Invalid timer interval');
 });
});

describe('DS18B20 power-on value',()=>{
 it('discards 85.0 °C unless the previous valid reading was already near it',()=>{
  const code=sensorCpp('ds18b20Temp','t1',4,1000).body;
  expect(code).toContain('const bool por=r==85.0&&!(valid_t1&&reading_t1>=80.0);');
  expect(code).toContain('&&!por&&');
 });
 it('leaves DHT sensors unchanged',()=>{
  expect(sensorCpp('dht22Temp','t2',4,2000).body).not.toContain('85.0');
 });
});

describe('UI identifiers',()=>{
 it.each(['ui_init','ui_last','unsigned','union','using','uint32_t','uint8_t','uintptr_t'])('rejects reserved id %s',id=>{
  expect(isReservedUiId(id)).toBe(true);
  expect(()=>validateUI(ui(id))).toThrow('Invalid or duplicate ID');
 });
 it.each(['uabc','uinteger','ulabel_1','u0f3a'])('accepts ordinary id %s',id=>{
  expect(isReservedUiId(id)).toBe(false);
  expect(()=>validateUI(ui(id))).not.toThrow();
 });
});

describe('block ids that collide with C types',()=>{
 it('rejects the id "t" for sensor and PID blocks (time_t, sensor_t, pid_t)',()=>{
  expect(()=>generate({version:1,blocks:[block('ds18b20Temp','t',{pin:4})],wires:[]})).toThrow('Invalid block');
  expect(()=>generate({version:1,blocks:[block('pid','t')],wires:[]})).toThrow('Invalid block');
  expect(()=>generate({version:1,blocks:[block('ds18b20Temp','t2',{pin:4})],wires:[]})).not.toThrow();
 });
 it('keeps the id "t" valid for timers',()=>{
  expect(()=>generate({version:1,blocks:[block('input','in',{pin:4}),block('timer','t')],wires:[{source:'in',target:'t',port:'a'}]})).not.toThrow();
 });
});

describe('labels bound to BOOL signals',()=>{
 it('show ON/OFF instead of 1.00/0.00',()=>{
  const logic:Project={version:1,blocks:[block('input','sw',{pin:4})],wires:[]};
  const display:UIProject={...ui('ulabel'),screens:[{id:'uscreen',name:'Main',widgets:[{id:'ulabel',kind:'label',x:0,y:0,w:100,h:30,text:'',value:0,color:'#ffffff',signal:'sw'}]}]};
  const code=generateCombined(logic,display);
  expect(code).toContain('lv_label_set_text(ulabel, v_sw ? "ON" : "OFF");');
  expect(code).not.toContain('"%.2f", (double)v_sw');
 });
 it('numeric labels keep two decimals',()=>{
  const logic:Project={version:1,blocks:[block('adc','a',{pin:34})],wires:[]};
  const display:UIProject={...ui('ulabel'),screens:[{id:'uscreen',name:'Main',widgets:[{id:'ulabel',kind:'label',x:0,y:0,w:100,h:30,text:'',value:0,color:'#ffffff',signal:'a'}]}]};
  expect(generateCombined(logic,display)).toContain('lv_label_set_text_fmt(ulabel, "%.2f", (double)v_a);');
 });
});
