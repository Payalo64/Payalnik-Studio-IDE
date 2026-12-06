import {tr} from './i18n';
/**
 * Reference of common I²C modules: the 7-bit addresses they answer on and how to move them. Used by
 * the «Калькулятори → I²C-адреси» table and by the I²C panel, which says how to resolve a clash.
 * `model` links an entry to the studio's own I²C catalog where one exists.
 */
export type I2cRef={name:string;addresses:number[];fixed?:boolean;how:string;model?:string[]};
const range=(a:number,b:number)=>Array.from({length:b-a+1},(_,i)=>a+i);
export const I2C_REFERENCE:I2cRef[]=[
 {name:'LCD1602/2004 + PCF8574T',addresses:range(0x20,0x27),how:'Перемички A0–A2 на перехіднику; усі розімкнені — 0x27.',model:['LCD1602','LCD2004','PCF8574']},
 {name:'LCD1602/2004 + PCF8574AT',addresses:range(0x38,0x3f),how:'Перемички A0–A2; усі розімкнені — 0x3F. Звірте маркування мікросхеми (…AT).',model:['LCD1602','LCD2004','PCF8574']},
 {name:'OLED SSD1306 0,96″/0,91″',addresses:[0x3c,0x3d],how:'Резистор адреси на звороті: перепаяйте на іншу площадку — 0x3D. Напис 0x78/0x7A — це 8-бітна форма.',model:['SSD1306']},
 {name:'OLED SH1106 1,3″',addresses:[0x3c,0x3d],how:'Так само, як SSD1306: резистор на звороті.'},
 {name:'MPU-6050 (GY-521)',addresses:[0x68,0x69],how:'AD0 на GND або вільний — 0x68, AD0 на VCC — 0x69.',model:['MPU6050']},
 {name:'DS3231 (ZS-042)',addresses:[0x68],fixed:true,how:'Годинник — лише 0x68. EEPROM AT24C32 на цій платі — 0x50–0x57 (перемички A0–A2).',model:['DS3231']},
 {name:'DS1307 (Tiny RTC)',addresses:[0x68],fixed:true,how:'Лише 0x68; EEPROM на платі — 0x50.',model:['DS1307']},
 {name:'PCF8563',addresses:[0x51],fixed:true,how:'Не змінюється.'},
 {name:'EEPROM AT24Cxx',addresses:range(0x50,0x57),how:'Виводи A0–A2: усі на GND — 0x50, кожен на VCC додає 1, 2 або 4.'},
 {name:'BME280 / BMP280',addresses:[0x76,0x77],how:'SDO на GND — 0x76, на VCC — 0x77; на 4-пінових платах — перемичка на звороті.',model:['BME280','BMP280']},
 {name:'BME680/688, BMP388/390',addresses:[0x76,0x77],how:'SDO на GND — 0x76, на VCC — 0x77 (плати Adafruit типово 0x77).'},
 {name:'BMP180 (GY-68)',addresses:[0x77],fixed:true,how:'Не змінюється.'},
 {name:'PCA9685 (16 ШІМ/серво)',addresses:range(0x40,0x77).filter(a=>a!==0x70),how:'Перемички A0–A5 додають 1, 2, 4 … 32. 0x70 — загальна адреса «всім», не використовуйте.'},
 {name:'ADS1115 / ADS1015',addresses:[0x48,0x49,0x4a,0x4b],how:'Вивід ADDR: GND — 0x48, VDD — 0x49, SDA — 0x4A, SCL — 0x4B.',model:['ADS1115']},
 {name:'INA219 / INA226',addresses:range(0x40,0x4f),how:'Перемички A0 і A1 — 16 адрес.',model:['INA219']},
 {name:'VL53L0X / VL53L1X',addresses:[0x29],how:'Змінюється командою після ввімкнення й скидається при вимкненні: кілька датчиків вмикайте по черзі через XSHUT і давайте кожному свою адресу.'},
 {name:'BH1750 (GY-302)',addresses:[0x23,0x5c],how:'Вивід ADDR: GND — 0x23, VCC — 0x5C.',model:['BH1750']},
 {name:'AS5600',addresses:[0x36],fixed:true,how:'Не змінюється (у AS5600L — командою).'},
 {name:'MAX17048',addresses:[0x36],fixed:true,how:'Не змінюється.'},
 {name:'QMC5883L (GY-271)',addresses:[0x0d],fixed:true,how:'Не змінюється. Деякі GY-271 мають HMC5883L (0x1E) — звірте маркування.'},
 {name:'HMC5883L',addresses:[0x1e],fixed:true,how:'Не змінюється.'},
 {name:'AHT20 / AHT10',addresses:[0x38,0x39],how:'AHT20 — лише 0x38; AHT10 — вивід ADDR дає 0x39.',model:['AHT20']},
 {name:'SHT30 / SHT31',addresses:[0x44,0x45],how:'ADDR: GND — 0x44, VDD — 0x45.'},
 {name:'SHT40 / SHT41 / SHT45',addresses:[0x44,0x45,0x46],how:'Задано в самій мікросхемі (варіанти AD1B, BD1B, CD1B).'},
 {name:'HTU21D / Si7021',addresses:[0x40],fixed:true,how:'Не змінюється.'},
 {name:'MCP23017',addresses:range(0x20,0x27),how:'Виводи A0–A2.'},
 {name:'PCF8574 / PCF8574A',addresses:[...range(0x20,0x27),...range(0x38,0x3f)],how:'Виводи A0–A2; PCF8574A має діапазон 0x38–0x3F.',model:['PCF8574']},
 {name:'MCP4725 (ЦАП)',addresses:range(0x60,0x67),how:'A0 вибирає 0x60/0x61; старші біти задані маркуванням (у клонів часто 0x62/0x63).'},
 {name:'TCA9548A (мультиплексор)',addresses:range(0x70,0x77),how:'A0–A2. Розводить однакові адреси по окремих каналах.'},
 {name:'HT16K33',addresses:range(0x70,0x77),how:'Перемички A0–A2.'},
 {name:'MAX30102',addresses:[0x57],fixed:true,how:'Не змінюється.'},
 {name:'APDS-9960',addresses:[0x39],fixed:true,how:'Не змінюється.'},
 {name:'CCS811',addresses:[0x5a,0x5b],how:'ADDR: GND — 0x5A, VDD — 0x5B.'},
 {name:'SGP30',addresses:[0x58],fixed:true,how:'Не змінюється.'},
 {name:'SCD40 / SCD41',addresses:[0x62],fixed:true,how:'Не змінюється.'},
 {name:'MLX90614',addresses:[0x5a],how:'Зберігається в пам’яті датчика, змінюється командою запису.'},
 {name:'ADXL345',addresses:[0x53,0x1d],how:'SDO: GND — 0x53, VCC — 0x1D.'},
 {name:'LIS3DH',addresses:[0x18,0x19],how:'SDO/SA0: GND — 0x18, VCC — 0x19.'},
 {name:'BNO055',addresses:[0x28,0x29],how:'COM3: низький — 0x28, високий — 0x29.'},
 {name:'MPU-9250 / ICM-20948',addresses:[0x68,0x69],how:'AD0: GND — 0x68, VCC — 0x69.'},
 {name:'LM75 / TMP102',addresses:range(0x48,0x4f),how:'LM75 — A0–A2 (0x48–0x4F); TMP102 — вивід ADD0 (0x48–0x4B).'},
 {name:'VEML7700',addresses:[0x10],fixed:true,how:'Не змінюється.'},
 {name:'FT6206 / FT6236',addresses:[0x38],fixed:true,how:'Не змінюється.'},
 {name:'GT911',addresses:[0x5d,0x14],how:'Вибирається рівнем INT у момент скидання.'},
 {name:'Wii Nunchuk',addresses:[0x52],fixed:true,how:'Не змінюється.'},
];
export const hex=(a:number)=>'0x'+a.toString(16).toUpperCase().padStart(2,'0');
/** How to move a catalog model's address (first matching reference entry), localized. */
export function addressHelp(model:string):string|undefined{const r=I2C_REFERENCE.find(x=>x.model?.includes(model));return r?tr(r.how):undefined;}
/** Reference entries that answer on an address. */
export const modulesAt=(address:number)=>I2C_REFERENCE.filter(r=>r.addresses.includes(address));
