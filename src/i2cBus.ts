import {validateI2cModel,type I2cModel} from './i2cCatalog';
import {boards,type BoardId} from './boards';
import {usesPin,type Project} from './core';
export type I2cBus={sda:number;scl:number;frequency:100000|400000};
export type I2cDevice={id:string;address:number;model?:I2cModel};
export function validateI2c(boardId:BoardId,bus:I2cBus,devices:I2cDevice[],project:Project){
 const board=boards[boardId];
 if(!board)throw Error('Unknown board');
 if(bus.sda===bus.scl)throw Error('I2C SDA and SCL must differ');
 if(![100000,400000].includes(bus.frequency))throw Error('Unsupported I2C frequency');
 const fixed:Partial<Record<BoardId,[number,number]>>={uno:[18,19],nanoatmega328:[18,19],megaatmega2560:[20,21]};
 const pair=fixed[boardId];
 if(pair&&(bus.sda!==pair[0]||bus.scl!==pair[1]))throw Error('Fixed hardware I2C pins required');
 if(boardId==='lcdwiki-e32r40t')throw Error('LCDWiki I2C availability not verified');
 for(const pin of [bus.sda,bus.scl]){
  if(!board.gpio.includes(pin)||board.inputOnly.includes(pin))throw Error('Invalid I2C GPIO '+pin);
  if(project.blocks.some(b=>usesPin(b.kind)&&b.pin===pin))throw Error('I2C GPIO conflict '+pin);
 }
 const addresses=new Set<number>(),ids=new Set<string>();
 for(const d of devices){
  if(typeof d.id!=='string'||!d.id.trim()||ids.has(d.id))throw Error('Duplicate or empty I2C device ID');
  if(!Number.isInteger(d.address)||d.address<8||d.address>119||addresses.has(d.address))throw Error('Invalid or duplicate I2C address');
  if(d.model!==undefined)validateI2cModel(d.model,d.address);
  ids.add(d.id);addresses.add(d.address);
 }
 return [bus.sda,bus.scl].filter(pin=>board.caution.includes(pin)).map(pin=>'Verify board GPIO '+pin);
}
