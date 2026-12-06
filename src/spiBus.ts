import type {BoardId} from './boards';
import {isPeripheral,peripherals,type PeripheralKind} from './peripherals';
import type {Project} from './core';

/**
 * Hardware SPI pins used by SPI.begin() without arguments (core variant defaults; arduino-esp32
 * 3.2.1 variants, arduino-pico SPI0, ATmega ICSP). ESP-01 has no free SPI and the LCDWiki SPI
 * bus belongs to its display.
 */
export const spiPins:Partial<Record<BoardId,{mosi:number;miso:number;sck:number}>>={
 uno:{mosi:11,miso:12,sck:13},nanoatmega328:{mosi:11,miso:12,sck:13},nanoatmega328new:{mosi:11,miso:12,sck:13},nanoatmega168:{mosi:11,miso:12,sck:13},
 megaatmega2560:{mosi:51,miso:50,sck:52},
 nodemcuv2:{mosi:13,miso:12,sck:14},d1_mini:{mosi:13,miso:12,sck:14},
 esp32dev:{mosi:23,miso:19,sck:18},
 // LCDWiki: the microSD slot and the SPI connector share VSPI; the panel is on HSPI.
 'lcdwiki-e32r24p':{mosi:23,miso:19,sck:18},'lcdwiki-e32r28t':{mosi:23,miso:19,sck:18},'lcdwiki-e32r28t-1':{mosi:23,miso:19,sck:18},'lcdwiki-e32r32p':{mosi:23,miso:19,sck:18},'lcdwiki-e32r35t':{mosi:23,miso:19,sck:18},'lcdwiki-e32r40t':{mosi:23,miso:19,sck:18},'esp32-s3-devkitc-1':{mosi:11,miso:13,sck:12},
 'esp32-c3-devkitm-1':{mosi:6,miso:5,sck:4},'esp32-c3-supermini':{mosi:6,miso:5,sck:4},'esp32-c6-devkitc-1':{mosi:19,miso:20,sck:21},
 rpipico:{mosi:19,miso:16,sck:18},rpipico2w:{mosi:19,miso:16,sck:18}
};
export const usesSpi=(p:Project)=>!!p.displays?.length||p.blocks.some(b=>isPeripheral(b.kind)&&peripherals[b.kind as PeripheralKind].spi);
/** Pins the SPI bus takes when the scheme has an SPI device (none otherwise). */
export function spiReserved(id:BoardId,p:Project):number[]{
 if(!usesSpi(p))return [];
 const s=spiPins[id];
 if(!s)throw Error('This board has no SPI bus available for modules');
 return [s.mosi,s.miso,s.sck];
}
