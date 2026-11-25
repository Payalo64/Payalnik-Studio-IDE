export const i2cCatalog={
 BME280:{addresses:[0x76,0x77],library:'Adafruit BME280 Library',measurements:{temperature:'°C',humidity:'%RH',pressure:'hPa'}},
 BMP280:{addresses:[0x76,0x77],library:'Adafruit BMP280 Library',measurements:{temperature:'°C',pressure:'hPa'}},
 AHT20:{addresses:[0x38],library:'Adafruit AHTX0',measurements:{temperature:'°C',humidity:'%RH'}},
 BH1750:{addresses:[0x23,0x5c],library:'BH1750',measurements:{illuminance:'lx'}},
 INA219:{addresses:Array.from({length:16},(_,i)=>0x40+i),library:'Adafruit INA219',measurements:{voltage:'V',current:'mA',power:'mW'}},
 ADS1115:{addresses:[0x48,0x49,0x4a,0x4b],library:'Adafruit ADS1X15',measurements:{channel0:'raw',channel1:'raw',channel2:'raw',channel3:'raw'}},
 MPU6050:{addresses:[0x68,0x69],library:'Adafruit MPU6050',measurements:{accelX:'m/s²',accelY:'m/s²',accelZ:'m/s²',gyroX:'rad/s',gyroY:'rad/s',gyroZ:'rad/s'}},
 DS3231:{addresses:[0x68],library:'RTClib',measurements:{hour:'h',minute:'min',second:'s'}}
} satisfies Record<string,{addresses:number[];library:string;measurements:Record<string,string>}>;
export type I2cModel=keyof typeof i2cCatalog;
export function isI2cModel(model:unknown):model is I2cModel{return typeof model==='string'&&Object.hasOwn(i2cCatalog,model);}
export function validateI2cModel(model:unknown,address:number){
 if(!isI2cModel(model))throw Error('Unknown I2C model');
 if(!i2cCatalog[model].addresses.includes(address))throw Error('Invalid address for '+model);
}
