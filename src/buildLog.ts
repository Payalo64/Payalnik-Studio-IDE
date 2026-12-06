import {listen} from '@tauri-apps/api/event';

/** Lines kept on screen while a build runs; the full log replaces them when it ends. */
export const LIVE_LINES=40;
/** Adds a tool line to the live tail: the heading stays, then the last LIVE_LINES lines. */
export function appendLive(text:string,head:string,line:string):string{
 const body=text.startsWith(head)?text.slice(head.length):text;
 const lines=(body+'\n'+line).split('\n').filter(l=>l.trim()!=='');
 return head+'\n'+lines.slice(-LIVE_LINES).join('\n');
}
/**
 * Runs a firmware build and shows its tool output live (the desktop side sends each line as a
 * «build-log» event). The caller sets the final log from the result as before.
 */
export async function withLiveLog<T>(head:string,set:(f:(old:string)=>string)=>void,run:()=>Promise<T>):Promise<T>{
 let stop:(()=>void)|null=null;
 try{stop=await listen<string>('build-log',e=>set(old=>appendLive(old,head,e.payload)));}catch(e){console.warn('Live build log unavailable',e);/* tests and the web have no desktop events */}
 try{return await run();}finally{stop?.();}
}
