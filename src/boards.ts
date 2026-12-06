import {expandMacros} from './macros';
import {modulePins} from './customModules';
import {isSensor} from './sensors';
import {usesPin,type Block,type Project} from './core';
import {validateI2c} from './i2cBus';
import {spiReserved} from './spiBus';
import {pinUses} from './pinMap';
import {tftPins} from './tftDisplays';
import {linkPins,validateLinkConfig,isLinkKind} from './link';
import {BLE_BOARDS} from './ble';
import {validateModbusConfig,isModbusKind} from './modbus';
import {megaUart,rpUart,type UartFormat} from './uart';
import {isPeripheral,peripheralPins,peripherals,servoChannel,LEDC_CHANNELS,type PeripheralKind} from './peripherals';
export type BoardId='esp32dev'|'esp32-s3-devkitc-1'|'lcdwiki-e32r24p'|'lcdwiki-e32r28t'|'lcdwiki-e32r28t-1'|'lcdwiki-e32r32p'|'lcdwiki-e32r35t'|'lcdwiki-e32r40t'|'esp32-c3-devkitm-1'|'esp32-c3-supermini'|'nodemcuv2'|'d1_mini'|'esp01_1m'|'nanoatmega328'|'nanoatmega328new'|'nanoatmega168'|'uno'|'megaatmega2560'|'esp32-c6-devkitc-1'|'rpipico'|'rpipico2w'|'attiny85'|'lgt8f328p';
const range=(a:number,b:number)=>Array.from({length:b-a+1},(_,i)=>a+i);
/**
 * analogOnly: pins usable only by ADC blocks (ESP8266 A0, Nano A6/A7). target is the PlatformIO board; the platform version and
 * the Arduino CLI FQBN live in src-tauri/firmware/boards.txt.
 */
export type BoardProfile={name:string;gpio:number[];adc:number[];inputOnly:number[];analogOnly:number[];caution:number[];pwm:number[];adcBits:number;platform:string;target:string;voltage:number;limited?:boolean;cliOnly?:boolean};
const nano=(name:string,target:string):BoardProfile=>({name,gpio:range(0,21),adc:range(14,21),inputOnly:[20,21],analogOnly:[20,21],caution:[0,1,13],pwm:[3,5,6,9,10,11],adcBits:10,platform:'atmelavr',target,voltage:5});
const esp8266={gpio:[0,1,2,3,4,5,12,13,14,15,16,17],adc:[17],inputOnly:[17],analogOnly:[17],caution:[0,1,2,3,15,16],pwm:[0,1,2,3,4,5,12,13,14,15],adcBits:10,platform:'espressif8266',voltage:3.3};
/** Pico boards: GP0–GP22 and GP26–GP28 on the header (GP23–25 and GP29 are internal). */
const pico=(name:string,target:string):BoardProfile=>({name,gpio:[...range(0,22),26,27,28],adc:[26,27,28],inputOnly:[],analogOnly:[],caution:[],pwm:[...range(0,22),26,27,28],adcBits:12,platform:'raspberrypi',target,voltage:3.3});
/**
 * LCDWiki ESP32-32E display boards (lcdwiki.com pin tables). The panel, touch, audio and battery pins are
 * taken; free are the connector pins, the onboard RGB LED (IO22 red, IO16 green, IO17 blue, common
 * anode: LOW lights it), the microSD slot / SPI connector bus (IO18 SCK, IO19 MISO, IO23 MOSI) and the
 * microSD CS (IO5). 3.2–4.0″: SPI connector CS IO21, I²C connector
 * SCL IO25 / SDA IO32, inputs IO35/IO39. 2.4–2.8″: touch has its own pins (IO25/32/39), so only the SPI
 * connector CS IO27 and input IO35 remain.
 */
