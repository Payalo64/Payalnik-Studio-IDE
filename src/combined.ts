import {generate,outputType,type Project} from './core';
import {store} from './variables';
import {generateLVGL,validateUI,type UIProject} from './uiCore';
import {boards,type BoardId} from './boards';
export type StudioProject={version:2;board:BoardId;logic:Project;display:UIProject};
export function validateStudio(p:StudioProject){
 if(!p||p.version!==2||!Object.hasOwn(boards,p.board)||p.logic?.version!==1||!Array.isArray(p.logic.blocks)||!Array.isArray(p.logic.wires))throw Error('Invalid studio project');
 validateUI(p.display);
}
export function generateCombined(logic:Project,display:UIProject):string{
 const ui=generateLVGL(display);
 const updates:string[]=[];
 const uiInputs:Record<string,string>=Object.create(null);
 for(const b of logic.blocks){if(b.kind!=='uiBool'&&b.kind!=='uiNumber')continue;const w=display.screens.flatMap(s=>s.widgets).find(w=>w.id===b.widget);if(!w||w.signal||(b.kind==='uiBool'?w.kind!=='switch':w.kind!=='slider'))throw Error('Invalid UI input widget: '+b.id);uiInputs[b.id]=b.kind==='uiBool'?'lv_obj_has_state('+w.id+', LV_STATE_CHECKED)':'lv_slider_get_value('+w.id+')';}
 // Widgets bound to project variables: a label / bar / arc / chart shows one, a switch / slider writes one
 // (and is then the variable's only writer, so no SET block may write it too).
 const vars=new Map((logic.variables??[]).map(v=>[v.name,v])),writes:string[]=[];
 for(const s of display.screens)for(const w of s.widgets){
  if(!w.variable)continue;
  const v=vars.get(w.variable);
  if(!v)throw Error('Unknown variable: '+w.variable);
  const x=store(v.name),num=v.type!=='bool';
  if(w.kind==='switch'||w.kind==='slider'){
   if((w.kind==='switch')===num)throw Error('Variable type does not fit the widget: '+w.id);
   if(logic.blocks.some(b=>(b.kind==='setBool'||b.kind==='setNumber')&&b.variable===v.name)||writes.includes(v.name))throw Error('Variable written twice: '+v.name);
   if(logic.blocks.some(b=>(b.kind==='uiBool'||b.kind==='uiNumber')&&b.widget===w.id))throw Error('Invalid UI input widget: '+w.id);
   writes.push(v.name);
   updates.push('  '+x+' = '+(w.kind==='switch'?'lv_obj_has_state('+w.id+', LV_STATE_CHECKED)':v.type==='int'?'(int32_t)lv_slider_get_value('+w.id+')':'(double)lv_slider_get_value('+w.id+')')+';');
  }else if(w.kind==='label')updates.push(num?'  lv_label_set_text_fmt('+w.id+', "'+(v.type==='int'?'%ld':'%.2f')+'", '+(v.type==='int'?'(long)':'(double)')+x+');':'  lv_label_set_text('+w.id+', '+x+' ? "ON" : "OFF");');
  else if(w.kind==='bar'||w.kind==='arc'||w.kind==='chart'){
   if(!num)throw Error('Numeric signal required: '+w.id);
   const value='(int)constrain((double)'+x+', 0.0, 100.0)';
   updates.push(w.kind==='chart'?'  lv_chart_set_next_value('+w.id+', series_'+w.id+', '+value+');':'  lv_'+w.kind+'_set_value('+w.id+', '+value+(w.kind==='arc'?'':', LV_ANIM_OFF')+');');
  }else throw Error('Unsupported signal binding: '+w.id);
 }
 for(const s of display.screens)for(const w of s.widgets){
  if(!w.signal)continue;
  const b=logic.blocks.find(b=>b.id===w.signal);
  if(!b||!outputType(b.kind))throw Error('Invalid signal binding: '+w.id);
  const v='v_'+b.id;
  if(w.kind==='label')updates.push(outputType(b.kind)==='bool'?'  lv_label_set_text('+w.id+', '+v+' ? "ON" : "OFF");':'  lv_label_set_text_fmt('+w.id+', "%.2f", (double)'+v+');');
  else if(w.kind==='bar'||w.kind==='arc'||w.kind==='slider'||w.kind==='chart'){
   if(outputType(b.kind)!=='number')throw Error('Numeric signal required: '+w.id);
   const value='(int)constrain((double)'+v+', 0.0, 100.0)';
   if(w.kind==='chart')updates.push('  lv_chart_set_next_value('+w.id+', series_'+w.id+', '+value+');');
   else updates.push('  lv_'+w.kind+'_set_value('+w.id+', '+value+(w.kind==='arc'?'':', LV_ANIM_OFF')+');');
  }else throw Error('Unsupported signal binding: '+w.id);
 }
 return generate(logic,{uiInputs,includes:['#include <lvgl.h>'],globals:[ui,'// Supply this function in your board-specific display driver.','extern void board_display_init();','// Panel colours for the display driver: -1 keeps the driver default.','extern const int studio_display_invert = '+(display.panel?.invert===undefined?-1:display.panel.invert?1:0)+';','extern const bool studio_display_bgr = '+(display.panel?.bgr?'true':'false')+';','static uint32_t ui_last = 0;', 'static uint32_t ui_refresh = 0;'],setup:['  lv_init();','  board_display_init();','  ui_init();','  ui_last = millis();'],loop:['  const uint32_t ui_now = millis();','  lv_tick_inc(ui_now - ui_last);','  ui_last = ui_now;','  if ((uint32_t)(ui_now - ui_refresh) >= 100) {','    ui_refresh = ui_now;',...updates.map(line=>'  '+line),'  }','  lv_timer_handler();','  delay(5);']});
}
