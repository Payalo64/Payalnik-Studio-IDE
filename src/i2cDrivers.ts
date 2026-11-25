import type {I2cDevice} from './i2cBus';
export function i2cDrivers(devices:I2cDevice[]){
 const includes=new Set<string>(),globals:string[]=[],setup:string[]=[];
 devices.forEach((d,i)=>{
  if(!d.model)return;
  const n='studio_i2c_'+i,a='0x'+d.address.toString(16);
  let header:string,decl:string,begin:string;
  switch(d.model){
   case 'BME280':header='Adafruit_BME280.h';decl='Adafruit_BME280 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'BMP280':header='Adafruit_BMP280.h';decl='Adafruit_BMP280 '+n;begin=n+'.begin('+a+')';break;
   case 'AHT20':header='Adafruit_AHTX0.h';decl='Adafruit_AHTX0 '+n;begin=n+'.begin(&Wire)';break;
   case 'BH1750':header='BH1750.h';decl='BH1750 '+n;begin=n+'.begin(BH1750::CONTINUOUS_HIGH_RES_MODE, '+a+', &Wire)';break;
   case 'INA219':header='Adafruit_INA219.h';decl='Adafruit_INA219 '+n+'('+a+')';begin=n+'.begin(&Wire)';break;
   case 'ADS1115':header='Adafruit_ADS1X15.h';decl='Adafruit_ADS1115 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'MPU6050':header='Adafruit_MPU6050.h';decl='Adafruit_MPU6050 '+n;begin=n+'.begin('+a+', &Wire)';break;
   case 'DS3231':header='RTClib.h';decl='RTC_DS3231 '+n;begin=n+'.begin(&Wire)';break;
   default:throw Error('Unsupported I2C model');
  }
  includes.add('#include <'+header+'>');globals.push('static '+decl+';','static bool '+n+'_ready = false;');setup.push('  '+n+'_ready = '+begin+';');
 });
 return {includes:[...includes],globals,setup};
}