const lcdwikiLarge=(name:string):BoardProfile=>({name,gpio:[5,16,17,18,19,21,22,23,25,32,35,39],adc:[25,32,35,39],inputOnly:[35,39],analogOnly:[],caution:[5,16,17,18,19,21,22,23,25,32],pwm:[5,16,17,18,19,21,22,23,25,32],adcBits:12,platform:'espressif32',target:'esp32dev',voltage:3.3});
const lcdwikiSmall=(name:string):BoardProfile=>({name,gpio:[5,16,17,18,19,22,23,27,35],adc:[27,35],inputOnly:[35],analogOnly:[],caution:[5,16,17,18,19,22,23,27],pwm:[5,16,17,18,19,22,23,27],adcBits:12,platform:'espressif32',target:'esp32dev',voltage:3.3});
export const isLcdwiki=(id:string)=>id.startsWith('lcdwiki-');
/** Peripheral kinds a limited board (ATtiny85: 8 KB flash, 512 B RAM) can host: no libraries. */
export const LIMITED_PERIPHERALS=['buzzer','hcsr04','encoder','stepper','pir','hx711','uln2003','hc595','tm1637','max7219','dfplayer','keypad','hc165','joystick'];
export const LIMITED_BLOCKS=24;
export const boards:Record<BoardId,BoardProfile>={
 attiny85:{name:'ATtiny85 8 МГц (ISP-програматор, базові блоки)',gpio:[0,1,2,3,4],adc:[2,3,4],inputOnly:[],analogOnly:[],caution:[],pwm:[0,1,4],adcBits:10,platform:'atmelavr',target:'attiny85',voltage:5,limited:true},
 lgt8f328p:{name:'LGT8F328P Nano-сумісна (лише Arduino CLI)',gpio:range(0,21),adc:range(14,21),inputOnly:[],analogOnly:[],caution:[0,1,13],pwm:[3,5,6,9,10,11],adcBits:10,platform:'atmelavr',target:'lgt8f328p',voltage:5,cliOnly:true},
 uno:{name:'Arduino Uno R3',gpio:range(0,19),adc:range(14,19),inputOnly:[],analogOnly:[],caution:[0,1,13],pwm:[3,5,6,9,10,11],adcBits:10,platform:'atmelavr',target:'uno',voltage:5},
 megaatmega2560:{name:'Arduino Mega 2560',gpio:range(0,69),adc:range(54,69),inputOnly:[],analogOnly:[],caution:[0,1,13,14,15,16,17,18,19,20,21,50,51,52,53],pwm:[...range(2,13),44,45,46],adcBits:10,platform:'atmelavr',target:'megaatmega2560',voltage:5},
 nanoatmega328:nano('Arduino Nano ATmega328P (old bootloader)','nanoatmega328'),
 nanoatmega328new:nano('Arduino Nano ATmega328P (new bootloader)','nanoatmega328new'),
 nanoatmega168:nano('Arduino Nano ATmega168','nanoatmega168'),
 nodemcuv2:{name:'ESP8266 NodeMCU v2 (GPIO numbering)',target:'nodemcuv2',...esp8266},
 d1_mini:{name:'Wemos D1 mini ESP8266 (GPIO numbering)',target:'d1_mini',...esp8266},
 esp01_1m:{name:'ESP-01 / ESP-01S 1 MB (GPIO0–3)',gpio:[0,1,2,3],adc:[],inputOnly:[],analogOnly:[],caution:[0,1,2,3],pwm:[0,1,2,3],adcBits:10,platform:'espressif8266',target:'esp01_1m',voltage:3.3},
 'esp32-c3-devkitm-1':{name:'ESP32-C3 DevKitM-1 (conservative)',gpio:[0,1,2,3,4,5,6,7,8,9,10,18,19,20,21],adc:[0,1,2,3,4],inputOnly:[],analogOnly:[],caution:[2,8,9,18,19,20,21],pwm:[0,1,2,3,4,5,6,7,8,9,10,18,19,20,21],adcBits:12,platform:'espressif32',target:'esp32-c3-devkitm-1',voltage:3.3},
 'esp32-c3-supermini':{name:'ESP32-C3 SuperMini',gpio:[...range(0,10),20,21],adc:[0,1,2,3,4],inputOnly:[],analogOnly:[],caution:[2,8,9,20,21],pwm:[...range(0,10),20,21],adcBits:12,platform:'espressif32',target:'esp32-c3-devkitm-1',voltage:3.3},
 'lcdwiki-e32r24p':lcdwikiSmall('LCDWiki E32R24P 2.4″ ST7789 + сенсор'),
 'lcdwiki-e32r28t':lcdwikiSmall('LCDWiki E32R28T 2.8″ ILI9341 + сенсор'),
 'lcdwiki-e32r28t-1':lcdwikiSmall('LCDWiki E32R28T-1 2.8″ ST7789 + сенсор'),
 'lcdwiki-e32r32p':lcdwikiLarge('LCDWiki E32R32P 3.2″ IPS ST7789 + сенсор'),
 'lcdwiki-e32r35t':lcdwikiLarge('LCDWiki E32R35T 3.5″ ST7796 + сенсор'),
 'lcdwiki-e32r40t':lcdwikiLarge('LCDWiki E32R40T 4.0″ ST7796 + сенсор'),
 esp32dev:{name:'ESP32 Dev Module (generic WROOM)',gpio:[0,1,2,3,4,5,...range(12,19),21,22,23,25,26,27,32,33,34,35,36,39],adc:[0,2,4,12,13,14,15,25,26,27,32,33,34,35,36,39],inputOnly:[34,35,36,39],analogOnly:[],caution:[0,1,2,3,5,12,15],pwm:[0,1,2,3,4,5,...range(12,19),21,22,23,25,26,27,32,33],adcBits:12,platform:'espressif32',target:'esp32dev',voltage:3.3},
 'esp32-c6-devkitc-1':{name:'ESP32-C6 DevKitC-1 (Arduino core 3.x)',gpio:[...range(0,9),...range(12,23)],adc:range(0,6),inputOnly:[],analogOnly:[],caution:[4,5,8,9,12,13,15,16,17],pwm:[...range(0,9),...range(12,23)],adcBits:12,platform:'espressif32',target:'esp32-c6-devkitc-1',voltage:3.3},
 rpipico:pico('Raspberry Pi Pico (RP2040)','rpipico'),
 rpipico2w:pico('Raspberry Pi Pico 2 W (RP2350)','rpipico2w'),
 'esp32-s3-devkitc-1':{name:'ESP32-S3 DevKitC-1 (conservative)',gpio:[...range(0,21),...range(38,48)],adc:range(1,20),inputOnly:[46],analogOnly:[],caution:[0,3,19,20,45,46,43,44,48],pwm:[...range(0,21),...range(38,45),47,48],adcBits:12,platform:'espressif32',target:'esp32-s3-devkitc-1',voltage:3.3}
};
/** Pins a digital block (input, output, PWM, sensor, peripheral role) may use. */
export const digitalPins=(b:BoardProfile)=>b.gpio.filter(p=>!b.analogOnly.includes(p));
export function validateBoard(project:Project,id:BoardId):string[]{
 const p=expandMacros(project);
 const board=boards[id];if(!board)throw Error('Unknown board');
 const warnings:string[]=[];
 if(isLcdwiki(id))warnings.push('LCDWiki board: pins follow the lcdwiki.com tables and are not yet checked on hardware; display, touch, audio and battery pins are reserved.');
 if(board.limited||board.cliOnly){
  // ATtiny85 has no room for libraries or the serial UI; the Arduino CLI path builds no lib_deps.
  const bad=p.blocks.find(b=>isSensor(b.kind)||b.kind==='i2cRead'||b.kind==='i2cPort'||b.kind==='i2cText'||board.limited&&(b.kind==='uiBool'||b.kind==='uiNumber')||isPeripheral(b.kind)&&!LIMITED_PERIPHERALS.includes(b.kind));
  if(bad||p.i2c||p.displays?.length)throw Error('This board supports only blocks without libraries: '+(bad?bad.kind:p.i2c?'i2c':'display'));
  if(board.limited&&p.blocks.length>LIMITED_BLOCKS)warnings.push('ATtiny85 has 8 KB flash and 512 B RAM: '+p.blocks.length+' blocks may not fit (about '+LIMITED_BLOCKS+' is safe)');
 }
 if(p.web&&board.platform!=='espressif32'&&board.platform!=='espressif8266')throw Error('Web panel needs an ESP32 or ESP8266 board');
 if(p.ble){
  if(!BLE_BOARDS.includes(id))throw Error('BLE panel needs an ESP32, ESP32-S3 or ESP32-C3 board');
  // Bluedroid and the Wi-Fi web server together do not fit the default 1.3 MB app partition.
  if(p.web)throw Error('BLE panel and the web panel cannot be used together yet');
  if(p.link?.transport==='espnow'&&p.blocks.some(b=>isLinkKind(b.kind)))throw Error('BLE panel and ESP-NOW cannot be used together yet');
  warnings.push('BLE panel: pair the phone with the passkey from «Секрети пристрою»; the first connection asks for it');
 }
 if(p.i2c)warnings.push(...validateI2c(id,p.i2c.bus,p.i2c.devices,p));
 if(id==='rpipico2w'&&p.blocks.some(b=>b.kind==='input'))warnings.push('RP2350 erratum E9: a floating input or a pull-down weaker than 8.2 kΩ can latch high; use a pull-up or a strong external pull-down.');
 for(const b of p.blocks.filter(b=>usesPin(b.kind))){
  if(!board.gpio.includes(b.pin))throw Error('GPIO '+b.pin+' unavailable on selected profile');
  if((b.kind==='output'||b.kind==='pwm'||isSensor(b.kind))&&board.inputOnly.includes(b.pin))throw Error('GPIO '+b.pin+' is input-only');
  if(b.kind==='pwm'&&!board.pwm.includes(b.pin))throw Error('GPIO '+b.pin+' has no supported PWM');
  if(b.kind!=='adc'&&board.analogOnly.includes(b.pin))throw Error('GPIO '+b.pin+' is analog-only');
  if(b.kind==='adc'&&!board.adc.includes(b.pin))throw Error('GPIO '+b.pin+' has no ADC on selected profile');
  if(board.caution.includes(b.pin))warnings.push('GPIO '+b.pin+': boot, USB, serial or onboard peripheral conflict possible');
 }
 for(const b of p.blocks.filter(b=>isPeripheral(b.kind))){
  const pb=b as Block&{kind:PeripheralKind};
  for(const {role,pin} of peripheralPins(pb)){
   if(!board.gpio.includes(pin))throw Error('GPIO '+pin+' unavailable on selected profile');
   if(role.mode==='out'&&board.inputOnly.includes(pin))throw Error('GPIO '+pin+' is input-only');
   if(role.mode==='adc'&&!board.adc.includes(pin))throw Error('GPIO '+pin+' has no ADC on selected profile');
   if(role.mode!=='adc'&&board.analogOnly.includes(pin))throw Error('GPIO '+pin+' is analog-only');
   if(board.caution.includes(pin))warnings.push('GPIO '+pin+': boot, USB, serial or onboard peripheral conflict possible');
  }
  if(pb.kind==='hcsr04'&&board.platform==='espressif32'||pb.kind==='hcsr04'&&board.platform==='espressif8266')warnings.push(peripherals.hcsr04.note!);
  if(pb.kind==='buzzer'&&board.platform==='atmelavr')warnings.push(peripherals.buzzer.note!);
 }
 for(const d of p.displays??[])for(const {pin} of tftPins(d)){
  if(!board.gpio.includes(pin))throw Error('GPIO '+pin+' unavailable on selected profile');
  if(board.inputOnly.includes(pin))throw Error('GPIO '+pin+' is input-only');
  if(board.analogOnly.includes(pin))throw Error('GPIO '+pin+' is analog-only');
  if(board.caution.includes(pin))warnings.push('GPIO '+pin+': boot, USB, serial or onboard peripheral conflict possible');
 }
 // Display and UART link pins against everything else (GPIO blocks, peripheral roles, I²C, SPI, the other display).
 // Custom module pins: on the board, outputs not on input-only pins.
 if(p.modules?.length){
  if(board.limited)throw Error('This board supports only blocks without libraries: module');
  if(board.cliOnly&&p.modules.some(m=>m.libs.length))throw Error('This board supports only blocks without libraries: module');
  if(p.modules.some(m=>m.libs.length))warnings.push('Custom modules add PlatformIO libraries: '+[...new Set(p.modules.flatMap(m=>m.libs))].join(', '));
 }
 for(const {pin} of modulePins(p)){
  if(!board.gpio.includes(pin.gpio))throw Error('GPIO '+pin.gpio+' unavailable on selected profile');
  if(pin.mode!=='in'&&board.inputOnly.includes(pin.gpio))throw Error('GPIO '+pin.gpio+' is input-only');
  if(board.analogOnly.includes(pin.gpio))throw Error('GPIO '+pin.gpio+' is analog-only');
  if(board.caution.includes(pin.gpio))warnings.push('GPIO '+pin.gpio+': boot, USB, serial or onboard peripheral conflict possible');
 }
 {const uses=pinUses(p,id,k=>k);for(const u of uses)if((u.kind.startsWith('tft.')||u.kind.startsWith('link.')||u.kind.startsWith('modbus.')||u.kind.startsWith('module.'))&&uses.filter(o=>o.pin===u.pin).length>1)throw Error('Invalid or duplicate GPIO: '+u.pin);}
 warnings.push(...validateLinkBoard(id,p),...validateModbusBoard(id,p));
 const spi=spiReserved(id,p);
 if(spi.length){
  for(const b of p.blocks){
   const pins=isPeripheral(b.kind)?peripheralPins(b as Block&{kind:PeripheralKind}).map(x=>x.pin):usesPin(b.kind)?[b.pin]:[];
   for(const pin of pins)if(spi.includes(pin))throw Error('GPIO '+pin+' is taken by the SPI bus (MOSI/MISO/SCK)');
  }
  // AVR SPI.begin() makes SS an output, so it cannot serve as an input.
  const ss=board.platform==='atmelavr'?(board.target==='megaatmega2560'?53:10):-1;
  if(p.blocks.some(b=>(b.kind==='input'||b.kind==='adc'||isSensor(b.kind))&&b.pin===ss))throw Error('GPIO '+ss+' is the SPI SS pin and becomes an output');
  if(id==='nanoatmega168'&&p.blocks.some(b=>b.kind==='sdlog'))throw Error('SD logging needs more RAM than the ATmega168 has');
  if(id==='nanoatmega168'&&p.displays?.length)throw Error('Colour displays need more flash than the ATmega168 has');
 }
 const servos=p.blocks.filter(b=>b.kind==='servo').length,pwm=p.blocks.filter(b=>b.kind==='pwm');
 if(servos&&board.platform==='espressif32'){
  const total=LEDC_CHANNELS[board.target]??8;
  if(servoChannel(total,pwm.length,servos-1)<0)throw Error('Not enough LEDC channels for '+servos+' servo(s) and '+pwm.length+' PWM output(s) on this board');
 }
 if(servos&&board.platform==='atmelavr'){
  const lost=board.target==='megaatmega2560'?[44,45,46]:[9,10];
  for(const b of pwm)if(lost.includes(b.pin))throw Error('GPIO '+b.pin+': PWM is unavailable while the Servo library uses its timer');
 }
 return warnings;
}

