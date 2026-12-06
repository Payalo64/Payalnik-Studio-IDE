import type {DisplayGeometry} from './i2cCatalog';
import type {ScreenText} from './displayText';

/**
 * Colour SPI displays driven by Adafruit GFX: ILI9341 and ST7789 240×320, ST7796S 320×480 and GC9A01
 * 240×240 (round). Text
 * uses the GFX built-in 5×7 font at size 2, i.e. 12×16 pixel cells, so a field is addressed in
 * the same row/column grid as the LCD and OLED text displays.
 */
export type TftModel='ILI9341'|'GC9A01'|'ST7789'|'ST7796S';
export type TftDisplay={id:string;model:TftModel;pins:{cs:number;dc:number;rst:number};rotation:0|1|2|3};
export const TFT_CELL={w:12,h:16};
export const TFT_LIMIT=2;
/** init: the call that starts the panel (ST77xx panels take their size). */
export const tftModels:Record<TftModel,{label:string;w:number;h:number;round:boolean;header:string;cls:string;init:string}>={
 ILI9341:{label:'ILI9341 2.4–3.2″ 320×240',w:240,h:320,round:false,header:'Adafruit_ILI9341.h',cls:'Adafruit_ILI9341',init:'begin()'},
 GC9A01:{label:'GC9A01 1.28″ 240×240 кругл.',w:240,h:240,round:true,header:'Adafruit_GC9A01A.h',cls:'Adafruit_GC9A01A',init:'begin()'},
 ST7789:{label:'ST7789 2.0–2.8″ 320×240',w:240,h:320,round:false,header:'Adafruit_ST7789.h',cls:'Adafruit_ST7789',init:'init(240, 320)'},
 ST7796S:{label:'ST7796S 3.5–4.0″ 480×320',w:320,h:480,round:false,header:'Adafruit_ST7796S.h',cls:'Adafruit_ST7796S',init:'init(320, 480)'},
};
export const isTftModel=(m:unknown):m is TftModel=>typeof m==='string'&&Object.hasOwn(tftModels,m);
/** Pixel size after rotation (rotations 1 and 3 swap width and height). */
export function tftSize(d:Pick<TftDisplay,'model'|'rotation'>):{w:number;h:number}{
 const m=tftModels[d.model];
 return d.rotation%2?{w:m.h,h:m.w}:{w:m.w,h:m.h};
}
export function tftGeometry(d:Pick<TftDisplay,'model'|'rotation'>):DisplayGeometry&{kind:'tft'}{
 const s=tftSize(d);
 return {kind:'tft',cols:Math.floor(s.w/TFT_CELL.w),rows:Math.floor(s.h/TFT_CELL.h)};
}
export const DEFAULT_TEXT_COLOR='#ffffff';
/** '#rrggbb' → RGB565 as used by GFX setTextColor. */
export function rgb565(hex:string):number{
 const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
 return (r&0xf8)<<8|(g&0xfc)<<3|b>>3;
}
const PIN_ROLES=['cs','dc','rst'] as const;
export const tftPins=(d:TftDisplay)=>PIN_ROLES.map(role=>({role,pin:d.pins[role]}));

/** Board-independent checks of the display list. */
export function validateTftDisplays(list:unknown):TftDisplay[]{
 if(list===undefined)return [];
 if(!Array.isArray(list)||list.length>TFT_LIMIT)throw Error('Invalid display list');
 const ids=new Set<string>(),pins=new Set<number>();
 for(const d of list as TftDisplay[]){
  if(!d||typeof d.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(d.id)||ids.has(d.id)||!isTftModel(d.model)||![0,1,2,3].includes(d.rotation)||!d.pins)throw Error('Invalid display: '+String(d?.id));
  for(const {pin} of tftPins(d)){if(!Number.isInteger(pin)||pin<0||pin>69||pins.has(pin))throw Error('Invalid or duplicate GPIO: '+pin);pins.add(pin);}
  ids.add(d.id);
 }
 return list as TftDisplay[];
}

/** Includes, objects and setup for the displays; instance i is studio_tft_<i>. */
export function tftFirmware(list:TftDisplay[]){
 if(!list.length)return {includes:[],globals:[],setup:[]};
 const includes=['#include <Adafruit_GFX.h>',...new Set(list.map(d=>'#include <'+tftModels[d.model].header+'>'))];
 // Casts keep GPIO 0 from reading as a null SPIClass* (the (SPIClass*, dc, cs, rst) constructor).
 const globals=list.map((d,i)=>'static '+tftModels[d.model].cls+' studio_tft_'+i+'((int16_t)'+d.pins.cs+', (int16_t)'+d.pins.dc+', (int16_t)'+d.pins.rst+');');
 globals.push('static void studio_tft_text(Adafruit_GFX &d, uint8_t col, uint8_t row, const char *s, uint16_t fg) { d.setTextColor(fg, 0x0000); d.setCursor(col * '+TFT_CELL.w+', row * '+TFT_CELL.h+'); d.print(s); }');
 const setup=list.flatMap((d,i)=>{const n='studio_tft_'+i;return ['  '+n+'.'+tftModels[d.model].init+';','  '+n+'.setRotation('+d.rotation+');','  '+n+'.fillScreen(0x0000);','  '+n+'.setTextSize(2);','  '+n+'.setTextWrap(false);'];});
 return {includes,globals,setup};
}
/** Statement printing one formatted field (`line`) on display i. */
export const tftPrint=(i:number,t:ScreenText)=>'studio_tft_text(studio_tft_'+i+', '+t.col+', '+t.row+', line, 0x'+rgb565(t.color??DEFAULT_TEXT_COLOR).toString(16).padStart(4,'0').toUpperCase()+');';
