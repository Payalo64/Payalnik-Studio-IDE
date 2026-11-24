import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs';
const root='build/firmware-smoke';
mkdirSync(root+'/src',{recursive:true});
copyFileSync('src-tauri/firmware/lcdwiki_platformio.ini',root+'/platformio.ini');
copyFileSync('src-tauri/firmware/lcdwiki_display.cpp',root+'/src/display.cpp');
writeFileSync(root+'/src/main.cpp',`#include <Arduino.h>
#include <lvgl.h>
extern void board_display_init();
static uint32_t last;
void setup(){lv_init();board_display_init();auto *screen=lv_obj_create(NULL);auto *label=lv_label_create(screen);lv_label_set_text(label,"Studio smoke test");lv_obj_center(label);lv_screen_load(screen);last=millis();}
void loop(){uint32_t now=millis();lv_tick_inc(now-last);last=now;lv_timer_handler();delay(5);}
`);
