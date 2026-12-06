import {modulePins} from './customModules';
import {usesPin,type Block,type Kind,type Project} from './core';
import {isPeripheral,peripheralPins,peripherals,type PeripheralKind} from './peripherals';
import {spiPins,usesSpi} from './spiBus';
import {tftPins} from './tftDisplays';
import {boards,digitalPins,type BoardId} from './boards';
import {linkPins} from './link';
import {modbusPins} from './modbus';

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
 for(const {pin,role} of modbusPins(p))out.push({pin,use:'Modbus '+role.toUpperCase()+(role==='de'?' (RS-485 DE/RE)':role==='tx'?' (→ DI / RX)':' (← RO / TX)'),kind:'modbus.'+role});
 for(const {pin,role} of linkPins(p))out.push({pin,use:'UART '+role.toUpperCase()+' ('+(role==='tx'?'→ RX':'← TX')+')',kind:'link.'+role});
 for(const {module:m,pin} of modulePins(p))out.push({pin:pin.gpio,use:m.name+' · '+pin.label,kind:'module.'+m.id+'.'+pin.role});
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

/** First free TX/RX pair for a UART link on the board (fixed UART pins where the board has them). */
export function linkSuggestPins(board:BoardId,p:Project):{tx:number;rx:number}{
 const b=boards[board],taken=new Set(pinUses(p,board,k=>k).filter(u=>!u.kind.startsWith('link.')).map(u=>u.pin));
 const pairs:[number,number][]=b.target==='megaatmega2560'?[[18,19],[16,17],[14,15]]:b.platform==='raspberrypi'?[[4,5],[8,9],[0,1],[12,13],[16,17],[20,21]]:[];
 const pair=pairs.find(([t,r])=>!taken.has(t)&&!taken.has(r));
 if(pair)return {tx:pair[0],rx:pair[1]};
 const free=b.gpio.filter(x=>!b.analogOnly.includes(x)&&!taken.has(x)&&!(b.platform==='atmelavr'&&x<=1));
 const calm=[...free.filter(x=>!b.caution.includes(x)),...free.filter(x=>b.caution.includes(x))];
 const tx=calm.find(x=>!b.inputOnly.includes(x))??0,rx=calm.find(x=>x!==tx&&!(b.platform==='espressif8266'&&x===16))??1;
 return {tx,rx};
}
