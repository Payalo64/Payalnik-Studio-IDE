// LCDWiki ESP32-32E display boards (E32R24P, E32R28T, E32R28T-1, E32R32P, E32R35T, E32R40T): LVGL in
// landscape on TFT_eSPI with XPT2046 resistive touch. The board's panel driver, size, backlight and
// touch wiring come from build flags (src-tauri/firmware/display_boards.txt); colour options from the
// sketch. Touch is calibrated on first boot (three crosses) and kept in NVS; touching the screen while
// the board starts repeats the calibration.
#include <Arduino.h>
#include <TFT_eSPI.h>
#include <lvgl.h>
#include <Preferences.h>

#define STUDIO_W (TFT_WIDTH > TFT_HEIGHT ? TFT_WIDTH : TFT_HEIGHT)
#define STUDIO_H (TFT_WIDTH > TFT_HEIGHT ? TFT_HEIGHT : TFT_WIDTH)
#define STUDIO_AUDIO_EN 4      // amplifier enable, active low: kept off so the speaker stays silent
#define STUDIO_TOUCH_Z 400     // XPT2046 pressure threshold

// Defined by the generated sketch: -1 keeps the panel driver's default, 0/1 forces colour inversion;
// true swaps red and blue for panels wired BGR.
extern const int studio_display_invert;
extern const bool studio_display_bgr;

static TFT_eSPI tft;
alignas(4) static uint16_t pixels[STUDIO_W * 20];

static void flush_display(lv_display_t *d, const lv_area_t *a, uint8_t *p) {
  const uint32_t w = a->x2 - a->x1 + 1, h = a->y2 - a->y1 + 1;
  uint16_t *px = reinterpret_cast<uint16_t *>(p);
  if (studio_display_bgr)
    for (uint32_t i = 0; i < w * h; i++) {
      const uint16_t c = px[i];
      px[i] = (uint16_t)(((c & 0x001F) << 11) | (c & 0x07E0) | (c >> 11));
    }
  tft.startWrite();
  tft.setAddrWindow(a->x1, a->y1, w, h);
  tft.pushPixels(px, w * h);
  tft.endWrite();
  lv_display_flush_ready(d);
}

#ifdef STUDIO_TOUCH_SHARED
// Touch controller on the panel's SPI bus: TFT_eSPI drives it (TOUCH_CS).
static void touch_begin() {}
static bool touch_raw(uint16_t &x, uint16_t &y) {
  if (tft.getTouchRawZ() < STUDIO_TOUCH_Z) return false;
  uint32_t sx = 0, sy = 0;
  for (int i = 0; i < 4; i++) {
    uint16_t rx, ry;
    tft.getTouchRaw(&rx, &ry);
    sx += rx; sy += ry;
  }
  if (tft.getTouchRawZ() < STUDIO_TOUCH_Z) return false;
  x = sx / 4; y = sy / 4;
  return true;
}
#else
// Touch controller on its own pins (2.4–2.8″ boards): bit-banged SPI, so it never competes with the
// panel (HSPI) or the microSD card and SPI modules (VSPI) for a bus.
static uint16_t xpt_read(uint8_t command) {
  for (int i = 7; i >= 0; i--) {
    digitalWrite(STUDIO_TOUCH_MOSI, (command >> i) & 1);
    digitalWrite(STUDIO_TOUCH_SCK, HIGH); delayMicroseconds(1);
    digitalWrite(STUDIO_TOUCH_SCK, LOW); delayMicroseconds(1);
  }
  uint16_t r = 0;
  for (int i = 0; i < 16; i++) {
    digitalWrite(STUDIO_TOUCH_SCK, HIGH); delayMicroseconds(1);
    r = (r << 1) | (digitalRead(STUDIO_TOUCH_MISO) ? 1 : 0);
    digitalWrite(STUDIO_TOUCH_SCK, LOW); delayMicroseconds(1);
  }
  return (r >> 3) & 0x0FFF;  // busy bit, 12 data bits, 3 padding bits
}
static void touch_begin() {
  pinMode(STUDIO_TOUCH_SCK, OUTPUT); digitalWrite(STUDIO_TOUCH_SCK, LOW);
  pinMode(STUDIO_TOUCH_MOSI, OUTPUT); digitalWrite(STUDIO_TOUCH_MOSI, LOW);
  pinMode(STUDIO_TOUCH_MISO, INPUT);
}
static bool touch_raw(uint16_t &x, uint16_t &y) {
  digitalWrite(STUDIO_TOUCH_CS, LOW);
  const int z = 4095 + xpt_read(0xB1) - xpt_read(0xC1);
  bool pressed = z >= STUDIO_TOUCH_Z;
  if (pressed) {
    xpt_read(0xD1);  // first conversion after the pressure reads settles the plates
    uint32_t sx = 0, sy = 0;
    for (int i = 0; i < 4; i++) { sx += xpt_read(0xD1); sy += xpt_read(0x91); }
    x = sx / 4; y = sy / 4;
    pressed = 4095 + xpt_read(0xB1) - xpt_read(0xC0) >= STUDIO_TOUCH_Z;  // last command powers down
  } else xpt_read(0xD0);
  digitalWrite(STUDIO_TOUCH_CS, HIGH);
  return pressed;
}
#endif

