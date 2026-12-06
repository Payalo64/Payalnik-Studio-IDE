import {i2cCatalog,type I2cModel} from './i2cCatalog';
const expressions:Record<I2cModel,Record<string,string>>={
 BME280:{temperature:'@.readTemperature()',humidity:'@.readHumidity()',pressure:'(@.readPressure()/100.0)'},
 BMP280:{temperature:'@.readTemperature()',pressure:'(@.readPressure()/100.0)'},
 AHT20:{temperature:'t.temperature',humidity:'h.relative_humidity'},
 BH1750:{illuminance:'@.read()'},
 INA219:{voltage:'@.getBusVoltage_V()',current:'@.getCurrent_mA()',power:'@.getPower_mW()'},
 ADS1115:{channel0:'@.readADC_SingleEnded(0)',channel1:'@.readADC_SingleEnded(1)',channel2:'@.readADC_SingleEnded(2)',channel3:'@.readADC_SingleEnded(3)'},
 MPU6050:{accelX:'a.acceleration.x',accelY:'a.acceleration.y',accelZ:'a.acceleration.z',gyroX:'g.gyro.x',gyroY:'g.gyro.y',gyroZ:'g.gyro.z'},
 PCF8574:{port:'@.read()'},
 LCD1602:{},LCD2004:{},SSD1306:{},
 DS3231:{hour:'now.hour()',minute:'now.minute()',second:'now.second()'},
 DS1307:{hour:'now.hour()',minute:'now.minute()',second:'now.second()'}
};
/** A function returning one measurement of device <index>, NAN when the device is absent or the read fails. */
export function i2cMeasurement(model:I2cModel,index:number,measurement:string){
 if(!Number.isSafeInteger(index)||index<0||!Object.hasOwn(i2cCatalog,model)||!Object.hasOwn(expressions[model],measurement))throw Error('Invalid I2C measurement');
 const n='studio_i2c_'+index;
 const prefix=model==='AHT20'?'sensors_event_t h, t; if (!'+n+'.getEvent(&h, &t)) return NAN; ':model==='MPU6050'?'sensors_event_t a, g, t; if (!'+n+'.getEvent(&a, &g, &t)) return NAN; ':model==='DS3231'||model==='DS1307'?'DateTime now = '+n+'.now(); ':'';
 const expr=expressions[model][measurement].replaceAll('@',n);
 const name=n+'_'+measurement;
 return {name,code:'static double '+name+'() { if (!'+n+'_ready) return NAN; '+prefix+'double v = '+expr+'; return isfinite(v)'+(model==='BH1750'?' && v >= 0':'')+' ? v : NAN; }'};
}
