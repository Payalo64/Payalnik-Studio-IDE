// Experimental LCDWiki E32R40T, landscape. Verify touch calibration on hardware.
#include <Arduino.h>
#include <TFT_eSPI.h>
#include <lvgl.h>
#include <Preferences.h>
static TFT_eSPI tft;
alignas(4) static uint16_t pixels[480 * 20];
static void flush_display(lv_display_t *d, const lv_area_t *a, uint8_t *p) {
  tft.startWrite();
  tft.setAddrWindow(a->x1,a->y1,a->x2-a->x1+1,a->y2-a->y1+1);
  tft.pushPixels(reinterpret_cast<uint16_t *>(p), (a->x2-a->x1+1)*(a->y2-a->y1+1));
  tft.endWrite();
  lv_display_flush_ready(d);
}
static void read_touch(lv_indev_t *, lv_indev_data_t *data) {
  uint16_t x=0,y=0;
  if(tft.getTouch(&x,&y,600)) {
    data->point.x=constrain((int)x,0,479);
    data->point.y=constrain((int)y,0,319);
    data->state=LV_INDEV_STATE_PRESSED;
  } else data->state=LV_INDEV_STATE_RELEASED;
}
void board_display_init() {
  pinMode(33,OUTPUT);digitalWrite(33,HIGH);
  pinMode(27,OUTPUT);digitalWrite(27,LOW);
  tft.init();tft.setRotation(1);tft.setSwapBytes(true);
  tft.fillScreen(TFT_BLACK);
  // First boot calibrates touch. Parameters persist in NVS.
  Preferences prefs;
  uint16_t calibration[5]={0};
  bool loaded=false;
  if(prefs.begin("studio-touch",false)) {
    loaded=prefs.getBytesLength("landscape")==sizeof(calibration);
    if(loaded) loaded=prefs.getBytes("landscape",calibration,sizeof(calibration))==sizeof(calibration);
    if(!loaded) {
      digitalWrite(27,HIGH);
      tft.calibrateTouch(calibration,TFT_MAGENTA,TFT_BLACK,15);
      prefs.putBytes("landscape",calibration,sizeof(calibration));
    }
    prefs.end();
  } else {
    digitalWrite(27,HIGH);
    tft.calibrateTouch(calibration,TFT_MAGENTA,TFT_BLACK,15);
  }
  tft.setTouch(calibration);
  auto *d=lv_display_create(480,320);
  lv_display_set_color_format(d,LV_COLOR_FORMAT_RGB565);
  lv_display_set_buffers(d,pixels,nullptr,sizeof(pixels),LV_DISPLAY_RENDER_MODE_PARTIAL);
  lv_display_set_flush_cb(d,flush_display);
  auto *touch=lv_indev_create();
  lv_indev_set_type(touch,LV_INDEV_TYPE_POINTER);
  lv_indev_set_display(touch,d);
  lv_indev_set_read_cb(touch,read_touch);
  digitalWrite(27,HIGH);
}