// Calibration: raw touch at three crosses (top-left, top-right, bottom-left) gives the axis swap and a
// linear map for each screen axis. cal = {swap, raw at x0, raw at x1, raw at y0, raw at y1}.
static int32_t cal[5];
static const int16_t CX0 = 20, CY0 = 20, CX1 = STUDIO_W - 21, CY1 = STUDIO_H - 21;

static void wait_release() {
  uint32_t since = millis();
  while (millis() - since < 300) {
    uint16_t x, y;
    if (touch_raw(x, y)) since = millis();
    delay(10);
  }
}
static void sample_cross(int16_t cx, int16_t cy, uint16_t &rx, uint16_t &ry) {
  tft.fillScreen(TFT_BLACK);
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.setTextSize(2);
  tft.setTextDatum(MC_DATUM);
  tft.drawString("Touch the cross", STUDIO_W / 2, STUDIO_H / 2);
  tft.drawFastHLine(cx - 10, cy, 21, TFT_MAGENTA);
  tft.drawFastVLine(cx, cy - 10, 21, TFT_MAGENTA);
  wait_release();
  uint32_t sx = 0, sy = 0;
  int n = 0;
  while (n < 16) {
    uint16_t x, y;
    if (touch_raw(x, y)) { sx += x; sy += y; n++; }
    else { sx = sy = 0; n = 0; }
    delay(10);
  }
  rx = sx / n; ry = sy / n;
  wait_release();
}
static bool calibrate() {
  uint16_t rx[3], ry[3];
  sample_cross(CX0, CY0, rx[0], ry[0]);
  sample_cross(CX1, CY0, rx[1], ry[1]);
  sample_cross(CX0, CY1, rx[2], ry[2]);
  const bool swap = abs((int)rx[1] - (int)rx[0]) < abs((int)ry[1] - (int)ry[0]);
  cal[0] = swap;
  cal[1] = swap ? ry[0] : rx[0]; cal[2] = swap ? ry[1] : rx[1];
  cal[3] = swap ? rx[0] : ry[0]; cal[4] = swap ? rx[2] : ry[2];
  return abs(cal[2] - cal[1]) > 200 && abs(cal[4] - cal[3]) > 200;
}
static bool calibration_valid() {
  return (cal[0] == 0 || cal[0] == 1) && abs(cal[2] - cal[1]) > 200 && abs(cal[4] - cal[3]) > 200;
}

static void read_touch(lv_indev_t *, lv_indev_data_t *data) {
  uint16_t rx, ry;
  if (touch_raw(rx, ry)) {
    const int32_t a = cal[0] ? ry : rx, b = cal[0] ? rx : ry;
    const int32_t x = CX0 + (a - cal[1]) * (CX1 - CX0) / (cal[2] - cal[1]);
    const int32_t y = CY0 + (b - cal[3]) * (CY1 - CY0) / (cal[4] - cal[3]);
    data->point.x = constrain(x, 0, STUDIO_W - 1);
    data->point.y = constrain(y, 0, STUDIO_H - 1);
    data->state = LV_INDEV_STATE_PRESSED;
  } else data->state = LV_INDEV_STATE_RELEASED;
}

void board_display_init() {
  pinMode(STUDIO_AUDIO_EN, OUTPUT); digitalWrite(STUDIO_AUDIO_EN, HIGH);
  pinMode(STUDIO_BL, OUTPUT); digitalWrite(STUDIO_BL, LOW);
  pinMode(STUDIO_TOUCH_CS, OUTPUT); digitalWrite(STUDIO_TOUCH_CS, HIGH);
  touch_begin();
  tft.init();
  tft.setRotation(1);
  if (studio_display_invert >= 0) tft.invertDisplay(studio_display_invert != 0);
  tft.setSwapBytes(true);
  tft.fillScreen(TFT_BLACK);
  digitalWrite(STUDIO_BL, HIGH);

  uint16_t x, y;
  const bool recalibrate = touch_raw(x, y);
  Preferences prefs;
  if (prefs.begin("studio-touch", false)) {
    bool loaded = !recalibrate && prefs.getBytesLength("cal3") == sizeof(cal) && prefs.getBytes("cal3", cal, sizeof(cal)) == sizeof(cal) && calibration_valid();
    if (!loaded) {
      if (recalibrate) wait_release();
      while (!calibrate()) {}
      prefs.putBytes("cal3", cal, sizeof(cal));
    }
    prefs.end();
  } else {
    while (!calibrate()) {}
  }
  tft.fillScreen(TFT_BLACK);

  auto *d = lv_display_create(STUDIO_W, STUDIO_H);
  lv_display_set_color_format(d, LV_COLOR_FORMAT_RGB565);
  lv_display_set_buffers(d, pixels, nullptr, sizeof(pixels), LV_DISPLAY_RENDER_MODE_PARTIAL);
  lv_display_set_flush_cb(d, flush_display);
  auto *touch = lv_indev_create();
  lv_indev_set_type(touch, LV_INDEV_TYPE_POINTER);
  lv_indev_set_display(touch, d);
  lv_indev_set_read_cb(touch, read_touch);
}
