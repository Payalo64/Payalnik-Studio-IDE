import {usesPin,type Block,type Project} from './core';
export type BoardId='esp32dev'|'esp32-s3-devkitc-1'|'lcdwiki-e32r40t';
const range=(a:number,b:number)=>Array.from({length:b-a+1},(_,i)=>a+i);
export const boards={
 'lcdwiki-e32r40t':{name:'LCDWiki E32R40T 4-inch (experimental)',gpio:[21,25,32,35,39],adc:[25,32,35,39],inputOnly:[35,39],caution:[21,25,32,35,39]},
 esp32dev:{name:'ESP32 Dev Module (generic WROOM)',gpio:[0,1,2,3,4,5,...range(12,19),21,22,23,25,26,27,32,33,34,35,36,39],adc:[0,2,4,12,13,14,15,25,26,27,32,33,34,35,36,39],inputOnly:[34,35,36,39],caution:[0,1,2,3,5,12,15]},
 'esp32-s3-devkitc-1':{name:'ESP32-S3 DevKitC-1 (conservative)',gpio:[...range(0,21),...range(38,48)],adc:range(1,20),inputOnly:[46],caution:[0,3,19,20,45,46,43,44,48]}
};
export function validateBoard(p:Project,id:BoardId):string[]{
 const board=boards[id];if(!board)throw Error('Unknown board');
 const warnings:string[]=[];
 if(id==='lcdwiki-e32r40t')warnings.push('Experimental profile: verify physical pin access and board revision; display and onboard peripherals reserved.');
 for(const b of p.blocks.filter(b=>usesPin(b.kind))){
  if(!board.gpio.includes(b.pin))throw Error('GPIO '+b.pin+' unavailable on selected profile');
  if((b.kind==='output'||b.kind==='pwm')&&board.inputOnly.includes(b.pin))throw Error('GPIO '+b.pin+' is input-only');
  if(b.kind==='adc'&&!board.adc.includes(b.pin))throw Error('GPIO '+b.pin+' has no ADC on selected profile');
  if(board.caution.includes(b.pin))warnings.push('GPIO '+b.pin+': boot, USB, serial or onboard peripheral conflict possible');
 }
 return warnings;
}
