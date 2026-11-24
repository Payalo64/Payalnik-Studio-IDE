import {describe,it,expect} from 'vitest';
import {generateCombined} from './combined';
import type {Project} from './core';
import type {UIProject} from './uiCore';
const logic:Project={version:1,blocks:[{id:'adc',kind:'adc',pin:34,value:false,x:0,y:0}],wires:[]};
const display:UIProject={version:1,width:480,height:320,screens:[{id:'uscreen',name:'Main',widgets:[{id:'ubar',kind:'bar',x:0,y:0,w:100,h:30,text:'',value:0,color:'#ffffff',signal:'adc'}]}]};
describe('combined firmware',()=>{it('updates UI from graph',()=>{const c=generateCombined(logic,display);expect(c).toContain('lv_bar_set_value(ubar, (int)constrain((double)v_adc');expect(c).toContain('board_display_init();');expect(c).toContain('lv_timer_handler();');});it('rejects missing signal',()=>{expect(()=>generateCombined({...logic,blocks:[]},display)).toThrow('Invalid signal binding');});});
