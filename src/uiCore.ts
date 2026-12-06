export const widgetKinds=['label','button','switch','slider','bar','arc','chart'] as const;
export type WidgetKind=typeof widgetKinds[number];
export type Widget={id:string;kind:WidgetKind;x:number;y:number;w:number;h:number;text:string;value:number;color:string; signal?:string; navigateTo?:string;
 /** A project variable: shown by a label / bar / arc / chart, written by a switch / slider (combined.ts). */ variable?:string};
export type Screen={id:string;name:string;widgets:Widget[]};
/** Panel colour options for the board: invert unset keeps the driver default; bgr swaps red and blue. */
export type PanelOptions={invert?:boolean;bgr?:boolean};
export type UIProject={version:1;width:number;height:number;screens:Screen[];panel?:PanelOptions};
export const newId=()=> 'u'+crypto.randomUUID().replaceAll('-','');
export const newScreen=():Screen=>({id:newId(),name:'Screen',widgets:[]});
export const newUI=():UIProject=>({version:1,width:480,height:320,screens:[newScreen()]});
/** UI ids become C++ identifiers: reject C/C++ keywords and names the generators reserve (ui_init, ui_last, uint32_t, …). */
export function isReservedUiId(v:string){return v.startsWith('ui_')||/^uint(8|16|32|64|ptr|max)?_t$/.test(v)||['union','unsigned','using','uint'].includes(v);}
export function validateUI(p: UIProject){
 if(!p||p.version!==1||![p.width,p.height].every(v=>Number.isInteger(v)&&v>=64&&v<=2048)||!Array.isArray(p.screens)||!p.screens.length||p.screens.length>32)throw Error('Invalid UI project');
 if(p.panel!==undefined&&(typeof p.panel!=='object'||p.panel===null||Array.isArray(p.panel)||Object.keys(p.panel).some(k=>k!=='invert'&&k!=='bgr')||![p.panel.invert,p.panel.bgr].every(v=>v===undefined||typeof v==='boolean')))throw Error('Invalid UI project');
 const ids=new Set<string>();
 function id(v:string){if(typeof v!=='string'||!/^u[a-zA-Z0-9_]+$/.test(v)||isReservedUiId(v)||ids.has(v))throw Error('Invalid or duplicate ID: '+String(v).slice(0,40));ids.add(v);}
 for(const s of p.screens){
  id(s.id);if(typeof s.name!=='string'||!Array.isArray(s.widgets)||s.widgets.length>256)throw Error('Invalid screen');
  for(const w of s.widgets){
   if(w.variable!==undefined&&(typeof w.variable!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(w.variable)||w.signal!==undefined))throw Error('Invalid widget variable: '+w.id);
   id(w.id);if(!widgetKinds.includes(w.kind)||typeof w.text!=='string'||w.text.length>1024||!/^#[0-9a-fA-F]{6}$/.test(w.color)||!Number.isInteger(w.value)||w.value<0||w.value>100||![w.x,w.y,w.w,w.h].every(Number.isInteger)||w.x<0||w.y<0||w.w<8||w.h<8||w.x+w.w>p.width||w.y+w.h>p.height)throw Error('Invalid widget: '+w.id);
  }
 }
}
function literal(s:string){return '"'+Array.from(new TextEncoder().encode(s)).map(b=>'\\'+b.toString(8).padStart(3,'0')).join('')+'"';}
export function generateLVGL(p:UIProject):string{
 validateUI(p);
 const lines=['// LVGL 9.x — call ui_init() after display initialization','#include <lvgl.h>',''];
 for(const s of p.screens){lines.push('static lv_obj_t *'+s.id+';');for(const w of s.widgets){lines.push('static lv_obj_t *'+w.id+';');if(w.kind==='chart')lines.push('static lv_chart_series_t *series_'+w.id+';');}}
 for(const s of p.screens)for(const w of s.widgets)if(w.navigateTo){if(w.kind!=='button'||!p.screens.some(q=>q.id===w.navigateTo))throw Error('Invalid navigation target');lines.push('static void nav_'+w.id+'(lv_event_t *) { lv_screen_load('+w.navigateTo+'); }');}
 lines.push('void ui_init() {');
 for(const s of p.screens){
  lines.push('  '+s.id+' = lv_obj_create(NULL);');
  for(const w of s.widgets){
   const id=w.id;const parent=s.id;
   lines.push('  '+id+' = lv_'+w.kind+'_create('+parent+');','  lv_obj_set_pos('+id+', '+w.x+', '+w.y+');','  lv_obj_set_size('+id+', '+w.w+', '+w.h+');');
   const color='lv_color_hex(0x'+w.color.slice(1)+')';
   if(w.kind==='label')lines.push('  lv_label_set_text('+id+', '+literal(w.text)+');','  lv_obj_set_style_text_color('+id+', '+color+', 0);');
   if(w.kind==='button')lines.push('  lv_obj_set_style_bg_color('+id+', '+color+', 0);','  lv_obj_t *label_'+id+' = lv_label_create('+id+');','  lv_label_set_text(label_'+id+', '+literal(w.text)+');','  lv_obj_center(label_'+id+');');
   if(w.kind==='switch'&&w.value>=50)lines.push('  lv_obj_add_state('+id+', LV_STATE_CHECKED);');
   if(w.kind==='slider'||w.kind==='bar'||w.kind==='arc'){
    lines.push('  lv_'+w.kind+'_set_range('+id+', 0, 100);','  lv_'+w.kind+'_set_value('+id+', '+w.value+(w.kind==='arc'?'':', LV_ANIM_OFF')+');');
   }
   if(w.kind==='chart')lines.push('  lv_chart_set_type('+id+', LV_CHART_TYPE_LINE);','  lv_chart_set_point_count('+id+', 10);','  series_'+id+' = lv_chart_add_series('+id+', '+color+', LV_CHART_AXIS_PRIMARY_Y);','  for (int i=0;i<10;++i) lv_chart_set_next_value('+id+', series_'+id+', '+w.value+');');
   if(w.navigateTo)lines.push('  lv_obj_add_event_cb('+id+', nav_'+id+', LV_EVENT_CLICKED, NULL);');
  }
 }
 lines.push('  lv_screen_load('+p.screens[0].id+');','}','');
 return lines.join('\n');
}
