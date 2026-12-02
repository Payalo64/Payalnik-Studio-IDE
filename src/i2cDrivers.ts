import type {I2cDevice} from './i2cBus';
import {i2cCatalog} from './i2cCatalog';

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

/** Driver objects and their begin() calls; instance i is studio_i2c_<i>. */
export function i2cDrivers(devices:I2cDevice[]){
 const includes=new Set<string>(),runtime=new Set<string>(),globals:string[]=[],setup:string[]=[];
 devices.forEach((d,i)=>{
  if(!d.model)return;
  const n='studio_i2c_'+i,a='0x'+d.address.toString(16);
  let decl:string,begin:string;
  switch(d.model){
   case 'BME280':decl='Adafruit_BME280 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'BMP280':decl='Adafruit_BMP280 '+n+'(&Wire)';begin=n+'.begin('+a+')';break;
   case 'AHT20':decl='Adafruit_AHTX0 '+n;begin=n+'.begin(&Wire)';break;
   case 'BH1750':decl='StudioBH1750 '+n;begin=n+'.begin('+a+')';runtime.add(RT_BH1750);break;
   case 'INA219':decl='Adafruit_INA219 '+n+'('+a+')';begin=n+'.begin(&Wire)';break;
   case 'ADS1115':decl='Adafruit_ADS1115 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'MPU6050':decl='Adafruit_MPU6050 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'PCF8574':decl='StudioPCF8574 '+n;begin=n+'.begin('+a+')';runtime.add(RT_PCF8574);break;
   case 'DS3231':decl='RTC_DS3231 '+n;begin=n+'.begin(&Wire)';break;
   default:throw Error('Unsupported I2C model');
  }
  const header=i2cCatalog[d.model].header;
  if(header)includes.add('#include <'+header+'>');
  globals.push('static '+decl+';','static bool '+n+'_ready = false;');setup.push('  '+n+'_ready = '+begin+';');
 });
 return {includes:[...includes],globals:[...runtime,...globals],setup};
}
