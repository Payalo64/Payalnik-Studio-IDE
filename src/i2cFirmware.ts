import {i2cMeasurement} from './i2cMeasurements';
import {i2cDrivers} from './i2cDrivers';
import {isMeasurement,isI2cModel} from './i2cCatalog';
import {validateI2cConfig,type I2cConfig} from './i2cBus';

/** Pin and board checks are in validateI2c (board-specific); generation only needs the config. */
export function i2cFirmware(config:I2cConfig,used:{device:string;measurement:string}[]=[]){
 validateI2cConfig(config);
 const {sda,scl,frequency}=config.bus;
 const drivers=i2cDrivers(config.devices);
 const seen=new Set<string>(),measurements:string[]=[];
 for(const u of used){
  const i=config.devices.findIndex(d=>d.id===u.device),d=config.devices[i];
  if(!d||!isI2cModel(d.model)||!isMeasurement(d.model,u.measurement))throw Error('Invalid I2C measurement');
  const key=i+':'+u.measurement;if(seen.has(key))continue;seen.add(key);
  measurements.push(i2cMeasurement(d.model,i,u.measurement).code);
 }
 return {
  includes:['#include <Wire.h>',...drivers.includes],
  globals:[...drivers.globals,...measurements],
  setup:['#if defined(ARDUINO_ARCH_AVR)','  Wire.begin();','#elif defined(ARDUINO_ARCH_RP2040)',`  Wire.setSDA(${sda});`,`  Wire.setSCL(${scl});`,'  Wire.begin();','#else',`  Wire.begin(${sda}, ${scl});`,'#endif',`  Wire.setClock(${frequency}UL);`,...drivers.setup,...(drivers.setup.length?[`  Wire.setClock(${frequency}UL);`]:[])]
 };
}
/** Name of the generated function that reads one measurement. */
export const i2cReadName=(config:I2cConfig,device:string,measurement:string)=>'studio_i2c_'+config.devices.findIndex(d=>d.id===device)+'_'+measurement;
