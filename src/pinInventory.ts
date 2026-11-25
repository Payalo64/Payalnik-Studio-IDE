import {boards,type BoardId} from './boards';
import {usesPin,type Project} from './core';

export function pinInventory(project:Project,boardId:BoardId){
 const board=boards[boardId];
 if(!board)throw Error('Unknown board');
 return board.gpio.map(pin=>{
  const owners=project.blocks.filter(b=>usesPin(b.kind)&&b.pin===pin).map(b=>({id:b.id,kind:b.kind}));
  return {pin,owners,occupied:owners.length>0,adc:board.adc.includes(pin),pwm:board.pwm.includes(pin),inputOnly:board.inputOnly.includes(pin),caution:board.caution.includes(pin),voltage:board.voltage};
 });
}
