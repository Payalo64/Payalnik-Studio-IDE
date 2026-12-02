import {usesPin,type Block,type Kind,type Project} from './core';
import {isPeripheral,peripheralPins,peripherals,type PeripheralKind} from './peripherals';
import {spiPins,usesSpi} from './spiBus';
import type {BoardId} from './boards';

export type PinUse={pin:number;use:string;blockId?:string;kind:string};
/**
 * Every pin the scheme occupies: GPIO blocks, peripheral roles, the I²C bus and, when an SPI
 * module is present, the hardware SPI pins. Used by the hardware table and the wiring CSV.
 */
export function pinUses(p:Project,board:BoardId,label:(k:Kind)=>string):PinUse[]{
 const out:PinUse[]=[];
 const short=(b:Block)=>b.id.length>8?b.id.slice(0,7)+'…':b.id;
 for(const b of p.blocks){
  if(isPeripheral(b.kind))for(const {role,pin} of peripheralPins(b as Block&{kind:PeripheralKind}))out.push({pin,use:peripherals[b.kind as PeripheralKind].label+' · '+role.label+' ('+short(b)+')',blockId:b.id,kind:b.kind+'.'+role.role});
  else if(usesPin(b.kind))out.push({pin:b.pin,use:label(b.kind)+' ('+short(b)+')',blockId:b.id,kind:b.kind});
 }
 if(p.i2c){out.push({pin:p.i2c.bus.sda,use:'I²C SDA',kind:'i2c.sda'},{pin:p.i2c.bus.scl,use:'I²C SCL',kind:'i2c.scl'});}
 const spi=spiPins[board];
 if(spi&&usesSpi(p))out.push({pin:spi.mosi,use:'SPI MOSI',kind:'spi.mosi'},{pin:spi.miso,use:'SPI MISO',kind:'spi.miso'},{pin:spi.sck,use:'SPI SCK',kind:'spi.sck'});
 return out;
}
/** CSV of pinUses, one row per occupied pin. */
export const wiringCsv=(uses:PinUse[])=>['gpio,use,block,kind',...[...uses].sort((a,b)=>a.pin-b.pin).map(u=>[u.pin,'"'+u.use.replaceAll('"','""')+'"',u.blockId??'',u.kind].join(','))].join('\n');
