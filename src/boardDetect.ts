/**
 * Board detection on a serial port (desktop app). The Rust side (board_probe.rs) reports a guess:
 * from USB ids alone when a new port appears, or from the bootloader on «Визначити плату».
 */
import {boards,type BoardId} from './boards';
import {tr} from './i18n';
export type BoardGuess={chip:string;boards:string[];method:'usb'|'bootloader'|string;detail:string};
export type PortInfo={name:string;vid:string|null;pid:string|null;product:string|null;guess:BoardGuess|null};
const known=(id:string):id is BoardId=>Object.hasOwn(boards,id);
/** Studio boards the guess points to (unknown ids dropped), most likely first. */
export const guessedBoards=(g:BoardGuess):BoardId[]=>g.boards.filter(known);
/** False only when the detected chip clearly does not fit the chosen board. */
export const fitsBoard=(g:BoardGuess|null|undefined,board:BoardId)=>!g||guessedBoards(g).length===0||guessedBoards(g).includes(board);
/** Ports that appeared since the last poll. */
export const newPorts=(before:readonly string[],now:readonly string[])=>now.filter(p=>!before.includes(p));
/** One line for the person: «COM5: ESP32-S3 — ESP32-S3 DevKitC-1 (ROM chip id 9)». */
export function describeGuess(port:string,g:BoardGuess):string{
 const names=guessedBoards(g).map(id=>boards[id].name);
 return port+': '+g.chip+(names.length?' — '+names.join(', '):' — '+tr('плата не підтримується студією'))+(g.detail?' ('+g.detail+')':'');
}
/** The warning before flashing a board that does not match the project, or null. */
export function mismatchWarning(port:string,g:BoardGuess|null|undefined,board:BoardId):string|null{
 if(fitsBoard(g,board))return null;
 return tr('На {0} визначено {1}, а в проєкті обрано {2}. Прошивка для іншої плати не запишеться або не запуститься.',port,g!.chip,boards[board].name);
}
