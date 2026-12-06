import type {Block,Project,Wire} from './core';
import type {Note} from './projectFile';
import {validateLogic,validateNotes} from './projectFile';

/** Copied part of a scheme: blocks, the wires between them, and selected notes. */
export type Fragment={format:'payalnik-fragment';version:1;blocks:Block[];wires:Wire[];notes:Note[]};
export const FRAGMENT_LIMIT=2000;
/**
 * A readable block id from its kind and the first free number: adc1, adc2, linkIn1…
 * Generated code prefixes block ids (v_adc1), so these never collide with C names.
 */
export function readableBlockId(kind:string,taken:{has(id:string):boolean}):string{
 const base=kind.replace(/[^A-Za-z0-9]/g,'').replace(/^[^A-Za-z]+/,'')||'b';
 for(let n=1;;n++)if(!taken.has(base+n))return base+n;
}
export const newNoteId=()=>'c'+crypto.randomUUID().replaceAll('-','').slice(0,16);

export function copyFragment(p:Project,notes:Note[],ids:Iterable<string>):Fragment{
 const set=new Set(ids);
 const blocks=p.blocks.filter(b=>set.has(b.id));
 const inside=new Set(blocks.map(b=>b.id));
 return {format:'payalnik-fragment',version:1,blocks:structuredClone(blocks),wires:p.wires.filter(w=>inside.has(w.source)&&inside.has(w.target)).map(w=>({...w})),notes:structuredClone(notes.filter(n=>set.has(n.id)))};
}

/** Validates clipboard text; returns null for anything that is not a Payalnik fragment. */
export function readFragment(text:string):Fragment|null{
 let raw:unknown;
 try{raw=JSON.parse(text);}catch{return null;}
 if(typeof raw!=='object'||raw===null)return null;
 const f=raw as Partial<Fragment>;
 if(f.format!=='payalnik-fragment'||f.version!==1||!Array.isArray(f.blocks)||!Array.isArray(f.wires)||f.blocks.length+(f.notes?.length??0)>FRAGMENT_LIMIT)return null;
 try{validateLogic({version:1,blocks:f.blocks,wires:f.wires});validateNotes(f.notes??[]);}catch{return null;}
 return {format:'payalnik-fragment',version:1,blocks:f.blocks,wires:f.wires,notes:f.notes??[]};
}

export type Pasted={logic:Project;notes:Note[];ids:string[]};
/**
 * Inserts a fragment with fresh ids, shifted by `offset`. Wires are kept only between pasted
 * blocks, and only when the target port is still free. GPIO numbers are kept as copied, so
 * board validation reports any duplicate pin for the user to reassign.
 */
export function pasteFragment(p:Project,notes:Note[],f:Fragment,offset={x:40,y:40},blockId:(kind:string,taken:Set<string>)=>string=readableBlockId,noteId=newNoteId):Pasted{
 const map=new Map<string,string>(),taken=new Set(p.blocks.map(b=>b.id));
 const blocks=f.blocks.map(b=>{const id=blockId(b.kind,taken);taken.add(id);map.set(b.id,id);return {...structuredClone(b),id,x:b.x+offset.x,y:b.y+offset.y};});
 const wires:Wire[]=[];
 for(const w of f.wires){
  const source=map.get(w.source),target=map.get(w.target);
  if(source&&target&&!wires.some(x=>x.target===target&&x.port===w.port))wires.push({source,target,port:w.port,...(w.from?{from:w.from}:{})});
 }
 const added=f.notes.map(n=>({...n,id:noteId(),x:n.x+offset.x,y:n.y+offset.y}));
 return {logic:{...p,blocks:[...p.blocks,...blocks],wires:[...p.wires,...wires]},notes:[...notes,...added],ids:[...blocks.map(b=>b.id),...added.map(n=>n.id)]};
}

/** Removes blocks (and their wires) and notes by id. */
export function removeItems(p:Project,notes:Note[],ids:Iterable<string>):{logic:Project;notes:Note[]}{
 const set=new Set(ids);
 return {logic:{...p,blocks:p.blocks.filter(b=>!set.has(b.id)),wires:p.wires.filter(w=>!set.has(w.source)&&!set.has(w.target))},notes:notes.filter(n=>!set.has(n.id))};
}
