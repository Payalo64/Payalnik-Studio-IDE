/**
 * Board detection on a serial port (desktop app). The Rust side (board_probe.rs) reports a guess:
 * from USB ids alone when a new port appears, or from the bootloader on «Визначити плату».
 */
import {boards,type BoardId} from './boards';
import {tr} from './i18n';
export type BoardGuess={chip:string;boards:string[];method:'usb'|'bootloader'|string;detail:string};
/** Window event (detail: port name) when the build bar's port changes; the debug tab follows it. */
/** Chips found by «Визначити плату», by port, so the debug tab can warn before flashing too. */
export const identified=new Map<string,BoardGuess>();
export const PORT_CHOSEN='payalnik-port-chosen';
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
 const all=guessedBoards(g).map(id=>boards[id].name);
 // A bare chip (classic ESP32) fits many boards: name two and count the rest instead of a wall of text.
 const names=all.length>3?[...all.slice(0,2),tr('ще {0}',all.length-2)]:all;
 return port+': '+g.chip+(names.length?' — '+names.join(', '):' — '+tr('плата не підтримується студією'))+(g.detail?' ('+g.detail+')':'');
}
/** USB-serial chips by vendor id, for ports whose driver gives no product name. */
const USB_VENDORS:Record<string,string>={'1A86':'CH340/CH9102','10C4':'CP210x','0403':'FTDI','303A':'ESP32 USB','2341':'Arduino','2E8A':'RP2040','067B':'PL2303'};
/** The port list entry: «COM22 · CH340/CH9102», «COM13 · ESP32-C6» once the board was identified. */
export function portLabel(name:string,info?:PortInfo|null,g?:BoardGuess|null):string{
 // Windows product names repeat the port: «USB-SERIAL CH340 (COM22)».
 const product=info?.product?.replace(/\s*\((COM\d+|tty[^)]*)\)\s*$/i,'').trim();
 // Windows names every CDC device «USB Serial Device»: the vendor id tells more.
 const vendor=info?.vid?USB_VENDORS[info.vid.toUpperCase()]:undefined;
 const generic=!product||/^(USB Serial Device|USB-?Serial|Serial)$/i.test(product);
 const what=g?.chip||info?.guess?.chip||(generic?vendor||product:product);
 return what?name+' · '+what:name;
}
/** The warning before flashing a board that does not match the project, or null. */
export function mismatchWarning(port:string,g:BoardGuess|null|undefined,board:BoardId):string|null{
 if(fitsBoard(g,board))return null;
 return tr('На {0} визначено {1}, а в проєкті обрано {2}. Прошивка для іншої плати не запишеться або не запуститься.',port,g!.chip,boards[board].name);
}
