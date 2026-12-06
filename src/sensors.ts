export type SensorKind='dht11Temp'|'dht11Humidity'|'dht22Temp'|'dht22Humidity'|'ds18b20Temp';
export const sensors:Record<SensorKind,{label:string;header:string;driver:'dht'|'dallas';model?:'DHT11'|'DHT22';humidity?:boolean;minInterval:number;min:number;max:number}>={
 dht11Temp:{label:'DHT11 °C',header:'DHT.h',driver:'dht',model:'DHT11',minInterval:2000,min:0,max:50},
 dht11Humidity:{label:'DHT11 RH %',header:'DHT.h',driver:'dht',model:'DHT11',humidity:true,minInterval:2000,min:20,max:90},
 dht22Temp:{label:'DHT22 °C',header:'DHT.h',driver:'dht',model:'DHT22',minInterval:2000,min:-40,max:80},
 dht22Humidity:{label:'DHT22 RH %',header:'DHT.h',driver:'dht',model:'DHT22',humidity:true,minInterval:2000,min:0,max:100},
 ds18b20Temp:{label:'DS18B20 °C',header:'DallasTemperature.h',driver:'dallas',minInterval:1000,min:-55,max:125}
};
export const isSensor=(k:string):k is SensorKind=>Object.hasOwn(sensors,k);
export function sensorCpp(kind:SensorKind,id:string,pin:number,interval:number){
 const d=sensors[kind],s=d.driver==='dht'?'dht_gpio_'+pin:'sensor_'+id;
 const includes=d.driver==='dht'?['#include <DHT.h>']:['#include <OneWire.h>','#include <DallasTemperature.h>'];
 const globals=d.driver==='dht'?['static DHT '+s+'('+pin+','+d.model+');']:['static OneWire wire_'+id+'('+pin+');','static DallasTemperature '+s+'(&wire_'+id+');','static bool pending_'+id+'=false;'];
 globals.push('static uint32_t time_'+id+'=0;','static bool valid_'+id+'=false;','static double reading_'+id+'=0;');
 const setup=['  '+s+'.begin();'];if(d.driver==='dallas')setup.push('  '+s+'.setWaitForConversion(false);');
 const read=d.driver==='dht'?`if ((uint32_t)(studio_now-time_${id})>=${interval}UL){ time_${id}=studio_now; double r=${s}.${d.humidity?'readHumidity':'readTemperature'}(); valid_${id}=isfinite(r)&&r>=${d.min}&&r<=${d.max}; if(valid_${id})reading_${id}=r; }`:`if(!pending_${id}){${s}.requestTemperatures();time_${id}=studio_now;pending_${id}=true;}else if((uint32_t)(studio_now-time_${id})>=${interval}UL){double r=${s}.getTempCByIndex(0);const bool por=r==85.0&&!(valid_${id}&&reading_${id}>=80.0);valid_${id}=isfinite(r)&&r!=DEVICE_DISCONNECTED_C&&!por&&r>=${d.min}&&r<=${d.max};if(valid_${id})reading_${id}=r;pending_${id}=false;}`;
 return {includes,globals,setup,body:'  '+read+' double v_'+id+'=reading_'+id+';'};
}
