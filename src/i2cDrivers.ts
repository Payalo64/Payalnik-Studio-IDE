import type {I2cDevice} from './i2cBus';
import {i2cCatalog} from './i2cCatalog';
import {FONT5X7} from './font5x7';

/** BH1750 needs no library: power on, continuous high-resolution mode, 2-byte reads (lx = raw / 1.2). */
export const RT_BH1750=`struct StudioBH1750 {
  uint8_t a;
  bool cmd(uint8_t c) { Wire.beginTransmission(a); Wire.write(c); return Wire.endTransmission() == 0; }
  bool begin(uint8_t address) { a = address; return cmd(0x01) && cmd(0x10); }
  double read() { if (Wire.requestFrom((int)a, 2) != 2) return NAN; uint16_t v = (uint16_t)Wire.read() << 8; v |= (uint16_t)Wire.read(); return v / 1.2; }
};`;

/** PCF8574/PCF8574A: one byte out (1 = released, readable through the weak pull-up), one byte in. */
export const RT_PCF8574=`struct StudioPCF8574 {
  uint8_t a;
  bool write(uint8_t v) { Wire.beginTransmission(a); Wire.write(v); return Wire.endTransmission() == 0; }
  bool begin(uint8_t address) { a = address; return write(0xFF); }
  double read() { if (Wire.requestFrom((int)a, 1) != 1) return NAN; return (double)Wire.read(); }
};`;

/** HD44780 in 4-bit mode behind a PCF8574 backpack: P0 RS, P1 RW, P2 EN, P3 backlight, P4–P7 D4–D7. */
export const RT_LCD=`struct StudioLCD {
  uint8_t a; bool ok;
  void raw(uint8_t v) { Wire.beginTransmission(a); Wire.write(v | 0x08); ok = Wire.endTransmission() == 0; }
  void nib(uint8_t v, uint8_t rs) { uint8_t b = (v & 0xF0) | rs; raw(b | 0x04); delayMicroseconds(1); raw(b); delayMicroseconds(50); }
  void send(uint8_t v, uint8_t rs) { nib(v & 0xF0, rs); nib((uint8_t)(v << 4), rs); }
  bool begin(uint8_t address) {
    a = address; delay(50); raw(0); if (!ok) return false;
    nib(0x30, 0); delayMicroseconds(4500); nib(0x30, 0); delayMicroseconds(4500); nib(0x30, 0); delayMicroseconds(150); nib(0x20, 0);
    send(0x28, 0); send(0x0C, 0); send(0x01, 0); delay(2); send(0x06, 0);
    return ok;
  }
  void print(uint8_t col, uint8_t row, const char *s) {
    static const uint8_t off[4] = {0x00, 0x40, 0x14, 0x54};
    send(0x80 | (off[row & 3] + col), 0);
    while (*s) send((uint8_t)*s++, 1);
  }
};`;
/** SSD1306 128×64 in page mode, text on a 21×8 grid of 6×8 cells (5×7 glyph + 1 blank column). */
export const RT_OLED=`static const uint8_t STUDIO_FONT[] PROGMEM = {${FONT5X7.join(',')}};
struct StudioOLED {
  uint8_t a; bool ok;
  void cmds(const uint8_t *c, uint8_t n) { Wire.beginTransmission(a); Wire.write(0x00); for (uint8_t i = 0; i < n; i++) Wire.write(c[i]); ok = Wire.endTransmission() == 0; }
  void at(uint8_t x, uint8_t page) { const uint8_t c[3] = {(uint8_t)(0xB0 | page), (uint8_t)(x & 0x0F), (uint8_t)(0x10 | (x >> 4))}; cmds(c, 3); }
  bool begin(uint8_t address) {
    a = address;
    static const uint8_t init[] = {0xAE, 0xD5, 0x80, 0xA8, 0x3F, 0xD3, 0x00, 0x40, 0x8D, 0x14, 0x20, 0x02, 0xA1, 0xC8, 0xDA, 0x12, 0x81, 0xCF, 0xD9, 0xF1, 0xDB, 0x40, 0xA4, 0xA6, 0xAF};
    cmds(init, sizeof init); if (!ok) return false;
    for (uint8_t p = 0; p < 8; p++) { at(0, p); for (uint8_t k = 0; k < 8; k++) { Wire.beginTransmission(a); Wire.write(0x40); for (uint8_t i = 0; i < 16; i++) Wire.write(0); Wire.endTransmission(); } }
    return ok;
  }
  void print(uint8_t col, uint8_t row, const char *s) {
    at(col * 6, row);
    while (*s) {
      uint8_t ch = (uint8_t)*s++; if (ch < 32 || ch > 126) ch = '?';
      Wire.beginTransmission(a); Wire.write(0x40);
      for (uint8_t i = 0; i < 5; i++) Wire.write(pgm_read_byte(&STUDIO_FONT[(ch - 32) * 5 + i]));
      Wire.write(0); Wire.endTransmission();
    }
  }
};`;

/** Driver objects and their begin() calls; instance i is studio_i2c_<i>. */
export function i2cDrivers(devices:I2cDevice[]){
 const includes=new Set<string>(),runtime=new Set<string>(),globals:string[]=[],setup:string[]=[];
 devices.forEach((d,i)=>{
  if(!d.model)return;
  const n='studio_i2c_'+i,a='0x'+d.address.toString(16);
  let decl:string,begin:string;const after:string[]=[];
  switch(d.model){
   case 'BME280':decl='Adafruit_BME280 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'BMP280':decl='Adafruit_BMP280 '+n+'(&Wire)';begin=n+'.begin('+a+')';break;
   case 'AHT20':decl='Adafruit_AHTX0 '+n;begin=n+'.begin(&Wire)';break;
   case 'BH1750':decl='StudioBH1750 '+n;begin=n+'.begin('+a+')';runtime.add(RT_BH1750);break;
   case 'INA219':decl='Adafruit_INA219 '+n+'('+a+')';begin=n+'.begin(&Wire)';break;
   case 'ADS1115':decl='Adafruit_ADS1115 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'MPU6050':decl='Adafruit_MPU6050 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'PCF8574':decl='StudioPCF8574 '+n;begin=n+'.begin('+a+')';runtime.add(RT_PCF8574);break;
   case 'LCD1602':case 'LCD2004':decl='StudioLCD '+n;begin=n+'.begin('+a+')';runtime.add(RT_LCD);break;
   case 'SSD1306':decl='StudioOLED '+n;begin=n+'.begin('+a+')';runtime.add(RT_OLED);break;
   case 'DS3231':decl='RTC_DS3231 '+n;begin=n+'.begin(&Wire)';break;
   // A DS1307 stops its clock after a battery loss (CH bit); start it at the build time.
   case 'DS1307':decl='RTC_DS1307 '+n;begin=n+'.begin(&Wire)';after.push('  if ('+n+'_ready && !'+n+'.isrunning()) '+n+'.adjust(DateTime(F(__DATE__), F(__TIME__)));');break;
   default:throw Error('Unsupported I2C model');
  }
  const header=i2cCatalog[d.model].header;
  if(header)includes.add('#include <'+header+'>');
  globals.push('static '+decl+';','static bool '+n+'_ready = false;');setup.push('  '+n+'_ready = '+begin+';',...after);
 });
 return {includes:[...includes],globals:[...runtime,...globals],setup};
}