/**
 * Board checks of the link between boards: ESP-NOW needs an ESP32/ESP8266 and the Wi-Fi radio to
 * itself; UART pins must be free and, where the board has fixed UART pins, match them.
 */
export function validateLinkBoard(id:BoardId,p:Project):string[]{
 const cfg=validateLinkConfig(p.link);
 if(!cfg||!p.blocks.some(b=>isLinkKind(b.kind)))return [];
 const board=boards[id],warnings:string[]=[];
 if(board.limited||board.cliOnly)throw Error('This board does not support the link between boards');
 if(cfg.transport==='espnow'){
  if(board.platform!=='espressif32'&&board.platform!=='espressif8266')throw Error('ESP-NOW needs an ESP32 or ESP8266 board');
  if(p.web)throw Error('ESP-NOW and the web panel cannot be used together yet');
  warnings.push('ESP-NOW: every board of the network must use Wi-Fi channel '+cfg.wifiChannel+' and network '+cfg.network+'; frames are not encrypted');
  return warnings;
 }
 return validateUart(id,p,{...cfg.uart!,format:'8N1'},'link');
}

/**
 * UART pins and speed for the link between boards or Modbus RTU: free pins, fixed UART pin pairs on
 * Mega and RP2040/RP2350, software serial limits on other AVR boards and ESP8266.
 */
