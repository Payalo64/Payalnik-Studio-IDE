import {describe,it,expect} from 'vitest';
import {generateCombined} from './combined';
import type {Project} from './core';
import type {UIProject} from './uiCore';
const logic:Project={version:1,blocks:[{id:'adc',kind:'adc',pin:34,value:false,x:0,y:0}],wires:[]};
const display:UIProject={version:1,width:480,height:320,screens:[{id:'uscreen',name:'Main',widgets:[{id:'ubar',kind:'bar',x:0,y:0,w:100,h:30,text:'',value:0,color:'#ffffff',signal:'adc'}]}]};
describe('combined firmware',()=>{it('updates UI from graph',()=>{const c=generateCombined(logic,display);expect(c).toContain('lv_bar_set_value(ubar, (int)constrain((double)v_adc');expect(c).toContain('board_display_init();');expect(c).toContain('lv_timer_handler();');});it('rejects missing signal',()=>{expect(()=>generateCombined({...logic,blocks:[]},display)).toThrow('Invalid signal binding');});});

it('reads a switch into a digital output',()=>{
 const l:Project={version:1,blocks:[{id:'sw',kind:'uiBool',pin:0,value:false,widget:'usw',x:0,y:0},{id:'out',kind:'output',pin:25,value:false,x:10,y:0}],wires:[{source:'sw',target:'out',port:'a'}]};
 const d:UIProject={...display,screens:[{...display.screens[0],widgets:[{...display.screens[0].widgets[0],id:'usw',kind:'switch',signal:undefined}]}]};
 const code=generateCombined(l,d);
 expect(code).toContain('lv_obj_has_state(usw, LV_STATE_CHECKED)');
 expect(code).toContain('digitalWrite(25, v_sw ? HIGH : LOW)');
 expect(code).toContain('ui_now - ui_refresh');
 expect(()=>generateCombined(l,display)).toThrow('Invalid UI input widget');
});

describe('UI widgets bound to project variables',()=>{
 const ui=(widgets:UIProject['screens'][number]['widgets']):UIProject=>({version:1,width:320,height:240,screens:[{id:'us',name:'Main',widgets}]});
 const w=(id:string,kind:string,extra={})=>({id,kind,x:0,y:0,w:40,h:20,text:'',value:0,color:'#ffffff',...extra}) as UIProject['screens'][number]['widgets'][number];
 const vars:Project={version:1,blocks:[],wires:[],variables:[{name:'level',type:'real',initial:0},{name:'count',type:'int',initial:0},{name:'pump',type:'bool',initial:false}]};
 it('shows a variable on a label / bar and writes one from a switch / slider',()=>{
  const c=generateCombined(vars,ui([w('ulab','label',{variable:'count'}),w('ubar','bar',{variable:'level'}),w('usw','switch',{variable:'pump'})]));
  expect(c).toContain('lv_label_set_text_fmt(ulab, "%ld", (long)pv_count);');
  expect(c).toContain('lv_bar_set_value(ubar, (int)constrain((double)pv_level, 0.0, 100.0), LV_ANIM_OFF);');
  expect(c).toContain('pv_pump = lv_obj_has_state(usw, LV_STATE_CHECKED);');
  const s=generateCombined(vars,ui([w('usl','slider',{variable:'count'})]));
  expect(s).toContain('pv_count = (int32_t)lv_slider_get_value(usl);');
 });
 it('refuses a wrong type, an unknown variable and a second writer',()=>{
  expect(()=>generateCombined(vars,ui([w('usw','switch',{variable:'level'})]))).toThrow('Variable type does not fit the widget: usw');
  expect(()=>generateCombined(vars,ui([w('ubar','bar',{variable:'pump'})]))).toThrow('Numeric signal required');
  expect(()=>generateCombined(vars,ui([w('ulab','label',{variable:'nope'})]))).toThrow('Unknown variable: nope');
  const writer:Project={...vars,blocks:[{id:'n',kind:'number',pin:0,value:false,number:1,x:0,y:0},{id:'sv',kind:'setNumber',pin:0,value:false,variable:'count',x:0,y:0}],wires:[{source:'n',target:'sv',port:'a'}]};
  expect(()=>generateCombined(writer,ui([w('usl','slider',{variable:'count'})]))).toThrow('Variable written twice: count');
  expect(()=>generateCombined(vars,ui([w('usl','slider',{variable:'count'}),w('usl2','slider',{variable:'count'})]))).toThrow('Variable written twice: count');
  expect(()=>generateCombined(vars,ui([w('ulab','label',{variable:'count',signal:'x'})]))).toThrow('Invalid widget variable: ulab');
 });
});
