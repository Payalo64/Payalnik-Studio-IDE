import {i2cCatalog} from './i2cCatalog';
import {i2cMeasurement} from './i2cMeasurements';
import {i2cDrivers} from './i2cDrivers';
import {validateI2c,type I2cBus,type I2cDevice} from './i2cBus';
import type {BoardId} from './boards';
import type {Project} from './core';
export function i2cFirmware(board:BoardId,config:{bus:I2cBus;devices:I2cDevice[]},project:Project){
 validateI2c(board,config.bus,config.devices,project);
 const {sda,scl,frequency}=config.bus;
 const avr=board==='uno'||board==='nanoatmega328'||board==='megaatmega2560';
 const drivers=i2cDrivers(config.devices);
 const measurements=config.devices.flatMap((d,i)=>d.model?Object.keys(i2cCatalog[d.model].measurements).map(key=>i2cMeasurement(d.model!,i,key).code):[]);
 return {globals:[...drivers.globals,...measurements],includes:['#include <Wire.h>',...drivers.includes],setup:[avr?'  Wire.begin();':`  Wire.begin(${sda}, ${scl});`,`  Wire.setClock(${frequency}UL);`,...drivers.setup,...(drivers.setup.length?[`  Wire.setClock(${frequency}UL);`]:[])]};
}
