import {boards,type BoardId} from './boards';
import type {Kind,Project} from './core';
import {pinUses} from './pinMap';

export type PinFilter='all'|'free'|'used'|'adc'|'pwm';
export type PinRow={pin:number;uses:{use:string;blockId?:string}[];owners:{id:string;kind:string}[];occupied:boolean;adc:boolean;pwm:boolean;inputOnly:boolean;analogOnly:boolean;caution:boolean;voltage:number};
/**
 * One row per GPIO of the board for the hardware table: what occupies it (blocks, peripherals,
 * buses, link, displays — pinUses) and what it can do, with the blocks to jump to.
 */
export function pinInventory(project:Project,boardId:BoardId,label:(k:Kind)=>string=k=>k):PinRow[]{
 const board=boards[boardId];
 if(!board)throw Error('Unknown board');
 const uses=pinUses(project,boardId,label),kinds=new Map(project.blocks.map(b=>[b.id,b.kind as string]));
 return board.gpio.map(pin=>{
  const here=uses.filter(u=>u.pin===pin);
  const owners=[...new Set(here.flatMap(u=>u.blockId?[u.blockId]:[]))].map(id=>({id,kind:kinds.get(id)??''}));
  return {pin,uses:here.map(u=>({use:u.use,blockId:u.blockId})),owners,occupied:here.length>0,adc:board.adc.includes(pin),pwm:board.pwm.includes(pin),
   inputOnly:board.inputOnly.includes(pin),analogOnly:board.analogOnly.includes(pin),caution:board.caution.includes(pin),voltage:board.voltage};
 });
}
export const filterPins=(rows:PinRow[],f:PinFilter)=>rows.filter(r=>f==='all'||(f==='free'?!r.occupied:f==='used'?r.occupied:f==='adc'?r.adc:r.pwm));
