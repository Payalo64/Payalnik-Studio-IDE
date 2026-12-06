import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {sensorDependencies,addLibDeps}=require('./sensor-deps.cjs');
const {displayBoards,displayIni}=require('./display-boards.cjs');
// LCDWiki display build (FBD + LVGL) combined with sensor libraries: the same platformio.ini, display
// driver and lib_deps injection the desktop app uses. Usage: node scripts/firmware-smoke.mjs <board id>
const id=process.argv[2]??'lcdwiki-e32r40t';
if(!displayBoards.some(b=>b.id===id))throw Error('Not an LCDWiki display board: '+id);
const root='build/firmware-smoke';
mkdirSync(root+'/src',{recursive:true});
copyFileSync('src-tauri/firmware/lcdwiki_display.cpp',root+'/src/display.cpp');
// GPIO 35 is a free input on every board of the family; sensors only need a pin that compiles.
const main=`#include <Arduino.h>
#include <lvgl.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>
extern void board_display_init();
extern const int studio_display_invert = -1;
extern const bool studio_display_bgr = false;
static DHT dht(35,DHT22);
static OneWire wire(35);
static DallasTemperature dallas(&wire);
static uint32_t last,sample;
static lv_obj_t *label;
void setup(){lv_init();board_display_init();dht.begin();dallas.begin();dallas.setWaitForConversion(false);auto *screen=lv_obj_create(NULL);label=lv_label_create(screen);lv_label_set_text(label,"Studio smoke test");lv_obj_center(label);lv_screen_load(screen);last=sample=millis();}
void loop(){uint32_t now=millis();lv_tick_inc(now-last);last=now;
 if((uint32_t)(now-sample)>=2000){sample=now;dallas.requestTemperatures();lv_label_set_text_fmt(label,"%.1f C  %.1f %%  %.1f C",(double)dht.readTemperature(),(double)dht.readHumidity(),(double)dallas.getTempCByIndex(0));}
 lv_timer_handler();delay(5);}
`;
const deps=sensorDependencies(main,['espressif32','esp32dev']);
if(deps.length!==4)throw Error('Firmware smoke must resolve DHT and DallasTemperature libraries');
writeFileSync(root+'/src/main.cpp',main);
writeFileSync(root+'/platformio.ini',addLibDeps(displayIni(id),deps));
console.log('LCDWiki firmware smoke',id,'with',deps.length,'sensor libraries',root);
