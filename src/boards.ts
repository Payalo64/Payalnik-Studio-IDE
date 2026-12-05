import {isSensor} from './sensors';
import {usesPin,type Block,type Project} from './core';
import {isPeripheral,peripheralPins,peripherals,servoChannel,LEDC_CHANNELS,type PeripheralKind} from './peripherals';
export type BoardId='esp32dev'|'esp32-s3-devkitc-1'|'lcdwiki-e32r40t'|'esp32-c3-devkitm-1'|'nodemcuv2'|'nanoatmega328'|'uno'|'megaatmega2560';
const range=(a:number,b:number)=>Array.from({length:b-a+1},(_,i)=>a+i);
export type BoardProfile={name:string;gpio:number[];adc:number[];inputOnly:number[];caution:number[];pwm:number[];adcBits:number;platform:string;target:string;voltage:number};
export const boards:Record<BoardId,BoardProfile>={
 uno:{name:'Arduino Uno R3',gpio:range(0,19),adc:range(14,19),inputOnly:[],caution:[0,1,13],pwm:[3,5,6,9,10,11],adcBits:10,platform:'atmelavr',target:'uno',voltage:5},
 megaatmega2560:{name:'Arduino Mega 2560',gpio:range(0,69),adc:range(54,69),inputOnly:[],caution:[0,1,13,14,15,16,17,18,19,20,21,50,51,52,53],pwm:[...range(2,13),44,45,46],adcBits:10,platform:'atmelavr',target:'megaatmega2560',voltage:5},
 'esp32-c3-devkitm-1':{name:'ESP32-C3 DevKitM-1 (conservative)',gpio:[0,1,2,3,4,5,6,7,8,9,10,18,19,20,21],adc:[0,1,2,3,4],inputOnly:[],caution:[2,8,9,18,19,20,21],pwm:[0,1,2,3,4,5,6,7,8,9,10,18,19,20,21],adcBits:12,platform:'espressif32',target:'esp32-c3-devkitm-1',voltage:3.3},
 nodemcuv2:{name:'ESP8266 NodeMCU v2 (GPIO numbering)',gpio:[0,1,2,3,4,5,12,13,14,15,16,17],adc:[17],inputOnly:[17],caution:[0,1,2,3,15,16],pwm:[0,1,2,3,4,5,12,13,14,15],adcBits:10,platform:'espressif8266',target:'nodemcuv2',voltage:3.3},
 nanoatmega328:{name:'Arduino Nano ATmega328P (verify bootloader)',gpio:range(0,21),adc:range(14,21),inputOnly:[20,21],caution:[0,1,13],pwm:[3,5,6,9,10,11],adcBits:10,platform:'atmelavr',target:'nanoatmega328',voltage:5},
 'lcdwiki-e32r40t':{name:'LCDWiki E32R40T 4-inch (experimental)',gpio:[21,25,32,35,39],adc:[25,32,35,39],inputOnly:[35,39],caution:[21,25,32,35,39],pwm:[21,25,32],adcBits:12,platform:'espressif32',target:'esp32dev',voltage:3.3},
 esp32dev:{name:'ESP32 Dev Module (generic WROOM)',gpio:[0,1,2,3,4,5,...range(12,19),21,22,23,25,26,27,32,33,34,35,36,39],adc:[0,2,4,12,13,14,15,25,26,27,32,33,34,35,36,39],inputOnly:[34,35,36,39],caution:[0,1,2,3,5,12,15],pwm:[0,1,2,3,4,5,...range(12,19),21,22,23,25,26,27,32,33],adcBits:12,platform:'espressif32',target:'esp32dev',voltage:3.3},
 'esp32-s3-devkitc-1':{name:'ESP32-S3 DevKitC-1 (conservative)',gpio:[...range(0,21),...range(38,48)],adc:range(1,20),inputOnly:[46],caution:[0,3,19,20,45,46,43,44,48],pwm:[...range(0,21),...range(38,45),47,48],adcBits:12,platform:'espressif32',target:'esp32-s3-devkitc-1',voltage:3.3}
};
export function validateBoard(p:Project,id:BoardId):string[]{
 const board=boards[id];if(!board)throw Error('Unknown board');
 const warnings:string[]=[];
 if(id==='lcdwiki-e32r40t')warnings.push('Experimental profile: verify physical pin access and board revision; display and onboard peripherals reserved.');
 for(const b of p.blocks.filter(b=>usesPin(b.kind))){
  if(!board.gpio.includes(b.pin))throw Error('GPIO '+b.pin+' unavailable on selected profile');
  if((b.kind==='output'||b.kind==='pwm'||isSensor(b.kind))&&board.inputOnly.includes(b.pin))throw Error('GPIO '+b.pin+' is input-only');
  if(b.kind==='pwm'&&!board.pwm.includes(b.pin))throw Error('GPIO '+b.pin+' has no supported PWM');
  if(b.kind!=='adc'&&id==='nodemcuv2'&&b.pin===17)throw Error('A0 is analog-only');
  if(b.kind==='input'&&id==='nanoatmega328'&&b.pin>=20)throw Error('A6/A7 are analog-only');
  if(b.kind==='adc'&&!board.adc.includes(b.pin))throw Error('GPIO '+b.pin+' has no ADC on selected profile');
  if(board.caution.includes(b.pin))warnings.push('GPIO '+b.pin+': boot, USB, serial or onboard peripheral conflict possible');
 }
 for(const b of p.blocks.filter(b=>isPeripheral(b.kind))){
  const pb=b as Block&{kind:PeripheralKind};
  for(const {role,pin} of peripheralPins(pb)){
   if(!board.gpio.includes(pin))throw Error('GPIO '+pin+' unavailable on selected profile');
   if(role.mode==='out'&&board.inputOnly.includes(pin))throw Error('GPIO '+pin+' is input-only');
   if(id==='nodemcuv2'&&pin===17)throw Error('A0 is analog-only');
   if(id==='nanoatmega328'&&pin>=20)throw Error('A6/A7 are analog-only');
   if(board.caution.includes(pin))warnings.push('GPIO '+pin+': boot, USB, serial or onboard peripheral conflict possible');
  }
  if(pb.kind==='hcsr04'&&board.platform==='espressif32'||pb.kind==='hcsr04'&&board.platform==='espressif8266')warnings.push(peripherals.hcsr04.note!);
  if(pb.kind==='buzzer'&&board.platform==='atmelavr')warnings.push(peripherals.buzzer.note!);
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
