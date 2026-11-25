import {i2cFirmware} from './i2cFirmware';
import {validateI2c,type I2cBus,type I2cDevice} from './i2cBus';
import {generate,outputType,type Project} from './core';
import {generateLVGL,validateUI,type UIProject} from './uiCore';
import {boards,type BoardId} from './boards';
export type StudioProject={version:2;board:BoardId;logic:Project;display:UIProject;i2c?:{bus:I2cBus;devices:I2cDevice[]}};
export function validateStudio(p:StudioProject){
 if(!p||p.version!==2||!Object.hasOwn(boards,p.board)||p.logic?.version!==1||!Array.isArray(p.logic.blocks)||!Array.isArray(p.logic.wires))throw Error('Invalid studio project');
 validateUI(p.display);
 if(p.i2c!==undefined){if(!p.i2c||!p.i2c.bus||!Array.isArray(p.i2c.devices))throw Error('Invalid I2C configuration');validateI2c(p.board,p.i2c.bus,p.i2c.devices,p.logic);}
}
export function generateCombined(logic:Project,display:UIProject,hardware?:{board:BoardId;i2c:NonNullable<StudioProject['i2c']>}):string{
 const bus=hardware?i2cFirmware(hardware.board,hardware.i2c,logic):undefined;
 const ui=generateLVGL(display);
 const updates:string[]=[];
 const uiInputs:Record<string,string>=Object.create(null);
 for(const b of logic.blocks){if(b.kind!=='uiBool'&&b.kind!=='uiNumber')continue;const w=display.screens.flatMap(s=>s.widgets).find(w=>w.id===b.widget);if(!w||w.signal||(b.kind==='uiBool'?w.kind!=='switch':w.kind!=='slider'))throw Error('Invalid UI input widget: '+b.id);uiInputs[b.id]=b.kind==='uiBool'?'lv_obj_has_state('+w.id+', LV_STATE_CHECKED)':'lv_slider_get_value('+w.id+')';}
 for(const s of display.screens)for(const w of s.widgets){
  if(!w.signal)continue;
  const b=logic.blocks.find(b=>b.id===w.signal);
  if(!b||!outputType(b.kind))throw Error('Invalid signal binding: '+w.id);
  const v='v_'+b.id;
  if(w.kind==='label')updates.push('  lv_label_set_text_fmt('+w.id+', "%.2f", (double)'+v+');');
  else if(w.kind==='bar'||w.kind==='arc'||w.kind==='slider'||w.kind==='chart'){
   if(outputType(b.kind)!=='number')throw Error('Numeric signal required: '+w.id);
   const value='(int)constrain((double)'+v+', 0.0, 100.0)';
   if(w.kind==='chart')updates.push('  lv_chart_set_next_value('+w.id+', series_'+w.id+', '+value+');');
   else updates.push('  lv_'+w.kind+'_set_value('+w.id+', '+value+(w.kind==='arc'?'':', LV_ANIM_OFF')+');');
  }else throw Error('Unsupported signal binding: '+w.id);
 }
 return generate(logic,{uiInputs,includes:['#include <lvgl.h>',...(bus?.includes??[])],globals:[...(bus?.globals??[]),ui,'// Supply this function in your board-specific display driver.','extern void board_display_init();','static uint32_t ui_last = 0;', 'static uint32_t ui_refresh = 0;'],setup:[...(bus?.setup??[]),'  lv_init();','  board_display_init();','  ui_init();','  ui_last = millis();'],loop:['  const uint32_t ui_now = millis();','  lv_tick_inc(ui_now - ui_last);','  ui_last = ui_now;','  if ((uint32_t)(ui_now - ui_refresh) >= 100) {','    ui_refresh = ui_now;',...updates.map(line=>'  '+line),'  }','  lv_timer_handler();','  delay(5);']});
}
