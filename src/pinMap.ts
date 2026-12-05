import {usesPin,type Block,type Kind,type Project} from './core';
import {isPeripheral,peripheralPins,peripherals,type PeripheralKind} from './peripherals';
import {spiPins,usesSpi} from './spiBus';
import {tftPins} from './tftDisplays';
import {boards,digitalPins,type BoardId} from './boards';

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
 for(const d of p.displays??[])for(const {role,pin} of tftPins(d))out.push({pin,use:d.model+' · '+role.toUpperCase(),kind:'tft.'+role});
 if(p.i2c){out.push({pin:p.i2c.bus.sda,use:'I²C SDA',kind:'i2c.sda'},{pin:p.i2c.bus.scl,use:'I²C SCL',kind:'i2c.scl'});}
 const spi=spiPins[board];
 if(spi&&usesSpi(p))out.push({pin:spi.mosi,use:'SPI MOSI',kind:'spi.mosi'},{pin:spi.miso,use:'SPI MISO',kind:'spi.miso'},{pin:spi.sck,use:'SPI SCK',kind:'spi.sck'});
 return out;
}
/** CSV of pinUses, one row per occupied pin. */
export const wiringCsv=(uses:PinUse[])=>['gpio,use,block,kind',...[...uses].sort((a,b)=>a.pin-b.pin).map(u=>[u.pin,'"'+u.use.replaceAll('"','""')+'"',u.blockId??'',u.kind].join(','))].join('\n');

/** Free output pins for a new display's CS, DC and RST, avoiding every used pin and the SPI bus. */
export function tftSuggestPins(board:BoardId,p:Project):{cs:number;dc:number;rst:number}|null{
 const b=boards[board],s=spiPins[board];
 const taken=new Set([...pinUses(p,board,k=>k).map(u=>u.pin),...(s?[s.mosi,s.miso,s.sck]:[])]);
 const free=digitalPins(b).filter(x=>!b.inputOnly.includes(x)&&!taken.has(x));
 const pick=[...free.filter(x=>!b.caution.includes(x)),...free.filter(x=>b.caution.includes(x))];
 return pick.length>=3?{cs:pick[0],dc:pick[1],rst:pick[2]}:null;
}

