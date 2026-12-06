import {validateI2cModel,type I2cModel} from './i2cCatalog';
import {boards,digitalPins,isLcdwiki,type BoardId} from './boards';
import {isPeripheral,peripheralPins,type PeripheralKind} from './peripherals';
import {usesPin,type Block,type Project} from './core';
import {spiReserved} from './spiBus';

export type I2cBus={sda:number;scl:number;frequency:100000|400000};
export type I2cDevice={id:string;address:number;model?:I2cModel};
export type I2cConfig={bus:I2cBus;devices:I2cDevice[]};
export const I2C_DEVICE_LIMIT=16;

/** Hardware I²C pins that cannot be moved (AVR) and the pins a new bus starts on elsewhere. */
const fixed:Partial<Record<BoardId,[number,number]>>={'lcdwiki-e32r32p':[32,25],'lcdwiki-e32r35t':[32,25],'lcdwiki-e32r40t':[32,25],uno:[18,19],nanoatmega328:[18,19],nanoatmega328new:[18,19],nanoatmega168:[18,19],megaatmega2560:[20,21]};
const defaults:Partial<Record<BoardId,[number,number]>>={esp32dev:[21,22],'esp32-s3-devkitc-1':[8,9],'esp32-c3-devkitm-1':[0,1],'esp32-c3-supermini':[0,1],'esp32-c6-devkitc-1':[23,22],nodemcuv2:[4,5],d1_mini:[4,5],esp01_1m:[0,2],rpipico:[4,5],rpipico2w:[4,5]};
/** RP2040/RP2350 `Wire` is I2C0: SDA on GP0/4/8/12/16/20, SCL on GP1/5/9/13/17/21. */
const rpSda=[0,4,8,12,16,20],rpScl=[1,5,9,13,17,21];

/** LCDWiki 2.4–2.8″ boards use the I²C connector pins for touch, so they have no I²C bus. */
export const hasI2c=(boardId:BoardId)=>!isLcdwiki(boardId)||!!fixed[boardId];
export function i2cDefaultPins(boardId:BoardId):[number,number]{
 const pair=fixed[boardId]??defaults[boardId];
 if(pair)return pair;
 const pins=digitalPins(boards[boardId]).filter(p=>!boards[boardId].inputOnly.includes(p));
 return [pins[0],pins[1]];
}

/**
 * Pins for a new bus: the fixed AVR pins, else the board default when both are free, else the
 * first free pair (an I2C0 pair on RP2040/RP2350), preferring pins without boot/USB cautions.
 */
export function i2cSuggestPins(boardId:BoardId,project:Project):[number,number]{
 const pair=fixed[boardId];
 if(pair)return pair;
 const board=boards[boardId],taken=new Set([...occupied(project),...(spiSafe(boardId,project))]);
 const free=(pin:number)=>!taken.has(pin);
 if(board.platform==='raspberrypi'){
  const pairs=rpSda.map((sda,i)=>[sda,rpScl[i]] as [number,number]).filter(([a,b])=>board.gpio.includes(a)&&board.gpio.includes(b));
  return [defaults[boardId]!,...pairs].find(([a,b])=>free(a)&&free(b))??defaults[boardId]!;
 }
 const def=i2cDefaultPins(boardId);
 if(free(def[0])&&free(def[1]))return def;
 const pins=digitalPins(board).filter(p=>!board.inputOnly.includes(p)&&free(p));
 const calm=pins.filter(p=>!board.caution.includes(p));
 const pick=calm.length>=2?calm:pins;
 return pick.length>=2?[pick[0],pick[1]]:def;
}
const spiSafe=(id:BoardId,p:Project)=>{try{return spiReserved(id,p);}catch{return [];}};

/** Board-independent checks: shape, frequency, device IDs, addresses, models. */
export function validateI2cConfig(c:unknown):I2cConfig{
 const cfg=c as I2cConfig;
 if(!cfg||typeof cfg!=='object'||!cfg.bus||typeof cfg.bus!=='object'||!Array.isArray(cfg.devices))throw Error('Invalid I2C configuration');
 const {sda,scl,frequency}=cfg.bus;
 if(!Number.isInteger(sda)||!Number.isInteger(scl)||sda<0||scl<0||sda>69||scl>69)throw Error('Invalid I2C GPIO');
 if(sda===scl)throw Error('I2C SDA and SCL must differ');
 if(frequency!==100000&&frequency!==400000)throw Error('Unsupported I2C frequency');
 if(cfg.devices.length>I2C_DEVICE_LIMIT)throw Error('Too many I2C devices');
 const addresses=new Set<number>(),ids=new Set<string>();
 for(const d of cfg.devices){
  if(!d||typeof d.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(d.id)||ids.has(d.id))throw Error('Duplicate or empty I2C device ID');
  if(!Number.isInteger(d.address)||d.address<8||d.address>119||addresses.has(d.address))throw Error('Invalid or duplicate I2C address');
  if(d.model!==undefined)validateI2cModel(d.model,d.address);
  ids.add(d.id);addresses.add(d.address);
 }
 return cfg;
}

/** Pins every block of the scheme occupies (GPIO blocks and peripheral roles). */
const occupied=(p:Project)=>new Set(p.blocks.flatMap((b:Block)=>isPeripheral(b.kind)?peripheralPins(b as Block&{kind:PeripheralKind}).map(x=>x.pin):usesPin(b.kind)?[b.pin]:[]));

/** Board checks for the bus; returns warnings. */
export function validateI2c(boardId:BoardId,bus:I2cBus,devices:I2cDevice[],project:Project):string[]{
 const board=boards[boardId];
 if(!board)throw Error('Unknown board');
 validateI2cConfig({bus,devices});
 const pair=fixed[boardId];
 if(pair&&(bus.sda!==pair[0]||bus.scl!==pair[1]))throw Error('Fixed hardware I2C pins required: SDA '+pair[0]+', SCL '+pair[1]);
 if(!hasI2c(boardId))throw Error('This LCDWiki board has no I2C connector');
 if(board.platform==='raspberrypi'&&(!rpSda.includes(bus.sda)||!rpScl.includes(bus.scl)))throw Error('RP2040/RP2350 Wire (I2C0) needs SDA on GP0/4/8/12/16/20 and SCL on GP1/5/9/13/17/21');
 const used=occupied(project),spi=spiReserved(boardId,project);
 for(const pin of [bus.sda,bus.scl]){
  if(!board.gpio.includes(pin)||board.inputOnly.includes(pin)||board.analogOnly.includes(pin))throw Error('Invalid I2C GPIO '+pin);
  if(used.has(pin))throw Error('I2C GPIO conflict '+pin);
  if(spi.includes(pin))throw Error('I2C GPIO '+pin+' is taken by the SPI bus');
 }
 return [bus.sda,bus.scl].filter(pin=>board.caution.includes(pin)&&!pair).map(pin=>'Verify board GPIO '+pin+' (I2C)');
}