export function validateUart(id:BoardId,p:Project,u:{tx:number;rx:number;baud:number;format:UartFormat;de?:number},what:'link'|'Modbus'):string[]{
 const board=boards[id],warnings:string[]=[];
 const {tx,rx,baud}=u;
 for(const [pin,role] of [[tx,'TX'],[rx,'RX'],...(u.de===undefined?[]:[[u.de,'DE']])] as [number,string][]){
  if(!board.gpio.includes(pin))throw Error('GPIO '+pin+' unavailable on selected profile');
  if(board.analogOnly.includes(pin))throw Error('GPIO '+pin+' is analog-only');
  if(role!=='RX'&&board.inputOnly.includes(pin))throw Error('GPIO '+pin+' is input-only');
  if(board.caution.includes(pin))warnings.push('GPIO '+pin+': boot, USB, serial or onboard peripheral conflict possible');
 }
 const soft=board.platform==='espressif8266'||board.platform==='atmelavr'&&board.target!=='megaatmega2560';
 if(board.target==='megaatmega2560'&&!megaUart(tx,rx))throw Error('Arduino Mega '+what+' needs a hardware UART: TX1 18/RX1 19, TX2 16/RX2 17 or TX3 14/RX3 15');
 if(board.platform==='raspberrypi'&&!rpUart(tx,rx))throw Error('RP2040/RP2350 '+what+' needs UART0 (TX 0/12/16/28, RX 1/13/17/29) or UART1 (TX 4/8/20/24, RX 5/9/21/25) pins');
 if(soft&&baud>57600)throw Error('Software serial '+what+' works up to 57600 baud');
 if(soft&&u.format!=='8N1')throw Error('Software serial '+what+' supports only 8N1');
 if(board.platform==='atmelavr'&&[tx,rx,u.de].some(x=>x!==undefined&&x<=1))throw Error('GPIO 0 and 1 are the USB serial port; choose other '+what+' pins');
 if(board.platform==='espressif8266'&&rx===16)throw Error('GPIO 16 cannot receive software serial');
 if(soft)warnings.push('Software serial '+what+': keep the baud rate low (9600–38400) and other interrupt-heavy modules few');
 const spi=spiReserved(id,p);
 for(const pin of [tx,rx,...(u.de===undefined?[]:[u.de])])if(spi.includes(pin))throw Error('GPIO '+pin+' is taken by the SPI bus (MOSI/MISO/SCK)');
 return warnings;
}

