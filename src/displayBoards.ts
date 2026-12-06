import type {BoardId} from './boards';

/**
 * LCDWiki display boards for the FBD + LVGL build, parsed from src-tauri/firmware/display_boards.txt
 * (the desktop build and CI read the same file). The LVGL screen is the panel turned to landscape.
 */
export type DisplayBoard={id:BoardId;width:number;height:number;title:string};
export function parseDisplayBoards(text:string):DisplayBoard[]{
 return text.split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>{
  const f=l.split('|').map(x=>x.trim());
  const width=Number(f[1]),height=Number(f[2]);
  if(f.length!==5||!Number.isInteger(width)||!Number.isInteger(height)||width<64||height<64)throw Error('Invalid display_boards.txt line: '+l);
  return {id:f[0] as BoardId,width,height,title:f[3]};
 });
}
/** LVGL screen size: the long side across. */
export const landscape=(d:Pick<DisplayBoard,'width'|'height'>)=>({width:Math.max(d.width,d.height),height:Math.min(d.width,d.height)});