/** Board checks of Modbus RTU: a serial port of its own (not shared with the UART link) and free pins. */
export function validateModbusBoard(id:BoardId,p:Project):string[]{
 const cfg=validateModbusConfig(p.modbus);
 if(!cfg||!p.blocks.some(b=>isModbusKind(b.kind)))return [];
 const board=boards[id];
 if(board.limited||board.cliOnly)throw Error('This board does not support Modbus');
 if(cfg.transport==='tcp'){
  if(board.platform!=='espressif32'&&board.platform!=='espressif8266')throw Error('Modbus TCP needs an ESP32 or ESP8266 board');
  if(!p.web)throw Error('Modbus TCP needs the web panel: it uses its Wi-Fi settings');
  return [cfg.mode==='slave'&&!cfg.readOnly?'Modbus TCP has no password: anyone on the Wi-Fi network can write holding registers and coils; turn on read-only if they should not':'Modbus TCP has no password: keep the device on a trusted network'];
 }
 if(p.link?.transport==='uart'&&p.blocks.some(b=>isLinkKind(b.kind)))throw Error('Modbus RTU and the UART link cannot share the board yet; use ESP-NOW for the link');
 const warnings=validateUart(id,p,{...cfg.uart!,de:cfg.de},'Modbus');
 if(cfg.de===undefined)warnings.push('Modbus without a DE pin: use a TTL bus or an RS-485 module with automatic direction control');
 return warnings;
}

